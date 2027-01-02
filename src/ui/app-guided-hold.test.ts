// @vitest-environment jsdom
import { makerCall, waitForMaker } from "../../test-support/maker-settled";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import {
  mount, clickId, openProjectWorkflow, IDBFactory, webcrypto, NodeBlob,
  getCaptureFieldDefinitions, createMeasurementCaptureSession, addCaptureReadingForField, productionPackOutput,
  unmountApp,
} from "./app.test-support";
import { mountApp } from "./app";

type Workflow = Awaited<ReturnType<typeof openProjectWorkflow>>;
const MISMATCH = "Your pattern is not using your reading";
const REVIEW_HELD = "Before review, use your reading for Chest and save the style, or choose “Back to standard editor”.";

const fieldId = (inputKey: string): string =>
  getCaptureFieldDefinitions("tee").find((definition) => definition.inputKey === inputKey)!.id;
const blocker = (root: HTMLElement): string => root.querySelector("#journey-blocker")?.textContent ?? "";
const guidedActive = (root: HTMLElement): boolean => root.querySelector("#journey-editor") !== null;
const packStatus = (root: HTMLElement): string =>
  root.querySelector("#production-pack-host [data-production-pack-status]")?.textContent ?? "";
const generate = (root: HTMLElement): HTMLButtonElement =>
  root.querySelector<HTMLButtonElement>('#production-pack-host [data-production-pack-action="generate"]')!;
const managerStatus = (root: HTMLElement): string => root.querySelector("#project-manager-status")?.textContent ?? "";
const chest = (root: HTMLElement): HTMLInputElement =>
  root.querySelector<HTMLInputElement>('#controls-panel input[data-field="chest"]')!;
const rawEntry = (root: HTMLElement, id: string): HTMLInputElement =>
  root.querySelector<HTMLInputElement>(`input[data-action="capture-edit-raw"][data-field-id="${id}"]`)!;
const panelText = (root: HTMLElement): string => root.querySelector(".measurement-capture-panel")?.textContent ?? "";
const undo = (): void => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
};
const type = (input: HTMLInputElement, value: string): void => {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
};
/** What a browser fires when the field is left: on the Tee this ends one Undo step. */
const commit = (input: HTMLInputElement): void => {
  input.dispatchEvent(new Event("change", { bubbles: true }));
};
const add = (root: HTMLElement, id: string): void => {
  root.querySelector<HTMLButtonElement>(`button[data-action="capture-add-reading"][data-field-id="${id}"]`)!.click();
};

async function chooseGuided(root: HTMLElement): Promise<void> {
  clickId(root, "journey-guided");
  await vi.waitFor(() => expect(root.querySelector('[data-action="capture-accept-preset"]')).not.toBeNull(), { timeout: 20_000 });
}

/** Every tee field gets its digital preset except chest, which is recorded as 111. */
function recordAll(root: HTMLElement): void {
  for (const definition of getCaptureFieldDefinitions("tee")) {
    if (definition.inputKey === "chest") continue;
    root.querySelector<HTMLButtonElement>(`[data-action="capture-accept-preset"][data-field-id="${definition.id}"]`)!.click();
  }
  type(rawEntry(root, fieldId("chest")), "111");
  add(root, fieldId("chest"));
}

async function projectWorkflowFor(name: string): Promise<Workflow> {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  vi.stubGlobal("Blob", NodeBlob);
  let tick = 0;
  return openProjectWorkflow({
    repositoryOptions: { name: `${name}-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    idFactory: () => webcrypto.randomUUID(),
    now: () => new Date(Date.parse("2026-11-25T06:00:00.000Z") + 1000 * tick++).toISOString(),
  });
}

/** Saved readings from an earlier visit: chest 111 against a saved design that still holds 100. */
async function seedReadings(workflow: Workflow): Promise<void> {
  let session = createMeasurementCaptureSession(webcrypto.randomUUID(), "tee", "2026-11-25T05:00:00.000Z",
    workflow.snapshot.activeStyle.id);
  for (const [index, definition] of getCaptureFieldDefinitions("tee").entries()) {
    session = addCaptureReadingForField(session, definition.id, {
      id: webcrypto.randomUUID(), rawValue: definition.inputKey === "chest" ? "111" : String(definition.defaultValue),
      enteredUnit: definition.unit,
      provenance: definition.semanticKind === "BODY_MEASURE" ? "USER_CAPTURED" : "USER_SELECTED",
      evidenceStatus: "UNCONFIRMED", sourceLabel: "Synthetic", captureMethod: null, capturedAt: null, measurer: null,
    }, `2026-11-25T05:00:${String(index + 1).padStart(2, "0")}.000Z`);
  }
  await workflow.saveMeasurementCapture(session, []);
}

const beginReview = (workflow: Workflow) => workflow.beginActiveTechPackReview("Synthetic reviewer",
  [workflow.snapshot.activeStyle.techPack.cover.styleName.fieldId], workflow.snapshot.activeStyle.revisionHeadId!);

async function projectAction(root: HTMLElement, action: string, styleId?: string): Promise<HTMLButtonElement> {
  const details = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
  if (!details.open) details.querySelector("summary")!.click();
  const selector = `[data-project-action="${action}"]${styleId ? `[data-style-id="${styleId}"]` : ""}`;
  await vi.waitFor(() => expect(root.querySelector<HTMLButtonElement>(selector)?.disabled).toBe(false), { timeout: 20_000 });
  return root.querySelector<HTMLButtonElement>(selector)!;
}
/** What the in-app confirmation asked while a project action ran, in order. It replaces the old window.confirm. */
const confirmationsAsked: string[] = [];
/** Presses Continue on the in-app confirmation when it is showing, as a maker would, and remembers what it said. */
const acceptConfirmation = (root: HTMLElement): void => {
  const dialog = root.querySelector<HTMLElement>("#workspace-confirm[open]");
  if (!dialog) return;
  confirmationsAsked.push(dialog.querySelector("#workspace-confirm-detail")?.textContent ?? "");
  clickId(root, "workspace-confirm-accept");
};
const runProjectAction = async (root: HTMLElement, action: string, message: string, styleId?: string): Promise<void> => {
  (await projectAction(root, action, styleId)).click();
  await vi.waitFor(() => {
    acceptConfirmation(root);
    expect(managerStatus(root)).toContain(message);
  }, { timeout: 30_000 });
};

/** Fills the reviewer label and first scope group so Start review is enabled. */
async function fillReviewForm(root: HTMLElement): Promise<void> {
  const details = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
  if (!details.open) details.querySelector("summary")!.click();
  await vi.waitFor(() => expect(root.querySelector("#tech-pack-share-actor")).not.toBeNull());
  root.querySelector<HTMLInputElement>("#tech-pack-share-actor")!.value = "Synthetic reviewer";
  const scope = root.querySelector<HTMLInputElement>("[data-tech-pack-share-scope]")!;
  scope.checked = true;
  scope.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Waits for this style's real Tee reading write, then reads it back. Call it in the same task
 * as recordAll, before the debounced write starts. A write that is never made leaves the test
 * to its own time limit. */
const stored = async (workflow: Workflow): Promise<void> => {
  const styleId = workflow.snapshot.activeStyle.id;
  const real = workflow.saveMeasurementCapture.bind(workflow);
  const write = vi.spyOn(workflow, "saveMeasurementCapture");
  onTestFinished(() => write.mockRestore());
  try {
    await new Promise<unknown>((resolve) => {
      write.mockImplementation((...args) => {
        const saved = real(...args);
        // Identity only: an incomplete write must reach the assertions, not be waited past.
        if (args[0].styleId === styleId && args[0].recipeId === "tee") resolve(saved);
        return saved;
      });
    });
  } finally {
    write.mockRestore();
  }
  const record = await workflow.loadMeasurementCapture("tee");
  expect(record?.session.fields.every((field) => field.readings.length === 1)).toBe(true);
  expect(record?.session.fields.find((field) => field.fieldId === fieldId("chest"))?.readings[0]?.rawValue).toBe("111");
};
/** Watches for this style's next stored capture write of one garment, beneath the workflow, so a write
 * a test rejects above it is never seen. Call it before that write can start. The returned wait ends
 * with that write or rejects as it did; a write that is never made leaves the test to its time limit. */
const nextCaptureWrite = (workflow: Workflow, recipeId: string, styleId = workflow.snapshot.activeStyle.id) => {
  const real = workflow.repository.saveMeasurementCapture.bind(workflow.repository);
  const write = vi.spyOn(workflow.repository, "saveMeasurementCapture");
  onTestFinished(() => write.mockRestore());
  const made = new Promise<unknown>((resolve) => {
    write.mockImplementation((record, expectedRevision) => {
      const saved = real(record, expectedRevision);
      // Identity only: an incomplete write must reach the assertions, not be waited past.
      if (record.styleId === styleId && record.recipeId === recipeId) resolve(saved);
      return saved;
    });
  });
  made.catch(() => undefined); // A write that fails before it is awaited is still reported by the wait.
  return async (): Promise<void> => {
    try {
      await made;
    } finally {
      write.mockRestore();
    }
  };
};
/** One event-loop turn. What the app still has to do after an awaited capture write, before applying
 * the garment change queued behind it, is promise continuations only, so it is done by then. */
const nextTurn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
const chestReadings = (record: Awaited<ReturnType<Workflow["loadMeasurementCapture"]>>) =>
  record?.session.fields.find((field) => field.fieldId === fieldId("chest"))?.readings;
const save = async (root: HTMLElement, workflow: Workflow, chestValue: number): Promise<void> => {
  const saveDesign = vi.spyOn(workflow, "saveActiveDesign");
  clickId(root, "save-pattern");
  await vi.waitFor(() => expect(saveDesign).toHaveBeenCalledOnce(), { timeout: 20_000 });
  await saveDesign.mock.results[0]!.value;
  saveDesign.mockRestore();
  await vi.waitFor(() => {
    expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(chestValue);
    expect(root.querySelector<HTMLElement>("#project-persistence-state")!.dataset.state).toBe("saved");
  }, { timeout: 20_000 });
};

async function withApp(
  name: string,
  prepare: (workflow: Workflow) => Promise<void>,
  run: (root: HTMLDivElement, workflow: Workflow) => Promise<void>,
  options: Parameters<typeof mount>[0] = {},
): Promise<void> {
  const workflow = await projectWorkflowFor(name);
  await prepare(workflow);
  const root = mount({ projectWorkflow: workflow, ...options });
  document.body.append(root);
  const release = (): void => {
    workflow.close();
    root.remove();
    localStorage.clear();
  };
  onTestFinished(release); // A test that times out never reaches the finally below.
  try {
    await run(root, workflow);
  } finally {
    release();
  }
}
const nothing = async (): Promise<void> => {};

describe("an unresolved guided route survives reloading its style", () => {
  it("keeps the guard after Undo, Save and Reload project until the values are applied and saved", async () => {
    await withApp("guided-hold-reload", nothing, async (root, workflow) => {
      await chooseGuided(root);
      recordAll(root);
      await stored(workflow);
      undo();
      await save(root, workflow, 100);
      expect(generate(root).disabled).toBe(true);

      await runProjectAction(root, "reload", "Reloaded");
      expect(guidedActive(root)).toBe(true);
      expect(blocker(root)).toContain(MISMATCH);
      expect(root.querySelector("#journey-use-recorded")).not.toBeNull();
      expect(panelText(root)).toContain("“111”");
      expect(packStatus(root)).toContain(MISMATCH);
      expect(generate(root).disabled).toBe(true);

      clickId(root, "journey-use-recorded");
      await save(root, workflow, 111);
      await vi.waitFor(() => expect(generate(root).disabled).toBe(false), { timeout: 20_000 });
      // Matching values stay released across another reload.
      await runProjectAction(root, "reload", "Reloaded");
      expect(blocker(root)).toBe("");
      expect(generate(root).disabled).toBe(false);
    });
  }, 120_000);

  it("never shows one style's readings on another, restores them on return and ends on the standard editor", async () => {
    await withApp("guided-hold-switch", nothing, async (root, workflow) => {
      const first = workflow.snapshot.activeStyle.id;
      await chooseGuided(root);
      recordAll(root);
      type(rawEntry(root, fieldId("length")), "71");
      await stored(workflow);
      undo();

      const name = (await projectAction(root, "create"), root.querySelector<HTMLInputElement>("#project-style-name")!);
      type(name, "Second style");
      await runProjectAction(root, "create", "Created Second style.");
      const second = workflow.snapshot.activeStyle.id;
      expect(guidedActive(root)).toBe(false);
      expect(panelText(root)).toBe("");
      expect(blocker(root)).toBe("");
      expect(packStatus(root)).not.toContain(MISMATCH);
      expect(generate(root).disabled).toBe(false);
      await chooseGuided(root);
      expect(panelText(root)).not.toContain("“111”");
      expect(rawEntry(root, fieldId("length")).value).toBe("");
      clickId(root, "journey-editor");

      await runProjectAction(root, "switch", "Switched to", first);
      expect(guidedActive(root)).toBe(true);
      expect(panelText(root)).toContain("“111”");
      expect(rawEntry(root, fieldId("length")).value).toBe("71");
      expect(packStatus(root)).toContain(MISMATCH);
      expect(generate(root).disabled).toBe(true);

      clickId(root, "journey-editor");
      expect(generate(root).disabled).toBe(false);
      await runProjectAction(root, "switch", "Switched to", second);
      expect(guidedActive(root)).toBe(false);
      await runProjectAction(root, "switch", "Switched to", first);
      expect(guidedActive(root)).toBe(false);
      expect(generate(root).disabled).toBe(false);
    });
  }, 120_000);

  it("retries a failed reading write when the style it belongs to is opened again", async () => {
    await withApp("guided-hold-failed-write", nothing, async (root, workflow) => {
      const first = workflow.snapshot.activeStyle.id;
      const write = vi.spyOn(workflow, "saveMeasurementCapture").mockRejectedValueOnce(new Error("Synthetic storage failure."));
      await chooseGuided(root);
      type(rawEntry(root, fieldId("chest")), "111");
      add(root, fieldId("chest"));
      await vi.waitFor(() => expect(root.querySelector("#project-persistence-state")!.textContent).toBe("Synthetic storage failure."));
      await projectAction(root, "create");
      type(root.querySelector<HTMLInputElement>("#project-style-name")!, "Second style");
      await runProjectAction(root, "create", "Created Second style.");
      expect(write).toHaveBeenCalledTimes(1);

      const retried = nextCaptureWrite(workflow, "tee", first); // Reopening the style schedules the retry.
      await runProjectAction(root, "switch", "Switched to", first);
      expect(panelText(root)).toContain("“111”");
      await retried();
      const readings = chestReadings(await workflow.loadMeasurementCapture("tee"));
      expect(readings).toHaveLength(1);
      expect(readings?.[0]?.rawValue).toBe("111");
      expect(write).toHaveBeenCalledTimes(2);
    });
  }, 120_000);

  it("keeps the file hold on the garment being guided and lets the reloaded garment use its own review", async () => {
    await withApp("guided-hold-garment", nothing, async (root, workflow) => {
      clickId(root, "garment-skirt");
      await chooseGuided(root);
      expect(generate(root).disabled).toBe(true);
      await runProjectAction(root, "reload", "Reloaded");
      expect(guidedActive(root)).toBe(false);
      expect(workflow.snapshot.activeStyle.design.workspace.garment).toBe("tee");
      await fillReviewForm(root);
      await runProjectAction(root, "begin-tech-pack-review", "Review started for");
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW");
    });
  }, 120_000);
});

describe("review of a revision the guided readings do not match", () => {
  it("refuses Start review while readings differ, then allows it once applied and saved", async () => {
    await withApp("guided-hold-start", seedReadings, async (root, workflow) => {
      await chooseGuided(root);
      await fillReviewForm(root);
      await runProjectAction(root, "begin-tech-pack-review", REVIEW_HELD);
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("DRAFT");

      clickId(root, "journey-use-recorded");
      await save(root, workflow, 111);
      await fillReviewForm(root);
      await runProjectAction(root, "begin-tech-pack-review", "Review started for");
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW");
      expect(guidedActive(root)).toBe(true);
      await runProjectAction(root, "approve-tech-pack-review", "Approval recorded.");
      expect(guidedActive(root)).toBe(true);
    });
  }, 120_000);

  it("refuses Approve while readings differ", async () => {
    await withApp("guided-hold-approve", async (workflow) => {
      await beginReview(workflow);
      await seedReadings(workflow);
    }, async (root, workflow) => {
      await chooseGuided(root);
      await runProjectAction(root, "approve-tech-pack-review", REVIEW_HELD);
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW");

      // The standard editor is an explicit choice that releases the refusal.
      clickId(root, "journey-editor");
      await runProjectAction(root, "approve-tech-pack-review", "Approval recorded.");
    });
  }, 120_000);

  it.each([
    ["Start review", "begin-tech-pack-review", "beginActiveTechPackReview", "DRAFT"],
    ["Approve", "approve-tech-pack-review", "approveActiveTechPackReview", "REVIEW"],
  ] as const)("checks again before writing when the design changes after %s is pressed", async (_name, action, method, state) => {
    await withApp(`guided-hold-late-${state}`, nothing, async (root, workflow) => {
      await chooseGuided(root);
      recordAll(root);
      await stored(workflow);
      await save(root, workflow, 111);
      if (state === "REVIEW") {
        await fillReviewForm(root);
        await runProjectAction(root, "begin-tech-pack-review", "Review started for");
        // Loading the reviewed record clears history, so make a step that Undo can take back.
        type(chest(root), "100");
        commit(chest(root));
        type(chest(root), "111");
        commit(chest(root));
        await save(root, workflow, 111);
      } else await fillReviewForm(root);
      const original = workflow[method].bind(workflow) as (...args: unknown[]) => Promise<never>;
      vi.spyOn(workflow, method).mockImplementationOnce((...args: unknown[]) => {
        undo();
        return original(...args);
      });
      await runProjectAction(root, action, REVIEW_HELD);
      expect(chest(root).value).toBe("100");
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe(state);
    });
  }, 120_000);
});

describe("share freeze rechecks guided readings after generating", () => {
  /** Approved revision whose design and readings agree, with one Undo step that breaks that. */
  const approvedWithUndoStep = async (root: HTMLElement, workflow: Workflow, saveAgain = true): Promise<void> => {
    await chooseGuided(root);
    recordAll(root);
    await stored(workflow);
    await save(root, workflow, 111);
    await fillReviewForm(root);
    await runProjectAction(root, "begin-tech-pack-review", "Review started for");
    await runProjectAction(root, "approve-tech-pack-review", "Approval recorded.");
    type(chest(root), "100");
    commit(chest(root));
    type(chest(root), "111");
    commit(chest(root));
    if (saveAgain) await save(root, workflow, 111);
    expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED");
    await projectAction(root, "freeze-tech-pack-share");
  };
  const unfrozen = (workflow: Workflow): void => {
    expect(workflow.snapshot.exportManifests).toHaveLength(0);
    expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED");
  };

  it("publishes nothing when the design changes while the files are generating", async () => {
    await withApp("guided-hold-share-generating", nothing, async (root, workflow) => {
      await approvedWithUndoStep(root, workflow);
      confirmationsAsked.length = 0;
      const original = productionPackOutput.createProductionPackOutputs;
      const outputs = vi.spyOn(productionPackOutput, "createProductionPackOutputs").mockImplementationOnce((input) => {
        undo();
        return original(input);
      });
      await runProjectAction(root, "freeze-tech-pack-share", `No copy was kept. ${MISMATCH}`);
      expect(outputs).toHaveBeenCalledTimes(1);
      expect(confirmationsAsked).toEqual([]);
      unfrozen(workflow);
    });
  }, 180_000);

  it("stores nothing when the design changes between confirmation and the write", async () => {
    await withApp("guided-hold-share-writing", nothing, async (root, workflow) => {
      await approvedWithUndoStep(root, workflow, false);
      confirmationsAsked.length = 0;
      const pending = stall(workflow, "saveActiveDesign");
      onTestFinished(pending.restore);
      const original = workflow.freezeTechPackShare.bind(workflow);
      const freeze = vi.spyOn(workflow, "freezeTechPackShare");
      clickId(root, "save-pattern");
      const action = root.querySelector<HTMLButtonElement>('[data-project-action="freeze-tech-pack-share"]')!;
      expect(action.disabled).toBe(true);
      expect(root.querySelector("[data-tech-pack-share-stage-text]")?.textContent).toBe("Wait for Save to finish.");
      try {
        await pending.started;
        clickId(root, "save-pattern");
        expect(pending.spy).toHaveBeenCalledTimes(1);
        expect(action.disabled).toBe(true);
        action.click();
        action.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
        expect(root.querySelector("#workspace-confirm[open]")).toBeNull();
        expect(confirmationsAsked).toEqual([]);
        expect(freeze).not.toHaveBeenCalled();
      } finally {
        pending.finish();
        await pending.held();
        expect(pending.spy).toHaveBeenCalledTimes(1);
        pending.restore();
      }
      const write = vi.spyOn(workflow.repository, "saveProjectBundle");
      freeze.mockImplementationOnce((...args) => {
        undo();
        return original(...args);
      });
      await runProjectAction(root, "freeze-tech-pack-share", `No copy was kept. ${MISMATCH}`);
      expect(confirmationsAsked).toHaveLength(1);
      expect(confirmationsAsked[0]).toContain("Keep a copy of");
      expect(freeze).toHaveBeenCalledTimes(1);
      expect(write.mock.calls.some(([bundle]) => bundle.exportManifests?.length)).toBe(false);
      unfrozen(workflow);

      // Matching again freezes, and the stored files stay downloadable while readings differ.
      clickId(root, "journey-use-recorded");
      await save(root, workflow, 111);
      await runProjectAction(root, "freeze-tech-pack-share", "Copy kept: 2 files.");
      const frozen = workflow.snapshot.exportManifests[0]!;
      expect(guidedActive(root)).toBe(true);
      type(chest(root), "100");
      expect(packStatus(root)).toContain(MISMATCH);
      const anchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      const created = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
      const revoked = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
      Object.defineProperty(URL, "createObjectURL", { configurable: true, value: () => "blob:frozen" });
      Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => {} });
      try {
        await runProjectAction(root, "download-frozen", "Downloaded");
        expect(anchor).toHaveBeenCalledTimes(1);
        expect(workflow.snapshot.exportManifests).toEqual([frozen]);
      } finally {
        if (created) Object.defineProperty(URL, "createObjectURL", created); else Reflect.deleteProperty(URL, "createObjectURL");
        if (revoked) Object.defineProperty(URL, "revokeObjectURL", revoked); else Reflect.deleteProperty(URL, "revokeObjectURL");
      }
      // The Export card is the real Save caller that supplies a refusal callback.
      clickId(root, "journey-step-measure");
      clickId(root, "journey-editor");
      clickId(root, "journey-step-fit");
      clickId(root, "journey-next");
      clickId(root, "journey-next");
      const packSave = root.querySelector<HTMLButtonElement>("#tech-pack-card [data-pack-save]")!;
      expect(packSave.closest("[hidden]")).toBeNull();
      const pendingFromHeader = stall(workflow, "saveActiveDesign");
      onTestFinished(pendingFromHeader.restore);
      clickId(root, "save-pattern");
      try {
        await pendingFromHeader.started;
        packSave.click();
        expect(root.querySelector("#tech-pack-save-result")?.textContent).toBe("Wait for Save to finish, then try again.");
        expect(pendingFromHeader.spy).toHaveBeenCalledTimes(1);
      } finally {
        pendingFromHeader.finish();
        await pendingFromHeader.held();
        pendingFromHeader.restore();
      }
      expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(100);
    });
  }, 240_000);
});

describe("Continue from the Garment stage keeps guided readings", () => {
  const continueFromGarment = (root: HTMLElement): void => {
    clickId(root, "journey-step-start");
    clickId(root, "journey-next");
    expect(guidedActive(root)).toBe(false);
  };

  it("keeps recorded and unfinished entries when there is no project storage", async () => {
    localStorage.clear();
    const root = mount();
    document.body.append(root);
    await chooseGuided(root);
    type(rawEntry(root, fieldId("chest")), "111");
    add(root, fieldId("chest"));
    type(rawEntry(root, fieldId("length")), "7");
    continueFromGarment(root);
    await chooseGuided(root);
    expect(panelText(root)).toContain("“111”");
    expect(rawEntry(root, fieldId("length")).value).toBe("7");

    continueFromGarment(root);
    clickId(root, "garment-skirt");
    keepUnsaved(root);
    await chooseGuided(root);
    expect(panelText(root)).not.toContain("“111”");
    root.remove();
  }, 25_000);

  it("writes a pending entry at once with project storage", async () => {
    await withApp("guided-hold-continue", nothing, async (root, workflow) => {
      const write = vi.spyOn(workflow, "saveMeasurementCapture");
      await chooseGuided(root);
      type(rawEntry(root, fieldId("length")), "7");
      expect(write).not.toHaveBeenCalled();
      continueFromGarment(root);
      await Promise.resolve();
      expect(write).toHaveBeenCalledTimes(1);
      await chooseGuided(root);
      expect(rawEntry(root, fieldId("length")).value).toBe("7");
    });
  }, 60_000);

  it("keeps an entry whose write fails and retries it when guided capture reopens", async () => {
    await withApp("guided-hold-continue-failed", nothing, async (root, workflow) => {
      const write = vi.spyOn(workflow, "saveMeasurementCapture").mockRejectedValueOnce(new Error("Synthetic storage failure."));
      await chooseGuided(root);
      type(rawEntry(root, fieldId("length")), "7");
      continueFromGarment(root);
      await vi.waitFor(() => expect(root.querySelector("#project-persistence-state")!.textContent).toBe("Synthetic storage failure."));
      const retried = nextCaptureWrite(workflow, "tee"); // Reopening guided capture schedules the retry.
      await chooseGuided(root);
      expect(rawEntry(root, fieldId("length")).value).toBe("7");
      await retried();
      expect((await workflow.loadMeasurementCapture("tee"))?.drafts[0]?.rawValue).toBe("7");
      expect(write).toHaveBeenCalledTimes(2);
    });
  }, 60_000);
});

/** Choose, then keep the work if the switch asks about unsaved edits. */
const keepUnsaved = (root: HTMLElement): void => {
  root.querySelector<HTMLButtonElement>("#switch-confirm:not([hidden]) #switch-confirm-save")?.click();
};
const pick = (root: HTMLElement, id: string): void => {
  clickId(root, `garment-${id}`);
  keepUnsaved(root);
};
const starter = (root: HTMLElement, id: string): void => {
  root.querySelector<HTMLButtonElement>(`[data-starter-entry-id="${id}"]`)!.click();
  // While actions are held the card click is refused, so no preview or Apply appears.
  root.querySelector<HTMLButtonElement>("#template-apply")?.click();
  keepUnsaved(root);
};
const HELD_TEE = "The saved style is still Tee, whose guided readings are unresolved.";

async function mountUnstored(options: Parameters<typeof mount>[0] = {}): Promise<HTMLDivElement> {
  localStorage.clear();
  const root = mount(options);
  document.body.append(root);
  return root;
}
/** A recorded chest of 111 and an unfinished length entry on the Tee. */
async function enterTee(root: HTMLElement): Promise<void> {
  await chooseGuided(root);
  type(rawEntry(root, fieldId("chest")), "111");
  add(root, fieldId("chest"));
  type(rawEntry(root, fieldId("length")), "7");
}
const expectTeeEntries = (root: HTMLElement): void => {
  expect(guidedActive(root)).toBe(true);
  expect(panelText(root)).toContain("“111”");
  expect(rawEntry(root, fieldId("length")).value).toBe("7");
};
/** Saved design holds chest 100 while the readings say 111. */
async function mismatchedTee(root: HTMLElement, workflow: Workflow): Promise<void> {
  await chooseGuided(root);
  recordAll(root);
  await stored(workflow);
  undo();
  await save(root, workflow, 100);
  expect(blocker(root)).toContain(MISMATCH);
}
const skirtField = (): string => getCaptureFieldDefinitions("skirt")[0]!.id;

describe("choosing a garment keeps each garment's guided route", () => {
  it("changes nothing when the current garment is chosen again", async () => {
    const root = await mountUnstored();
    await enterTee(root);
    const before = panelText(root);
    pick(root, "tee");
    expectTeeEntries(root);
    expect(panelText(root)).toBe(before);
  }, 15_000);

  it("shows none of one garment's readings on another and brings each back", async () => {
    const root = await mountUnstored();
    await enterTee(root);
    pick(root, "skirt");
    expect(guidedActive(root)).toBe(false);
    expect(panelText(root)).toBe("");
    expect(blocker(root)).toBe("");
    await chooseGuided(root);
    expect(panelText(root)).not.toContain("“111”");

    pick(root, "tee");
    expectTeeEntries(root);
    expect(blocker(root)).not.toBe("");
    pick(root, "skirt");
    expect(guidedActive(root)).toBe(true);
    expect(panelText(root)).not.toContain("“111”");
  }, 20_000);

  it("brings the route back when Undo returns to its garment", async () => {
    const root = await mountUnstored();
    await enterTee(root);
    pick(root, "skirt");
    undo();
    expectTeeEntries(root);
  }, 25_000);

  it("brings the route back when a recovered draft returns to its garment", async () => {
    const earlier = await mountUnstored();
    pick(earlier, "skirt");
    unmountApp();
    earlier.remove();
    const root = mount();
    document.body.append(root);
    pick(root, "skirt");
    await chooseGuided(root);
    type(rawEntry(root, skirtField()), "7");
    pick(root, "tee");
    expect(panelText(root)).toBe("");
    clickId(root, "recovery-accept");
    expect(guidedActive(root)).toBe(true);
    clickId(root, "journey-step-measure");
    expect(rawEntry(root, skirtField()).value).toBe("7");
  }, 25_000);

  it("keeps another garment's entries when guided capture is opened over a loaded design", async () => {
    const root = await mountUnstored();
    clickId(root, "save-pattern");
    pick(root, "skirt");
    await chooseGuided(root);
    type(rawEntry(root, skirtField()), "7");
    clickId(root, "load-pattern");
    clickId(root, "workspace-confirm-accept");
    expect(guidedActive(root)).toBe(false);
    expect(panelText(root)).toBe("");
    clickId(root, "journey-step-measure");
    await chooseGuided(root);
    expect(panelText(root)).not.toBe("");
    pick(root, "skirt");
    expect(guidedActive(root)).toBe(true);
    expect(rawEntry(root, skirtField()).value).toBe("7");
  }, 25_000);

  it("holds the saved revision's files while another garment is chosen, until it is saved", async () => {
    await withApp("guided-garment-pack", nothing, async (root, workflow) => {
      await mismatchedTee(root, workflow);
      pick(root, "tee");
      expect(packStatus(root)).toContain(MISMATCH);

      pick(root, "skirt");
      await vi.waitFor(() => expect(guidedActive(root)).toBe(false));
      expect(panelText(root)).toBe("");
      expect(packStatus(root)).toContain(HELD_TEE);
      expect(packStatus(root)).not.toContain("Chest");
      expect(generate(root).disabled).toBe(true);
      pick(root, "tee");
      expect(guidedActive(root)).toBe(true);
      expect(blocker(root)).toContain(MISMATCH);

      // A saved Skirt revision is not what the Tee readings describe.
      pick(root, "skirt");
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(generate(root).disabled).toBe(false), { timeout: 20_000 });
      pick(root, "tee");
      expect(guidedActive(root)).toBe(true);
      expect(generate(root).disabled).toBe(true);
    });
  }, 120_000);

  it("does not hold a garment whose route was ended by choosing the standard editor", async () => {
    await withApp("guided-garment-released", nothing, async (root, workflow) => {
      await mismatchedTee(root, workflow);
      clickId(root, "journey-editor");
      pick(root, "skirt");
      await vi.waitFor(() => expect(panelText(root)).toBe(""));
      expect(packStatus(root)).not.toContain("whose guided readings are unresolved");
      expect(generate(root).disabled).toBe(false);
    });
  }, 120_000);

  it("allows review of a set-aside route that is incomplete but contradicts nothing, while files stay held", async () => {
    await withApp("guided-garment-incomplete-review", nothing, async (root, workflow) => {
      await chooseGuided(root);
      await fillReviewForm(root);
      const original = workflow.beginActiveTechPackReview.bind(workflow);
      vi.spyOn(workflow, "beginActiveTechPackReview").mockImplementationOnce((...args) => {
        pick(root, "skirt");
        return original(...args);
      });
      await runProjectAction(root, "begin-tech-pack-review", "Review started for");
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("REVIEW");
    });
  }, 120_000);

  it("does not hold a saved revision that agrees with the set-aside readings", async () => {
    await withApp("guided-garment-agrees", nothing, async (root, workflow) => {
      await chooseGuided(root);
      recordAll(root);
      await stored(workflow);
      await save(root, workflow, 111);
      pick(root, "skirt");
      await vi.waitFor(() => expect(guidedActive(root)).toBe(false));
      expect(generate(root).disabled).toBe(false);
    });
  }, 120_000);

  it("refuses review when the garment changes after Start review is pressed", async () => {
    await withApp("guided-garment-late", seedReadings, async (root, workflow) => {
      await chooseGuided(root);
      await fillReviewForm(root);
      const original = workflow.beginActiveTechPackReview.bind(workflow);
      vi.spyOn(workflow, "beginActiveTechPackReview").mockImplementationOnce((...args) => {
        pick(root, "skirt");
        return original(...args);
      });
      await runProjectAction(root, "begin-tech-pack-review", HELD_TEE);
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("DRAFT");
    });
  }, 120_000);

  it.each([
    ["a differing option the saved design uses", "woven-shirt", null],
    ["only options the saved design excludes", "fitted", "fitted-princess-tee-digital-v1"],
  ] as const)("compares %s for a set-aside route", async (_name, garment, entryId) => {
    await withApp(`guided-garment-option-${garment}`, nothing, async (root, workflow) => {
      if (entryId) starter(root, entryId); else pick(root, garment);
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.design.workspace.garment).toBe(garment),
        { timeout: 20_000 });
      clickId(root, "journey-step-measure");
      await chooseGuided(root);
      const definitions = getCaptureFieldDefinitions(garment);
      const option = definitions.find((definition) => definition.inputKind === "option")!;
      for (const definition of definitions) {
        if (!entryId && definition.id === option.id) continue;
        root.querySelector<HTMLButtonElement>(`[data-action="capture-accept-preset"][data-field-id="${definition.id}"]`)!.click();
      }
      // The starting design excludes some options; saving first keeps every used value in step.
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")!.dataset.state)
        .toBe("saved"), { timeout: 20_000 });
      if (!entryId) {
        type(rawEntry(root, option.id), String(option.defaultValue + option.step));
        add(root, option.id);
      }
      // The saved style must stay as it was, so any unsaved value is discarded, not saved.
      clickId(root, "garment-tee");
      root.querySelector<HTMLButtonElement>("#switch-confirm:not([hidden]) #switch-confirm-discard")?.click();
      await vi.waitFor(() => expect(guidedActive(root)).toBe(false), { timeout: 20_000 });
      expect(packStatus(root).includes("whose guided readings are unresolved")).toBe(!entryId);
      expect(generate(root).disabled).toBe(!entryId);
    });
  }, 180_000);

  it("reads an option the saved design never stored as its default for a set-aside route", async () => {
    await withApp("guided-garment-default-option", nothing, async (root, workflow) => {
      pick(root, "woven-shirt");
      clickId(root, "save-pattern");
      await vi.waitFor(() => expect(workflow.snapshot.activeStyle.design.workspace.garment).toBe("woven-shirt"),
        { timeout: 20_000 });
      const option = getCaptureFieldDefinitions("woven-shirt").find((definition) => definition.inputKind === "option")!;
      expect(workflow.snapshot.activeStyle.design.garmentOptions["woven-shirt"]?.[option.inputKey]).toBeUndefined();
      clickId(root, "journey-step-measure");
      await chooseGuided(root);
      for (const definition of getCaptureFieldDefinitions("woven-shirt")) {
        root.querySelector<HTMLButtonElement>(`[data-action="capture-accept-preset"][data-field-id="${definition.id}"]`)!.click();
      }
      pick(root, "tee");
      await vi.waitFor(() => expect(guidedActive(root)).toBe(false), { timeout: 20_000 });
      expect(packStatus(root)).not.toContain("whose guided readings are unresolved");
      expect(generate(root).disabled).toBe(false);
    });
  }, 140_000);

  it("opens the saved garment in its own editor and resumes another garment's raw entry explicitly", async () => {
    await withApp("guided-garment-reload", nothing, async (root, workflow) => {
      await save(root, workflow, 100);
      pick(root, "skirt");
      clickId(root, "journey-step-measure");
      await chooseGuided(root);
      type(rawEntry(root, skirtField()), "7");
      await runProjectAction(root, "reload", "Reloaded");
      clickId(root, "recovery-discard");
      expect(workflow.snapshot.activeStyle.design.workspace.garment).toBe("tee");
      expect(pressed(root, "tee")).toBe("true");
      clickId(root, "journey-step-measure");
      expect(guidedActive(root)).toBe(false);
      expect(panelText(root)).toBe("");
      expect(root.querySelector("#journey-guided")?.textContent).toBe("Guide my measurements");
      await chooseGuided(root);
      expect(panelText(root)).toContain("Tee guided measurements and targets");
      expect(rawEntry(root, fieldId("chest"))).not.toBeNull();
      expect(rawEntry(root, skirtField())).toBeNull();

      const reload = vi.spyOn(workflow, "reload");
      onTestFinished(() => reload.mockRestore());
      await runProjectAction(root, "reload", "Reloaded");
      await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
      await reload.mock.results[0]!.value;
      await projectAction(root, "reload");
      pick(root, "skirt");
      await vi.waitFor(() => expect(pressed(root, "skirt")).toBe("true"));
      expect(blocker(root)).not.toContain("Chest");
      expect(root.querySelector("#message-announcer")?.textContent ?? "").not.toContain("Chest");
      expect(guidedActive(root)).toBe(false);
      clickId(root, "journey-step-measure");
      expect(root.querySelector("#journey-guided")?.textContent).toBe("Resume guided measurements");
      await chooseGuided(root);
      expect(panelText(root)).toContain("Skirt guided measurements and targets");
      expect(rawEntry(root, skirtField()).value).toBe("7");
      expect(rawEntry(root, fieldId("chest"))).toBeNull();
    });
  }, 120_000);

  it("writes a pending entry before Undo swaps routes", async () => {
    await withApp("guided-garment-pending", nothing, async (root, workflow) => {
      await enterTee(root);
      const flushed = nextCaptureWrite(workflow, "tee"); // Leaving the Tee writes its entries first.
      pick(root, "skirt");
      await flushed();
      await nextTurn();
      await vi.waitFor(() => expect(pressed(root, "skirt")).toBe("true"), { timeout: 20_000 });
      expect(guidedActive(root)).toBe(false);
      await chooseGuided(root);
      const write = vi.spyOn(workflow, "saveMeasurementCapture");
      const written = nextCaptureWrite(workflow, "skirt");
      type(rawEntry(root, skirtField()), "7");
      undo();
      expectTeeEntries(root);
      expect(write).toHaveBeenCalledTimes(0);
      await written();
      expect((await workflow.loadMeasurementCapture("skirt"))?.drafts[0]?.rawValue).toBe("7");
    });
  }, 120_000);
});

describe("a write that finishes after its route was set aside", () => {
  const failure = new Error("Synthetic storage failure.");
  const persistence = (root: HTMLElement): string => root.querySelector("#project-persistence-state")!.textContent!;
  const storedSkirtEntry = async (workflow: Workflow, written: () => Promise<void>): Promise<void> => {
    await written();
    expect((await workflow.loadMeasurementCapture("skirt"))?.drafts[0]?.rawValue).toBe("7");
  };
  /** Tee readings are set aside and an unwritten Skirt entry is open. */
  async function pendingSkirtEntry(root: HTMLElement, workflow: Workflow): Promise<void> {
    await enterTee(root);
    const flushed = nextCaptureWrite(workflow, "tee"); // Leaving the Tee writes its entries first.
    pick(root, "skirt");
    await flushed();
    await vi.waitFor(() => expect(pressed(root, "skirt")).toBe("true"), { timeout: 20_000 });
    expect(guidedActive(root)).toBe(false);
    await chooseGuided(root);
    type(rawEntry(root, skirtField()), "7");
  }

  it.each(["has failed", "is still running"])("keeps and retries the entry when its garment is chosen after the write %s", async (when) => {
    await withApp(`guided-late-failure-${when.length}`, nothing, async (root, workflow) => {
      await pendingSkirtEntry(root, workflow);
      let rejectWrite!: (error: Error) => void;
      const pending = new Promise<never>((_resolve, reject) => { rejectWrite = reject; });
      void pending.catch(() => undefined);
      const write = vi.spyOn(workflow, "saveMeasurementCapture").mockImplementationOnce(() => pending);
      try {
        undo();
        expectTeeEntries(root);
        await waitForMaker(() => expect(write).toHaveBeenCalledTimes(1));
        expect(write.mock.calls[0]![0].recipeId).toBe("skirt");
        expect(write.mock.calls[0]![1]).toContainEqual(expect.objectContaining({ rawValue: "7" }));
        const failed = expect(makerCall(write)).rejects.toThrow(failure.message);
        if (when === "has failed") {
          rejectWrite(failure);
          await failed;
          await waitForMaker(() => expect(persistence(root)).toBe(failure.message));
        }

        const retried = nextCaptureWrite(workflow, "skirt");
        pick(root, "skirt");
        if (when === "is still running") {
          expect(pressed(root, "tee")).toBe("true");
          expectTeeEntries(root);
          expect(write).toHaveBeenCalledTimes(1);
          rejectWrite(failure);
          await failed;
        }
        await waitForMaker(() => {
          expect(pressed(root, "skirt")).toBe("true");
          expect(rawEntry(root, skirtField())?.value).toBe("7");
        });
        await storedSkirtEntry(workflow, retried);
        expect(write.mock.calls.map(([session]) => session.recipeId)).toEqual(["skirt", "skirt"]);

        clickId(root, "journey-step-start");
        clickId(root, "journey-step-measure");
        expect(rawEntry(root, skirtField()).value).toBe("7");
        clickId(root, "journey-editor");
        await waitForMaker(() => expect(root.querySelector("#journey-guided")?.textContent)
          .toBe("Resume guided measurements"));
        await chooseGuided(root);
        expect(rawEntry(root, skirtField()).value).toBe("7");
      } finally {
        rejectWrite(failure);
      }
    });
  }, 120_000);

  it("stops retrying once a retry that was set aside again succeeds", async () => {
    await withApp("guided-late-success", nothing, async (root, workflow) => {
      // A third held route, which neither result belongs to.
      pick(root, "tank");
      await chooseGuided(root);
      pick(root, "tee");
      await vi.waitFor(() => expect(guidedActive(root)).toBe(false));
      await pendingSkirtEntry(root, workflow);
      // A rejection that is not an Error still holds the entry, under the general message.
      const write = vi.spyOn(workflow, "saveMeasurementCapture").mockRejectedValueOnce("quota");
      undo();
      await vi.waitFor(() => expect(persistence(root)).toBe("Guided measurements could not be saved."));
      const retried = nextCaptureWrite(workflow, "skirt");
      pick(root, "skirt");
      // Undo again before the retry's delay ends: it is written as the route is set aside.
      undo();
      expectTeeEntries(root);
      await storedSkirtEntry(workflow, retried);
      await vi.waitFor(() => expect(persistence(root)).not.toBe("Saving guided measurements…"));

      pick(root, "skirt");
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(rawEntry(root, skirtField()).value).toBe("7");
      expect(write).toHaveBeenCalledTimes(2);
    });
  }, 120_000);

  it("refuses an entry typed while a custom style is being created, without a failure", async () => {
    await withApp("guided-late-custom", nothing, async (root, workflow) => {
      await chooseGuided(root);
      recordAll(root);
      await stored(workflow);
      const create = workflow.createCustomSizeStyle.bind(workflow);
      let typed: string | null = null;
      vi.spyOn(workflow, "createCustomSizeStyle").mockImplementationOnce(async (...args) => {
        const loaded = await create(...args);
        const entry = rawEntry(root, fieldId("length"));
        type(entry, "7");
        typed = entry.value;
        return loaded;
      });
      const write = vi.spyOn(workflow, "saveMeasurementCapture");
      clickId(root, "journey-next");
      await vi.waitFor(() => expect(guidedActive(root)).toBe(false), { timeout: 30_000 });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(typed).toBe("");
      expect(write).not.toHaveBeenCalled();
      const state = root.querySelector<HTMLElement>("#project-persistence-state")!;
      expect(state.dataset.state).toBe("saved");
      expect(state.textContent).toBe("Custom one-size style saved · selected-size pattern outputs are available");
    });
  }, 180_000);
});

describe("the hold on a set-aside saved garment says where to resolve it", () => {
  it("names both garments after leaving guided capture on the other one", async () => {
    await withApp("guided-garment-message", nothing, async (root, workflow) => {
      await mismatchedTee(root, workflow);
      pick(root, "skirt");
      await vi.waitFor(() => expect(guidedActive(root)).toBe(false));
      await chooseGuided(root);
      clickId(root, "journey-editor");
      expect(guidedActive(root)).toBe(false);
      expect(packStatus(root)).toBe("The saved style is still Tee, whose guided readings are unresolved. " +
        "Select Tee again, then complete or use its recorded values and save, or choose “Back to standard editor” there. " +
        "Saving Skirt now replaces the saved Tee revision.");
      expect(generate(root).disabled).toBe(true);
    });
  }, 120_000);
});

describe("starting designs and Tee construction keep the guided hold", () => {
  it("holds when a starting design changes recorded values, without discarding them", async () => {
    const root = await mountUnstored();
    await chooseGuided(root);
    recordAll(root);
    type(rawEntry(root, fieldId("length")), "7");
    starter(root, "tee-relaxed-digital-v1");
    expectTeeEntries(root);
    expect(blocker(root)).toContain(MISMATCH);
    clickId(root, "journey-use-recorded");
    expect(chest(root).value).toBe("111");
    expect(blocker(root)).not.toContain(MISMATCH);

    const construction = root.querySelector<HTMLSelectElement>("#tee-construction")!;
    construction.value = "raglan";
    construction.dispatchEvent(new Event("change", { bubbles: true }));
    expectTeeEntries(root);
  }, 30_000);

  it("sets the route aside for a starting design of another garment", async () => {
    const root = await mountUnstored();
    await enterTee(root);
    starter(root, "fitted-tee-digital-v1");
    expect(guidedActive(root)).toBe(false);
    expect(panelText(root)).toBe("");
    pick(root, "tee");
    expectTeeEntries(root);
  }, 20_000);
});

describe("a completed guided route resolves only the new style", () => {
  it("still guards the original style on return", async () => {
    await withApp("guided-custom-original", nothing, async (root, workflow) => {
      const original = workflow.snapshot.activeStyle.id;
      await chooseGuided(root);
      recordAll(root);
      await stored(workflow);
      clickId(root, "journey-next");
      await vi.waitFor(() => expect(workflow.snapshot.styles).toHaveLength(2), { timeout: 30_000 });
      await vi.waitFor(() => expect(guidedActive(root)).toBe(false), { timeout: 30_000 });

      await runProjectAction(root, "switch", "Switched to", original);
      expect(guidedActive(root)).toBe(true);
      clickId(root, "journey-step-measure");
      expect(panelText(root)).toContain("“111”");
      expect(blocker(root)).toContain(MISMATCH);
      expect(packStatus(root)).toContain(MISMATCH);
      expect(generate(root).disabled).toBe(true);
    });
  }, 180_000);
});

describe("continuing the tutorial from the Garment stage", () => {
  it("keeps the guided hold because the control does not choose the editor", async () => {
    const root = await mountUnstored({ uiqCanvasTourEnabled: false });
    root.querySelector<HTMLElement>("#welcome-start")?.click();
    await chooseGuided(root);
    clickId(root, "journey-step-start");
    const next = root.querySelector<HTMLButtonElement>("#journey-next")!;
    expect(next.textContent).toBe("Continue to Measure");
    next.click();
    expect(guidedActive(root)).toBe(true);
    expect(blocker(root)).not.toBe("");
  }, 15_000);
});

const REFUSED = "Nothing was changed.";
const notice = (root: HTMLElement): string => root.querySelector("#persist-status")!.textContent!;
const persisted = (root: HTMLElement): HTMLElement => root.querySelector<HTMLElement>("#project-persistence-state")!;
const redo = (): void => {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "y", ctrlKey: true, bubbles: true }));
};
const pressed = (root: HTMLElement, id: string): string =>
  root.querySelector(`#garment-${id}`)!.getAttribute("aria-pressed")!;

/** Holds the next call of a workflow method until the test lets it finish or fail. */
function stall(workflow: Workflow, method: "loadMeasurementCapture" | "createCustomSizeStyle"
  | "saveMeasurementCapture" | "recordFieldHistory" | "switchStyle" | "saveActiveDesign") {
  let finish!: (failure?: Error) => void;
  const gate = new Promise<Error | undefined>((resolve) => { finish = resolve; });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const real = (workflow[method] as (...args: unknown[]) => Promise<unknown>).bind(workflow);
  const hold = async (...args: unknown[]): Promise<unknown> => {
    entered();
    const failure = await gate;
    if (failure) throw failure;
    return real(...args);
  };
  let held: Promise<unknown> | undefined; // The very promise the held call's caller received.
  const spy = vi.spyOn(workflow, method as "switchStyle")
    .mockImplementationOnce(((...args: unknown[]) => (held = hold(...args))) as never);
  return { started, finish, spy, held: () => held, restore: (): void => { spy.mockRestore(); } };
}

/** Releases a held guided-capture read and waits for that read itself, not for a time limit.
 * The app awaited it first, so on resumption it has opened the route or reported why not.
 * Call after load.started. */
const finishGuidedLoad = async (root: HTMLElement, load: ReturnType<typeof stall>): Promise<void> => {
  onTestFinished(load.restore);
  try {
    load.finish();
    await load.held();
  } finally {
    load.restore();
  }
  expect(guidedActive(root)).toBe(true);
};

/** The wait is over once a choice is no longer refused. */
const released = async (root: HTMLElement): Promise<void> => {
  await vi.waitFor(() => {
    root.querySelector("#persist-status")!.textContent = "";
    clickId(root, "journey-step-start");
    expect(notice(root)).not.toContain(REFUSED);
  });
};

async function openManager(root: HTMLElement): Promise<void> {
  root.querySelector<HTMLElement>(".project-manager-details summary")!.click();
  await vi.waitFor(() => expect(root.querySelector('[data-project-action="create"]')).not.toBeNull(), { timeout: 20_000 });
}

describe("actions are refused while a capture operation is pending", () => {
  it("keeps a held route when Undo is pressed while another garment's readings load", async () => {
    await withApp("guided-pending-undo", nothing, async (root, workflow) => {
      await enterTee(root);
      const written = nextCaptureWrite(workflow, "tee"); // Leaving the Tee writes its entries first.
      pick(root, "skirt");
      await written();
      await nextTurn();
      await vi.waitFor(() => expect(pressed(root, "skirt")).toBe("true"), { timeout: 20_000 });
      expect(guidedActive(root)).toBe(false);
      await chooseGuided(root);
      pick(root, "tee");
      await vi.waitFor(() => expect(guidedActive(root)).toBe(true));
      const first = await workflow.loadMeasurementCapture("tee");
      expect(first?.drafts[0]?.rawValue).toBe("7");
      expect(chestReadings(first)?.[0]?.rawValue).toBe("111");
      vi.spyOn(workflow, "saveMeasurementCapture").mockRejectedValueOnce(new Error("Synthetic failure."));
      type(rawEntry(root, fieldId("length")), "8");
      undo();
      await vi.waitFor(() => expect(persisted(root).textContent).toBe("Synthetic failure."));
      clickId(root, "journey-editor");
      const load = stall(workflow, "loadMeasurementCapture");
      clickId(root, "journey-guided");
      await load.started;
      undo();
      expect(pressed(root, "skirt")).toBe("true");
      expect(notice(root)).toContain(REFUSED);
      await finishGuidedLoad(root, load);
      expect(rawEntry(root, skirtField())).not.toBeNull();

      const retried = nextCaptureWrite(workflow, "tee"); // Choosing the Tee again schedules the retry.
      pick(root, "tee");
      await vi.waitFor(() => expect(rawEntry(root, fieldId("length"))?.value).toBe("8"));
      await retried();
      const record = await workflow.loadMeasurementCapture("tee");
      expect(record?.drafts.find((draft) => draft.fieldId === fieldId("length"))?.rawValue).toBe("8");
      expect(chestReadings(record)?.[0]?.rawValue).toBe("111");
    });
  }, 180_000);

  it("refuses pointer, keyboard, menu, tutorial and project actions, then accepts them again", async () => {
    let menuExport!: (kind: string) => void;
    window.electronAPI = {
      saveFile: async () => ({ saved: true }),
      onExportRequested: (callback: (kind: string) => void) => { menuExport = callback; },
    } as unknown as NonNullable<Window["electronAPI"]>;
    onTestFinished(() => { delete window.electronAPI; }); // A test that times out never reaches the finally below.
    try {
      await withApp("guided-pending-actions", nothing, async (root, workflow) => {
        await openManager(root);
        pick(root, "skirt");
        await vi.waitFor(() => expect(pressed(root, "skirt")).toBe("true"));
        const load = stall(workflow, "loadMeasurementCapture");
        clickId(root, "journey-guided");
        await load.started;
        const stage = (): string => root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage!;
        const before = stage();
        const refused = (action: () => void): void => {
          root.querySelector("#persist-status")!.textContent = "";
          action();
          expect(notice(root)).toContain(REFUSED);
          expect(pressed(root, "skirt")).toBe("true");
          expect(stage()).toBe(before);
          expect(guidedActive(root)).toBe(false);
        };
        refused(() => pick(root, "tee"));
        refused(() => starter(root, "tee-relaxed-digital-v1"));
        refused(undo);
        refused(redo);
        refused(() => menuExport("svg"));
        refused(() => clickId(root, "journey-guided"));
        refused(() => clickId(root, "welcome-start"));
        refused(() => clickId(root, "load-pattern"));
        refused(() => root.querySelector<HTMLButtonElement>('[data-project-action="create"]')!.click());

        const width = root.querySelector<HTMLInputElement>("#fabric-width")!;
        const widthBefore = width.value;
        refused(() => type(width, "99"));
        expect(width.value).toBe(widthBefore);
        refused(() => width.dispatchEvent(new Event("change", { bubbles: true })));
        refused(() => root.querySelector("#canvas-host")!.dispatchEvent(new Event("drop", { bubbles: true })));
        // A control drawn after the wait began is refused too.
        const late = document.createElement("input");
        root.querySelector("#journey-host")!.append(late);
        refused(() => type(late, "1"));

        for (const kind of ["beforeinput", "pointerdown", "mousedown"]) {
          const event = new Event(kind, { bubbles: true, cancelable: true });
          width.dispatchEvent(event);
          expect(event.defaultPrevented).toBe(true);
        }
        // Other shortcuts are left alone.
        const other = new KeyboardEvent("keydown", { key: "p", ctrlKey: true, bubbles: true, cancelable: true });
        window.dispatchEvent(other);
        expect(other.defaultPrevented).toBe(false);

        await finishGuidedLoad(root, load);
        expect(rawEntry(root, skirtField())).not.toBeNull();
        pick(root, "tee");
        await vi.waitFor(() => expect(pressed(root, "tee")).toBe("true"));
      }, { uiqCanvasTourEnabled: false });
    } finally {
      delete window.electronAPI;
    }
  }, 180_000);

  it("says why typing was refused when only a cancelled beforeinput is fired", async () => {
    await withApp("guided-pending-beforeinput", nothing, async (root, workflow) => {
      const load = stall(workflow, "loadMeasurementCapture");
      clickId(root, "journey-guided");
      await load.started;
      const width = root.querySelector<HTMLInputElement>("#fabric-width")!;
      const dispatch = (event: Event): void => {
        root.querySelector("#persist-status")!.textContent = "";
        width.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
      };
      // A browser fires no input event after a cancelled beforeinput.
      dispatch(new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertText", data: "9" }));
      expect(notice(root)).toContain(REFUSED);
      for (const kind of ["pointerdown", "mousedown"]) {
        dispatch(new Event(kind, { bubbles: true, cancelable: true }));
        expect(notice(root)).toBe("");
      }
      await finishGuidedLoad(root, load);
      expect(rawEntry(root, fieldId("length"))).not.toBeNull();
    });
  }, 120_000);

  it("refuses keys that act on the colour wheel and pattern pieces, leaving Tab and Escape alone", async () => {
    await withApp("guided-pending-keys", nothing, async (root, workflow) => {
      root.querySelector<HTMLElement>("#welcome-skip")?.click();
      const hex = (): string => root.querySelector<HTMLInputElement>("#appearance-hex")!.value;
      const wheel = root.querySelector<HTMLElement>("#appearance-wheel")!;
      const piece = (): SVGGElement =>
        root.querySelector<SVGGElement>('#analysis-host svg g.pattern-block-control[data-pattern-piece-index="2"]')!;
      const navigation = (): HTMLElement => root.querySelector<HTMLElement>("#pattern-measurement-navigation")!;
      const press = (target: Element, key: string, shiftKey = false): boolean => {
        root.querySelector("#persist-status")!.textContent = "";
        const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const menu = root.querySelector<HTMLDetailsElement>("#advanced-views")!;
      const before = hex();
      const load = stall(workflow, "loadMeasurementCapture");
      clickId(root, "journey-guided");
      await load.started;

      for (const key of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"]) {
        expect(press(wheel, key)).toBe(true);
        expect(notice(root)).toContain(REFUSED);
        expect(hex()).toBe(before);
      }
      for (const key of ["Enter", " "]) {
        expect(press(piece(), key)).toBe(true);
        expect(notice(root)).toContain(REFUSED);
        expect(navigation().hidden).toBe(true);
      }
      for (const target of [wheel, piece()]) {
        for (const [key, shiftKey] of [["Tab", false], ["Tab", true], ["Escape", false]] as const) {
          expect(press(target, key, shiftKey)).toBe(false);
          expect(notice(root)).toBe("");
        }
      }
      menu.open = true;
      press(menu, "Escape");
      expect(menu.open).toBe(false);

      await finishGuidedLoad(root, load);
      expect(rawEntry(root, fieldId("length"))).not.toBeNull();
      expect(press(wheel, "ArrowRight")).toBe(true);
      expect(hex()).not.toBe(before);
      clickId(root, "journey-editor");
      clickId(root, "view-pattern");
      expect(press(piece(), "Enter")).toBe(true);
      expect(navigation().hidden).toBe(false);
    });
  }, 120_000);

  it("ignores a colour wheel drag while a hold is pending, then applies the same move", async () => {
    await withApp("guided-pending-wheel-drag", nothing, async (root, workflow) => {
      const hex = (): string => root.querySelector<HTMLInputElement>("#appearance-hex")!.value;
      const drag = (): void => {
        const wheel = root.querySelector<HTMLElement>("#appearance-wheel")!;
        // jsdom has no layout, so give the wheel a size for the move to land in.
        wheel.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
        wheel.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, buttons: 1, clientX: 100, clientY: 50 }));
      };
      const before = hex();
      const load = stall(workflow, "loadMeasurementCapture");
      clickId(root, "journey-guided");
      await load.started;
      drag();
      expect(hex()).toBe(before);

      await finishGuidedLoad(root, load);
      expect(rawEntry(root, fieldId("length"))).not.toBeNull();
      drag();
      expect(hex()).not.toBe(before);
    });
  }, 120_000);

  it("accepts actions again after loading and custom-style creation fail", async () => {
    await withApp("guided-pending-failures", nothing, async (root, workflow) => {
      const load = stall(workflow, "loadMeasurementCapture");
      clickId(root, "journey-guided");
      await load.started;
      load.finish(new Error("Synthetic load failure."));
      await vi.waitFor(() => expect(persisted(root).textContent).toBe("Synthetic load failure."));
      await chooseGuided(root);
      recordAll(root);
      await stored(workflow);

      const create = stall(workflow, "createCustomSizeStyle");
      clickId(root, "journey-next");
      await create.started;
      pick(root, "skirt");
      expect(pressed(root, "tee")).toBe("true");
      create.finish(new Error("Synthetic creation failure."));
      await vi.waitFor(() => expect(persisted(root).dataset.state).toBe("failed"));
      await released(root);
      pick(root, "skirt");
      await vi.waitFor(() => expect(pressed(root, "skirt")).toBe("true"));
    });
  }, 180_000);

  it.each(["succeeds", "fails"])("holds a garment change that waits for a write which %s", async (outcome) => {
    await withApp(`guided-pending-flush-${outcome}`, nothing, async (root, workflow) => {
      await chooseGuided(root);
      const write = stall(workflow, "saveMeasurementCapture");
      type(rawEntry(root, fieldId("length")), "7");
      pick(root, "skirt");
      await write.started;
      pick(root, "tank");
      undo();
      expect(notice(root)).toContain(REFUSED);
      if (outcome === "fails") {
        onTestFinished(write.restore);
        write.finish(new Error("Synthetic write failure."));
        await expect(write.held()).rejects.toThrow("Synthetic write failure.");
        await vi.waitFor(() => expect(persisted(root).textContent).toBe("Synthetic write failure."));
        expect(persisted(root).dataset.state).toBe("failed");
        expect(pressed(root, "tee")).toBe("true");
        await nextTurn(); // The failure is shown in catch; the action hold is released in finally.
        clickId(root, "journey-editor");
        expect(guidedActive(root)).toBe(false);
      } else {
        onTestFinished(write.restore);
        try {
          write.finish();
          await write.held(); // The held call: it settles only after the real write.
        } finally {
          write.restore();
        }
        await nextTurn();
        expect(pressed(root, "skirt")).toBe("true");
        expect(pressed(root, "tank")).toBe("false");
        pick(root, "tank");
        await vi.waitFor(() => expect(pressed(root, "tank")).toBe("true"));
      }
    });
  }, 120_000);

  it.each(["garment choice", "Load", "project action"])(
    "holds a %s that waits for pending field history", async (action) => {
      await withApp(`guided-pending-history-${action.length}`, nothing, async (root, workflow) => {
        await openManager(root);
        const history = stall(workflow, "recordFieldHistory");
        chest(root).value = "101";
        chest(root).dispatchEvent(new Event("input", { bubbles: true }));
        if (action === "garment choice") pick(root, "skirt");
        else if (action === "Load") clickId(root, "load-pattern");
        else root.querySelector<HTMLButtonElement>('[data-project-action="reload"]')!.click();
        await history.started;
        clickId(root, "journey-guided");
        undo();
        expect(notice(root)).toContain(REFUSED);
        expect(guidedActive(root)).toBe(false);
        history.finish(new Error("Synthetic history failure."));
        await released(root);
        await chooseGuided(root);
      });
    }, 120_000);

  it("refuses actions while another style loads, and releases when the load fails", async () => {
    await withApp("guided-pending-style", nothing, async (root, workflow) => {
      const original = workflow.snapshot.activeStyle.id;
      await openManager(root);
      type(root.querySelector<HTMLInputElement>("#project-style-name")!, "Second style");
      root.querySelector<HTMLButtonElement>('[data-project-action="create"]')!.click();
      await vi.waitFor(() => expect(managerStatus(root)).toContain("Created Second style"), { timeout: 30_000 });

      const change = stall(workflow, "switchStyle");
      (await projectAction(root, "switch", original)).click();
      await change.started;
      pick(root, "skirt");
      clickId(root, "journey-guided");
      undo();
      expect(notice(root)).toContain(REFUSED);
      expect(pressed(root, "tee")).toBe("true");
      change.finish(new Error("Synthetic switch failure."));
      await vi.waitFor(() => expect(managerStatus(root)).toContain("Synthetic switch failure."));
      await chooseGuided(root);
    });
  }, 120_000);

  it("abandons loaded readings when the style changed underneath", async () => {
    await withApp("guided-pending-abandon", nothing, async (root, workflow) => {
      const original = workflow.snapshot.activeStyle.id;
      await workflow.createStyle("Second style", workflow.snapshot.activeStyle.design, "copied-style");
      const second = workflow.snapshot.activeStyle.id;
      await workflow.switchStyle(original);
      const load = stall(workflow, "loadMeasurementCapture");
      clickId(root, "journey-guided");
      await load.started;
      await workflow.switchStyle(second);
      load.finish();
      await new Promise((resolve) => setTimeout(resolve, 1_000));
      await released(root);
      expect(guidedActive(root)).toBe(false);
      expect(panelText(root)).toBe("");
    });
  }, 120_000);

  it.each(["opening", "custom flush", "custom creation", "garment change"])(
    "abandons %s after unmount and leaves nothing held", async (operation) => {
      await withApp(`guided-pending-unmount-${operation.replace(" ", "-")}`, nothing, async (root, workflow) => {
        if (operation !== "opening") {
          await chooseGuided(root);
          recordAll(root);
          await stored(workflow);
        }
        if (operation === "custom flush" || operation === "garment change") type(rawEntry(root, fieldId("length")), "7");
        const wait = stall(workflow, operation === "opening" ? "loadMeasurementCapture"
          : operation === "custom creation" ? "createCustomSizeStyle" : "saveMeasurementCapture");
        const create = operation === "custom flush" ? vi.spyOn(workflow, "createCustomSizeStyle") : null;
        if (operation === "opening") clickId(root, "journey-guided");
        else if (operation === "garment change") pick(root, "skirt");
        else clickId(root, "journey-next");
        await wait.started;
        const markup = (): string => [root.querySelector(".measurement-capture-panel")?.innerHTML ?? "",
          root.querySelector<HTMLElement>("#infini-shell")!.dataset.stage].join("|");
        unmountApp();
        const before = markup();
        // The old mount no longer intercepts anything on its root.
        const event = new Event("beforeinput", { bubbles: true, cancelable: true });
        root.querySelector("#fabric-width")!.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
        wait.finish();
        await new Promise((resolve) => setTimeout(resolve, 1_000));
        expect(markup()).toBe(before);
        if (create) expect(create).not.toHaveBeenCalled();
        expect(pressed(root, "skirt")).toBe("false");
      });
    }, 180_000);
});

it("does not clear a new mount's busy state when an older custom style save fails", async () => {
  await withApp("guided-replaced-during-create", seedReadings, async (root, workflow) => {
    await chooseGuided(root);
    const next = () => root.querySelector<HTMLButtonElement>("#journey-next")!;
    const original = workflow.snapshot.activeStyle.id;
    const start = async (pending: ReturnType<typeof stall>): Promise<void> => {
      if (blocker(root).includes(MISMATCH)) clickId(root, "journey-use-recorded");
      expect(next().disabled, blocker(root)).toBe(false);
      next().click();
      await waitForMaker(() => expect(pending.held()).toBeDefined());
    };
    const stale = stall(workflow, "createCustomSizeStyle");
    onTestFinished(() => { stale.finish(new Error("Obsolete save")); stale.restore(); });
    await start(stale);
    stale.restore();
    const rejected = expect(stale.held()).rejects.toThrow("Obsolete save");

    unmountApp();
    mountApp(root, { projectWorkflow: workflow });
    await chooseGuided(root);
    const fresh = stall(workflow, "createCustomSizeStyle");
    onTestFinished(() => { fresh.finish(new Error("Test ended")); fresh.restore(); });
    await start(fresh);
    const newStatus = persisted(root).textContent;
    const newFocus = document.activeElement;
    stale.finish(new Error("Obsolete save"));
    await rejected;
    // The old catch and its finally jobs run before the next task.
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(next().disabled).toBe(true);
    expect(next().getAttribute("aria-busy")).toBe("true");
    expect(persisted(root).textContent).toBe(newStatus);
    expect(document.activeElement).toBe(newFocus);
    expect(workflow.snapshot.activeStyle.id).toBe(original);
    expect(workflow.snapshot.styles).toHaveLength(1);
    fresh.finish();
    await waitForMaker(() => expect(persisted(root).textContent).toContain("Custom one-size style saved"));
    expect(workflow.snapshot.styles).toHaveLength(2);
    expect(workflow.snapshot.activeStyle.id).not.toBe(original);
  });
}, 120_000);
