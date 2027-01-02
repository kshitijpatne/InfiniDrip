// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { mount, clickId, openProjectWorkflow, IDBFactory, webcrypto } from "./app.test-support";

it("keeps garment recovery usable while invalid width cannot be saved or copied as the current design", async () => {
  localStorage.clear(); vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: "c2-width-recovery", factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage, idFactory: () => webcrypto.randomUUID(), now: () => new Date().toISOString(),
  });
  const root = mount({ projectWorkflow: workflow }); document.body.append(root);
  try {
    clickId(root, "journey-step-measure");
    const chest = root.querySelector<HTMLInputElement>('input[data-field="chest"]')!;
    chest.value = "104"; chest.dispatchEvent(new Event("input")); chest.dispatchEvent(new Event("change"));
    await vi.waitFor(async () => expect((await workflow.repository.readActiveProject())!.activeRecovery?.payload.measurements.chest).toBe(104));
    clickId(root, "journey-step-fit"); clickId(root, "journey-next"); clickId(root, "journey-next"); clickId(root, "view-fabric");
    const width = root.querySelector<HTMLInputElement>("#fabric-width")!;
    const recovery = vi.spyOn(workflow, "saveRecovery");
    width.value = "0"; width.dispatchEvent(new Event("input"));
    // S1347: the Tee's Export step keeps the header quiet, so the write itself is awaited.
    await recovery.mock.results[recovery.mock.results.length - 1]!.value;
    expect(root.querySelector("#project-persistence-state")!.textContent).toBe("Unsaved changes");
    const recovered = (await workflow.repository.readActiveProject())!;
    expect(recovered.activeRecovery!.payload).toMatchObject({ measurements: { chest: 104 }, workspace: { fabricWidth: 150 } });
    expect(width.value).toBe("0");
    expect(root.querySelector("#error-fabric-width")!.textContent).toContain("enter a number above 0 cm");
    clickId(root, "save-pattern");
    await vi.waitFor(() => expect(root.querySelector("#persist-status")!.textContent).toContain("Save failed: Fabric width"));
    expect(workflow.snapshot.activeStyle.design.measurements.chest).toBe(100);
    const count = workflow.snapshot.styles.length;
    root.querySelector<HTMLButtonElement>('[data-project-action="duplicate"]')!.click();
    await vi.waitFor(() => expect(root.querySelector("#project-manager-status")!.textContent).toContain("Correct invalid design values"));
    expect(workflow.snapshot.styles).toHaveLength(count);
    width.value = "160"; width.dispatchEvent(new Event("input"));
    clickId(root, "save-pattern");
    await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")!.dataset.state).toBe("saved"));
    expect(workflow.snapshot.activeStyle.design).toMatchObject({ measurements: { chest: 104 }, workspace: { fabricWidth: 160 } });
  } finally { workflow.close(); root.remove(); vi.unstubAllGlobals(); }
}, 35_000);
