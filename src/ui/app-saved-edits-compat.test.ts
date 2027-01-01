// @vitest-environment jsdom
// A design saved by the deployed app keeps working: the fixture below is a saved Tee whose document holds two
// permitted pattern edits with stored Undo and Redo history, written in the semantic-edit schema v2 the deployed
// UI authored (the fingerprint and anchor signatures are frozen literals, not recomputed). The shared drafting
// surface must restore every operation and its history, draw the same seam and curve geometry the engine
// evaluates, and keep the files for every size derived from that geometry.
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GARMENTS, STANDARD_M } from "../drafting";
import { evaluateSemanticEditDocument, redoSemanticEdit, requireSemanticEditSize, semanticEditSourceFingerprint, undoSemanticEdit, type SemanticEditDocument } from "../edit/semantic-edit";
import { pieceToPath } from "../render/shape";
import { mountApp, unmountApp } from "./app";
import { openPatternEdit } from "./pattern-edit.test-support";

const FINGERPRINT = "semantic-edit:v2:sha256:25f9a0f6a9b4657eb69b5a75bbb8baa4ae870ca4ae5f7e74485f54d4f42763e0";
/** The measurements the Tee's edits were reviewed against, as the deployed app records them. */
const SOURCE_INPUTS = { measurements: { chest: 100, shoulderWidth: 45, bicep: 38, length: 70, armholeDepth: 24, sleeveLength: 22, ease: 10 }, options: {} };
const NECKLINE = "anchor:v1/tee/front/edge/neckline/control/1";
const ARMHOLE = "anchor:v1/tee/front/edge/armhole/control/2";
const signature = (control: 1 | 2, edge: string): string =>
  `{"control":${control},"edge":{"kind":"curve","name":"${edge}"},"kind":"curve-control","onFold":true,"pieceName":"front","recipeId":"tee","roleId":"front"}`;
const operation = (id: string, anchorId: string, control: 1 | 2, edge: string, x: number, y: number) => ({
  schemaVersion: 2, id, kind: "move-anchors", recipeId: "tee", sourceFingerprint: FINGERPRINT,
  moves: [{ anchorId, signature: signature(control, edge), deltaCm: { x, y } }],
});
const first = operation("op-compat-1", NECKLINE, 1, "neckline", 0.2, 0);
const second = operation("op-compat-2", ARMHOLE, 2, "armhole", 0, 0.15);
/** Two edits made, the second then undone: one Undo step behind the open state, one Redo step ahead of it. */
const FIXTURE = {
  schemaVersion: 2, recipeId: "tee", sourceFingerprint: FINGERPRINT, sourceInputs: SOURCE_INPUTS,
  operations: [first], past: [[]], future: [[first, second]],
} as unknown as SemanticEditDocument;

const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
const evaluate = (document: SemanticEditDocument) => evaluateSemanticEditDocument(recipe, STANDARD_M, {}, document, FINGERPRINT, SOURCE_INPUTS);
const frontPath = (document: SemanticEditDocument, step = 0): string =>
  pieceToPath(requireSemanticEditSize(evaluate(document), step).roles.front!);

const roots: HTMLElement[] = [];
function mountSaved(document: SemanticEditDocument | null): HTMLElement {
  localStorage.clear();
  const seed = window.document.createElement("div");
  window.document.body.append(seed);
  mountApp(seed);
  seed.querySelector<HTMLElement>("#welcome-skip")?.click();
  seed.querySelector<HTMLElement>("#save-pattern")?.click();
  unmountApp();
  seed.remove();
  const saved = JSON.parse(localStorage.getItem("patternworks_save_v1")!) as Record<string, unknown>;
  saved.semanticEdits = document;
  localStorage.setItem("patternworks_save_v1", JSON.stringify(saved));
  const root = window.document.createElement("div");
  window.document.body.append(root);
  mountApp(root);
  roots.push(root);
  return root;
}
const drawnFront = (root: ParentNode): string => root.querySelector(
  '#analysis-host svg g.pattern-block-control[data-pattern-piece-index="0"] > path:not([stroke-dasharray])')!.getAttribute("d")!;
const button = (root: ParentNode, id: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(id)!;

beforeEach(() => vi.stubGlobal("crypto", webcrypto as unknown as Crypto));
afterEach(() => {
  unmountApp();
  vi.unstubAllGlobals();
  roots.splice(0).forEach((root) => root.remove());
});

describe("saved pattern edits from the deployed app", () => {
  it("is still the source the fixture was written against", async () => {
    const base = recipe.draft(STANDARD_M, {});
    expect(await semanticEditSourceFingerprint(recipe.name, base, webcrypto as unknown as Crypto, SOURCE_INPUTS)).toBe(FINGERPRINT);
    expect(evaluate(FIXTURE).status).toBe("ready");
  });

  it("restores both edits' history and draws the engine's own geometry, with nothing silently dropped", async () => {
    const root = mountSaved(FIXTURE);
    openPatternEdit(root, "front");
    await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
    expect(button(root, "#editor-undo").disabled).toBe(false);
    expect(button(root, "#editor-redo").disabled).toBe(false);
    expect(button(root, "#editor-reset").disabled).toBe(false);
    expect(drawnFront(root)).toBe(frontPath(FIXTURE));

    button(root, "#editor-redo").click();
    const redone = redoSemanticEdit(FIXTURE);
    expect(redone.operations.map((item) => item.id)).toEqual(["op-compat-1", "op-compat-2"]);
    expect(drawnFront(root)).toBe(frontPath(redone));
    expect(button(root, "#editor-redo").disabled).toBe(true);

    button(root, "#editor-undo").click();
    button(root, "#editor-undo").click();
    expect(drawnFront(root)).toBe(frontPath(undoSemanticEdit(FIXTURE)));
    expect(button(root, "#editor-undo").disabled).toBe(true);
  }, 60_000);

  it("keeps every size's files derived from the saved edits, and lets them be exported", async () => {
    const evaluation = evaluate(redoSemanticEdit(FIXTURE));
    expect(evaluation.status).toBe("ready");
    expect(evaluation.canExportRun).toBe(true);
    const unedited = evaluateSemanticEditDocument(recipe, STANDARD_M, {}, { ...FIXTURE, operations: [], past: [], future: [] }, FINGERPRINT, SOURCE_INPUTS);
    // Each size carries the edit in its own scale: the edited front differs from the unedited one at every size.
    for (const size of evaluation.sizes) {
      expect(evaluation.canExportSize(size.step)).toBe(true);
      expect(pieceToPath(requireSemanticEditSize(evaluation, size.step).roles.front!))
        .not.toBe(pieceToPath(requireSemanticEditSize(unedited, size.step).roles.front!));
    }

    const files = new Map<string, string>();
    window.electronAPI = { saveFile: vi.fn(async (filename: string, content: string) => { files.set(filename, content); return { saved: true, filePath: filename }; }) };
    try {
      const root = mountSaved(FIXTURE);
      const clickId = (id: string): void => root.querySelector<HTMLElement>(`#${id}`)!.click();
      openPatternEdit(root, "front");
      await vi.waitFor(() => expect(root.querySelector('[data-editor-validation="valid"]')).not.toBeNull());
      clickId("journey-step-fit");
      clickId("journey-next");
      clickId("journey-next");
      // Outputs wait while the saved edits are checked against the measurements, then open.
      await vi.waitFor(() => expect(button(root, "#export-svg").disabled).toBe(false), { timeout: 10_000 });
      clickId("export-svg");
      await vi.waitFor(() => expect(files.get("tee-M.svg")).toBeTruthy());
      const editedFile = files.get("tee-M.svg")!;

      const plain = mountSaved(null);
      plain.querySelector<HTMLElement>("#welcome-skip")?.click();
      plain.querySelector<HTMLElement>("#journey-step-fit")!.click();
      plain.querySelector<HTMLElement>("#journey-next")!.click();
      plain.querySelector<HTMLElement>("#journey-next")!.click();
      files.clear();
      await vi.waitFor(() => expect(plain.querySelector<HTMLButtonElement>("#export-svg")!.disabled).toBe(false), { timeout: 10_000 });
      plain.querySelector<HTMLElement>("#export-svg")!.click();
      await vi.waitFor(() => expect(files.get("tee-M.svg")).toBeTruthy());
      expect(editedFile).not.toBe(files.get("tee-M.svg"));
    } finally {
      delete window.electronAPI;
    }
  }, 120_000);
});
