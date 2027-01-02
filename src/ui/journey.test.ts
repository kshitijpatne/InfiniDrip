// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  COACHED_STEPS, disclosureFor, stepView, journeyChecklist,
  journeyBarMarkup, checklistMarkup, tutorialMarkup,
  loadJourney, loadJourneyWithStatus, saveJourney, FRESH_JOURNEY, FRESH_TUTORIAL, JOURNEY_VERSION,
  StageReadiness, JourneyState, TutorialState,
  tutorialProgressLabel, tutorialAnnouncement,
} from "./journey";

const readiness = (overrides: Partial<StageReadiness> = {}): StageReadiness => ({
  inputsOk: true,
  styleReviewed: true,
  checksOk: true,
  checkReviewed: true,
  exported: true,
  ...overrides,
});

const stageDocument = (html: string): Document =>
  new DOMParser().parseFromString(html, "text/html");

describe("COACHED_STEPS", () => {
  it("keeps the introduction separate and numbers each of the five tour stages once", () => {
    const stages: TutorialState["step"][] = ["welcome", "garment", "measure", "style", "check", "export"];
    const expected = ["Tour introduction", "Step 1 of 5", "Step 2 of 5", "Step 3 of 5", "Step 4 of 5", "Step 5 of 5"];
    expect(stages.map(tutorialProgressLabel)).toEqual(expected);
    expect(stages.map((step) => tutorialAnnouncement({ status: "in_progress", step }))).toEqual(expected);
  });
  it("keeps the five stable IDs and product-facing labels", () => {
    expect(COACHED_STEPS.map((s) => s.id)).toEqual(
      ["start", "measure", "fit", "refine", "output"]);
    expect(COACHED_STEPS.map((s) => s.label)).toEqual(
      ["Garment", "Measure", "Style", "Check", "Export"]);
  });

  it("coaches every stage with concise, honest guidance", () => {
    for (const stage of COACHED_STEPS) {
      expect(stage.hint.length).toBeGreaterThan(10);
      expect(stage.hint).not.toContain("Tour complete");
    }
    expect(COACHED_STEPS.map((stage) => stage.hint).join(" ")).not.toMatch(/physical|digital|validation/i);
  });
});

describe("disclosureFor — progressive disclosure", () => {
  it("returns the exact Garment-stage disclosure", () => {
    expect(disclosureFor("start")).toEqual({
      controls: false, stretch: false, style: false, guidance: false,
      swatches: false, exports: false, views: ["pattern", "body"],
    });
  });

  it("returns the exact Measure-stage disclosure", () => {
    expect(disclosureFor("measure")).toEqual({
      controls: true, stretch: false, style: false, guidance: true,
      swatches: false, exports: false, views: ["pattern", "body"],
    });
  });

  it("returns the exact Style-stage disclosure", () => {
    expect(disclosureFor("fit")).toEqual({
      controls: true, stretch: true, style: true, guidance: true,
      swatches: true, exports: false, views: ["pattern", "body"],
    });
  });

  it("gives Check every view without exposing editing controls", () => {
    expect(disclosureFor("refine")).toEqual({
      controls: false, stretch: false, style: false, guidance: true,
      swatches: false, exports: false,
      views: ["pattern", "body", "nest", "spec", "fabric", "check", "flat"],
    });
  });

  it("gives Export and legacy done the same exact disclosure", () => {
    const expected = {
      controls: false, stretch: false, style: false, guidance: true,
      swatches: false, exports: true,
      views: ["pattern", "body", "nest", "spec", "fabric", "check", "flat"],
    };
    expect(disclosureFor("output")).toEqual(expected);
    expect(disclosureFor("done")).toEqual(expected);
  });
});

describe("stepView", () => {
  it("lands every stage on its contract view", () => {
    expect(stepView("start")).toBe("pattern");
    expect(stepView("measure")).toBe("pattern");
    expect(stepView("fit")).toBe("pattern");
    expect(stepView("refine")).toBe("check");
    expect(stepView("output")).toBe("pattern");
    expect(stepView("done")).toBe("pattern");
  });
});

describe("journeyChecklist — readiness", () => {
  it("uses the exact five readiness labels and ticks a ready design", () => {
    const items = journeyChecklist(readiness());
    expect(items.map((item) => item.label)).toEqual([
      "Garment chosen", "Measurements valid", "Style reviewed",
      "Checks reviewed", "File downloaded",
    ]);
    expect(items.map((item) => item.done)).toEqual([true, true, true, true, true]);
  });

  it("does not infer readiness from stage position or fit-gap counts", () => {
    const items = journeyChecklist(readiness({
      inputsOk: false,
      styleReviewed: false,
      checksOk: true,
      checkReviewed: false,
      exported: false,
    }));
    expect(items.map((item) => item.done)).toEqual([true, false, false, false, false]);
    expect(items[1].next).toContain("measurements");
    expect(items[2].next).toContain("style");
    expect(items[3].next).toContain("checks");
    expect(items[4].next).toContain("Download");
    expect(items[2].next).not.toContain("gap");
    expect(items.map((item) => item.label).join(" ")).not.toContain("Target fit reached");
  });

  it("keeps Measure pending on a fresh garment screen until the user leaves that stage", () => {
    const document = stageDocument(journeyBarMarkup("start", readiness({ inputsOk: false })));
    expect(document.querySelector<HTMLButtonElement>("#journey-step-measure")?.dataset.stageState).toBe("pending");
  });

  it("requires both a passing check and an explicit check review", () => {
    expect(journeyChecklist(readiness({ checksOk: false })).map((item) => item.done)[3]).toBe(false);
    expect(journeyChecklist(readiness({ checkReviewed: false })).map((item) => item.done)[3]).toBe(false);
    expect(journeyChecklist(readiness({ checksOk: true, checkReviewed: true })).map((item) => item.done)[3]).toBe(true);
    expect(journeyChecklist(readiness({ checksOk: false }))[3].next).toContain("Fix");
    expect(journeyChecklist(readiness({ checksOk: true, checkReviewed: false }))[3].next).toContain("Look over");
  });
});

describe("journeyBarMarkup check count", () => {
  it("shows how many checks wait on the Check stage, in words and as a number, and nowhere else", () => {
    const counted = stageDocument(journeyBarMarkup("measure", readiness({ checksOk: false }), undefined, { checkCount: 3 }));
    const check = counted.querySelector("#journey-step-refine")!;
    expect(check.querySelector("[data-check-count]")!.textContent).toBe("3");
    expect(check.getAttribute("aria-label")).toContain("3 to review");
    expect(counted.querySelectorAll("[data-check-count]")).toHaveLength(1);
    const none = stageDocument(journeyBarMarkup("measure", readiness(), undefined, { checkCount: 0 }));
    expect(none.querySelector("[data-check-count]")).toBeNull();
    expect(none.querySelector("#journey-step-refine")!.getAttribute("aria-label")).not.toContain("to review");
  });
});

describe("journeyBarMarkup", () => {
  it("renders five revisitable stage buttons with one current stage", () => {
    const document = stageDocument(journeyBarMarkup("measure", readiness({ exported: false })));
    const stages = [...document.querySelectorAll<HTMLButtonElement>(".journey-stage")];
    expect(stages).toHaveLength(5);
    expect(stages.map((button) => button.id)).toEqual([
      "journey-step-start", "journey-step-measure", "journey-step-fit",
      "journey-step-refine", "journey-step-output",
    ]);
    expect(stages.every((button) => button.type === "button")).toBe(true);
    expect(stages.filter((button) => button.getAttribute("aria-current") === "step")).toHaveLength(1);
    expect(document.querySelector("#journey-step-measure")?.getAttribute("aria-current")).toBe("step");
    expect(document.querySelector("#journey-step-start")?.textContent).toBe("Garment");
    expect(document.querySelector("#journey-step-start")?.getAttribute("aria-label")).toBe("Garment");
    expect(document.querySelector("#journey-step-measure")?.getAttribute("aria-label")).toBe("Measure — current stage");
  });

  it("marks completion from readiness, not from the current index", () => {
    const document = stageDocument(journeyBarMarkup("refine", readiness({
      inputsOk: false,
      styleReviewed: false,
      checksOk: false,
      checkReviewed: true,
      exported: false,
    })));
    const state = (id: string): string | null => document.querySelector(`#journey-step-${id}`)?.getAttribute("data-stage-state") ?? null;
    // Choosing a garment is not a review, so Garment is never marked.
    expect(state("start")).toBe("pending");
    expect(state("measure")).toBe("pending");
    expect(state("fit")).toBe("pending");
    expect(state("refine")).toBe("active");
    expect(state("output")).toBe("pending");
    expect(document.querySelectorAll("[aria-current]")).toHaveLength(1);
    expect(document.querySelector("#journey-step-start")?.getAttribute("aria-label")).toBe("Garment");
    expect(document.querySelector("#journey-step-measure")?.getAttribute("aria-label")).toBe("Measure");
  });

  it("maps legacy done to the visible Export stage without tour-complete badges", () => {
    const document = stageDocument(journeyBarMarkup("done", readiness({
      inputsOk: false, styleReviewed: false, checksOk: false, checkReviewed: false, exported: false,
    })));
    expect(document.querySelector("#journey-step-output")?.getAttribute("aria-current")).toBe("step");
    expect(document.querySelector("#journey-step-output")?.getAttribute("data-stage-state")).toBe("active");
    expect(document.querySelector("#journey-step-output")?.hasAttribute("disabled")).toBe(true);
    expect(document.querySelector("#journey-step-measure")?.getAttribute("data-stage-state")).toBe("pending");
    expect(document.body.textContent).not.toContain("Tour complete");
    expect(document.body.textContent).not.toContain("done");
  });

  it("gates only the Export chip on the full export readiness contract", () => {
    const missing: (keyof StageReadiness)[] = [
      "inputsOk", "styleReviewed", "checksOk", "checkReviewed",
    ];
    for (const key of missing) {
      const document = stageDocument(journeyBarMarkup("refine", readiness({ [key]: false })));
      expect(document.querySelector("#journey-step-output")?.hasAttribute("disabled")).toBe(true);
    }
    const ready = stageDocument(journeyBarMarkup("refine", readiness({ exported: false })));
    expect(ready.querySelector("#journey-step-output")?.hasAttribute("disabled")).toBe(false);
    expect(ready.querySelector("#journey-step-output")?.getAttribute("data-stage-state")).toBe("pending");
    const exported = stageDocument(journeyBarMarkup("refine", readiness()));
    expect(exported.querySelector("#journey-step-output")?.getAttribute("data-stage-state")).toBe("complete");
  });

  it("keeps Back/Next routes compact and stage-aware", () => {
    const start = stageDocument(journeyBarMarkup("start", readiness({ exported: false })));
    expect(start.querySelector("#journey-back")).toBeNull();
    expect(start.querySelector("#journey-next")).not.toBeNull();
    expect(start.querySelector<HTMLButtonElement>("#journey-next")?.type).toBe("button");
    const output = stageDocument(journeyBarMarkup("output", readiness()));
    expect(output.querySelector("#journey-back")).not.toBeNull();
    expect(output.querySelector("#journey-next")).toBeNull();
    expect(output.querySelector(".journey-current-stage")?.textContent).toContain("Export");
    expect(output.querySelector(".journey-current-hint")?.textContent).toContain("Choose a size");
  });

  it("explains a blocked Next and provides an escaped correction route", () => {
    const blocker = {
      message: "Review <waist> & \"ease\" before continuing.",
      step: "measure" as const,
      field: "waist\"<raw>",
    };
    const document = stageDocument(journeyBarMarkup("fit", readiness(), blocker));
    const next = document.querySelector<HTMLButtonElement>("#journey-next");
    const correction = document.querySelector<HTMLButtonElement>("#journey-correction");
    expect(next?.disabled).toBe(true);
    expect(next?.getAttribute("aria-describedby")).toBe("journey-blocker");
    expect(document.querySelector("#journey-blocker")?.textContent).toBe(blocker.message);
    expect(document.querySelector("#journey-blocker")?.innerHTML).not.toContain("<waist>");
    expect(correction?.dataset.correctionStep).toBe("measure");
    expect(correction?.dataset.correctionField).toBe(blocker.field);
    expect(correction?.textContent).toBe("Review in Measure");
  });

  it("supports correction routes without a field and leaves unblocked Next enabled", () => {
    const blocked = stageDocument(journeyBarMarkup("refine", readiness(), {
      message: "Inspect the digital checks.", step: "done",
    }));
    const correction = blocked.querySelector<HTMLButtonElement>("#journey-correction");
    expect(correction?.textContent).toBe("Review in Export");
    expect(correction?.hasAttribute("data-correction-field")).toBe(false);

    const clear = stageDocument(journeyBarMarkup("fit", readiness()));
    expect(clear.querySelector("#journey-blocker")).toBeNull();
    expect(clear.querySelector<HTMLButtonElement>("#journey-next")?.disabled).toBe(false);
    expect(clear.querySelector("#journey-next")?.hasAttribute("aria-describedby")).toBe(false);
  });

  it("lets the active tutorial label its single primary transition and replace blocked Next", () => {
    const style = stageDocument(journeyBarMarkup("fit", readiness(), undefined, {
      tutorialActive: true,
      nextLabel: "Continue to Check",
    }));
    expect(style.querySelector("#journey-next")?.textContent).toBe("Continue to Check");

    const blocker = stageDocument(journeyBarMarkup("refine", readiness(), {
      message: "A measurement needs review.", step: "measure", field: "chest",
    }, {
      tutorialActive: true,
      correctionLabel: "Review the first flagged item",
      hideNextWhenBlocked: true,
    }));
    expect(blocker.querySelector("#journey-next")).toBeNull();
    expect(blocker.querySelector<HTMLButtonElement>("#journey-correction")?.textContent)
      .toBe("Review the first flagged item");
    expect(blocker.querySelector("#journey-correction")?.classList.contains("tutorial-primary-action")).toBe(true);
  });
});

describe("checklistMarkup", () => {
  it("renders generic completed and unfinished rows with their named actions", () => {
    const html = checklistMarkup(journeyChecklist(readiness({
      inputsOk: false, styleReviewed: false, checksOk: true, checkReviewed: false, exported: false,
    })));
    expect(html).toContain("1 of 5");
    expect(html).toContain("Check your measurements.");
    expect(html).toContain("Confirm your style.");
    expect(html).toContain("Download a file.");
    expect(html).toContain("is-complete");
    expect(html).not.toContain("Target fit reached");
  });

  it("does not add next-action copy to completed rows", () => {
    const html = checklistMarkup([{ label: "Ready", done: true, next: "Should stay hidden" }]);
    expect(html).toContain("Ready");
    expect(html).not.toContain("Should stay hidden");
  });
});

describe("tutorialMarkup", () => {
  it("presents the approved non-modal Welcome and its two actions", () => {
    const document = stageDocument(tutorialMarkup(FRESH_TUTORIAL));
    expect(document.querySelector("#tutorial-panel")?.getAttribute("role")).toBe("region");
    expect(document.querySelector("#tutorial-title")?.textContent).toBe("Welcome");
    expect(document.body.textContent).toContain("sewing pattern");
    expect(document.querySelector("#welcome-start")?.textContent).toBe("Start the tour");
    expect(document.querySelector("#welcome-skip")?.textContent).toBe("Skip for now");
    expect(document.querySelector("#tutorial-announcement")?.classList.contains("studio-visually-hidden")).toBe(true);
    expect(document.querySelector("#tutorial-announcement")?.getAttribute("role")).toBe("status");
    expect(document.querySelectorAll("button")).toHaveLength(2);
    expect([...document.querySelectorAll<HTMLButtonElement>("button")].every((button) => button.type === "button")).toBe(true);
    expect(document.body.textContent).not.toMatch(/physical fit|production readiness|fit-tested/);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("keeps stage transitions in the journey bar and offers Finish without an export", () => {
    const measure = stageDocument(tutorialMarkup({ status: "in_progress", step: "measure" }));
    expect(measure.body.textContent).toContain("Step 2 of 5");
    expect(measure.querySelectorAll("button")).toHaveLength(1);
    expect(measure.querySelector("#tutorial-skip")?.textContent).toBe("Skip tour");

    const output = stageDocument(tutorialMarkup({ status: "in_progress", step: "export" }));
    expect(output.body.textContent).toContain("Step 5 of 5");
    expect(output.querySelector("#tutorial-finish")?.textContent).toBe("Finish the tour");
    expect(output.body.textContent).not.toMatch(/physical fit|production readiness/);
    expect(output.body.textContent).not.toContain("download started");
  });

  it("keeps replay visible after the decision and reports unavailable local storage", () => {
    const replay = stageDocument(tutorialMarkup({ status: "skipped", step: "measure" }, true));
    expect(replay.querySelector("#tutorial-replay")?.textContent).toBe("Take the tour");
    expect(replay.body.textContent).toContain("progress may not survive a reload");
    expect(replay.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("journey persistence", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  const state = (step: JourneyState["step"], status: TutorialState["status"], tutorialStep: TutorialState["step"]) => ({
    v: JOURNEY_VERSION,
    step,
    hasAdvancedFromGarment: step !== "start",
    exported: false,
    familiar: status !== "unseen",
    tutorial: { status, step: tutorialStep },
  });

  it("starts fresh when nothing is stored", () => {
    expect(loadJourney()).toEqual(FRESH_JOURNEY);
  });

  it("normalizes saved state to v4 while keeping the storage key", () => {
    expect(saveJourney({ v: 1, step: "refine", exported: true, tutorial: FRESH_TUTORIAL })).toBe(true);
    expect(JSON.parse(localStorage.getItem("patternworks_journey_v1")!)).toEqual({
      v: JOURNEY_VERSION, step: "refine", hasAdvancedFromGarment: true,
      exported: true, familiar: false, tutorial: FRESH_TUTORIAL,
    });
    expect(loadJourney()).toEqual({
      ...state("refine", "suppressed", "check"),
    });
    expect(saveJourney({ v: 99, step: "done", exported: false, familiar: true, tutorial: { status: "completed", step: "export" } })).toBe(true);
    expect(JSON.parse(localStorage.getItem("patternworks_journey_v1")!)).toEqual({
      v: JOURNEY_VERSION, step: "done", hasAdvancedFromGarment: true,
      exported: false, familiar: true, tutorial: { status: "completed", step: "export" },
    });
  });

  it("normalizes malformed runtime stage without losing the nested tutorial", () => {
    expect(saveJourney({ v: JOURNEY_VERSION, step: "teleport" as never, exported: true, tutorial: FRESH_TUTORIAL })).toBe(true);
    expect(JSON.parse(localStorage.getItem("patternworks_journey_v1")!)).toEqual({
      v: JOURNEY_VERSION, step: "start", hasAdvancedFromGarment: false,
      exported: true, familiar: false, tutorial: FRESH_TUTORIAL,
    });
  });

  it("replaces a malformed runtime tutorial record with the fresh tutorial", () => {
    const malformed = { status: "unknown", step: "welcome" } as never;
    expect(saveJourney({
      v: JOURNEY_VERSION, step: "measure", exported: false, familiar: true,
      tutorial: malformed,
    })).toBe(true);
    expect(JSON.parse(localStorage.getItem("patternworks_journey_v1")!).tutorial)
      .toEqual(FRESH_TUTORIAL);
  });

  it("migrates v1/v2 stage records and suppresses onboarding for established users", () => {
    const cases = [
      [{ v: 1, step: "done", exported: true }, state("measure", "suppressed", "measure")],
      [{ v: 1, step: "output", exported: true }, state("refine", "suppressed", "check")],
      [{ v: 1, step: "start", exported: true }, FRESH_JOURNEY],
      [{ v: 1, step: "fit", exported: true }, state("fit", "suppressed", "style")],
      [{ v: 2, step: "start", exported: false, familiar: true }, state("start", "suppressed", "garment")],
      [{ v: 2, step: "measure", exported: false, familiar: false }, state("measure", "suppressed", "measure")],
    ] as const;
    for (const [stored, expected] of cases) {
      localStorage.setItem("patternworks_journey_v1", JSON.stringify(stored));
      expect(loadJourney()).toEqual(expected);
    }
  });

  it("migrates v2 stage records with stale output reset and returning-user suppression", () => {
    for (const step of ["output", "done"] as const) {
      localStorage.setItem("patternworks_journey_v1", JSON.stringify({
        v: 2, step, exported: true, familiar: true,
      }));
      expect(loadJourney()).toEqual(state("refine", "suppressed", "check"));
    }
    localStorage.setItem("patternworks_journey_v1", JSON.stringify({
      v: 2, step: "fit", exported: true, familiar: false,
    }));
    expect(loadJourney()).toEqual(state("fit", "suppressed", "style"));
    localStorage.setItem("patternworks_journey_v1", JSON.stringify({
      v: 2, step: "measure", exported: false, familiar: true,
    }));
    expect(loadJourney()).toEqual(state("measure", "suppressed", "measure"));
  });

  it("resumes active v4 tutorial stages and returns an export substep to Check", () => {
    localStorage.setItem("patternworks_journey_v1", JSON.stringify(state("measure", "in_progress", "measure")));
    expect(loadJourney()).toEqual(state("measure", "in_progress", "measure"));
    localStorage.setItem("patternworks_journey_v1", JSON.stringify(state("output", "in_progress", "export")));
    expect(loadJourney()).toEqual(state("refine", "in_progress", "check"));
    expect(loadJourney(true)).toEqual(state("refine", "in_progress", "check"));
  });

  it("migrates v3 route position into the explicit garment-stage acknowledgement", () => {
    localStorage.setItem("patternworks_journey_v1", JSON.stringify({
      v: 3, step: "start", exported: false, familiar: true, tutorial: { status: "skipped", step: "garment" },
    }));
    expect(loadJourney().hasAdvancedFromGarment).toBe(false);
    localStorage.setItem("patternworks_journey_v1", JSON.stringify({
      v: 3, step: "measure", exported: false, familiar: true, tutorial: { status: "skipped", step: "measure" },
    }));
    expect(loadJourney().hasAdvancedFromGarment).toBe(true);
  });

  it("suppresses an undecided Welcome and preserves the returning-user Measure entry", () => {
    expect(loadJourney(true)).toEqual(state("measure", "suppressed", "measure"));
    localStorage.setItem("patternworks_journey_v1", JSON.stringify(FRESH_JOURNEY));
    expect(loadJourney(true)).toEqual(state("measure", "suppressed", "measure"));
    localStorage.setItem("patternworks_journey_v1", JSON.stringify({
      v: 2, step: "start", exported: false, familiar: false,
    }));
    expect(loadJourney(true)).toEqual(state("measure", "suppressed", "measure"));
    localStorage.setItem("patternworks_journey_v1", JSON.stringify({
      v: 2, step: "start", exported: false, familiar: true,
    }));
    expect(loadJourney(true)).toEqual(state("start", "suppressed", "garment"));
  });

  it("always clears historical export confirmation on load", () => {
    for (const v of [1, 2, 3] as const) {
      localStorage.setItem("patternworks_journey_v1", JSON.stringify({
        ...state("refine", "suppressed", "check"), v, exported: true,
      }));
      expect(loadJourney().exported).toBe(false);
    }
  });

  it("falls back to fresh for corrupt, primitive, or schema-invalid saves", () => {
    const invalidValues: unknown[] = [
      "not json",
      JSON.stringify(null),
      JSON.stringify([]),
      JSON.stringify("journey"),
      JSON.stringify(42),
      JSON.stringify({ v: 99, step: "fit" }),
      JSON.stringify({ v: 2, step: "teleport" }),
      JSON.stringify({ v: 2, step: "fit", exported: "yes" }),
      JSON.stringify({ v: 2, step: "fit", familiar: "yes" }),
      JSON.stringify({ v: 3, step: "start", familiar: false, tutorial: { status: "new", step: "welcome" } }),
    ];
    for (const value of invalidValues) {
      localStorage.setItem("patternworks_journey_v1", String(value));
      const loaded = loadJourney();
      expect(loaded.tutorial.status).toBe(
        typeof value === "string" && value.includes('"step":"fit"') ? "suppressed" : "unseen",
      );
    }
  });

  it("accepts missing legacy flags as false", () => {
    localStorage.setItem("patternworks_journey_v1", JSON.stringify({ v: 2, step: "start" }));
    expect(loadJourney()).toEqual(FRESH_JOURNEY);
    localStorage.setItem("patternworks_journey_v1", JSON.stringify({ v: 1, step: "start" }));
    expect(loadJourney()).toEqual(FRESH_JOURNEY);
  });

  it("survives unavailable storage for both save and load", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new Error("quota");
    });
    expect(saveJourney(FRESH_JOURNEY)).toBe(false);
    vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("unavailable");
    });
    expect(loadJourney()).toEqual(FRESH_JOURNEY);
    vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("unavailable");
    });
    expect(loadJourneyWithStatus(true)).toEqual({
      state: state("measure", "suppressed", "measure"),
      storageAvailable: false,
    });
  });
});

describe("journey blocker action", () => {
  const blocker = { message: "Recorded value differs.", step: "measure" as const };
  const action = { id: "journey-use-recorded", label: "Use <recorded> values" };

  it("renders an escaped one-click action beside the blocker it belongs to", () => {
    const document = stageDocument(journeyBarMarkup("refine", readiness(), blocker, { blockerAction: action }));
    const button = document.querySelector<HTMLButtonElement>("#journey-use-recorded")!;
    expect(button.textContent).toBe("Use <recorded> values");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.previousElementSibling!.id).toBe("journey-blocker");
    expect(button.nextElementSibling!.id).toBe("journey-correction");
  });

  it("renders no action without a blocker", () => {
    const document = stageDocument(journeyBarMarkup("refine", readiness(), undefined, { blockerAction: action }));
    expect(document.querySelector("#journey-use-recorded")).toBeNull();
  });
});
