// @vitest-environment jsdom
import { Blob as NodeBlob } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import { mount, clickId, openProjectWorkflow, IDBFactory, webcrypto, productionPackOutput } from "./app.test-support";

type Workflow = Awaited<ReturnType<typeof openProjectWorkflow>>;
const HOLD = "or use the starting value.";

async function withProject(
  name: string,
  prepare: (workflow: Workflow) => Promise<void>,
  run: (root: HTMLDivElement, workflow: Workflow, fileUrl: ReturnType<typeof vi.fn>) => Promise<void>,
): Promise<void> {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  vi.stubGlobal("Blob", NodeBlob);
  const created = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  const revoked = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
  const fileUrl = vi.fn(() => "blob:garment-file");
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: fileUrl });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => {} });
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: `${name}-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    idFactory: () => webcrypto.randomUUID(),
    now: () => "2026-10-29T06:00:00.000Z",
  });
  await prepare(workflow);
  const root = mount({ projectWorkflow: workflow });
  document.body.append(root);
  try {
    await run(root, workflow, fileUrl);
  } finally {
    workflow.close();
    root.remove();
    if (created) Object.defineProperty(URL, "createObjectURL", created); else Reflect.deleteProperty(URL, "createObjectURL");
    if (revoked) Object.defineProperty(URL, "revokeObjectURL", revoked); else Reflect.deleteProperty(URL, "revokeObjectURL");
    localStorage.clear();
  }
}

const nothing = async (): Promise<void> => {};
const host = (root: HTMLElement) => root.querySelector<HTMLElement>("#production-pack-host")!;
const generate = (root: HTMLElement) => host(root).querySelector<HTMLButtonElement>('[data-production-pack-action="generate"]')!;
const status = (root: HTMLElement) => host(root).querySelector("[data-production-pack-status]")?.textContent ?? "";
const ready = async (root: HTMLElement): Promise<void> => {
  await vi.waitFor(() => expect(host(root).querySelector(".tech-pack-ready")).not.toBeNull(), { timeout: 20000 });
};
const chooseGuided = async (root: HTMLElement): Promise<void> => {
  clickId(root, "journey-guided");
  await vi.waitFor(() => expect(root.querySelector('[data-action="capture-accept-preset"]')).not.toBeNull());
};
/** Dispatches a panel action the rendered controls no longer offer. */
const forge = (root: HTMLElement, name: "productionPackAction" | "productionPackDownload", value: string): void => {
  const button = document.createElement("button");
  button.dataset[name] = value;
  host(root).append(button);
  button.click();
  button.remove();
};
const expectHeld = (root: HTMLElement): void => {
  expect(status(root)).toContain(HOLD);
  expect(generate(root).disabled).toBe(true);
  expect(host(root).querySelector(".tech-pack-ready")).toBeNull();
  expect(host(root).querySelector("[data-production-pack-download]")).toBeNull();
  expect(host(root).querySelector("#production-pack-reader")).toBeNull();
};
const settle = () => new Promise(resolve => setTimeout(resolve, 50));

describe("production-pack files on an incomplete guided route", () => {
  it("drops an earlier preview, refuses direct dispatch and works again once every value is explicit", async () => {
    await withProject("pack-guided-hold", nothing, async (root, _workflow, fileUrl) => {
      const outputs = vi.spyOn(productionPackOutput, "createProductionPackOutputs");
      generate(root).click();
      await ready(root);
      expect(outputs).toHaveBeenCalledTimes(1);

      await chooseGuided(root);
      expectHeld(root);
      // The same message and correction the journey bar already presents.
      expect(root.querySelector("#journey-host")!.textContent).toContain(status(root));

      forge(root, "productionPackAction", "generate");
      forge(root, "productionPackDownload", "pdf");
      forge(root, "productionPackDownload", "archive");
      forge(root, "productionPackAction", "read");
      await settle();
      expect(outputs).toHaveBeenCalledTimes(1);
      expect(fileUrl).not.toHaveBeenCalled();
      const preset = host(root).querySelector<HTMLSelectElement>("#production-pack-preset")!;
      preset.value = "measurements-qa";
      preset.dispatchEvent(new Event("change", { bubbles: true }));
      expectHeld(root);

      const fields = [...root.querySelectorAll<HTMLButtonElement>('[data-action="capture-accept-preset"]')].map(button => button.dataset.fieldId!);
      for (const [index, fieldId] of fields.entries()) {
        expectHeld(root);
        root.querySelector<HTMLButtonElement>(`[data-action="capture-accept-preset"][data-field-id="${fieldId}"]`)!.click();
        if (index < fields.length - 1) expectHeld(root);
      }
      expect(status(root)).not.toContain(HOLD);
      expect(host(root).querySelector(".tech-pack-ready")).toBeNull();
      expect(generate(root).disabled).toBe(false);
      generate(root).click();
      await ready(root);
      host(root).querySelector<HTMLButtonElement>('[data-production-pack-download="pdf"]')!.click();
      await vi.waitFor(() => expect(fileUrl).toHaveBeenCalledTimes(1));
    });
  }, 60_000);

  it("discards a preview or download still running when guided capture is chosen", async () => {
    await withProject("pack-guided-running", nothing, async (root, workflow, fileUrl) => {
      const original = productionPackOutput.createProductionPackOutputs;
      let release!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      const outputs = vi.spyOn(productionPackOutput, "createProductionPackOutputs")
        .mockImplementationOnce(async input => { await gate; return original(input); });
      generate(root).click();
      await vi.waitFor(() => expect(outputs).toHaveBeenCalledTimes(1));
      await chooseGuided(root);
      expectHeld(root);
      release();
      await outputs.mock.results[0]!.value;
      await settle();
      expectHeld(root);

      // Choosing another garment does not resolve the saved Tee revision, and returning restores its route.
      clickId(root, "garment-skirt");
      expect(status(root)).toContain("The saved style is still Tee, whose guided readings are unresolved.");
      expect(generate(root).disabled).toBe(true);
      clickId(root, "garment-tee");
      expectHeld(root);
      // Back on the familiar editor route the panel behaves as before.
      clickId(root, "journey-editor");
      await vi.waitFor(() => expect(generate(root).disabled).toBe(false));
      generate(root).click();
      await ready(root);

      const load = workflow.repository.loadProject.bind(workflow.repository);
      let resume!: () => void;
      const held = new Promise<void>(resolve => { resume = resolve; });
      const read = vi.spyOn(workflow.repository, "loadProject")
        .mockImplementationOnce(async projectId => { await held; return load(projectId); });
      host(root).querySelector<HTMLButtonElement>('[data-production-pack-download="archive"]')!.click();
      await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
      await chooseGuided(root);
      resume();
      await settle();
      expectHeld(root);
      expect(fileUrl).not.toHaveBeenCalled();
    });
  }, 60_000);

  it("does not freeze production-pack share files while guided values are missing", async () => {
    await withProject("pack-guided-share", async workflow => {
      const revisionId = workflow.snapshot.activeStyle.revisionHeadId!;
      await workflow.beginActiveTechPackReview("Synthetic reviewer", [workflow.snapshot.activeStyle.techPack.cover.styleName.fieldId], revisionId);
      await workflow.approveActiveTechPackReview("Synthetic approver", revisionId);
    }, async (root, workflow) => {
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      const outputs = vi.spyOn(productionPackOutput, "createProductionPackOutputs");
      await chooseGuided(root);
      const details = root.querySelector<HTMLDetailsElement>(".project-manager-details")!;
      if (!details.open) details.querySelector("summary")!.click();
      await vi.waitFor(() => expect(root.querySelector('[data-project-action="freeze-tech-pack-share"]')).not.toBeNull());
      root.querySelector<HTMLButtonElement>('[data-project-action="freeze-tech-pack-share"]')!.click();
      await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain(HOLD), { timeout: 20000 });
      expect(outputs).not.toHaveBeenCalled();
      expect(confirm).not.toHaveBeenCalled();
      expect(workflow.snapshot.activeStyle.techPack.approval.state).toBe("APPROVED");
      expect(workflow.snapshot.exportManifests).toHaveLength(0);
    });
  }, 60_000);
});
