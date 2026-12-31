// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M } from "../drafting";
import { createEmptyTechPackRecord, type TechPackRecord } from "./tech-pack-records";
import type { TechPackPomDefinition } from "./tech-pack-pom-records";
import { emptyTechPackPomRecordSet, type TechPackPomRecordSet, type TechPackPomSampleQaRound } from "./tech-pack-sample-qa-records";
import { renderTechPackT02Editor } from "./tech-pack-t02-editor";
import { evaluateTechPackT02 } from "./tech-pack-t02-validation";
import { COVER_FIELD_BY_FINDING, coverActionText, coverReasonText, EMPTY_COVER_ACTION, EMPTY_COVER_REASON } from "./tech-pack-screen-text";

const TIME = "2026-10-12T12:00:00.000Z";
const REVISION_ONE = "00000000-0000-4000-8000-000000000101";
const REVISION_TWO = "00000000-0000-4000-8000-000000000102";
const ROUND_ONE = "00000000-0000-4000-8000-000000000201";
const ROUND_TWO = "00000000-0000-4000-8000-000000000202";
const OBSERVATION_ONE = "00000000-0000-4000-8000-000000000301";
const OBSERVATION_TWO = "00000000-0000-4000-8000-000000000302";

function unresolvedFact(reason: string, action: string) {
  return { status: "UNRESOLVED" as const, value: null, unresolvedReason: reason, nextAction: action };
}

function definition(id: string, label: string): TechPackPomDefinition {
  return {
    id, label, unit: "cm",
    method: unresolvedFact("No source", "Find source"),
    landmarks: unresolvedFact("No source", "Find landmarks"),
    tolerance: unresolvedFact("No source", "Find tolerance"),
    sizeRangeSource: unresolvedFact("No source", "Find size range"),
    gradeRuleSource: unresolvedFact("No source", "Find grade rule"),
  };
}

function withPomData(data: TechPackPomRecordSet): TechPackRecord {
  return { ...createEmptyTechPackRecord("00000000-0000-4000-8000-000000000001", "tee", TIME, TIME), schemaVersion: 2, pomData: data };
}

function emptyRound(id: string): TechPackPomSampleQaRound {
  return {
    id, targetRevisionId: REVISION_ONE, targetRevisionNumber: 1, sampleLabel: "Sample", sampleSizeId: "M",
    recordedAt: TIME, recordedBy: "Maker", readings: [], qaObservations: [],
  };
}

describe("T02 sample and QA editor renderer", () => {
  it("reports unsupported recipes without inventing a record contract", () => {
    const record = createEmptyTechPackRecord("00000000-0000-4000-8000-000000000001", "unsupported", TIME, TIME);
    expect(renderTechPackT02Editor({ record, revisions: [] })).toContain("This garment has no measurements to record.");
  });

  it("renders an empty supported recipe as explicitly unrecorded and waits for immutable history", () => {
    const record = createEmptyTechPackRecord("00000000-0000-4000-8000-000000000001", "tee", TIME, TIME);
    const html = renderTechPackT02Editor({ record, revisions: [] });
    expect(html).toContain("No measurements yet");
    expect(html).toContain("Add measurement</button>");
    expect(html).toContain("No sample rounds yet");
    expect(html).toContain("Save the design first, then start a sample round.");
    expect(html).toContain("data-t02-action=\"add-round\" disabled");
    expect(html).toContain("Measurement definitions (JSON)");
  });

  it("renders actuals, unresolved readings, observations, revision binding, and escaped source text", () => {
    const definitions = [definition("chest.width", `Chest <width> & "span"`), definition("body.length", "Body length")];
    const first: TechPackPomSampleQaRound = {
      ...emptyRound(ROUND_ONE), sampleLabel: "Proto <one>", sampleSizeId: `M' & L`, recordedBy: `Maker "A"`,
      readings: [
        { pomDefinitionId: "chest.width", status: "MEASURED", actualValue: 52.5, unit: "cm", method: "Flat tape", evidenceRefs: ["note-1"], unresolvedReason: null, nextAction: null },
      ],
      qaObservations: [
        { id: OBSERVATION_ONE, status: "OBSERVED", note: `Seam <ok> & 'view'`, nextAction: null },
        { id: OBSERVATION_TWO, status: "UNRESOLVED", note: "Need another look", nextAction: "Inspect after pressing" },
      ],
    };
    const second: TechPackPomSampleQaRound = {
      ...emptyRound(ROUND_TWO), sampleLabel: "Revision two", targetRevisionId: REVISION_TWO, targetRevisionNumber: 2,
      readings: [
        { pomDefinitionId: "chest.width", status: "MEASURED", actualValue: 53, unit: "cm", method: "Flat tape", evidenceRefs: [], unresolvedReason: null, nextAction: null },
        { pomDefinitionId: "body.length", status: "UNRESOLVED", actualValue: null, unit: null, method: null, evidenceRefs: [], unresolvedReason: "No sample", nextAction: "Measure when sample arrives" },
      ],
    };
    const third = emptyRound("00000000-0000-4000-8000-000000000203");
    const data: TechPackPomRecordSet = {
      schemaVersion: 1,
      definitions: { schemaVersion: 1, recipeId: "tee", definitions },
      sampleQaRounds: [first, second, third],
    };
    const html = renderTechPackT02Editor({
      record: withPomData(data),
      revisions: [{ revisionId: REVISION_TWO, revisionNumber: 2 }, { revisionId: REVISION_ONE, revisionNumber: 1 }],
      definitionsJsonDraft: `</textarea><script>alert("x")</script>`,
    });

    expect(html).toContain("Chest &lt;width&gt; &amp; &quot;span&quot;");
    expect(html).toContain("Proto &lt;one&gt;");
    expect(html).toContain("M&#39; &amp; L");
    expect(html).toContain("Maker &quot;A&quot;");
    expect(html).toContain("Recorded sample actual");
    expect(html).toContain("Actual reading unresolved");
    expect(html).toContain("Flat tape");
    expect(html).toContain("Measure when sample arrives");
    expect(html).toContain(
      '<select data-t02-new-round-revision><option value="">Choose a version</option>' +
      `<option value="${REVISION_ONE}" data-t02-revision-number="1">Version r1</option>` +
      `<option value="${REVISION_TWO}" data-t02-revision-number="2">Version r2</option></select>`,
    );
    for (const [roundId, revisionId, revisionNumber] of [
      [ROUND_ONE, REVISION_ONE, 1],
      [ROUND_TWO, REVISION_TWO, 2],
    ] as const) {
      const card = html.split(`<article class="t02-round" data-t02-round="${roundId}">`)[1]?.split('<article class="t02-round"')[0];
      expect(card).toContain(
        `<p data-t02-target-revision="${revisionId}">For saved version r${revisionNumber}. This round stays with that version.</p>`,
      );
      expect(card?.replace(/<[^>]+>/g, "")).not.toContain(REVISION_ONE);
      expect(card?.replace(/<[^>]+>/g, "")).not.toContain(REVISION_TWO);
    }
    expect(html).toContain("&lt;/textarea&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(html).toContain("Every measurement already has a reading in this round.");
    expect(html).toContain("No sample readings yet. Pattern figures are kept separately.");
    expect(html).toContain("No QA notes yet.");
    expect(html).toContain("data-t02-reading-status=\"UNRESOLVED\"");
    expect(html).toContain("data-t02-round=\"00000000-0000-4000-8000-000000000202\"");
    expect(html).not.toMatch(/data-t02-predicted-value/);
    expect(html).not.toMatch(/QA (pass|fail)/i);
  });

  it("renders a defensive missing-definition label and a disabled editor state", () => {
    const round = {
      ...emptyRound(ROUND_ONE),
      readings: [
        { pomDefinitionId: "missing.pom", status: "MEASURED", actualValue: null, unit: "cm", method: null, evidenceRefs: [], unresolvedReason: null, nextAction: null },
        { pomDefinitionId: "missing.other", status: "UNRESOLVED", actualValue: null, unit: null, method: null, evidenceRefs: [], unresolvedReason: null, nextAction: null },
      ],
    } as unknown as TechPackPomSampleQaRound;
    const data: TechPackPomRecordSet = { schemaVersion: 1, definitions: { schemaVersion: 1, recipeId: "tee", definitions: [] }, sampleQaRounds: [round] };
    const html = renderTechPackT02Editor({ record: withPomData(data), revisions: [{ revisionId: REVISION_ONE, revisionNumber: 1 }], disabled: true });
    expect(html).toContain("Missing measurement missing.pom");
    expect(html).toContain("data-t02-action=\"remove-reading\" data-t02-round-id=\"00000000-0000-4000-8000-000000000201\" data-t02-pom-id=\"missing.pom\" disabled");
    expect(html).toContain("data-t02-action=\"add-round\" disabled");
  });

  it("renders actionable callout gaps, sourced size-run status, and separate pattern predictions", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const data = emptyTechPackPomRecordSet("tee");
    const record = withPomData(data);
    const validation = evaluateTechPackT02({
      record, data, recipe, measurements: STANDARD_M, options: {}, sizeSteps: recipe.sizes,
    });
    const html = renderTechPackT02Editor({ record, revisions: [], validation });
    expect(html).toContain("Measurement checks");
    expect(html).toContain("No measurement entry has this name.");
    expect(html).toContain("exact name");
    expect(html).toContain("Pattern predictions by size");
    expect(html).toContain("These are not sample readings.");
    expect(html).toContain("Calculated from your saved design for each size");
    expect(html).toContain("data-t02-callout-ready=\"false\"");
    expect(html).toContain("0 of 10 measurements have a source");
  });

  it("renders passing digital consistency without implying fit or production acceptance", () => {
    const record = withPomData(emptyTechPackPomRecordSet("tee"));
    const html = renderTechPackT02Editor({
      record,
      revisions: [],
      validation: {
        recipeId: "tee",
        sizeIds: ["M"],
        baseSizeId: "M",
        callouts: [{ label: "Chest width", definitionId: "chest-width", ready: true }],
        predictions: [{ label: "Chest width", values: [{ sizeId: "M", value: 48.2 }] }],
        findings: [],
        completeCalloutCount: 1,
        sizeRunReady: true,
        ready: true,
      },
    });
    expect(html).toContain("Every measurement has a source and the sizes agree.");
    expect(html).toContain("Measurement ID chest-width");
    expect(html).toContain("48.2 cm");
  });

  it("renders unavailable predictions and an incomplete empty run with actionable findings", () => {
    const record = withPomData(emptyTechPackPomRecordSet("tee"));
    const html = renderTechPackT02Editor({
      record,
      revisions: [],
      validation: {
        recipeId: "tee",
        sizeIds: [],
        baseSizeId: null,
        callouts: [],
        predictions: [{ label: "Uncalculated POM", values: [{ sizeId: "M", value: null }] }],
        findings: [{
          calloutLabel: null,
          field: "Size run",
          status: "INVALID",
          message: "The recipe declares no sizes.",
          nextAction: "Repair the recipe size run before checking a T02 record.",
        }],
        completeCalloutCount: 0,
        sizeRunReady: false,
        ready: false,
      },
    });
    expect(html).toContain("0 of 0 measurements have a source; the sizes need fixing.");
    expect(html).toContain("none listed");
    expect(html).toContain("Base size: not set");
    expect(html).toContain("This garment lists no measurements.");
    expect(html).toContain("Uncalculated POM");
    expect(html).toContain("Unavailable");
    expect(html).toContain('data-t02-finding-status="INVALID"');
    expect(html).toContain("Needs correction");
    expect(html).not.toContain("field — INVALID");
  });

  it("renders an empty prediction state and the incomplete digital consistency phrase", () => {
    const record = withPomData(emptyTechPackPomRecordSet("tee"));
    const html = renderTechPackT02Editor({
      record,
      revisions: [],
      validation: {
        recipeId: "tee",
        sizeIds: [],
        baseSizeId: null,
        callouts: [{ label: "Chest width", definitionId: null, ready: false }],
        predictions: [],
        findings: [],
        completeCalloutCount: 0,
        sizeRunReady: true,
        ready: false,
      },
    });
    expect(html).toContain("the sizes agree");
    expect(html).toContain("No predicted measurement values are available.");
  });

  it("pauses checks when the edited definition JSON is invalid and escapes the error", () => {
    const record = withPomData(emptyTechPackPomRecordSet("tee"));
    const html = renderTechPackT02Editor({ record, revisions: [], validation: null, validationError: "bad <source>" });
    expect(html).toContain("Fix the measurement entries to see these checks: bad &lt;source&gt;");
    expect(html).not.toContain("data-t02-validation=\"READY\"");
  });
});

function renderedHost(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

describe("T02 on-demand check detail", () => {
  it("keeps status visible and every callout, finding and prediction inside a closed disclosure", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const data = emptyTechPackPomRecordSet("tee");
    const record = withPomData(data);
    const validation = evaluateTechPackT02({ record, data, recipe, measurements: STANDARD_M, options: {}, sizeSteps: recipe.sizes });
    expect(validation.findings.length).toBeGreaterThan(0);
    const section = renderedHost(renderTechPackT02Editor({ record, revisions: [], validation })).querySelector<HTMLElement>(".t02-validation")!;
    const status = section.querySelector("[data-t02-validation-summary]")!;
    expect(status.textContent).toBe(`0 of ${validation.callouts.length} measurements have a source; the sizes ${validation.sizeRunReady ? "agree" : "need fixing"}.`);
    expect(status.closest("details")).toBeNull();
    expect(section.querySelector("h4")!.closest("details")).toBeNull();
    expect(section.textContent).toContain("Measurement names must match exactly");
    expect(section.querySelector("[data-t02-findings-clean]")).toBeNull();

    const details = section.querySelector<HTMLDetailsElement>("details[data-t02-check-details]")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.textContent)
      .toBe(`Review measurements and calculated sizes (${validation.callouts.length} measurements, ${validation.findings.length} findings)`);
    expect(details.querySelectorAll("[data-t02-callout-ready]")).toHaveLength(validation.callouts.length);
    const findings = [...details.querySelectorAll(".t02-findings > li")];
    expect(findings).toHaveLength(validation.findings.length);
    validation.findings.forEach((finding, index) => {
      expect(findings[index]!.getAttribute("data-t02-finding-status")).toBe(finding.status);
      const cover = { fieldId: COVER_FIELD_BY_FINDING[finding.field] ?? "", value: finding.status === "UNRESOLVED" ? null : "entered" };
      expect(findings[index]!.textContent).toContain(coverReasonText(finding.message, cover));
      expect(findings[index]!.textContent).toContain(`Next action: ${coverActionText(finding.nextAction, cover, "elsewhere")}`);
    });
    expect(details.querySelectorAll(".t02-predictions tbody tr")).toHaveLength(validation.predictions.length);
    expect(section.querySelectorAll("[data-t02-finding-status], .t02-predictions").length)
      .toBe(details.querySelectorAll("[data-t02-finding-status], .t02-predictions").length);
  });

  it("says the default record's empty base size plainly and points to Cover and materials (S1347 FIX4)", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const data = emptyTechPackPomRecordSet("tee");
    const record = withPomData(data);
    const validation = evaluateTechPackT02({ record, data, recipe, measurements: STANDARD_M, options: {}, sizeSteps: recipe.sizes });
    const baseSize = validation.findings.find((finding) => finding.field === "Style base size")!;
    expect(baseSize.message).toBe(EMPTY_COVER_REASON);
    expect(baseSize.nextAction).toBe(EMPTY_COVER_ACTION);
    const details = renderedHost(renderTechPackT02Editor({ record, revisions: [], validation }))
      .querySelector<HTMLElement>("details[data-t02-check-details]")!;
    const row = [...details.querySelectorAll(".t02-findings > li")].find((item) => item.textContent!.includes("Style base size"))!;
    expect(row.textContent).toContain("No base size has been entered for this style yet.");
    expect(row.textContent).toContain("Next action: Under Cover and materials, enter it, choose where it came from in Source, add the details it asks for, then set its Validation status to Valid.");
    expect(details.querySelector(".t02-findings")!.textContent).not.toMatch(/T0[1-9]|source style record|tech-pack editor/);
    expect(record.cover.baseSizeId.unresolvedReason).toBe(EMPTY_COVER_REASON);
  });

  it("says an entered base size that keeps the stored reason is not marked valid yet, and the check clears once it is (S1347 FIX5)", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const data = emptyTechPackPomRecordSet("tee");
    const base = withPomData(data);
    const entered = { ...base.cover.baseSizeId, value: "M", provenance: "USER_CAPTURED" as const, capturedBy: "Local user", capturedAt: TIME, method: "Typed" };
    const record: TechPackRecord = { ...base, cover: { ...base.cover, baseSizeId: entered } };
    const validation = evaluateTechPackT02({ record, data, recipe, measurements: STANDARD_M, options: {}, sizeSteps: recipe.sizes });
    const finding = validation.findings.find((item) => item.field === "Style base size")!;
    expect(finding.status).toBe("INVALID");
    expect(finding.message).toBe(EMPTY_COVER_REASON);
    const row = [...renderedHost(renderTechPackT02Editor({ record, revisions: [], validation }))
      .querySelectorAll(".t02-findings > li")].find((item) => item.textContent!.includes("Style base size"))!;
    expect(row.textContent).toContain("Style base size — Needs correction");
    expect(row.textContent).toContain("This base size is entered but not marked valid yet.");
    expect(row.textContent).toContain("Next action: Under Cover and materials, set its Validation status to Valid.");
    expect(row.textContent).not.toContain("No base size has been entered");
    expect(record.cover.baseSizeId.unresolvedReason).toBe(EMPTY_COVER_REASON);

    const valid: TechPackRecord = { ...record, cover: { ...record.cover, baseSizeId: { ...entered, validationStatus: "VALID" } } };
    const after = evaluateTechPackT02({ record: valid, data, recipe, measurements: STANDARD_M, options: {}, sizeSteps: recipe.sizes });
    expect(after.findings.some((item) => item.field === "Style base size")).toBe(false);
  });

  it("reads the draft: a typed base size with no source yet says so and names the whole path (S1347 FIX6 row D6)", () => {
    const recipe = GARMENTS.find((candidate) => candidate.name === "tee")!;
    const data = emptyTechPackPomRecordSet("tee");
    const base = withPomData(data);
    const record: TechPackRecord = { ...base, cover: { ...base.cover, baseSizeId: { ...base.cover.baseSizeId, value: "M" } } };
    const validation = evaluateTechPackT02({ record, data, recipe, measurements: STANDARD_M, options: {}, sizeSteps: recipe.sizes });
    const row = [...renderedHost(renderTechPackT02Editor({ record, revisions: [], validation }))
      .querySelectorAll(".t02-findings > li")].find((item) => item.textContent!.includes("Style base size"))!;
    expect(row.textContent).toContain("This base size has no source yet.");
    expect(row.textContent).toContain("Next action: Under Cover and materials, choose where it came from in Source, add the details it asks for, then set its Validation status to Valid.");
    expect(row.textContent).not.toContain("is entered but not marked valid");
  });

  it("labels a conflicting measurement source with its resolution action", () => {
    const record = withPomData(emptyTechPackPomRecordSet("tee"));
    const host = renderedHost(renderTechPackT02Editor({
      record,
      revisions: [],
      validation: {
        recipeId: "tee", sizeIds: ["M"], baseSizeId: "M", callouts: [], predictions: [],
        findings: [{
          calloutLabel: "Chest width", field: "Tolerance", status: "CONFLICT",
          message: "Two reviewed sources disagree.", nextAction: "Ask the owner to resolve the source conflict.",
        }],
        completeCalloutCount: 0, sizeRunReady: false, ready: false,
      },
    }));
    const conflict = host.querySelector<HTMLLIElement>('[data-t02-finding-status="CONFLICT"]')!;
    expect(conflict.textContent).toContain("Chest width · Tolerance — Sources disagree");
    expect(conflict.textContent).toContain("Two reviewed sources disagree.");
    expect(conflict.textContent).toContain("Next action: Ask the owner to resolve the source conflict.");
  });

  it("keeps the parse error alert outside any disclosure and the clean state visible", () => {
    const record = withPomData(emptyTechPackPomRecordSet("tee"));
    const paused = renderedHost(renderTechPackT02Editor({ record, revisions: [], validation: null, validationError: "bad <source>" }));
    const alert = paused.querySelector(".t02-validation [role=alert]")!;
    expect(alert.textContent).toBe("Fix the measurement entries to see these checks: bad <source>");
    expect(alert.closest("details")).toBeNull();
    expect(paused.querySelector("[data-t02-check-details]")).toBeNull();

    const clean = renderedHost(renderTechPackT02Editor({
      record,
      revisions: [],
      validation: {
        recipeId: "tee", sizeIds: ["M"], baseSizeId: "M",
        callouts: [{ label: "Chest width", definitionId: "chest-width", ready: true }],
        predictions: [{ label: "Chest width", values: [{ sizeId: "M", value: 48.2 }] }],
        findings: [], completeCalloutCount: 1, sizeRunReady: true, ready: true,
      },
    }));
    expect(clean.querySelector("[data-t02-findings-clean]")).toBeNull();
    expect(clean.querySelector("[data-t02-validation-summary]")!.textContent)
      .toBe("Every measurement has a source and the sizes agree.");
    expect(clean.querySelector(".t02-findings")).toBeNull();
    const details = clean.querySelector<HTMLDetailsElement>("[data-t02-check-details]")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.textContent).toBe("Review measurements and calculated sizes (1 measurement, no findings)");
    expect(details.textContent).toContain("48.2 cm");
  });
});

describe("T02 structured POM definition fields", () => {
  it("renders definition fields from the draft text and keeps advanced JSON closed with the exact draft", () => {
    const record = withPomData({ schemaVersion: 1, definitions: { schemaVersion: 1, recipeId: "tee", definitions: [definition("saved-pom", "Saved")] }, sampleQaRounds: [] });
    const draft = JSON.stringify({ schemaVersion: 1, recipeId: "tee", definitions: [definition("draft-pom", "Draft <chest>")] }, null, 2);
    const html = renderTechPackT02Editor({ record, revisions: [], definitionsJsonDraft: draft });
    expect(html).toContain('data-professional-kind="pom" data-professional-record="draft-pom" data-professional-path="label" value="Draft &lt;chest&gt;"');
    expect(html).toContain('data-t02-action="remove-definition" data-t02-pom-id="draft-pom"');
    expect(html).not.toContain("saved-pom");
    expect(html).toContain('<details class="pf-advanced" data-t02-advanced><summary>Advanced: edit definitions as JSON</summary>');
    expect(html).toContain(`spellcheck="false">${draft.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</textarea>`);
    expect(html).not.toContain("Source-aware POM definitions");
  });

  it("opens the repair route for an unreadable draft and disables every field when busy", () => {
    const record = withPomData(emptyTechPackPomRecordSet("tee"));
    const broken = renderTechPackT02Editor({ record, revisions: [], definitionsJsonDraft: "{ \"definitions\": [" });
    expect(broken).toContain("data-t02-advanced open>");
    expect(broken).toContain('data-professional-repair="json"');
    expect(broken).not.toContain("No POM definitions are recorded");
    const draft = JSON.stringify({ schemaVersion: 1, recipeId: "tee", definitions: [definition("chest-width", "Chest")] });
    const busy = renderTechPackT02Editor({ record, revisions: [], definitionsJsonDraft: draft, disabled: true });
    const controls = busy.match(/<(input|select|textarea|button)[^>]*data-professional-[^>]*>/g) ?? [];
    expect(controls.length).toBeGreaterThan(5);
    expect(controls.every((tag) => tag.includes(" disabled"))).toBe(true);
  });
});
