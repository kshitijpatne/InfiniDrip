// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { mount, clickId, openProjectWorkflow, IDBFactory, webcrypto, currentFieldObservation, getFieldDefinition, unmountApp } from "./app.test-support";
import { starterEntryById } from "./starter-registry";

describe("C2 workflow recovery", () => {
  it("keeps one Load confirmation across repeated requests and disposes an open panel", () => {
    localStorage.clear(); const root = mount(); document.body.append(root);
    clickId(root, "save-pattern");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "108"; chest.dispatchEvent(new Event("input"));
    const load = root.querySelector<HTMLButtonElement>("#load-pattern")!;
    load.focus(); load.click(); load.click();
    expect(document.activeElement).toBe(root.querySelector("#workspace-confirm-cancel"));
    clickId(root, "workspace-confirm-cancel"); expect(document.activeElement).toBe(load);
    load.click(); expect(root.querySelector<HTMLElement>("#workspace-confirm")!.hidden).toBe(false);
    unmountApp();
    expect(root.querySelector<HTMLElement>("#workspace-confirm")!.hidden).toBe(true);
    expect(root.querySelector("[inert]")).toBeNull();
    expect(chest.value).toBe("108"); root.remove();
    load.click();
    expect(root.querySelector<HTMLElement>("#workspace-confirm")!.hidden).toBe(true);
  });

  it("keeps native history and Load mutually exclusive and closes history on disposal", () => {
    localStorage.clear(); const root = mount(); document.body.append(root);
    clickId(root, "save-pattern");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "108"; chest.dispatchEvent(new Event("input"));
    const history = root.querySelector<HTMLButtonElement>("[data-open-field-history]")!;
    const dialog = root.querySelector<HTMLDialogElement>("#field-history-dialog")!;
    clickId(root, "load-pattern"); history.click();
    expect(dialog.open).toBe(false);
    clickId(root, "workspace-confirm-cancel"); history.click();
    expect(dialog.open).toBe(true);
    clickId(root, "load-pattern");
    expect(root.querySelector<HTMLElement>("#workspace-confirm")!.hidden).toBe(true);
    unmountApp(); expect(dialog.open).toBe(false);
    history.click(); expect(dialog.open).toBe(false); root.remove();
  });

  it("uses native close when disposing an open history dialog", () => {
    localStorage.clear(); const root = mount(); document.body.append(root);
    const dialog = root.querySelector<HTMLDialogElement>("#field-history-dialog")!;
    dialog.close = vi.fn(() => dialog.removeAttribute("open"));
    root.querySelector<HTMLButtonElement>("[data-open-field-history]")!.click();
    expect(dialog.open).toBe(true);
    unmountApp(); expect(dialog.close).toHaveBeenCalledOnce(); expect(dialog.open).toBe(false); root.remove();
  });

  it.each([false, true])("saves and reopens guided measurements with a selected inch reading: %s", async (inches) => {
    localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `c2-capture-${inches}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => new Date().toISOString(),
    });
    const root = mount({ projectWorkflow: workflow }); document.body.append(root);
    try {
      clickId(root, "journey-guided");
      await vi.waitFor(() => expect(root.querySelector('[data-action="capture-accept-preset"]')).not.toBeNull());
      const fields = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')].map((e) => e.dataset.fieldId!);
      if (inches) {
        const fieldId = fields[0]!;
        const addReading = (value: string): void => {
          const raw = root.querySelector<HTMLInputElement>(`[data-action="capture-edit-raw"][data-field-id="${fieldId}"]`)!;
          raw.value = value; raw.dispatchEvent(new Event("input", { bubbles: true }));
          const unit = root.querySelector<HTMLSelectElement>(`[data-action="capture-change-unit"][data-field-id="${fieldId}"]`)!;
          unit.value = "in"; unit.dispatchEvent(new Event("change", { bubbles: true }));
          root.querySelector<HTMLButtonElement>(`[data-action="capture-add-reading"][data-field-id="${fieldId}"]`)!.click();
        };
        addReading("40"); addReading("42");
        root.querySelector<HTMLButtonElement>(`[data-action="capture-select-reading"][data-field-id="${fieldId}"]`)!.click();
      }
      for (const fieldId of inches ? fields.slice(1) : fields) {
        root.querySelector<HTMLButtonElement>(`[data-action="capture-accept-preset"][data-field-id="${fieldId}"]`)!.click();
      }
      clickId(root, "journey-next");
      await vi.waitFor(() => expect(root.querySelector("#project-persistence-state")!.textContent).toContain("Custom one-size style saved"), { timeout: 15000 });
      expect(root.querySelector('#journey-step-fit')!.getAttribute("aria-current")).toBe("step");
      const saved = workflow.snapshot.activeStyle;
      expect(saved.design.measurements.chest).toBe(inches ? 101.6 : 100);
      const capture = await workflow.loadMeasurementCapture("tee");
      expect(capture?.session.fields[0]!.readings).toHaveLength(inches ? 2 : 1);
      if (inches) {
        expect(capture!.session.fields[0]!.readings[0]).toMatchObject({ rawValue: "40", enteredUnit: "in", canonicalValue: 101.6 });
        expect(capture!.session.fields[0]!.selectedReadingId).toBe(capture!.session.fields[0]!.readings[0]!.id);
      }
      const reopened = await workflow.repository.readActiveProject();
      expect(reopened!.activeStyle.design.measurements.chest).toBe(inches ? 101.6 : 100);
      expect(currentFieldObservation(reopened!.fieldObservations.find((r) => r.styleId === saved.id), getFieldDefinition("tee", "chest")!))
        .toMatchObject({ canonicalValue: inches ? 101.6 : 100, unit: "cm", provenance: inches ? "USER_CAPTURED" : "PRESET" });
    } finally { workflow.close(); root.remove(); vi.unstubAllGlobals(); }
  }, 45_000);

  it("contains dirty-load focus, cancels safely and returns focus after loading", () => {
    localStorage.clear();
    const root = mount(); document.body.append(root);
    clickId(root, "save-pattern");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "108"; chest.dispatchEvent(new Event("input"));
    const load = root.querySelector<HTMLButtonElement>("#load-pattern")!;
    const keep = root.querySelector<HTMLButtonElement>("#workspace-confirm-cancel")!;
    const accept = root.querySelector<HTMLButtonElement>("#workspace-confirm-accept")!;
    const panel = root.querySelector<HTMLElement>("#workspace-confirm")!;
    load.focus(); load.click();
    expect(document.activeElement).toBe(keep);
    keep.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(accept);
    accept.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(keep);
    chest.focus(); expect(document.activeElement).toBe(keep);
    expect(root.querySelectorAll("[inert]").length).toBeGreaterThan(0);
    keep.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(panel.hidden).toBe(true); expect(chest.value).toBe("108");
    expect(document.activeElement).toBe(load); expect(root.querySelector("[inert]")).toBeNull();
    load.click(); accept.click();
    expect(root.querySelector<HTMLInputElement>('input[data-field="chest"]')!.value).toBe("100");
    expect(document.activeElement).toBe(load); expect(root.querySelector("[inert]")).toBeNull();
    root.remove();
  });

  it.each(["fitted-tee-digital-v1", "tank-classic-scoop-digital-v1", "tee-classic-digital-v1"])("resets Raglan construction for starter %s without a false modified state", (id) => {
    localStorage.clear(); const root = mount();
    const entry = starterEntryById(id)!;
    expect(entry).toBeDefined();
    clickId(root, "starter-tee-raglan-digital-v1");
    expect(root.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("raglan");
    clickId(root, `starter-${id}`);
    expect(root.querySelector<HTMLSelectElement>("#tee-construction")!.value).toBe("set-in");
    expect(root.querySelector(`#starter-${id}`)!.getAttribute("aria-pressed")).toBe("true");
    expect(root.querySelector("#starter-origin-status")!.textContent).toContain("Started from");
    expect(root.querySelector("#starter-origin-status")!.textContent).not.toContain("then changed for");
    clickId(root, "save-pattern");
    const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!);
    expect(saved.workspace).toMatchObject({ garment: entry.recipeId, teeConstruction: "set-in", starterOrigin: { entryId: id } });
    const style = root.querySelector<HTMLSelectElement>("#style-target");
    if (style && style.options.length > 1) { style.value = [...style.options].find((option) => option.value !== style.value)!.value; style.dispatchEvent(new Event("change", { bubbles: true }));
      expect(root.querySelector("#starter-origin-status")!.textContent).toContain("then changed for"); }
  });
});

