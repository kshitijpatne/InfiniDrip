// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  calculateScenarioDraft,
  reduceScenarioDrafts,
  renderScenarioEditor,
  updateScenarioEditorControls,
} from "./scenario-editor";
import type { CollectionRecord } from "./collection-records";
import type { ScenarioRecord } from "./scenario-records";

const PROJECT = "a02b8322-8f57-46bb-9d16-16ac1fcf6811";
const COLLECTION = "b02b8322-8f57-46bb-9d16-16ac1fcf6811";
const VARIANT = "c02b8322-8f57-46bb-9d16-16ac1fcf6811";
const TIME = "2026-09-24T16:00:00.000Z";
let sequence = 10;
const uuid = () => `00000000-0000-4000-8000-${String(sequence++).padStart(12, "0")}`;
const provenance = { kind: "user-input", sourceLabel: "Plan", asOf: "2026-09-01", validThrough: "2026-10-01" };
const scope = { kind: "order", styleId: "", skuId: "", colorwayId: "", variantId: "" };

function collection(): CollectionRecord {
  return {
    schemaVersion: 1,
    id: COLLECTION,
    projectId: PROJECT,
    name: "Spring line",
    createdAt: TIME,
    updatedAt: TIME,
    revision: 1,
    skus: [{
      id: "d02b8322-8f57-46bb-9d16-16ac1fcf6811",
      code: "TEE",
      name: "Tee",
      styleId: "e02b8322-8f57-46bb-9d16-16ac1fcf6811",
      styleRevisionId: "f02b8322-8f57-46bb-9d16-16ac1fcf6811",
      sizePlan: { id: "11000000-0000-4000-8000-000000000001", name: "Core", sizeIds: ["M"] },
      colorways: [{ id: "12000000-0000-4000-8000-000000000001", name: "Ink", sourceColorwayId: "13000000-0000-4000-8000-000000000001" }],
      variants: [{ id: VARIANT, skuCode: "TEE-M-INK", sizeId: "M", colorwayId: "12000000-0000-4000-8000-000000000001" }],
    }],
    sharedMaterialGroups: [],
  };
}

function scenario(overrides: Partial<ScenarioRecord> = {}): ScenarioRecord {
  return {
    schemaVersion: 1,
    id: "14000000-0000-4000-8000-000000000001",
    projectId: PROJECT,
    collectionId: COLLECTION,
    name: "Plan A",
    revision: 1,
    createdAt: TIME,
    updatedAt: TIME,
    evaluationDate: "2026-09-24",
    currencyCode: "USD",
    units: [{ id: "15000000-0000-4000-8000-000000000001", variantId: VARIANT, units: "bad", provenance }],
    prices: [{ id: "16000000-0000-4000-8000-000000000001", variantId: VARIANT, amount: "12.50", currencyCode: "USD", provenance }],
    costs: [{ id: "17000000-0000-4000-8000-000000000001", variantId: VARIANT, amount: "4.00", currencyCode: "USD", provenance }],
    moqs: [{ id: "18000000-0000-4000-8000-000000000001", scope, unit: "garment", minimumUnits: "5", provenance }],
    capacityDelivery: [{
      id: "19000000-0000-4000-8000-000000000001", scope, unitsPerPeriod: "100", periodUnit: "calendar-week",
      minimumPeriods: "1", maximumPeriods: "2", provenance,
    }],
    ...overrides,
  };
}

describe("scenario editor and calculation adapter", () => {
  it("keeps raw invalid input blocked and calculates corrected numeric and decimal values", () => {
    const invalid = scenario();
    const blocked = calculateScenarioDraft(invalid, [collection()]);
    expect(blocked?.state).toBe("blocked");
    expect(blocked?.blockers.map((item) => item.code)).toContain("PLANNED_UNITS_INVALID");
    const corrected = { ...invalid, units: [{ ...invalid.units[0]!, units: "10" }] };
    const result = calculateScenarioDraft(corrected, [collection()]);
    expect(result).toMatchObject({ state: "complete", financialSummary: { totalUnits: "10", totalPrice: "125", totalCost: "40", totalMargin: "85" } });
    expect(calculateScenarioDraft(corrected, [])).toBeNull();
    expect(calculateScenarioDraft({ ...corrected, evaluationDate: "bad" }, [collection()])?.blockers.map((item) => item.code))
      .toContain("EVALUATION_DATE_INVALID");
    expect(calculateScenarioDraft({
      ...corrected, units: [{ ...corrected.units[0]!, units: "9007199254740992" }],
    }, [collection()])?.blockers.map((item) => item.code)).toContain("PLANNED_UNITS_INVALID");
  });

  it("renders project-owned controls, exact raw values, result blockers, constraints and orphan repair choices", () => {
    const value = scenario({ name: "<Plan>" });
    const html = renderScenarioEditor({ scenarios: [value], savedScenarios: [], collections: [collection()] });
    expect(html).toContain("Scenario planner");
    expect(html).toContain("&lt;Plan&gt;");
    expect(html).toContain("PLANNED_UNITS_INVALID");
    expect(html).toContain("data-se-row-kind=\"capacityDelivery\"");
    expect(html).toContain("data-se-nested=\"scope\"");
    expect(html).toContain("data-se-nested=\"provenance\"");
    expect(renderScenarioEditor({
      scenarios: [{ ...value, collectionId: "22000000-0000-4000-8000-000000000001" }],
      savedScenarios: [], collections: [], disabled: true,
    })).toContain("Unavailable collection");
    expect(renderScenarioEditor({
      scenarios: [{ ...value, collectionId: "22000000-0000-4000-8000-000000000001" }],
      savedScenarios: [], collections: [collection()],
    })).toContain("Unresolved saved ID");
    expect(renderScenarioEditor({ scenarios: [], savedScenarios: [], collections: [] })).toContain("No scenarios saved");
    expect(renderScenarioEditor({
      scenarios: [value], savedScenarios: [], collections: [{ ...collection(), name: "" }],
    })).toContain("Unnamed collection");
    expect(renderScenarioEditor({
      scenarios: [{ ...value, moqs: [{ ...value.moqs[0]!, scope: { ...scope, kind: "future-scope" } }] }],
      savedScenarios: [], collections: [collection()],
    })).toContain("Unsupported saved value · future-scope");
    expect(renderScenarioEditor({
      scenarios: [scenario({ name: "" })], savedScenarios: [], collections: [collection()],
    })).toContain("Untitled scenario");
    expect(renderScenarioEditor({
      scenarios: [{ ...value, revision: 0 }], savedScenarios: [], collections: [collection()],
    })).toContain('class="scenario-validation"');
    expect(renderScenarioEditor({
      scenarios: [value, { ...value, name: "Duplicate identity" }], savedScenarios: [], collections: [collection()],
    })).toContain('class="scenario-validation"');
  });

  it("offers every supported choice in plain words and keeps unsupported saved values and impossible dates exactly as stored", () => {
    const base = scenario();
    const value = scenario({
      name: "<b>Plan</b>",
      evaluationDate: "2026-02-30",
      units: [{ ...base.units[0]!, units: "10", provenance: { ...provenance, kind: "supplier-email", sourceLabel: "<img src=x>", asOf: "2026-02-30" } }],
      moqs: [{ ...base.moqs[0]!, unit: "carton" }],
      capacityDelivery: [{ ...base.capacityDelivery[0]!, periodUnit: "fortnight" }],
    });
    const root = document.createElement("div");
    root.innerHTML = renderScenarioEditor({ scenarios: [value], savedScenarios: [value], collections: [collection()] });
    const control = <T extends Element>(kind: string, field: string, nested = "") =>
      root.querySelector<T>(`[data-se-row-kind="${kind}"][data-se-field="${field}"]${nested ? `[data-se-nested="${nested}"]` : ":not([data-se-nested])"}`)!;
    const options = (select: HTMLSelectElement) => [...select.options].map((option) => [option.value, option.textContent]);

    const period = control<HTMLSelectElement>("capacityDelivery", "periodUnit");
    expect(options(period)).toEqual([["", "Choose…"], ["fortnight", "Unsupported saved value · fortnight"],
      ["calendar-day", "Calendar day"], ["calendar-week", "Calendar week"]]);
    expect(period.value).toBe("fortnight");
    expect(period.getAttribute("aria-invalid")).toBe("true");
    const sourceType = control<HTMLSelectElement>("units", "kind", "provenance");
    expect(options(sourceType)).toEqual([["", "Choose…"], ["supplier-email", "Unsupported saved value · supplier-email"],
      ["user-input", "Your input"], ["estimate", "Estimate"], ["transcribed-source", "Copied from a source document"]]);
    expect(sourceType.value).toBe("supplier-email");
    expect(options(control<HTMLSelectElement>("moqs", "unit"))).toEqual([["", "Choose…"],
      ["carton", "Unsupported saved value · carton"], ["garment", "Garments"]]);
    const level = control<HTMLSelectElement>("moqs", "kind", "scope");
    expect(options(level)).toEqual([["", "Choose…"], ["order", "Whole order"], ["styleId", "Style"], ["sku", "SKU"],
      ["colorway", "Colorway"], ["variant", "Variant"]]);
    expect(level.value).toBe("order");
    expect(level.hasAttribute("aria-invalid")).toBe(false);
    expect(control<HTMLSelectElement>("prices", "kind", "provenance").value).toBe("user-input");

    const asOf = control<HTMLInputElement>("units", "asOf", "provenance");
    expect(asOf.type).toBe("text");
    expect(asOf.value).toBe("2026-02-30");
    expect(root.querySelector<HTMLInputElement>('[data-se-field="evaluationDate"]')!.value).toBe("2026-02-30");
    expect(control<HTMLInputElement>("units", "sourceLabel", "provenance").value).toBe("<img src=x>");
    expect(root.querySelector("img, b")).toBeNull();
    expect(root.querySelector("h4")!.textContent).toBe("<b>Plan</b>");

    const labels = [...root.querySelectorAll("label")].map((label) => label.firstChild!.textContent!.trim());
    for (const internal of ["unit", "units", "minimumUnits", "kind", "sourceLabel", "asOf", "validThrough", "unitsPerPeriod",
      "periodUnit", "minimumPeriods", "maximumPeriods", "amount", "currencyCode", "Scope kind", "Variant reference"]) {
      expect(labels).not.toContain(internal);
    }
    expect(labels).toEqual(expect.arrayContaining(["Planned units", "Unit price", "Unit cost", "Currency code", "Minimum counted in",
      "Minimum units", "Units per period", "Period", "Shortest delivery (periods)", "Longest delivery (periods)", "Source type",
      "Source name", "As of (YYYY-MM-DD)", "Valid through (YYYY-MM-DD, optional)", "Level", "Variant", "Evaluation date (YYYY-MM-DD)"]));

    const correction = (ownerId: string) => root.querySelector<HTMLElement>(`[data-scenario-correction="${ownerId}"]`)!;
    expect(correction(value.id).hidden).toBe(false);
    expect(correction(value.id).textContent).toContain("Enter an exact Gregorian date in YYYY-MM-DD form.");
    expect(correction(value.units[0]!.id).textContent).toContain("Needs correction:");
    expect(correction(value.moqs[0]!.id).textContent).toContain("Only a garment-unit minimum can be compared");
    expect(correction(value.capacityDelivery[0]!.id).textContent).toContain("Choose calendar-day or calendar-week.");
    expect(correction(value.prices[0]!.id).textContent).toContain("valid Gregorian dates");
    expect(root.querySelector(`#scenario-correction-${value.units[0]!.id}`)?.closest("fieldset")
      ?.getAttribute("aria-describedby")).toBe(`scenario-correction-${value.units[0]!.id}`);
    const result = root.querySelector<HTMLElement>("[data-scenario-result]")!;
    expect(result.textContent).toContain("Evaluation date: Enter an exact Gregorian date");
    expect(result.querySelector(".scenario-technical code")?.textContent).toBe("evaluationDate");
    expect(root.querySelector(".scenario-source-help summary")?.textContent).toBe("About sources and dates");

    const repaired = { ...value, evaluationDate: "2026-09-24", capacityDelivery: [{ ...value.capacityDelivery[0]!, periodUnit: "calendar-week" }] };
    updateScenarioEditorControls(root, [repaired], [collection()], [value], false);
    expect(correction(value.id).hidden).toBe(true);
    expect(correction(value.capacityDelivery[0]!.id).textContent).not.toContain("Choose calendar-day or calendar-week.");
    expect(correction(value.prices[0]!.id).hidden).toBe(true);
    expect(correction(value.units[0]!.id).hidden).toBe(false);
    expect(period.value).toBe("fortnight");
    updateScenarioEditorControls(document.createElement("div"), [repaired], [collection()], [value], false);
  });

  it("names calculator locations, outcomes and source states in plain words", () => {
    const base = scenario();
    const source = (kind: string, asOf: string, validThrough: string) => ({ ...provenance, kind, asOf, validThrough });
    const plan = scenario({
      units: [{ ...base.units[0]!, units: "10", provenance: source("estimate", "2026-09-01", "") }],
      prices: [{ ...base.prices[0]!, provenance: source("transcribed-source", "2026-01-01", "2026-02-01") }],
      moqs: [{ ...base.moqs[0]!, minimumUnits: "50" }],
      capacityDelivery: [{ ...base.capacityDelivery[0]!, unitsPerPeriod: "4", minimumPeriods: "1", maximumPeriods: "3" }],
    });
    const html = renderScenarioEditor({ scenarios: [plan], savedScenarios: [], collections: [collection()] });
    expect(html).toContain("Below minimum · 10 planned / 50 minimum");
    expect(html).toContain("Fits only the longest delivery window · 10 planned · Calendar week rate");
    expect(html).toContain("Quantity row 1 · no valid-through date");
    expect(html).toContain("Price row 1 · stale");
    expect(html).toContain("Cost row 1 · current");
    const tooSlow = renderScenarioEditor({ scenarios: [{ ...plan, capacityDelivery: [{ ...plan.capacityDelivery[0]!, unitsPerPeriod: "1", periodUnit: "calendar-day" }] }],
      savedScenarios: [], collections: [collection()] });
    expect(tooSlow).toContain("Exceeds the longest delivery window · 10 planned · Calendar day rate");
    const fits = renderScenarioEditor({ scenarios: [{ ...plan, moqs: [{ ...plan.moqs[0]!, minimumUnits: "5" }],
      capacityDelivery: [{ ...plan.capacityDelivery[0]!, unitsPerPeriod: "100" }] }], savedScenarios: [], collections: [collection()] });
    expect(fits).toContain("Meets minimum · 10 planned / 5 minimum");
    expect(fits).toContain("Fits the shortest delivery window");

    const missing = renderScenarioEditor({ scenarios: [{ ...plan, moqs: [], capacityDelivery: [],
      units: [{ ...plan.units[0]!, provenance: source("", "", "") }] }], savedScenarios: [], collections: [collection()] });
    expect(missing).toContain("Minimum orders: ");
    expect(missing).toContain("Capacity and delivery: ");
    expect(missing).toContain("Quantity row 1 · needs correction");
    const noVariants = renderScenarioEditor({ scenarios: [plan], savedScenarios: [], collections: [{ ...collection(), skus: [] }] });
    expect(noVariants).toContain("Collection: Add at least one collection variant");
    expect(noVariants).toContain("Minimum order row 1 · needs correction");
    expect(noVariants).toContain("Capacity and delivery row 1 · needs correction");
    const badCurrency = renderScenarioEditor({ scenarios: [{ ...plan, currencyCode: "usd" }], savedScenarios: [], collections: [collection()] });
    expect(badCurrency).toContain("Scenario currency: ");
  });

  it("omits the source-status section when the calculation has no source-backed rows", () => {
    const empty = scenario({ units: [], prices: [], costs: [], moqs: [], capacityDelivery: [] });
    const html = renderScenarioEditor({ scenarios: [empty], savedScenarios: [], collections: [collection()] });
    expect(html).not.toContain("<h5>Source status</h5>");
  });

  it("reduces top-level and nested raw field edits without touching other scenarios", () => {
    const first = scenario();
    const second = scenario({ id: "23000000-0000-4000-8000-000000000001", name: "Other" });
    const secondUnit = { ...first.units[0]!, id: "24000000-0000-4000-8000-000000000001" };
    const withTwoUnits = { ...first, units: [first.units[0]!, secondUnit] };
    const untouched = reduceScenarioDrafts([withTwoUnits], {
      type: "update-row", scenarioId: first.id, rowKind: "units", rowId: first.units[0]!.id, field: "units", value: "12",
    });
    expect(untouched[0]?.units[1]).toBe(secondUnit);
    const updated = reduceScenarioDrafts([first, second], { type: "update", scenarioId: first.id, field: "evaluationDate", value: "raw-date" });
    expect(updated[0]?.evaluationDate).toBe("raw-date");
    expect(updated[1]).toBe(second);
    expect(reduceScenarioDrafts([first], { type: "update", scenarioId: first.id, field: "unsupported", value: "x" })[0]).toBe(first);
    const rowEdit = reduceScenarioDrafts([first], {
      type: "update-row", scenarioId: first.id, rowKind: "units", rowId: first.units[0]!.id, field: "units", value: "10",
    });
    expect(rowEdit[0]?.units[0]?.units).toBe("10");
    const provenanceEdit = reduceScenarioDrafts([first], {
      type: "update-row", scenarioId: first.id, rowKind: "units", rowId: first.units[0]!.id,
      field: "sourceLabel", value: "Updated source", nested: "provenance",
    });
    expect(provenanceEdit[0]?.units[0]?.provenance.sourceLabel).toBe("Updated source");
    const scopeEdit = reduceScenarioDrafts([first], {
      type: "update-row", scenarioId: first.id, rowKind: "moqs", rowId: first.moqs[0]!.id,
      field: "kind", value: "variant", nested: "scope",
    });
    expect(scopeEdit[0]?.moqs[0]?.scope.kind).toBe("variant");
  });

  it("adds and removes constraint rows, scenarios, and missing collection variants immutably", () => {
    const first = scenario({ units: [], prices: [], costs: [], moqs: [], capacityDelivery: [] });
    const moq = { id: uuid(), scope, unit: "", minimumUnits: "", provenance: { kind: "", sourceLabel: "", asOf: "", validThrough: "" } };
    const capacity = {
      id: uuid(), scope, unitsPerPeriod: "", periodUnit: "", minimumPeriods: "", maximumPeriods: "",
      provenance: { kind: "", sourceLabel: "", asOf: "", validThrough: "" },
    };
    const withMoq = reduceScenarioDrafts([first], { type: "add-moq", scenarioId: first.id, row: moq });
    const withCapacity = reduceScenarioDrafts(withMoq, { type: "add-capacity-delivery", scenarioId: first.id, row: capacity });
    expect(withCapacity[0]?.moqs).toEqual([moq]);
    expect(withCapacity[0]?.capacityDelivery).toEqual([capacity]);
    expect(reduceScenarioDrafts(withCapacity, {
      type: "delete-row", scenarioId: first.id, rowKind: "moqs", rowId: moq.id,
    })[0]?.moqs).toEqual([]);
    expect(reduceScenarioDrafts(withCapacity, { type: "delete", scenarioId: first.id })).toEqual([]);
    const withVariants = reduceScenarioDrafts([first], {
      type: "add-missing", scenarioId: first.id, collection: collection(), projectScenarios: [first], uuid,
    });
    expect(withVariants[0]?.units).toHaveLength(1);
    expect(withVariants[0]?.prices).toHaveLength(1);
    expect(withVariants[0]?.costs).toHaveLength(1);

    const capped = scenario({
      units: Array.from({ length: 500 }, (_, index) => ({
        id: `25000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        variantId: "removed-variant", units: "", provenance,
      })),
      prices: [], costs: [], moqs: [], capacityDelivery: [],
    });
    const rejectedAdd = reduceScenarioDrafts([capped], {
      type: "add-missing", scenarioId: capped.id, collection: collection(), projectScenarios: [capped], uuid,
    });
    expect(rejectedAdd[0]).toBe(capped);
  });

  it("disables the Add MOQ control at the per-list row limit", () => {
    const baseline = scenario();
    const moqTemplate = baseline.moqs[0]!;
    const capped = {
      ...baseline,
      units: [],
      prices: [],
      costs: [],
      capacityDelivery: [],
      moqs: Array.from({ length: 500 }, () => ({ ...moqTemplate, id: uuid() })),
    };
    const root = document.createElement("div");
    root.innerHTML = renderScenarioEditor({
      scenarios: [capped],
      savedScenarios: [capped],
      collections: [collection()],
    });

    expect(root.querySelector<HTMLButtonElement>("[data-scenario-action='add-moq']")?.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>("[data-scenario-action='add-capacity-delivery']")?.disabled).toBe(false);
  });

  it("refreshes only calculation output and save/discard state after raw inputs change", () => {
    const first = scenario();
    const root = document.createElement("div");
    root.innerHTML = renderScenarioEditor({ scenarios: [first], savedScenarios: [first], collections: [collection()] });
    const changed = { ...first, units: [{ ...first.units[0]!, units: "10" }] };
    updateScenarioEditorControls(root, [changed], [collection()], [first], false);
    expect(root.querySelector("[data-scenario-action='save']")?.hasAttribute("disabled")).toBe(false);
    expect(root.querySelector("[data-scenario-action='discard']")?.hasAttribute("disabled")).toBe(false);
    expect(root.querySelector("[data-scenario-result]")?.textContent).toContain("Total margin");
    updateScenarioEditorControls(root, [changed], [collection()], [first], true);
    expect(root.querySelector("[data-scenario-action='save']")?.hasAttribute("disabled")).toBe(true);
    updateScenarioEditorControls(root, [first], [collection()], [first], false);
    expect(root.querySelector("[data-scenario-action='save']")?.hasAttribute("disabled")).toBe(true);

    const duplicateRoot = document.createElement("div");
    const duplicate = { ...first, name: "Duplicate identity" };
    duplicateRoot.innerHTML = renderScenarioEditor({ scenarios: [first], savedScenarios: [], collections: [collection()] });
    updateScenarioEditorControls(duplicateRoot, [first, duplicate], [collection()], [], false);
    expect(duplicateRoot.querySelector("[data-scenario-action='save']")?.hasAttribute("disabled")).toBe(true);
    updateScenarioEditorControls(duplicateRoot, [{ ...first, revision: 0 }], [collection()], [], false);
    expect(duplicateRoot.querySelector("[data-scenario-action='save']")?.hasAttribute("disabled")).toBe(true);
    updateScenarioEditorControls(duplicateRoot, [], [collection()], [], false);
    expect(duplicateRoot.querySelector("[data-scenario-action='save']")?.hasAttribute("disabled")).toBe(true);
  });
});
