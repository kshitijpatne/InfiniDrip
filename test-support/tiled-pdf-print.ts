// Checks a downloaded tiled PDF as a print: what lands on the paper, at what size.
// Expected geometry comes from the drafted pieces and recipe rules only; no tiled
// writer is called, and no hash or page count is recorded.
import { Blob as NodeBlob } from "node:buffer";
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { expect, vi } from "vitest";

import { GARMENTS, notchesForRecipeOptions, type GarmentOptions, type Measurements } from "../src/drafting";
import { blockPieces } from "../src/drafting/block";
import { outlinePoints, seamAllowance } from "../src/render";
import { resolveGrainline, resolveNotch } from "../src/render/notch";
import { mountApp, unmountApp } from "../src/ui/app";
import { openProjectWorkflow } from "../src/ui/project-workflow";

const CM = 72 / 2.54; // points per centimetre
const NEAR = 0.01; // points
const A4_BOX = "/MediaBox [0 0 595 842]";
// Assumed print limits, not proof for any printer: a 0.5 cm unprintable margin on
// every side, and ink that is lost when it is very light or very thin.
const MARGIN = 0.5 * CM;
const PRINTABLE: Box = [MARGIN, MARGIN, 595 - MARGIN, 842 - MARGIN];
const LIGHTEST = 0.7; // luminance, 0 black to 1 white
const THINNEST = 0.2; // points
// Anything else (cm, gs, fills, images, curves, other colour spaces) fails closed.
const KNOWN = new Set(["q", "Q", "m", "l", "h", "re", "S", "W", "n", "RG", "w", "BT", "ET", "Tf", "Td", "Tm", "Tj"]);

type Xy = readonly [number, number];
type Box = readonly [number, number, number, number]; // x0, y0, x1, y1
interface Stroke { points: Xy[]; closed: boolean; clip: Box | null }
interface Page { strokes: Stroke[]; texts: { at: Xy; clip: Box | null }[]; clipped: boolean; faults: string[] }

const overlap = (a: Box, b: Box): Box =>
  [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];

/** The part of the paper that can print under a clip window. */
const printableIn = (clip: Box | null): Box => clip ? overlap(clip, PRINTABLE) : PRINTABLE;

/** Every stroke and text of one content stream, with the clip window and ink it was painted with. */
function readPage(stream: string): Page {
  const tokens = stream.replace(/\((?:\\.|[^\\()])*\)/g, " () ").replace(/\[[^\]]*\] 0 d/g, " ").split(/\s+/);
  const page: Page = { strokes: [], texts: [], clipped: false, faults: [] };
  type State = { clip: Box | null; rgb: number[]; width: number };
  const saved: State[] = [];
  let state: State = { clip: null, rgb: [0, 0, 0], width: 1 };
  let path: Stroke[] = [], numbers: number[] = [], clipping = false, rectangle = false;
  let text: Xy = [0, 0], size = 0;
  for (const token of tokens) {
    if (/^-?\d*\.?\d+$/.test(token)) { numbers.push(Number(token)); continue; }
    if (token === "" || token === "()" || token.startsWith("/")) continue;
    if (!KNOWN.has(token)) page.faults.push(`unsupported operator "${token}"`);
    if (clipping && token !== "n") page.faults.push("clip that does not end with n");
    const last = numbers.slice(-4);
    const [x, y] = last.slice(-2) as [number, number];
    if (token === "q") saved.push({ ...state });
    else if (token === "Q") state = saved.pop() ?? state;
    else if (token === "RG") state.rgb = numbers.slice(-3);
    else if (token === "w") state.width = numbers[numbers.length - 1]!;
    else if (token === "m") { path.push({ points: [[x, y]], closed: false, clip: null }); rectangle = false; }
    else if (token === "l") path[path.length - 1]!.points.push([x, y]);
    else if (token === "h") path[path.length - 1]!.closed = true;
    else if (token === "re") {
      const [left, bottom, w, h] = last as [number, number, number, number];
      rectangle = path.length === 0;
      path.push({ points: [[left, bottom], [left + w, bottom], [left + w, bottom + h], [left, bottom + h]],
        closed: true, clip: null });
    } else if (token === "W") clipping = true;
    else if (token === "n") {
      if (clipping) {
        if (!rectangle || path.length !== 1) page.faults.push("clip that is not one rectangle");
        const [a, , c] = path[0]!.points as [Xy, Xy, Xy];
        const next: Box = [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])];
        state.clip = state.clip ? overlap(state.clip, next) : next;
        page.clipped = true;
        clipping = false;
      }
      path = [];
    } else if (token === "S") {
      const [r, g, b] = state.rgb as [number, number, number];
      if (!(0.2126 * r + 0.7152 * g + 0.0722 * b <= LIGHTEST)) {
        page.faults.push(`stroke colour ${state.rgb.join(" ")} is white or near-white`);
      }
      if (!(state.width >= THINNEST)) page.faults.push(`stroke width ${state.width} pt is zero or hairline`);
      page.strokes.push(...path.map((stroke) => ({ ...stroke, clip: state.clip })));
      path = [];
    } else if (token === "BT") text = [0, 0];
    else if (token === "Tf") size = numbers[numbers.length - 1]!;
    else if (token === "Td") text = [text[0] + x, text[1] + y];
    else if (token === "Tm") text = [x, y];
    else if (token === "Tj" && size >= 4) page.texts.push({ at: text, clip: state.clip });
    numbers = [];
  }
  return page;
}

/** The pages a reader would print, in order, plus anything that changes their size or ink. */
function readPdf(pdf: string): { pages: Page[]; boxes: string[]; faults: string[] } {
  const dictionaries = pdf.replace(/stream\n[\s\S]*?\nendstream/g, "");
  const faults = [...dictionaries.matchAll(/\/(UserUnit|Rotate|ExtGState|CA|ca|SMask|XObject|Annots)\b/g)]
    .map((match) => `/${match[1]} can change page scale, orientation or ink`);
  const boxes = [...dictionaries.matchAll(/\/\w*Box\b\s*(?:\[[^\]]*\]|[^\s/>]+)/g)].map((match) => match[0]);
  const objects = new Map([...pdf.matchAll(/(\d+) 0 obj\n([\s\S]*?)\nendobj/g)].map((match) => [match[1]!, match[2]!]));
  const trees = [...objects.values()].filter((body) => /\/Type \/Pages\b/.test(body));
  if (trees.length !== 1) faults.push(`${trees.length} page trees`);
  const kids = [.../\/Kids \[([^\]]*)\]/.exec(trees[0] ?? "")?.[1]?.matchAll(/(\d+) 0 R/g) ?? []];
  const pages = kids.map((kid, index) => {
    const body = objects.get(kid[1]!) ?? "";
    if (!body.includes(A4_BOX)) faults.push(`page ${index + 1} has no A4 MediaBox of its own`);
    const contents = /\/Contents (\d+) 0 R/.exec(body)?.[1];
    const stream = /stream\n([\s\S]*?)\nendstream/.exec(objects.get(contents ?? "") ?? "")?.[1];
    if (stream === undefined) faults.push(`page ${index + 1} has no single content stream`);
    const page = readPage(stream ?? "");
    faults.push(...page.faults.map((fault) => `page ${index + 1}: ${fault}`));
    return page;
  });
  return { pages, boxes: [...new Set(boxes)], faults: [...new Set(faults)] };
}

/** The parameter range of segment a-b that lies inside the box, if any. */
function inside(a: Xy, b: Xy, [x0, y0, x1, y1]: Box): [number, number] | null {
  if (x0 >= x1 || y0 >= y1) return null;
  let lo = 0, hi = 1;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - x0 + NEAR], [dx, x1 - a[0] + NEAR], [-dy, a[1] - y0 + NEAR], [dy, y1 - a[1] + NEAR]]) {
    if (p === 0) { if (q! < 0) return null; continue; }
    const at = q! / p!;
    if (p! < 0) lo = Math.max(lo, at); else hi = Math.min(hi, at);
    if (lo > hi) return null;
  }
  return [lo, hi];
}

/** Centimetres of a segment that no printed window ever shows. */
function unprintedCm(length: number, shown: readonly [number, number][]): number {
  let covered = 0, end = 0;
  for (const [lo, hi] of [...shown].sort((l, r) => l[0] - r[0])) {
    if (hi > end) { covered += hi - Math.max(lo, end); end = hi; }
  }
  const missing = Math.max(0, 1 - covered) * length;
  return missing > NEAR * 5 ? missing / CM : 0;
}

const close = (a: Xy, b: Xy): boolean => Math.abs(a[0] - b[0]) < NEAR && Math.abs(a[1] - b[1]) < NEAR;

/** Whether some length of the segment lies inside the box. */
function crosses(a: Xy, b: Xy, box: Box): boolean {
  const range = inside(a, b, box);
  return !!range && (range[1] - range[0]) * Math.hypot(b[0] - a[0], b[1] - a[1]) > NEAR * 5;
}

const edges = ({ points, closed }: Stroke): [Xy, Xy][] =>
  points.slice(closed ? 0 : 1).map((_, i) => [points[i]!, points[(i + 1) % points.length]!]);

/** Whether a drawn piece (outline or interior) reaches into the box. */
function reaches(piece: Stroke, box: Box): boolean {
  if (box[0] >= box[2] || box[1] >= box[3]) return false;
  if (edges(piece).some(([a, b]) => crosses(a, b, box))) return true;
  const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  return edges(piece).filter(([a, b]) => (a[1] > y) !== (b[1] > y)
    && x < a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])).length % 2 === 1;
}

export function expectPrintableTiledPdf(
  pdf: string, recipeName: string, measurements: Measurements, options: GarmentOptions = {},
): void {
  const recipe = GARMENTS.find((candidate) => candidate.name === recipeName)!;
  const block = recipe.draft(measurements, options);
  const rules = notchesForRecipeOptions(recipe, options, block);
  const pieces = blockPieces(block).map((piece) => ({
    piece,
    cut: seamAllowance(piece, recipe.allowances!),
    sew: outlinePoints(piece),
    rule: rules.find((entry) => entry.pieceName === piece.name),
  }));

  // A4 paper on every page, with nothing that rescales the page or hides ink.
  const { pages, boxes, faults } = readPdf(pdf);
  expect(boxes, "page boxes").toEqual([A4_BOX]);
  expect(faults, "page content that can change the print").toEqual([]);
  const tiles = pages.filter((page) => page.clipped).map((page) => page.strokes);
  expect(tiles.length).toBeGreaterThan(0);

  // 100% scale: every cut piece is drawn with its drafted width and height in cm.
  const size = (xs: number[], ys: number[], unit: number): [number, number] =>
    [(Math.max(...xs) - Math.min(...xs)) / unit, (Math.max(...ys) - Math.min(...ys)) / unit];
  const drawn = tiles[0]!.filter((stroke) => stroke.clip && stroke.closed)
    .map((stroke) => size(stroke.points.map((p) => p[0]), stroke.points.map((p) => p[1]), CM));
  const wrongSize = pieces.flatMap(({ piece, cut }) => {
    const [w, h] = size(cut.map((p) => p.x), cut.map((p) => p.y), 1);
    return drawn.some(([dw, dh]) => Math.abs(dw - w) < 0.01 && Math.abs(dh - h) < 0.01)
      ? [] : [`${piece.name} cut ${w.toFixed(2)} x ${h.toFixed(2)} cm is not drawn`];
  });
  expect(wrongSize).toEqual([]);

  // Find each drafted line on each tile and record which parts reach the paper.
  const lines = new Map<string, { length: number; shown: [number, number][]; found: boolean }>();
  const record = (key: string, from: Xy, to: Xy, window: Box | null): void => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const line = lines.get(key) ?? { length, shown: [], found: false };
    lines.set(key, line);
    if (!window) return;
    line.found = true;
    const range = inside(from, to, printableIn(window));
    if (range) line.shown.push(range);
  };
  const expectedMarks = pieces.reduce((total, { piece, rule }) => total
    + (rule ? rule.notches.length + 5 : 0) + (piece.marks ?? []).filter((mark) => "start" in mark).length, 0);
  const extraArrows: string[] = [];
  const markCounts = new Set<number>();
  const cuts = new Set<Stroke>();

  for (const tile of tiles) {
    const used = new Set<Stroke>();
    const outlines = tile.filter((stroke) => stroke.clip && stroke.closed);
    const marks = tile.filter((stroke) => stroke.clip && !stroke.closed && stroke.points.length === 2);
    markCounts.add(marks.length);
    for (const { piece, cut, sew, rule } of pieces) {
      // Where this tile placed the piece: the offset that maps every drafted cut point.
      const place = (stroke: Stroke) => (p: { x: number; y: number }): Xy => [
        stroke.points[0]![0] + (p.x - cut[0]!.x) * CM, stroke.points[0]![1] - (p.y - cut[0]!.y) * CM,
      ];
      const cutStroke = outlines.find((stroke) => !used.has(stroke) && stroke.points.length === cut.length
        && cut.every((p, i) => close(stroke.points[i]!, place(stroke)(p))));
      const at = cutStroke && place(cutStroke);
      const sewStroke = at && outlines.find((stroke) => !used.has(stroke) && stroke !== cutStroke
        && stroke.points.length === sew.length && sew.every((p, i) => close(stroke.points[i]!, at(p))));
      for (const [kind, expected, stroke] of [["cut", cut, cutStroke], ["sew", sew, sewStroke]] as const) {
        if (stroke) used.add(stroke);
        if (stroke && kind === "cut") cuts.add(stroke);
        expected.forEach((p, i) => {
          const q = expected[(i + 1) % expected.length]!;
          const from = stroke && at ? at(p) : [p.x * CM, p.y * CM] as const;
          const to = stroke && at ? at(q) : [q.x * CM, q.y * CM] as const;
          record(`${piece.name} ${kind} ${i}`, from, to, stroke ? stroke.clip : null);
        });
      }
      const grain = rule && resolveGrainline(piece, rule.grainline);
      const wanted = [
        ...grain ? [{ name: "grain line", a: grain.top, b: grain.bottom }] : [],
        ...(rule?.notches ?? []).map((notchRule, i) => {
          const notch = resolveNotch(piece, notchRule);
          return { name: `notch ${i + 1}`, a: notch.point,
            b: { x: notch.point.x - notch.normal.x * 0.4, y: notch.point.y - notch.normal.y * 0.4 } };
        }),
        ...(piece.marks ?? []).flatMap((mark, i) => "start" in mark
          ? [{ name: `pattern mark ${i + 1} (${mark.name})`, a: mark.start, b: mark.end }] : []),
      ];
      for (const { name, a, b } of wanted) {
        const mark = at && marks.find((stroke) => close(stroke.points[0]!, at(a)) && close(stroke.points[1]!, at(b)));
        record(`${piece.name} ${name}`, at ? at(a) : [a.x * CM, a.y * CM], at ? at(b) : [b.x * CM, b.y * CM],
          mark ? mark.clip : null);
      }
      for (const end of at && grain ? [at(grain.top), at(grain.bottom)] : []) {
        const touching = marks.filter((stroke) => stroke.points.some((p) => close(p, end))).length;
        if (touching !== 3) extraArrows.push(`${piece.name} grain end has ${touching - 1} arrow strokes, not 2`);
      }
    }
  }

  // Cut and sew first, then notches, grain and pattern marks: every drafted line is drawn at true
  // size, and every centimetre of it falls inside at least one printed window.
  const nameOf = (key: string): string => key.replace(/ (cut|sew) \d+$/, " $1");
  const check = (entries: [string, { length: number; shown: [number, number][]; found: boolean }][]): void => {
    expect([...new Set(entries.filter(([, line]) => !line.found).map(([key]) => nameOf(key)))],
      "drafted lines not drawn at true size").toEqual([]);
    const unprinted = new Map<string, number>();
    for (const [key, line] of entries) {
      const missing = unprintedCm(line.length, line.shown);
      if (missing > 0) unprinted.set(nameOf(key), (unprinted.get(nameOf(key)) ?? 0) + missing);
    }
    expect([...unprinted].map(([name, cm]) => `${name}: ${cm.toFixed(1)} cm on no printed page`)).toEqual([]);
  };
  const outline = /(cut|sew) \d+$/;
  check([...lines].filter(([key]) => outline.test(key)));
  check([...lines].filter(([key]) => !outline.test(key)));
  expect([...markCounts], "notch, grain and pattern-mark strokes on each tile").toEqual([expectedMarks]);
  expect([...new Set(extraArrows)]).toEqual([]);

  // No blank page, and no cutting page whose window holds no pattern piece.
  expect(pages.flatMap((page, index) => {
    const painted = page.strokes.some((stroke) => edges(stroke)
      .some(([a, b]) => crosses(a, b, printableIn(stroke.clip))))
      || page.texts.some(({ at, clip }) => !!inside(at, at, printableIn(clip)));
    if (!painted) return [`page ${index + 1} paints nothing inside the printable area`];
    return page.clipped && !page.strokes.some((stroke) => cuts.has(stroke) && reaches(stroke, printableIn(stroke.clip)))
      ? [`page ${index + 1} has no pattern piece inside its printable window`] : [];
  })).toEqual([]);

  // A 10 cm calibration square, wholly inside the printable area and outside any tile window.
  expect(pages.some((page) => page.strokes.some((stroke) => {
    if (stroke.clip || !stroke.closed || stroke.points.length !== 4) return false;
    const [a, , c] = stroke.points;
    return Math.abs(c![0] - a![0] - 10 * CM) < NEAR && Math.abs(c![1] - a![1] - 10 * CM) < NEAR
      && a![0] >= PRINTABLE[0] && a![1] >= PRINTABLE[1] && c![0] <= PRINTABLE[2] && c![1] <= PRINTABLE[3];
  })), "10 x 10 cm calibration square").toBe(true);
}

/** One project-backed session: choose the cards, download the tiled PDF, press Freeze outputs,
 * and require the frozen tiled PDF of that same project to equal the download. */
export async function downloadAndFreezeTiledPdf(cardIds: readonly string[]): Promise<string> {
  localStorage.clear();
  vi.stubGlobal("crypto", webcrypto as unknown as Crypto);
  vi.stubGlobal("Blob", NodeBlob);
  const workflow = await openProjectWorkflow({
    repositoryOptions: { name: `frozen-tiled-${webcrypto.randomUUID()}`, factory: new IDBFactory(),
      crypto: webcrypto as unknown as Crypto },
    storage: localStorage,
    idFactory: () => webcrypto.randomUUID(),
    now: () => "2026-11-26T00:00:00.000Z",
  });
  const root = document.createElement("div");
  document.body.append(root);
  const click = (id: string): void => root.querySelector<HTMLElement>(`#${id}`)!.click();
  const save = vi.fn(async (filename: string, _content: string) => ({ saved: true, filePath: filename }));
  window.electronAPI = { saveFile: save };
  try {
    mountApp(root, { projectWorkflow: workflow });
    root.querySelector<HTMLElement>("#welcome-start")?.click();
    const recovery = vi.spyOn(workflow, "saveRecovery");
    // Let each card's recovery write settle, as it does between a user's clicks.
    for (const cardId of cardIds) {
      const before = recovery.mock.calls.length;
      click(cardId);
      if (cardId.startsWith("starter-")) click("template-apply");
      await vi.waitFor(() => expect(recovery.mock.calls.length).toBeGreaterThan(before), { timeout: 10_000 });
      const lastCallIndex = recovery.mock.calls.length - 1;
      const [styleId, payload] = recovery.mock.calls[lastCallIndex]!;
      await recovery.mock.results[lastCallIndex]!.value;
      const loaded = await workflow.repository.readActiveProject();
      expect(loaded?.activeStyle.id).toBe(styleId);
      expect(loaded?.activeRecovery?.payload).toEqual(payload);
      if (cardId.startsWith("starter-")) {
        expect(payload.workspace.starterOrigin?.entryId).toBe(cardId.slice("starter-".length));
      }
      expect(root.querySelector("#project-persistence-state")?.textContent).toBe("Unsaved changes");
    }
    click("save-pattern");
    await vi.waitFor(() => expect(root.querySelector<HTMLElement>("#project-persistence-state")?.dataset.state)
      .toBe("saved"), { timeout: 10_000 });
    click("journey-step-fit");
    click("journey-next");
    click("journey-next");
    click("export-pdf");
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 10_000 });
    const download = save.mock.calls[0]![1];
    root.querySelector<HTMLDetailsElement>(".project-manager-details")!.open = true;
    const freeze = root.querySelector<HTMLButtonElement>("[data-project-action='freeze-outputs']")!;
    await vi.waitFor(() => expect(freeze.disabled).toBe(false), { timeout: 10_000 });
    freeze.click();
    await vi.waitFor(() => expect(root.querySelector("#project-manager-status")?.textContent).toContain("Copy kept"),
      { timeout: 20_000 });
    const manifest = workflow.snapshot.exportManifests[0]!;
    const frozen = await workflow.readFrozenArtifact(manifest.manifestId, "selected-size-tiled-pdf");
    expect(await frozen.artifact.bytes.text(), "frozen tiled PDF of the same project").toBe(download);
    return download;
  } finally {
    delete window.electronAPI;
    workflow.close();
    unmountApp();
    root.remove();
    vi.unstubAllGlobals();
    localStorage.clear();
  }
}
