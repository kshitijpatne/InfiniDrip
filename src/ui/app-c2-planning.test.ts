// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { mount, clickId, openProjectWorkflow, IDBFactory, webcrypto, createMeasurementCaptureSession,
  getCaptureFieldDefinitions, addCaptureReadingForField, materializeCustomSizeDesign, gradePlanContext, gradePlan,
  unmountApp } from "./app.test-support";

type Workflow = Awaited<ReturnType<typeof openProjectWorkflow>>;

/** A custom tee whose approved M/L grade plan went stale after a saved chest edit. */
async function staleApprovedPlanWorkflow(name: string, now: string): Promise<Workflow> {
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => now,
  });
  let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", now, workflow.snapshot.activeStyle.id);
  for (const definition of getCaptureFieldDefinitions("tee")) {
    session = addCaptureReadingForField(session, definition.id, {
      id: webcrypto.randomUUID(), rawValue: String(definition.defaultValue), enteredUnit: definition.unit,
      provenance: "PRESET", evidenceStatus: "UNCONFIRMED", sourceLabel: "Synthetic digital preset",
      captureMethod: null, capturedAt: null, measurer: null,
    }, now);
  }
  await workflow.loadMeasurementCapture("tee"); await workflow.saveMeasurementCapture(session, []);
  await workflow.createCustomSizeStyle("Refresh rules", materializeCustomSizeDesign(workflow.snapshot.activeStyle.design, session));
  const capture = await workflow.loadMeasurementCapture("tee");
  const context = await gradePlanContext.createGradePlanContext(workflow.snapshot.project.id, workflow.snapshot.activeStyle, capture!, webcrypto as unknown as Crypto);
  if (!context.ok) throw new Error(context.errors.join(" "));
  const created = gradePlan.createGradePlanDraft(context.value.binding, context.value.targets, now);
  if (!created.ok) throw new Error(created.errors.join(" "));
  await workflow.saveGradePlan(created.value);
  const drafted = gradePlan.updateGradePlanDraft(created.value, {
    basis: { kind: "user-authored-digital-rule", decision: "Authored digital rules", digitalRange: "M to L only" },
    declaredRange: "M and L; other sizes unresolved", baseSizeLabel: "M",
    sizes: [{ label: "M", position: 0 }, { label: "L", position: 1 }],
    targets: created.value.targets.map((target) => ({ ...target, deltas: [{ sizeLabel: "M", deltaFromBase: 0 }, { sizeLabel: "L", deltaFromBase: 0 }] })), exceptions: [],
  }, now);
  if (!drafted.ok) throw new Error(drafted.errors.join(" "));
  await workflow.saveGradePlan(drafted.value);
  const reviewed = gradePlan.reviewGradePlan(drafted.value, context.value.targets.map((t) => t.targetId), context.value.binding, now);
  if (!reviewed.ok) throw new Error(reviewed.errors.join(" "));
  await workflow.saveGradePlan(reviewed.value);
  const approved = gradePlan.approveGradePlan(reviewed.value, context.value.targets.map((t) => t.targetId), context.value.binding, now);
  if (!approved.ok) throw new Error(approved.errors.join(" "));
  await workflow.saveGradePlan(approved.value);
  const design = workflow.snapshot.activeStyle.design;
  await workflow.saveActiveDesign({ ...design, measurements: { ...design.measurements, chest: design.measurements.chest + 1 } });
  return workflow;
}

async function mountStaleCheck(workflow: Workflow): Promise<HTMLElement> {
  const root = mount({ projectWorkflow: workflow }); document.body.append(root);
  clickId(root, "view-check");
  await vi.waitFor(() => expect(root.querySelector(".grade-plan-status")!.textContent).toBe("Out of date. Refresh and approve again"), { timeout: 15000 });
  return root;
}

const gradeAction = (root: HTMLElement, name: string): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>(`[data-grade-plan-action="${name}"]`)!;

describe("C2 planning recovery", () => {
  it("discloses grade refresh, preserves cancel, keeps rules as a draft and clears approval", async () => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await staleApprovedPlanWorkflow("c2-grade-refresh", "2026-10-27T15:00:00.000Z");
    let root: HTMLElement | null = null;
    try {
      root = await mountStaleCheck(workflow);
      const action = (name: string): HTMLButtonElement => gradeAction(root!, name);
      const prior = await workflow.loadGradePlan("tee");
      action("refresh").focus(); action("refresh").click();
      const panel = root.querySelector<HTMLElement>("#grade-plan-refresh-confirm")!;
      expect(panel.hidden).toBe(false); expect(document.activeElement).toBe(action("cancel-refresh"));
      expect(await workflow.loadGradePlan("tee")).toEqual(prior);
      action("cancel-refresh").click();
      expect(panel.hidden).toBe(true); expect(await workflow.loadGradePlan("tee")).toEqual(prior);
      expect(document.activeElement).toBe(action("refresh"));
      action("refresh").click(); action("confirm-refresh").click();
      await vi.waitFor(() => expect(root!.textContent).toContain("Rules that still apply were kept as a draft"));
      const refreshed = (await workflow.loadGradePlan("tee"))!;
      expect(refreshed).toMatchObject({ status: "draft", reviewedAt: null, approvedAt: null,
        basis: prior!.basis, sizes: prior!.sizes, declaredRange: prior!.declaredRange, baseSizeLabel: "M" });
      expect(refreshed.targets.map((t) => t.deltas)).toEqual(prior!.targets.map((t) => t.deltas));
      expect(refreshed.targets.find((t) => t.targetId === "measurement.chest")!.baseValue).toBe(101);
      expect(root.querySelector<HTMLButtonElement>("#export-techpack")!.disabled).toBe(true);
      expect(root.querySelector("[inert]")).toBeNull();
    } finally { workflow.close(); root?.remove(); vi.unstubAllGlobals(); }
  }, 30000);

  it("asks to save dirty rule edits first, and Escape or disposal leave the persisted plan untouched", async () => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await staleApprovedPlanWorkflow("c2-grade-refresh-dirty", "2026-10-27T15:10:00.000Z");
    let root: HTMLElement | null = null;
    try {
      root = await mountStaleCheck(workflow);
      const prior = await workflow.loadGradePlan("tee");
      const panel = (): HTMLElement => root!.querySelector<HTMLElement>("#grade-plan-refresh-confirm")!;
      const delta = root.querySelector<HTMLInputElement>('[data-grade-plan-delta][data-target-id="measurement.chest"][data-size-label="L"]')!;
      delta.value = "4"; delta.dispatchEvent(new Event("input", { bubbles: true }));
      gradeAction(root, "refresh").click();
      expect(root.querySelector("[data-grade-plan-message]")!.textContent)
        .toBe("Save your rule edits before refreshing the base. Your current entries are unchanged.");
      expect(panel().hidden).toBe(true); expect(root.querySelector("[inert]")).toBeNull();
      expect(root.querySelector<HTMLInputElement>('[data-grade-plan-delta][data-target-id="measurement.chest"][data-size-label="L"]')!.value).toBe("4");
      expect(await workflow.loadGradePlan("tee")).toEqual(prior);

      // A fresh mount reloads the persisted plan without the unsaved entry.
      root.remove(); root = await mountStaleCheck(workflow);
      expect(root.querySelector<HTMLInputElement>('[data-grade-plan-delta][data-target-id="measurement.chest"][data-size-label="L"]')!.value).toBe("0");
      gradeAction(root, "refresh").focus(); gradeAction(root, "refresh").click();
      expect(panel().hidden).toBe(false); expect(root.querySelectorAll("[inert]").length).toBeGreaterThan(0);
      gradeAction(root, "confirm-refresh").focus();
      gradeAction(root, "confirm-refresh").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      expect(panel().hidden).toBe(true); expect(root.querySelector("[inert]")).toBeNull();
      expect(document.activeElement).toBe(gradeAction(root, "refresh"));
      expect(await workflow.loadGradePlan("tee")).toEqual(prior);

      gradeAction(root, "refresh").click();
      expect(panel().hidden).toBe(false);
      unmountApp();
      expect(panel().hidden).toBe(true); expect(root.querySelector("[inert]")).toBeNull();
      expect(await workflow.loadGradePlan("tee")).toEqual(prior);
    } finally { workflow.close(); root?.remove(); vi.unstubAllGlobals(); }
  }, 45000);

  it("rejects a confirmation opened for a superseded base and a duplicate confirmation, then refreshes the current base once", async () => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await staleApprovedPlanWorkflow("c2-grade-refresh-stale", "2026-10-27T15:20:00.000Z");
    let root: HTMLElement | null = null;
    try {
      root = await mountStaleCheck(workflow);
      const prior = (await workflow.loadGradePlan("tee"))!;
      const panel = root.querySelector<HTMLElement>("#grade-plan-refresh-confirm")!;
      gradeAction(root, "refresh").click();
      expect(panel.hidden).toBe(false);
      // The style head moves on while the confirmation still describes the old base.
      const design = workflow.snapshot.activeStyle.design;
      await workflow.saveActiveDesign({ ...design, measurements: { ...design.measurements, chest: design.measurements.chest + 1 } });
      const save = vi.spyOn(workflow, "saveGradePlan");
      gradeAction(root, "confirm-refresh").click();
      expect(save).not.toHaveBeenCalled();
      expect(root.querySelector("#grade-plan-refresh-confirm:not([hidden])")).toBeNull();
      expect(root.querySelector("[inert]")).toBeNull();
      // The rejected request redraws and the panel reloads against the new head.
      await vi.waitFor(() => expect(root!.querySelector(".grade-plan-status")!.textContent).toBe("Out of date. Refresh and approve again"), { timeout: 15000 });
      expect(root.querySelector("[data-grade-plan-message]")!.textContent)
        .toBe("The style or size plan changed. Reopen refresh and check the current base.");
      expect(save).not.toHaveBeenCalled();
      expect(await workflow.loadGradePlan("tee")).toEqual(prior);

      // A confirmation with no open request explains itself and changes nothing.
      gradeAction(root, "confirm-refresh").click();
      await vi.waitFor(() => expect(root!.querySelector("[data-grade-plan-message]")!.textContent)
        .toBe("The style or size plan changed. Reopen refresh and check the current base."));
      expect(save).not.toHaveBeenCalled();
      expect(await workflow.loadGradePlan("tee")).toEqual(prior);

      // Reopened against the current base, a double activation saves one draft revision.
      gradeAction(root, "refresh").click();
      const confirm = gradeAction(root, "confirm-refresh");
      confirm.click(); confirm.click();
      await vi.waitFor(() => expect(root!.textContent).toContain("Rules that still apply were kept as a draft"));
      expect(save).toHaveBeenCalledTimes(1);
      const refreshed = (await workflow.loadGradePlan("tee"))!;
      expect(refreshed).toMatchObject({ status: "draft", revision: prior.revision + 1, approvedAt: null,
        revisionHeadId: workflow.snapshot.activeStyle.revisionHeadId });
      expect(refreshed.targets.find((t) => t.targetId === "measurement.chest")!.baseValue).toBe(102);
      expect(refreshed.targets.map((t) => t.deltas)).toEqual(prior.targets.map((t) => t.deltas));
    } finally { workflow.close(); root?.remove(); vi.unstubAllGlobals(); }
  }, 45000);

  it.each(["0", "-1", ""])("keeps invalid width %s, removes stale estimates and recovers the layout", (raw) => {
    localStorage.clear(); const root = mount();
    clickId(root, "journey-step-fit"); clickId(root, "journey-next"); clickId(root, "journey-next"); clickId(root, "view-fabric");
    expect(root.querySelector("#nest-required")!.textContent).toContain("Requires");
    const width = root.querySelector<HTMLInputElement>("#fabric-width")!;
    width.value = raw; width.dispatchEvent(new Event("input"));
    expect(width.value).toBe(raw); expect(width.getAttribute("aria-invalid")).toBe("true");
    expect(root.querySelector("#error-fabric-width")!.textContent).toContain("Fabric width");
    expect(root.querySelector("#analysis-host svg")).toBeNull();
    expect(root.querySelector("#nest-required")!.textContent).toContain("unavailable");
    expect(root.querySelector("#nest-waste")!.textContent).toContain("unavailable");
    expect(root.querySelector("#nest-verdict")!.textContent).toContain("Fabric width");
    width.value = "160"; width.dispatchEvent(new Event("input"));
    expect(width.getAttribute("aria-invalid")).toBe("false");
    expect(root.querySelector("#analysis-host svg")).not.toBeNull();
    expect(root.querySelector("#nest-required")!.textContent).toContain("Requires");
    const buffer = root.querySelector<HTMLInputElement>("#nest-buffer")!;
    buffer.value = "60"; buffer.dispatchEvent(new Event("input"));
    expect(buffer.value).toBe("60"); expect(root.querySelector("#nest-waste")!.textContent).toContain("unavailable");
    expect(root.querySelector("#nest-verdict")!.textContent).toContain("Cutting buffer");
    buffer.value = "10"; buffer.dispatchEvent(new Event("input"));
    expect(root.querySelector("#nest-waste")!.textContent).not.toContain("unavailable");
  });

  it("routes Review to the invalid width from another step, refuses to save it and saves the recovered layout", () => {
    localStorage.clear(); const root = mount(); document.body.append(root);
    try {
      clickId(root, "journey-step-fit"); clickId(root, "journey-next"); clickId(root, "journey-next"); clickId(root, "view-fabric");
      const width = (): HTMLInputElement => root.querySelector<HTMLInputElement>("#fabric-width")!;
      width().value = "0"; width().dispatchEvent(new Event("input"));
      const analysis = root.querySelector<HTMLElement>("#analysis-host")!;
      expect(analysis.querySelector("svg")).toBeNull();
      expect(analysis.textContent).toContain("Fabric width: enter a number above 0 cm.");
      expect(root.querySelector("#nest-planned")!.textContent).toContain("Planned length unavailable");
      clickId(root, "nest-marker");
      expect(width().value).toBe("0"); expect(root.querySelector("#analysis-host svg")).toBeNull();
      expect(root.querySelector("#nest-intel-scope")!.textContent).toContain("Graded marker");
      expect(root.querySelector("#nest-verdict")!.textContent).toContain("Fabric width");
      clickId(root, "nest-single");

      clickId(root, "journey-back");
      expect(root.querySelector("#journey-step-output")!.getAttribute("aria-current")).not.toBe("step");
      root.querySelector<HTMLButtonElement>('button[data-guidance-focus="fabric-width"]')!.click();
      expect(root.querySelector("#journey-step-output")!.getAttribute("aria-current")).toBe("step");
      expect(root.querySelector("#view-fabric")!.getAttribute("aria-pressed")).toBe("true");
      expect(document.activeElement).toBe(width()); expect(width().value).toBe("0");

      clickId(root, "save-pattern");
      expect(root.querySelector("#persist-status")!.textContent).toContain("Save failed");
      expect(localStorage.getItem("patternworks_save_v1")).toBeNull();

      width().value = "145"; width().dispatchEvent(new Event("input"));
      expect(width().getAttribute("aria-invalid")).toBe("false");
      expect(root.querySelector("#error-fabric-width")!.textContent).toBe("");
      expect(root.querySelector('button[data-guidance-focus="fabric-width"]')).toBeNull();
      clickId(root, "save-pattern");
      expect(root.querySelector("#persist-status")!.textContent).toContain("Saved");
      width().value = "120"; width().dispatchEvent(new Event("input"));
      clickId(root, "load-pattern"); clickId(root, "workspace-confirm-accept");
      expect(width().value).toBe("145");
      clickId(root, "view-fabric");
      expect(width().getAttribute("aria-invalid")).toBe("false");
      expect(root.querySelector("#error-fabric-width")!.textContent).toBe("");
      expect(root.querySelector("#analysis-host svg")).not.toBeNull();
      expect(root.querySelector("#nest-required")!.textContent).toContain("Requires");
    } finally { root.remove(); }
  });
});
