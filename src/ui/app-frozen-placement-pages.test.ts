// @vitest-environment jsdom
// The frozen production package carries the same artwork placement pages as the downloaded Tech Pack:
// the uploaded picture's own bytes embedded once, a page for every size and piece.
import { Blob as NodeBlob } from "node:buffer";
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountApp, unmountApp } from "./app";
import { openProjectWorkflow } from "./project-workflow";
import { reachExportStage } from "./app.test-support";
import { ARTWORK_CATALOG } from "../surface/artwork-library/catalog";

const q = <T extends Element = HTMLElement>(root: ParentNode, selector: string): T => root.querySelector<T>(selector)!;
const record = ARTWORK_CATALOG[0]!;
const pixels = async () => ({ width: 2, height: 2, data: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 255, 0, 128]) });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("fetch", async () => new Response(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })));
});
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("frozen production package placement pages", () => {
  it("freezes an all-sizes Tech Pack whose placement pages hold the uploaded picture", async () => {
    const workflow = await openProjectWorkflow({
      repositoryOptions: { name: `frozen-placement-${Date.now()}`, factory: new IDBFactory(), crypto: webcrypto as unknown as Crypto },
      storage: localStorage,
      idFactory: () => webcrypto.randomUUID(),
      now: () => "2026-09-27T12:00:00.000Z",
    });
    const root = document.createElement("div");
    document.body.append(root);
    try {
      mountApp(root, { projectWorkflow: workflow, readArtworkPixels: pixels });
      root.querySelector<HTMLElement>("#welcome-skip")?.click();
      q(root, "#garment-woven-shirt").click();
      q(root, "#journey-step-fit").click();
      const library = q<HTMLDetailsElement>(root, "details.artwork-library");
      library.open = true;
      library.dispatchEvent(new Event("toggle", { bubbles: true }));
      q(root, `[data-artwork-stage-id="${record.assetId}"]`).click();
      q<HTMLInputElement>(root, "#surface-new-role").value = "front";
      q<HTMLInputElement>(root, "#surface-new-width").value = "5";
      q<HTMLInputElement>(root, "#surface-new-height").value = "5";
      q(root, "#surface-add").click();
      q(root, "#save-pattern").click();
      await vi.waitFor(() => expect(q(root, "#project-persistence-state").dataset.state).toBe("saved"), { timeout: 10_000 });
      reachExportStage(root);
      const manager = q<HTMLDetailsElement>(root, ".project-manager-details");
      manager.open = true;
      const freeze = q<HTMLButtonElement>(root, "[data-project-action='freeze-outputs']");
      await vi.waitFor(() => expect(freeze.disabled).toBe(false), { timeout: 10_000 });
      freeze.click();
      await vi.waitFor(() => expect(q(root, "#project-manager-status").textContent).toContain("Copy kept"), { timeout: 30_000 });
      const manifest = workflow.snapshot.exportManifests[0]!;
      const frozen = await workflow.readFrozenArtifact(manifest.manifestId, "whole-run-tech-pack-pdf");
      const pdf = await frozen.artifact.bytes.text();
      expect(pdf).toMatch(/Artwork placement/);
      expect((pdf.match(/\/Subtype \/Image/g) ?? []).length).toBe(2);
      expect(pdf).toContain("5.0 x 5.0 cm");
    } finally {
      workflow.close();
      root.remove();
    }
  }, 90_000);
});
