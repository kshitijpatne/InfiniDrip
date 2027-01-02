// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M } from "../drafting";
import { createEmptyTechPackRecord } from "./tech-pack-records";
import { parseTechPackOperationRecordSet, unresolvedTechPackOperation } from "./tech-pack-operation-records";
import { evaluateTechPackOperationRecordSet } from "./tech-pack-operation-validation";
import { buildTechPackReferenceReconciliation } from "./tech-pack-operation-reconciliation";
import { renderTechPackOperationEditor, renderTechPackOperationRows, renderTechPackOperationValidation } from "./tech-pack-operation-editor";

const NOW = "2026-10-13T03:10:01.000Z";
const STYLE_ID = "10000000-0000-4000-8000-000000000001";

describe("T03 operation editor renderer", () => {
  it("labels the distinct origins and renders empty, disabled operation controls", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const data = { schemaVersion: 2 as const, recipeId: "tee" as const, operations: [] };
    const html = renderTechPackOperationEditor({ record, disabled: true, validation: evaluateTechPackOperationRecordSet(data) });
    expect(html).toContain("<h4>Construction</h4>");
    expect(html).toContain("A value confirmed by a source needs that source.");
    expect(html).toContain("Recipe default 0");
    expect(html).toContain("Your decision 0");
    const optionsHtml = renderTechPackOperationEditor({
      record: { ...record, operationData: { schemaVersion: 2, recipeId: "tee", operations: [unresolvedTechPackOperation("shell")] } },
    });
    expect(optionsHtml).toContain('value="RECIPE_DEFAULT">Recipe default</option>');
    expect(optionsHtml).toContain('value="USER_DECISION">Your decision</option>');
    expect(html).toContain("data-t03-empty");
    expect(html).toContain("Add construction detail</button>");
    expect(html).toContain('data-t03-action="add-unresolved-operation" disabled');
    expect(html).toContain("Not provided 1");
  });

  it("keeps manual construction references editable when no usable picker entries exist", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const entry = unresolvedTechPackOperation("join-side");
    const authored = { ...record, operationData: {
      schemaVersion: 2 as const, recipeId: "tee" as const,
      operations: [{ ...entry, componentRefs: { status: "USER_DECISION" as const, value: ["manual-front"], rationale: "Existing convention" } }],
    } };
    const recipe = GARMENTS.find((item) => item.name === "tee")!;
    const reconciliation = buildTechPackReferenceReconciliation(record, recipe, STANDARD_M, {}, null);
    const missing = buildTechPackReferenceReconciliation(record, null, STANDARD_M, {}, null);
    const blank = { ...reconciliation, inventory: { ...reconciliation.inventory,
      components: reconciliation.inventory.components.map((part) => ({ ...part, pieceName: " ", valid: true })),
    } };
    for (const inventory of [missing, blank]) {
      const host = renderedHost(renderTechPackOperationEditor({
        record: authored, referenceReconciliation: inventory,
        referenceLinkContext: { styleId: STYLE_ID, revisionId: "saved-revision" },
      }));
      expect(host.querySelector<HTMLTextAreaElement>('textarea[data-professional-path="componentRefs.value"]')?.value)
        .toBe("manual-front");
      expect(host.querySelector('[data-t03-reference-picker="componentRefs"]')).toBeNull();
    }
  });

  it("offers the pattern's real pieces and seams beside the reference fields, labelled and disabled with the form", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const entry = unresolvedTechPackOperation("join-side");
    const authored = { ...record, operationData: {
      schemaVersion: 2 as const, recipeId: "tee" as const,
      operations: [{ ...entry,
        componentRefs: { status: "USER_DECISION" as const, value: ["manual-front"], rationale: "Existing convention" },
        seamRefs: { status: "USER_DECISION" as const, value: ["manual-seam"], rationale: "Existing convention" } }],
    } };
    const recipe = GARMENTS.find((item) => item.name === "tee")!;
    const reconciliation = buildTechPackReferenceReconciliation(record, recipe, STANDARD_M, {}, null);
    const referenceLinkContext = { styleId: STYLE_ID, revisionId: "saved-revision" };
    for (const disabled of [false, true]) {
      const host = renderedHost(renderTechPackOperationEditor({ record: authored, referenceReconciliation: reconciliation, referenceLinkContext, disabled }));
      for (const [field, noun] of [["componentRefs", "piece"], ["seamRefs", "seam"]] as const) {
        const picker = host.querySelector(`[data-t03-reference-picker="${field}"]`)!;
        expect(picker.getAttribute("data-t03-reference-style")).toBe(STYLE_ID);
        expect(picker.getAttribute("data-t03-reference-revision")).toBe("saved-revision");
        const options = [...picker.querySelectorAll("option")];
        expect(options[0]!.textContent).toBe(`Choose a ${noun}`);
        expect(options.length).toBeGreaterThan(1);
        expect(options[1]!.textContent).toMatch(noun === "piece" ? /^Piece 1: \S/ : /^Seam 1: \S/);
        expect(picker.querySelector("select")!.disabled).toBe(disabled);
        expect(picker.querySelector<HTMLButtonElement>("[data-t03-reference-add]")!.textContent).toBe(`Add ${noun}`);
      }
    }
  });

  it("offers only the picker that has usable entries", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const entry = unresolvedTechPackOperation("join-side");
    const authored = { ...record, operationData: {
      schemaVersion: 2 as const, recipeId: "tee" as const,
      operations: [{ ...entry,
        componentRefs: { status: "USER_DECISION" as const, value: ["manual-front"], rationale: "Existing convention" },
        seamRefs: { status: "USER_DECISION" as const, value: ["manual-seam"], rationale: "Existing convention" } }],
    } };
    const recipe = GARMENTS.find((item) => item.name === "tee")!;
    const reconciliation = buildTechPackReferenceReconciliation(record, recipe, STANDARD_M, {}, null);
    const noPieces = { ...reconciliation, inventory: { ...reconciliation.inventory,
      components: reconciliation.inventory.components.map((part) => ({ ...part, valid: false })) } };
    const noSeams = { ...reconciliation, inventory: { ...reconciliation.inventory,
      seams: reconciliation.inventory.seams.map((seam) => ({ ...seam, valid: false })) } };
    const referenceLinkContext = { styleId: STYLE_ID, revisionId: "saved-revision" };
    const host = (inventory: typeof reconciliation) =>
      renderedHost(renderTechPackOperationEditor({ record: authored, referenceReconciliation: inventory, referenceLinkContext }));
    const withoutPieces = host(noPieces);
    expect(withoutPieces.querySelector('[data-t03-reference-picker="componentRefs"]')).toBeNull();
    expect(withoutPieces.querySelector('[data-t03-reference-picker="seamRefs"]')).not.toBeNull();
    const withoutSeams = host(noSeams);
    expect(withoutSeams.querySelector('[data-t03-reference-picker="seamRefs"]')).toBeNull();
    expect(withoutSeams.querySelector('[data-t03-reference-picker="componentRefs"]')).not.toBeNull();
  });

  it("escapes operation content and lists each validation origin with actionable guidance", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const operation = {
      id: "join-side-seam",
      name: { status: "USER_DECISION", value: "<script>&\"'", rationale: "<reason>" },
      sequence: { status: "ESTIMATE", value: 1, method: "fixture", assumptions: "synthetic" },
      componentRefs: { status: "RECIPE_DEFAULT", value: ["front"], recipeId: "tee", recipeVersionMarker: "v1", inAppLocator: "defaults" },
      seamRefs: { status: "SOURCE_CONFIRMED", value: ["side-seam"], source: { uri: "docs/fixture.md", title: "Fixture", locator: "Line 1" } },
      facts: [{ factId: "method", value: { status: "UNRESOLVED", value: null, unresolvedReason: "Need a source.", nextAction: "Add the sewing specification." } }],
    };
    const parsed = parseTechPackOperationRecordSet({ schemaVersion: 2, recipeId: "tee", operations: [operation] }, "tee");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const validation = evaluateTechPackOperationRecordSet(parsed.value);
    const html = renderTechPackOperationEditor({
      record: { ...record, operationData: parsed.value },
      operationsJsonDraft: null,
      validation,
      validationError: null,
    });
    expect(html).toContain("&lt;script&gt;&amp;&quot;&#39;");
    expect(html).not.toContain("<script>");
    for (const status of ["USER_DECISION", "ESTIMATE", "RECIPE_DEFAULT", "SOURCE_CONFIRMED", "UNRESOLVED", "ABSENT"]) {
      expect(html).toContain(`data-t03-finding="${status}"`);
    }
    expect(html).toContain("Next:");
    expect(html).toContain("data-t03-action=\"remove-operation\"");
    expect(html).not.toMatch(/S[0-9]{3}/);
  });

  it("renders invalid JSON and valid empty finding states, and rejects unsupported recipes clearly", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const errorHtml = renderTechPackOperationEditor({ record, validation: null, validationError: "Invalid <JSON>" });
    expect(errorHtml).toContain("Invalid &lt;JSON&gt;");
    const noFindings = renderTechPackOperationEditor({
      record,
      validation: { findings: [], counts: { ABSENT: 0, UNRESOLVED: 0, CONFLICT: 0, RECIPE_DEFAULT: 0, ESTIMATE: 0, USER_DECISION: 0, SOURCE_CONFIRMED: 0 } },
    });
    expect(noFindings).toContain("Not provided 0");
    expect(noFindings).not.toContain(">ABSENT<");
    expect(renderTechPackOperationEditor({ record, validation: null })).toContain("Enter a complete construction detail to see its checks.");
    const unsupported = renderTechPackOperationEditor({ record: createEmptyTechPackRecord(STYLE_ID, "unknown", NOW, NOW) });
    expect(unsupported).toContain("This garment has no construction details.");
  });

  it("renders the read-only pattern inventory, escaped reconciliation findings, and unavailable guidance", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const recipe = GARMENTS.find((item) => item.name === "tee")!;
    const reconciliation = buildTechPackReferenceReconciliation(record, recipe, STANDARD_M, {}, null);
    const withFinding = {
      ...reconciliation,
      inventory: {
        ...reconciliation.inventory,
        components: reconciliation.inventory.components.map((component, index) => index === 0
          ? { ...component, id: "", pieceName: "<Front>", valid: false }
          : { ...component, pieceName: "", valid: false }),
        seams: reconciliation.inventory.seams.map((seam, index) => index === 0
          ? { ...seam, id: "", label: "", valid: false }
          : seam),
      },
      findings: [{
        code: "SYNTHETIC_UNKNOWN",
        status: "UNKNOWN" as const,
        path: "bomRows.synthetic.componentRef",
        message: "<stale component>",
        nextAction: "<correct it>",
      }],
    };
    const html = renderTechPackOperationEditor({ record, referenceReconciliation: withFinding });
    expect(html).toContain("Pattern pieces and seams");
    expect(html).toContain("data-t03-component-id=");
    expect(html).toContain("data-t03-seam-id=");
    expect(html).toContain("&lt;Front&gt;");
    expect(html).toContain("&lt;stale component&gt;");
    expect(html).not.toContain("<stale component>");
    expect(html).toContain("Use the lowercase IDs shown here in construction details.");
    expect(html).toContain("Other values stay labelled by where they came from.");

    const cleanHtml = renderTechPackOperationEditor({ record, referenceReconciliation: reconciliation });
    expect(cleanHtml).toContain("data-t03-reference-clean");

    const unavailable = buildTechPackReferenceReconciliation(record, null, STANDARD_M, {}, null);
    const unavailableHtml = renderTechPackOperationEditor({ record, referenceReconciliation: unavailable });
    expect(unavailableHtml).toContain("No pattern pieces to list.");
    expect(unavailableHtml).toContain("No seams to list.");
    expect(unavailableHtml).toContain('data-t03-reference-status="UNSUPPORTED"');

    const unresolvedRecord = {
      ...record,
      operationData: { schemaVersion: 2 as const, recipeId: "tee" as const, operations: [unresolvedTechPackOperation("operation-shell")] },
    };
    expect(renderTechPackOperationEditor({ record: unresolvedRecord })).toContain("Choose an origin to name this construction detail");
  });
});

function renderedHost(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

describe("T03 on-demand finding detail", () => {
  it("keeps counts and parse errors visible while per-item findings wait in a closed disclosure", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const data = { schemaVersion: 2 as const, recipeId: "tee" as const, operations: [unresolvedTechPackOperation("hem-body")] };
    const validation = evaluateTechPackOperationRecordSet(data);
    expect(validation.findings.length).toBeGreaterThan(1);
    const section = renderedHost(renderTechPackOperationEditor({ record: { ...record, operationData: data }, validation }))
      .querySelector<HTMLElement>(".t03-validation")!;
    const counts = section.querySelector("[data-t03-validation-counts]")!;
    expect(counts.textContent).toContain(`Source unknown ${validation.counts.UNRESOLVED}`);
    expect(counts.closest("details")).toBeNull();
    const details = section.querySelector<HTMLDetailsElement>("details[data-t03-finding-details]")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.textContent).toBe(`Review construction notes (${validation.findings.length})`);
    const items = [...details.querySelectorAll(".t03-validation-findings > li")];
    expect(items).toHaveLength(validation.findings.length);
    validation.findings.forEach((finding, index) => {
      expect(items[index]!.getAttribute("data-t03-finding")).toBe(finding.status);
      expect(items[index]!.textContent).not.toMatch(/facts\.|operations\./);
      expect(items[index]!.textContent).toContain(`: ${finding.message}`);
      expect(items[index]!.textContent).toContain(`Next: ${finding.nextAction}`);
    });
    expect(section.querySelectorAll("[data-t03-finding]")).toHaveLength(items.length);

    const live = document.createElement("section");
    live.className = "t03-validation";
    live.innerHTML = renderTechPackOperationValidation(null, "Invalid <JSON>");
    const alert = live.querySelector(".t03-validation-error[role=alert]")!;
    expect(alert.textContent).toBe("Invalid <JSON>");
    expect(alert.closest("details")).toBeNull();
    expect(live.querySelector("details")).toBeNull();
    live.innerHTML = renderTechPackOperationValidation({ findings: [], counts: { ...validation.counts, UNRESOLVED: 0, ABSENT: 0 } }, null);
    expect(live.querySelector("[data-t03-validation-counts]")!.textContent).toContain("Not provided 0");
    expect(live.querySelector("details")).toBeNull();
  });

  it("keeps reference corrections visible and moves the ID inventory and qualification behind 'Pattern reference details'", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const recipe = GARMENTS.find((item) => item.name === "tee")!;
    const reconciliation = buildTechPackReferenceReconciliation(record, recipe, STANDARD_M, {}, null);
    const finding = { code: "SYNTHETIC_UNKNOWN", status: "UNKNOWN" as const, path: "operations.hem.componentRefs", message: "Unknown component front-x.", nextAction: "Use a listed component ID." };
    const section = renderedHost(renderTechPackOperationEditor({ record, referenceReconciliation: { ...reconciliation, findings: [finding] } }))
      .querySelector<HTMLElement>(".t03-reference-reconciliation")!;
    const correction = section.querySelector("[data-t03-reference-code=SYNTHETIC_UNKNOWN]")!;
    // The step is named for the maker (this step is not in the record, so it is a construction step); the stable
    // path stays on the row for the exchange data, not in the words.
    expect(correction.textContent).toContain("Construction step · pattern pieces: Unknown component front-x. Next: Use a listed component ID.");
    expect(correction.textContent).not.toContain("operations.hem");
    expect(correction.getAttribute("data-t03-reference-path")).toBe("operations.hem.componentRefs");
    expect(correction.closest("details")).toBeNull();
    const details = section.querySelector<HTMLDetailsElement>("details[data-t03-reference-details]")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.textContent).toBe("Piece and seam IDs");
    expect(details.querySelectorAll("[data-t03-component-id]")).toHaveLength(reconciliation.inventory.components.length);
    expect(details.querySelectorAll("[data-t03-seam-id]")).toHaveLength(reconciliation.inventory.seams.length);
    expect(details.textContent).toContain("Use the lowercase IDs shown here");
    expect(details.textContent).toContain("Material rows use the piece key beside each piece.");

    const clean = renderedHost(renderTechPackOperationEditor({ record, referenceReconciliation: reconciliation }))
      .querySelector("[data-t03-reference-clean]")!;
    expect(clean.textContent).toBe("Pattern piece and seam references match this pattern.");
    expect(clean.closest("details")).toBeNull();
  });
});

describe("T03 structured operation fields", () => {
  it("renders operation fields from the draft text with the JSON route behind a closed disclosure", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const draft = JSON.stringify({ schemaVersion: 2, recipeId: "tee", operations: [unresolvedTechPackOperation("hem-body")] }, null, 2);
    const saved = { schemaVersion: 2 as const, recipeId: "tee" as const, operations: [unresolvedTechPackOperation("saved-op")] };
    const html = renderTechPackOperationEditor({ record: { ...record, operationData: saved }, operationsJsonDraft: draft });
    expect(html).toContain('data-professional-kind="operations" data-professional-record="hem-body" data-professional-path="name.status"');
    expect(html).toContain('data-t03-action="remove-operation" data-t03-operation-id="hem-body"');
    expect(html).not.toContain("saved-op");
    expect(html).toContain('<details class="pf-advanced" data-t03-advanced><summary>Advanced: edit construction details as JSON</summary>');
    expect(html).toContain(`aria-describedby="project-t03-schema">${draft.replace(/"/g, "&quot;")}</textarea>`);
  });

  it("opens the repair route for an unreadable draft and disables the JSON route when busy", () => {
    const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const html = renderTechPackOperationEditor({ record, operationsJsonDraft: "{ not json", disabled: true });
    expect(html).toContain("data-t03-advanced open>");
    expect(html).toContain('data-professional-repair="json"');
    expect(html).toContain('aria-describedby="project-t03-schema" disabled>{ not json</textarea>');
  });

  it("re-renders parsed operation rows for live validation updates", () => {
    expect(renderTechPackOperationRows({ schemaVersion: 2, recipeId: "tee", operations: [] })).toContain("data-t03-empty");
    const rows = renderTechPackOperationRows({ schemaVersion: 1, recipeId: "tee", operations: [unresolvedTechPackOperation("hem-body")] }, true);
    expect(rows).toContain('data-professional-record="hem-body" data-professional-path="name.status" disabled');
    expect(rows).not.toContain('value="RECIPE_DEFAULT"');
  });
});

describe("T03 findings name their step, material row, piece and seam", () => {
  const decision = <T,>(value: T) => ({ status: "USER_DECISION" as const, value, rationale: "Fixture." });
  it("writes where a reference finding points in the maker's words and keeps the stable path beside it", () => {
    const base = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
    const recipe = GARMENTS.find((item) => item.name === "tee")!;
    const step = {
      id: "join-shoulders", name: decision("Join shoulders"), sequence: decision(3),
      componentRefs: decision(["no-such-piece"]), seamRefs: decision(["no-such-seam"]), facts: [],
    };
    const record = { ...base, operationData: { schemaVersion: 2 as const, recipeId: "tee" as const, operations: [step] } };
    const reconciliation = buildTechPackReferenceReconciliation(record, recipe, STANDARD_M, {}, record.operationData);
    const section = renderedHost(renderTechPackOperationEditor({ record, referenceReconciliation: reconciliation }))
      .querySelector<HTMLElement>(".t03-reference-findings")!;
    const rows = Object.fromEntries([...section.querySelectorAll("li")].map((row) => [row.getAttribute("data-t03-reference-path"), row.textContent]));
    expect(rows["operations.join-shoulders.componentRefs.0"]).toContain('Step 3 "Join shoulders" · pattern pieces (piece 1): "no-such-piece" is not a piece in this pattern.');
    expect(rows["operations.join-shoulders.seamRefs.0"]).toContain('Step 3 "Join shoulders" · seams (seam 1): "no-such-seam" is not a seam in this pattern.');
    expect(section.textContent).not.toMatch(/operations\.|componentRefs|seamRefs/);
  });

  it("names a matched piece by its pattern name, never its role key, and a material row by its number", () => {
    const base = createEmptyTechPackRecord(STYLE_ID, "woven-shirt", NOW, NOW);
    const recipe = GARMENTS.find((item) => item.name === "woven-shirt")!;
    const inventory = buildTechPackReferenceReconciliation(base, recipe, STANDARD_M, {}, null).inventory;
    const component = inventory.components[0]!;
    const row = { id: "row-a", componentRef: { ...base.bomRows[0]?.componentRef, value: component.id, provenance: "USER_ENTERED" } } as never;
    const record = { ...base, bomRows: [row] };
    const text = renderedHost(renderTechPackOperationEditor({ record, referenceReconciliation: buildTechPackReferenceReconciliation(record, recipe, STANDARD_M, {}, null) })).textContent!;
    expect(text).toContain(`This matches the pattern piece "${component.pieceName}".`);
    expect(component.role).not.toBe(component.pieceName);
    expect(text).not.toContain(`"${component.role}"`);
  });
});

it("puts faulty saved piece and seam references into maker-facing findings with a repair action", () => {
  const record = createEmptyTechPackRecord(STYLE_ID, "tee", NOW, NOW);
  const recipe = GARMENTS.find((item) => item.name === "tee")!;
  const block = recipe.draft(STANDARD_M, {});
  const damaged = { ...recipe, draft: () => ({ ...block, roles: { ...block.roles, "!": { ...block.roles.front!, name: "Unnamed sample panel" }, "#": { ...block.roles.front!, name: "" } },
    stitches: [...block.stitches, { ...block.stitches[0]!, label: "", b: { edges: [] } }] }) };
  const reconciliation = buildTechPackReferenceReconciliation(record, damaged, STANDARD_M, {}, null);
  const host = renderedHost(renderTechPackOperationEditor({ record, referenceReconciliation: reconciliation }));
  const component = host.querySelector('[data-t03-reference-code="MALFORMED_COMPONENT_ID"]')!;
  expect(component.textContent).toContain('Pattern piece "Unnamed sample panel"');
  expect(component.textContent).toContain("Next: This is a pattern fault");
  // A piece with no name at all is still named, from its key in words, never as an empty pair of quotes.
  const unnamed = [...host.querySelectorAll('[data-t03-reference-code="MALFORMED_COMPONENT_ID"]')].find((row) => row.getAttribute("data-t03-reference-path") === "pattern.components.#")!;
  expect(unnamed.textContent).toMatch(/Pattern piece "[^"]+" (cannot be given an ID|This)/);
  expect(unnamed.textContent).not.toContain('Pattern piece ""');
  const seam = host.querySelector('[data-t03-reference-code="MALFORMED_SEAM_ID"]')!;
  expect(seam.textContent).toContain('Seam "without a name"');
  expect(seam.textContent).toContain("report it");
  expect(host.querySelector("[data-t03-reference-details]")).not.toBeNull();
});

it("words a finding by where it points, and keeps an unrecognised path exactly as it was saved", () => {
  const counts = { ABSENT: 0, UNRESOLVED: 4, CONFLICT: 0, RECIPE_DEFAULT: 0, ESTIMATE: 0, USER_DECISION: 0, SOURCE_CONFIRMED: 0 };
  const finding = (operationId: string | null, path: string) => ({ operationId, path, status: "UNRESOLVED" as const, message: `Check ${path}.`, nextAction: "Fix it." });
  const data = { schemaVersion: 2 as const, recipeId: "tee" as const, operations: [unresolvedTechPackOperation("hem-body")] };
  const html = renderTechPackOperationValidation({
    counts, findings: [finding("hem-body", "facts"), finding(null, "bomRows.row-a"), finding(null, "recipeId"), finding(null, "operationData.recipeId"), finding(null, "stitchLength")],
  }, null, data, null);
  const rows = [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("li")].map((row) => row.textContent);
  expect(rows[0]).toContain("Construction step · details: Check facts.");
  expect(rows[1]).toContain("Material row · pattern piece: Check bomRows.row-a.");
  expect(rows[2]).toContain("Garment: Check recipeId.");
  expect(rows[3]).toContain("Garment: Check operationData.recipeId.");
  expect(rows[4]).toContain("stitchLength: Check stitchLength.");
});
