// @vitest-environment jsdom
// The Tee check panel's words, markup and print facts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STANDARD_M } from "../drafting";
import { notchesForRecipeOptions, piecesForRecipeBlock, TEE } from "../drafting/recipe";
import { exportPrintPdf } from "../export/print";
import { buildReport, present } from "../guidance/check";
import { checkMarkup } from "./view";
import {
  checkDetailText, outputPanelMarkup, outputTargetName, outputVerdict, outputVerdictText, primaryExportProblem, printAtHomeFacts,
  type OutputPanelModel,
} from "./check-export";

const model = (over: Partial<OutputPanelModel> = {}): OutputPanelModel => ({
  stage: "check", blockers: [], advice: [], dismissed: [], checks: [], passed: [], pendingReview: false, ...over,
});

describe("output verdict", () => {
  it("is clear only with nothing blocked and nothing waiting for review", () => {
    expect(outputVerdict(model())).toBe("clear");
    expect(outputVerdict(model({ pendingReview: true }))).toBe("review");
    expect(outputVerdictText(model({ pendingReview: true }))).not.toContain("✓");
  });

  it("separates a block on every file from a block on some files", () => {
    const some = [{ text: "A0 is too small.", action: "Use the tiled PDF", files: "A0" }];
    expect(outputVerdict(model({ blockers: some }))).toBe("partly");
    expect(outputVerdictText(model({ blockers: some }))).toMatch(/^⚠/);
    const all = [...some, { text: "Ease is low.", action: "Fix ease" }];
    expect(outputVerdict(model({ blockers: all, pendingReview: true }))).toBe("blocked");
    expect(outputVerdictText(model({ blockers: all }))).toMatch(/^✗ .*\b2 things\b/);
    expect(outputVerdictText(model({ blockers: [all[1]!] }))).toMatch(/^✗ .*\b1 thing\b/);
  });

  it("says nothing at all about a clear design", () => {
    expect(outputVerdictText(model())).toBe("");
  });
});

describe("output panel markup", () => {
  const host = (value: OutputPanelModel): HTMLElement => {
    const element = document.createElement("div");
    element.innerHTML = outputPanelMarkup(value);
    return element;
  };
  const full = model({
    blockers: [{ text: "Ease <is> low", action: "Fix ease" }],
    advice: [{ text: "Artwork is wide", action: "Review artwork size", dismiss: "surface-0-scale" },
      { text: "No target" }],
    dismissed: [{ text: "Put away", restore: "ease" }],
    checks: [{ name: "Side seam", ok: true, detail: "lengths agree" },
      { name: "Sleeve-cap ease", ok: false, detail: "6.0 cm (outside -1–4)" }],
    passed: ["Ease is within the interval."],
  });

  it("gives a blocker one action and no way to dismiss it", () => {
    const blocker = host(full).querySelector('[data-output-kind="blocker"]')!;
    expect([...blocker.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Fix ease"]);
    expect(blocker.textContent).toContain("Ease <is> low");
  });

  it("puts the top blocker alone in the Check slot and the rest under a closed More suggestions", () => {
    const root = host(full);
    const slot = root.querySelector('[data-output-slot="check"]')!;
    expect(slot.querySelectorAll("li")).toHaveLength(1);
    expect(slot.textContent).toContain("Ease <is> low");
    const more = root.querySelector<HTMLDetailsElement>('details[data-output-section="more"]')!;
    expect(more.open).toBe(false);
    expect(more.querySelector("summary")!.textContent).toBe("More suggestions (2)");
    expect(more.querySelectorAll('[data-output-kind="advice"]')).toHaveLength(2);
    expect(root.querySelector('[data-output-dismiss="surface-0-scale"]')!.textContent).toBe("Dismiss");
    expect(root.querySelector('[data-output-restore="ease"]')!.textContent).toBe("Restore");
    expect(root.querySelector('[data-output-section="checks"] summary')!.textContent).toBe("Pattern shape checks: 1 of 2 pass");
    expect(root.textContent).toContain("outside the allowed −1 to 4");
  });

  it("repeats no check result on Export", () => {
    expect(outputPanelMarkup({ ...full, stage: "export" })).toBe("");
  });

  it("shows one item and one fix with many blockers, and offers each field's fix once", () => {
    const fix = (field: string) => ({ text: `${field} is off`, action: `Fix ${field}` });
    const root = host(model({
      blockers: [fix("bicep"), fix("ease"), fix("armhole depth"), fix("shoulder width"),
        { ...fix("armhole depth"), text: "armhole depth is unusual" }, { ...fix("shoulder width"), text: "shoulder width is unusual" },
        { text: "Confirm your style choices.", action: "Review Style" }],
      advice: [{ text: "Artwork is wide", action: "Fix ease" }],
    }));
    const slot = root.querySelector('[data-output-slot="check"]')!;
    expect([...slot.querySelectorAll("button")].map((button) => button.textContent)).toEqual(["Fix bicep"]);
    const more = root.querySelector('details[data-output-section="more"]')!;
    expect(more.querySelector("summary")!.textContent).toBe("More suggestions (7)");
    const offered = [...more.querySelectorAll("button")].map((button) => button.textContent);
    expect(offered).toEqual(["Fix ease", "Fix armhole depth", "Fix shoulder width", "Review Style"]);
    // A merged row keeps its words; only its repeated button goes. Indices still point at the model.
    expect(more.textContent).toContain("armhole depth is unusual");
    expect(more.querySelector('[data-output-blocker="6"]')!.textContent).toBe("Review Style");
  });

  it("leaves the Check slot empty when nothing blocks", () => {
    const root = host(model({ advice: [{ text: "Artwork is wide" }] }));
    expect(root.querySelector('[data-output-slot="check"]')!.textContent).toBe("");
    expect(root.querySelector('details[data-output-section="more"] summary')!.textContent).toBe("More suggestions (1)");
  });

  it("offers a second way out beside a blocker's action", () => {
    const root = host(model({ blockers: [{ text: "Size S", action: "Choose another size", secondary: "Review size plan" }] }));
    expect(root.querySelector('[data-output-blocker="0"]')!.textContent).toBe("Choose another size");
    expect(root.querySelector('[data-output-secondary="0"]')!.textContent).toBe("Review size plan");
  });

  it("names the problem that stops the main download, and none that leaves it alone", () => {
    const alone = { text: "A0 is too small.", files: "A0" };
    const size = { text: "Size S", files: "PDF", selectedSize: true as const };
    const whole = { text: "Ease is low." };
    expect(primaryExportProblem([alone])).toBeUndefined();
    expect(primaryExportProblem([alone, size])).toBe(size);
    expect(primaryExportProblem([alone, size, whole])).toBe(whole);
  });

  it("names correction targets in words, never internal ids", () => {
    const labels = { sleeveLength: "Sleeve length (cap to hem target)", teeVNeckDropCm: "V-neck depth" };
    expect(outputTargetName("sleeveLength", labels)).toBe("sleeve length");
    expect(outputTargetName("option-teeVNeckDropCm", labels)).toBe("v-neck depth");
    expect(outputTargetName("surface-0-scale", labels)).toBe("artwork size");
    expect(outputTargetName("surface-2-dx", labels)).toBe("artwork position");
    expect(outputTargetName("surface-0-unknownPart", labels)).toBe("artwork");
    expect(outputTargetName("stretchFabric", labels)).toBe("fabric");
    expect(outputTargetName("semantic-edit", labels)).toBe("pattern edit");
    expect(outputTargetName("nesting-buffer", labels)).toBe("layout settings");
    expect(outputTargetName("fabric-width", labels)).toBe("layout settings");
    expect(outputTargetName("someNewThing", labels)).toBe("some new thing");
  });

  it("rewrites only the allowed-range wording of a check", () => {
    expect(checkDetailText("1.5 cm (within -1–4)")).toBe("1.5 cm (allowed −1 to 4)");
    expect(checkDetailText("lengths agree (16.0 vs 16.0 cm)")).toBe("lengths agree (16.0 vs 16.0 cm)");
  });
});

describe("text check view", () => {
  it("never reads as a pass while something blocks the files", () => {
    const report = buildReport([present("Seam", true, "agree")]);
    const html = checkMarkup(report, true, [], false, false, true, false, "Ease is <low>.");
    expect(html).toContain("data-check-banner");
    expect(html).toContain("Ease is &lt;low&gt;.");
    expect(checkMarkup(report, true)).not.toContain("data-check-banner");
    // A failed check is marked as one whatever else blocks.
    expect(checkMarkup(buildReport([present("Seam", false, "off")]), true, [], false, false, true, false, "x"))
      .toMatch(/data-check-banner[^>]*>✗/);
  });
});

describe("print at home facts", () => {
  it("counts the pages of the file the writer makes", () => {
    const pieces = piecesForRecipeBlock(TEE, TEE.draft(STANDARD_M, {}), {});
    const pdf = exportPrintPdf(pieces, TEE.allowances, undefined, 1, notchesForRecipeOptions(TEE, {}));
    // The page tree states its own count independently of the page objects.
    const declared = Number(/\/Type\s*\/Pages\b[\s\S]*?\/Count (\d+)/.exec(pdf)![1]);
    const facts = printAtHomeFacts(pdf, TEE.allowances);
    expect(facts).toContain("Paper: A4 (210 × 297 mm).");
    expect(facts).toContain("Printer scale: 100% (actual size). Turn off “Fit to page”.");
    expect(facts).toContain(`Pages: ${declared}. Page 1 is the tile map with a 10 × 10 cm test square; ${declared - 1} cutting pages follow.`);
    expect(facts).toContain("Print page 1 first and measure the square before printing the rest.");
    expect(facts[facts.length - 1]).toBe("Allowances are included: 1 cm seams, 2 cm hems, 0.6 cm neckline, none on folds. Solid line cuts, dashed line sews.");
  });

  it("claims no test square or paper size that the file does not carry", () => {
    const facts = printAtHomeFacts("<< /Type /Page /MediaBox [0 0 612 792] >>", { default: 1.5 });
    expect(facts).toEqual([
      "Paper: the size set in the file.",
      "Printer scale: 100% (actual size). Turn off “Fit to page”.",
      "Pages: 1.",
      "Allowances are included: 1.5 cm seams. Solid line cuts, dashed line sews.",
    ]);
    expect(printAtHomeFacts("", { default: 1 })).toContain("Pages: 0.");
  });
});

describe("the blocking sentence is said once", () => {
  const css = readFileSync("src/ui/check-export.css", "utf8");

  it("hides the bottom bar's copy wherever the panel is on screen, wide or narrow", () => {
    // Wide: the panel stands beside the drawing. Narrow: the controls pane is the whole screen.
    expect(css).toMatch(/@media \(min-width: 1200px\)[^{]*\{\s*#infini-shell\[data-tee-output\] #journey-host\[data-blocker-in-panel\] \.journey-blocker/);
    expect(css).toMatch(/\[data-narrow-pane="controls"\] #infini-shell\[data-tee-output\] #journey-host\[data-blocker-in-panel\] \.journey-blocker/);
    expect(css).toMatch(/\[data-narrow-pane="controls"\][^{]*:is\(\.journey-correction, \.journey-blocker-action\) \{ display: none; \}/);
  });
});

describe("the Tech Pack reader keeps its downloads on screen (S1347 R3)", () => {
  it("gives the footer its own row with a selector the shared reader style cannot override", () => {
    // `.tech-pack-reader[open]` is loaded later and sets the footer's row to what is left over.
    expect(readFileSync("src/ui/check-export.css", "utf8")).toMatch(
      /^\.tech-pack-reader\.tech-pack-version-reader\[open\] \{ grid-template-rows: minmax\(0, 1fr\) auto; \}/m);
  });
});

describe("the Check verdict never promises files that cannot be made (S1347 FIX3)", () => {
  const blockers = [{ text: "Size S cannot be made yet.", files: "PDF, A0, SVG, DXF" },
    { text: "All-size files need every size to be ready.", files: "Tech Pack for all sizes, Projector" }];
  it("keeps 'the others can still be made' only while some file can be made", () => {
    expect(outputVerdictText({ blockers, pendingReview: true })).toBe("⚠ Some files need a fix first; the others can still be made.");
    expect(outputVerdict({ blockers, pendingReview: true, noFileReady: true })).toBe("blocked");
    expect(outputVerdictText({ blockers, pendingReview: true, noFileReady: true })).toBe("✗ Fix 2 things before making files.");
    expect(outputVerdictText({ blockers: [], pendingReview: true, noFileReady: true }))
      .toBe("Nothing blocks your files. Look over the pattern, then mark the checks reviewed.");
  });
});
