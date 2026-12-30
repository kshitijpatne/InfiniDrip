// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  ProfessionalDraftEditError,
  editProfessionalJsonDraft,
  professionalRecordCount,
  pruneProfessionalOrigins,
  renderProfessionalDraft,
  renderProfessionalRecords,
  type ProfessionalKind,
  type ProfessionalOriginMemory,
} from "./professional-fields";
import { parseTechPackPomDefinitionSet } from "./tech-pack-pom-records";
import { parseTechPackOperationRecordSet, unresolvedTechPackOperation } from "./tech-pack-operation-records";

const unresolved = (reason: string) => ({ status: "UNRESOLVED", value: null, unresolvedReason: reason, nextAction: "Find a source." });

function pomDefinition(id: string, label = "Chest width") {
  return {
    id, label, unit: "cm",
    method: unresolved("No method yet."), landmarks: unresolved("No landmarks yet."), tolerance: unresolved("No tolerance yet."),
    sizeRangeSource: unresolved("No range yet."), gradeRuleSource: unresolved("No grade rule yet."),
  };
}

const pomDraft = (definitions: unknown[] = [pomDefinition("chest-width")]) =>
  JSON.stringify({ schemaVersion: 1, recipeId: "tee", definitions }, null, 2);
const operationsDraft = (operations: unknown[] = [unresolvedTechPackOperation("join-side")], schemaVersion = 2) =>
  JSON.stringify({ schemaVersion, recipeId: "tee", operations }, null, 2);

function apply(json: string, kind: ProfessionalKind, id: string, edits: ReadonlyArray<readonly [string, string?]>): string {
  return edits.reduce((draft, [path, raw = ""]) => editProfessionalJsonDraft(draft, kind, id, path, raw), json);
}

it("leaves construction references unchanged when an open picker outlives their origin", () => {
  const authored = apply(operationsDraft(), "operations", "join-side", [
    ["componentRefs.status", "USER_DECISION"], ["componentRefs.value", "back"], ["componentRefs.rationale", "Main fabric"],
  ]);
  const append = (draft: string, origin: string) =>
    editProfessionalJsonDraft(draft, "operations", "join-side", "componentRefs.value", "front", undefined, origin);

  expect(() => append(authored, "RECIPE_DEFAULT")).toThrow("This reference field has changed.");
  const updated = append(authored, "USER_DECISION");
  expect(JSON.parse(updated).operations[0].componentRefs).toMatchObject({
    status: "USER_DECISION", value: ["back", "front"], rationale: "Main fabric",
  });
  expect(append(updated, "USER_DECISION")).toBe(updated);
});

function source(prefix: string): Array<readonly [string, string]> {
  return [[`${prefix}.uri`, "https://example.test/spec"], [`${prefix}.title`, "Brand spec v3"], [`${prefix}.locator`, "Table 2"]];
}

function mount(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  return host;
}

function control(host: HTMLElement, path: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  const found = host.querySelector<HTMLInputElement>(`[data-professional-path="${path}"]`);
  if (!found) throw new Error(`No control for ${path}`);
  return found;
}

describe("editProfessionalJsonDraft — POM definitions", () => {
  it("authors every supported POM fact through fields and passes the strict definition parser", () => {
    const edited = apply(pomDraft(), "pom", "chest-width", [
      ["label", "Body chest (finished)"], ["unit", "mm"],
      ["method.status", "SOURCE_CONFIRMED"], ["method.value.kind", "CLOSED_GIRTH"], ["method.value.instructions", "Measure 2 cm below armhole."],
      ...source("method.source"),
      ["landmarks.status", "SOURCE_CONFIRMED"], ["landmarks.value#add"], ["landmarks.value.0.id", "hps"], ["landmarks.value.0.label", "High point shoulder"],
      ...source("landmarks.source"),
      ["tolerance.status", "SOURCE_CONFIRMED"], ["tolerance.value.lowerDelta", "-1.25"], ["tolerance.value.upperDelta", "0.5"],
      ...source("tolerance.source"),
      ["sizeRangeSource.status", "SOURCE_CONFIRMED"], ["sizeRangeSource.value.rangeLabel", "Core"], ["sizeRangeSource.value.sizeIds", "S\nM\nL"],
      ["sizeRangeSource.value.baseSizeId", "M"], ...source("sizeRangeSource.source"),
      ["gradeRuleSource.status", "CONFLICT"], ...source("gradeRuleSource.sourceRefs.0"),
      ["gradeRuleSource.sourceRefs.1.uri", "docs/mill.md"], ["gradeRuleSource.sourceRefs.1.title", "Mill table"], ["gradeRuleSource.sourceRefs.1.locator", "p.4"],
      ["gradeRuleSource.unresolvedReason", "Mill and brand grade differ."],
    ]);
    const parsed = parseTechPackPomDefinitionSet(JSON.parse(edited));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const [definition] = parsed.value.definitions;
    expect(definition!.label).toBe("Body chest (finished)");
    expect(definition!.unit).toBe("mm");
    expect(definition!.tolerance).toMatchObject({ status: "SOURCE_CONFIRMED", value: { lowerDelta: -1.25, upperDelta: 0.5 } });
    expect(definition!.sizeRangeSource).toMatchObject({ value: { sizeIds: ["S", "M", "L"], baseSizeId: "M" } });
    expect(definition!.landmarks).toMatchObject({ value: [{ id: "hps", label: "High point shoulder" }] });
    expect(definition!.gradeRuleSource).toMatchObject({ status: "CONFLICT", nextAction: "Find a source.", unresolvedReason: "Mill and brand grade differ." });
  });

  it("keeps partial or non-finite numbers as raw draft text so strict parsing blocks Save", () => {
    const confirmed = apply(pomDraft(), "pom", "chest-width", [["tolerance.status", "SOURCE_CONFIRMED"]]);
    for (const [raw, stored] of [["-", "-"], ["", ""], ["1e400", "1e400"], ["1,5", "1,5"], [" -2 ", -2], ["0.30000000000000004", 0.30000000000000004], [".5", 0.5]] as const) {
      const edited = editProfessionalJsonDraft(confirmed, "pom", "chest-width", "tolerance.value.lowerDelta", raw);
      expect(JSON.parse(edited).definitions[0].tolerance.value.lowerDelta).toBe(stored);
    }
    const partial = editProfessionalJsonDraft(confirmed, "pom", "chest-width", "tolerance.value.lowerDelta", "-");
    expect(parseTechPackPomDefinitionSet(JSON.parse(partial)).ok).toBe(false);
    const host = mount(renderProfessionalDraft("pom", partial).html);
    const input = control(host, "tolerance.value.lowerDelta") as HTMLInputElement;
    expect(input.type).toBe("text");
    expect(input.value).toBe("-");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(host.querySelector(`#${input.getAttribute("aria-describedby")}`)?.textContent).toContain("Not a number yet: “-”");
    expect(host.querySelector<HTMLDetailsElement>('[data-professional-fact="tolerance"]')!.open).toBe(true);
    expect(control(host, "tolerance.value.upperDelta").getAttribute("aria-invalid")).toBe("true");
  });

  it("constructs each selected origin explicitly without inventing source metadata", () => {
    const confirmed = apply(pomDraft(), "pom", "chest-width", [["method.status", "SOURCE_CONFIRMED"], ...source("method.source")]);
    expect(editProfessionalJsonDraft(confirmed, "pom", "chest-width", "method.status", "SOURCE_CONFIRMED")).toBe(confirmed);
    const conflict = JSON.parse(editProfessionalJsonDraft(confirmed, "pom", "chest-width", "method.status", "CONFLICT")).definitions[0].method;
    expect(conflict).toEqual({
      status: "CONFLICT", value: null,
      sourceRefs: [{ uri: "https://example.test/spec", title: "Brand spec v3", locator: "Table 2" }, { uri: "", title: "", locator: "" }],
      unresolvedReason: "", nextAction: "",
    });
    const fromUnresolved = JSON.parse(editProfessionalJsonDraft(pomDraft(), "pom", "chest-width", "landmarks.status", "CONFLICT")).definitions[0].landmarks;
    expect(fromUnresolved.sourceRefs).toEqual([{ uri: "", title: "", locator: "" }, { uri: "", title: "", locator: "" }]);
    expect(fromUnresolved.unresolvedReason).toBe("No landmarks yet.");
    const backToConfirmed = JSON.parse(apply(pomDraft(), "pom", "chest-width", [["gradeRuleSource.status", "CONFLICT"], ["gradeRuleSource.status", "SOURCE_CONFIRMED"]]))
      .definitions[0].gradeRuleSource;
    expect(backToConfirmed).toEqual({ status: "SOURCE_CONFIRMED", value: { ruleId: "", version: "" }, source: { uri: "", title: "", locator: "" } });
    const nullFact = pomDraft([{ ...pomDefinition("chest-width"), method: null }]);
    expect(JSON.parse(editProfessionalJsonDraft(nullFact, "pom", "chest-width", "method.status", "UNRESOLVED")).definitions[0].method)
      .toEqual({ status: "UNRESOLVED", value: null, unresolvedReason: "", nextAction: "" });
  });

  it("adds and removes landmark and conflicting-source rows without dropping blank entries", () => {
    let draft = apply(pomDraft(), "pom", "chest-width", [
      ["landmarks.status", "SOURCE_CONFIRMED"], ["landmarks.value#add"], ["landmarks.value#add"], ["landmarks.value.1.id", "cf"],
      ["landmarks.value.0#remove"], ["sizeRangeSource.status", "SOURCE_CONFIRMED"], ["sizeRangeSource.value.sizeIds", "S\n\nM\n"],
      ["gradeRuleSource.status", "CONFLICT"], ["gradeRuleSource.sourceRefs#add"], ["gradeRuleSource.sourceRefs.0#remove"],
    ]);
    const definition = JSON.parse(draft).definitions[0];
    expect(definition.landmarks.value).toEqual([{ id: "cf", label: "" }]);
    expect(definition.sizeRangeSource.value.sizeIds).toEqual(["S", "", "M", ""]);
    expect(definition.gradeRuleSource.sourceRefs).toHaveLength(2);
    draft = editProfessionalJsonDraft(draft, "pom", "chest-width", "sizeRangeSource.value.sizeIds", "");
    expect(JSON.parse(draft).definitions[0].sizeRangeSource.value.sizeIds).toEqual([]);
    const host = mount(renderProfessionalDraft("pom", editProfessionalJsonDraft(draft, "pom", "chest-width", "sizeRangeSource.value.sizeIds", "S\n\nM")).html);
    expect((control(host, "sizeRangeSource.value.sizeIds") as HTMLTextAreaElement).value).toBe("S\n\nM");
    expect(host.textContent).toContain("Fill in or remove the blank lines.");
  });

  it("preserves untouched records, unknown root keys and exact numeric precision", () => {
    const other = { ...pomDefinition("body-length", "Body length"), tolerance: { status: "SOURCE_CONFIRMED", value: { lowerDelta: -0.1234567890123, upperDelta: 1e-7 }, source: { uri: "a.md", title: "A", locator: "1" } } };
    const json = JSON.stringify({ schemaVersion: 1, recipeId: "tee", definitions: [pomDefinition("chest-width"), other], note: "kept" }, null, 2);
    const edited = JSON.parse(editProfessionalJsonDraft(json, "pom", "chest-width", "label", "Chest"));
    expect(edited.note).toBe("kept");
    expect(edited.definitions[1]).toEqual(other);
  });
});

describe("editProfessionalJsonDraft — construction operations", () => {
  it("authors every supported origin and fact type and passes the strict operation parser", () => {
    const edited = apply(operationsDraft(), "operations", "join-side", [
      ["name.status", "USER_DECISION"], ["name.value", "Join side seams"], ["name.rationale", "House construction for knit tees."],
      ["sequence.status", "ESTIMATE"], ["sequence.value", "3"], ["sequence.method", "Prior style order"], ["sequence.assumptions", "Sleeves set flat first."],
      ["componentRefs.status", "RECIPE_DEFAULT"], ["componentRefs.value", "front\nback"], ["componentRefs.recipeVersionMarker", "tee-v1"],
      ["componentRefs.inAppLocator", "Pattern pieces panel"],
      ["seamRefs.status", "SOURCE_CONFIRMED"], ["seamRefs.value", "side-seam"], ...source("seamRefs.source"),
      ["facts#add", "seamAllowance"], ["facts.0.value.status", "SOURCE_CONFIRMED"], ["facts.0.value.value.amount", "1.5"],
      ["facts.0.value.value.unit", "cm"], ...source("facts.0.value.source"),
      ["facts#add", "stitchType"], ["facts.1.value.status", "CONFLICT"], ...source("facts.1.value.sourceRefs.0"),
      ["facts.1.value.sourceRefs.1.uri", "docs/b.md"], ["facts.1.value.sourceRefs.1.title", "B"], ["facts.1.value.sourceRefs.1.locator", "2"],
      ["facts.1.value.unresolvedReason", "Overlock versus coverstitch."], ["facts.1.value.nextAction", "Confirm with the factory."],
      ["facts#add", "finish"], ["facts.2.value.unresolvedReason", "Not chosen."], ["facts.2.value.nextAction", "Decide finish."],
    ]);
    const parsed = parseTechPackOperationRecordSet(JSON.parse(edited), "tee");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const [operation] = parsed.value.operations;
    expect(operation!.componentRefs).toMatchObject({ status: "RECIPE_DEFAULT", recipeId: "tee", value: ["front", "back"] });
    expect(operation!.sequence).toMatchObject({ status: "ESTIMATE", value: 3 });
    expect(operation!.facts.map((fact) => fact.factId)).toEqual(["seamAllowance", "stitchType", "finish"]);
    expect(operation!.facts[0]!.value).toMatchObject({ value: { amount: 1.5, unit: "cm" } });
  });

  it("carries an entered value between value-bearing origins and limits version-1 records to source states", () => {
    const decided = apply(operationsDraft(), "operations", "join-side", [["name.status", "USER_DECISION"], ["name.value", "Hem"]]);
    expect(JSON.parse(editProfessionalJsonDraft(decided, "operations", "join-side", "name.status", "ESTIMATE")).operations[0].name)
      .toEqual({ status: "ESTIMATE", value: "Hem", method: "", assumptions: "" });
    const v1 = operationsDraft([unresolvedTechPackOperation("join-side")], 1);
    expect(() => editProfessionalJsonDraft(v1, "operations", "join-side", "name.status", "RECIPE_DEFAULT")).toThrow("Choose a supported origin.");
    const legacyDefault = operationsDraft([{ ...unresolvedTechPackOperation("join-side"), name: { status: "USER_DECISION", value: "x", rationale: "y" } }], 1);
    expect(() => editProfessionalJsonDraft(legacyDefault, "operations", "join-side", "name.rationale", "z")).toThrow(ProfessionalDraftEditError);
    const removed = apply(operationsDraft(), "operations", "join-side", [["facts#add", "finish"], ["facts.0#remove"]]);
    expect(JSON.parse(removed).operations[0].facts).toEqual([]);
  });

  it.each([
    ["malformed JSON", "{", "pom", "chest-width", "label", "The advanced JSON cannot be read"],
    ["unknown kind", pomDraft(), "bom", "chest-width", "label", "Unsupported professional record kind."],
    ["missing list", JSON.stringify({ definitions: {} }), "pom", "chest-width", "label", "editable record list"],
    ["non-object root", "7", "operations", "join-side", "name.status", "editable record list"],
    ["unknown record", pomDraft(), "pom", "missing", "label", "no longer in the draft"],
    ["duplicate record", pomDraft([pomDefinition("chest-width"), pomDefinition("chest-width")]), "pom", "chest-width", "label", "Two records share this ID"],
    ["stable ID", pomDraft(), "pom", "chest-width", "id", "not supported"],
    ["prototype path", pomDraft(), "pom", "chest-width", "__proto__.polluted", "not supported"],
    ["constructor path", pomDraft(), "pom", "chest-width", "constructor", "not supported"],
    ["operation path on POM", pomDraft(), "pom", "chest-width", "name.status", "not supported"],
    ["fact without subpath", pomDraft(), "pom", "chest-width", "method", "not supported"],
    ["label action", pomDraft(), "pom", "chest-width", "label#add", "not supported"],
    ["double action", pomDraft(), "pom", "chest-width", "landmarks.value#add#add", "Unsupported field action."],
    ["unknown action", pomDraft(), "pom", "chest-width", "landmarks.value#move", "Unsupported field action."],
    ["unsupported origin", pomDraft(), "pom", "chest-width", "method.status", "Choose a supported origin."],
    ["value while unresolved", pomDraft(), "pom", "chest-width", "method.value.kind", "current origin"],
    ["source while unresolved", pomDraft(), "pom", "chest-width", "method.source.uri", "current origin"],
    ["unknown metadata", pomDraft(), "pom", "chest-width", "method.rationale", "current origin"],
    ["status with action", pomDraft(), "pom", "chest-width", "method.status#add", "current origin"],
    ["metadata on null fact", pomDraft([{ ...pomDefinition("chest-width"), method: null }]), "pom", "chest-width", "method.nextAction", "unsupported shape"],
    ["facts on POM", pomDraft(), "pom", "chest-width", "facts#add", "not supported"],
    ["fact without value path", operationsDraft(), "operations", "join-side", "facts", "list position"],
    ["unsupported fact ID", operationsDraft(), "operations", "join-side", "facts#add", "Choose a supported construction fact."],
    ["facts not a list", operationsDraft([{ ...unresolvedTechPackOperation("join-side"), facts: {} }]), "operations", "join-side", "facts#add", "current origin"],
    ["label on operation", operationsDraft(), "operations", "join-side", "label", "not supported"],
  ])("rejects %s", (_name, json, kind, id, path, message) => {
    const raw = path === "method.status" ? "BOGUS" : path === "facts#add" ? "bogus" : "x";
    expect(() => editProfessionalJsonDraft(json, kind as ProfessionalKind, id, path, raw)).toThrow(message);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it.each([
    ["leading-zero index", "landmarks.value.01#remove"],
    ["out-of-range index", "landmarks.value.40.id"],
    ["negative index", "landmarks.value.-1.id"],
    ["unknown list field", "landmarks.value.0.__proto__"],
    ["remove with field", "landmarks.value.0.id#remove"],
    ["list item not an object", "landmarks.value.19.id"],
    ["landmark list beyond limit", "landmarks.value#add"],
  ])("rejects unsafe list indexing: %s", (_name, path) => {
    const landmarks = { status: "SOURCE_CONFIRMED", value: [...Array.from({ length: 19 }, (_, at) => ({ id: `l${at}`, label: "L" })), "bad"], source: { uri: "a", title: "b", locator: "c" } };
    const json = pomDraft([{ ...pomDefinition("chest-width"), landmarks }]);
    if (path === "landmarks.value#add") {
      const full = editProfessionalJsonDraft(editProfessionalJsonDraft(json, "pom", "chest-width", "landmarks.value.19#remove", ""), "pom", "chest-width", "landmarks.value#add", "");
      expect(() => editProfessionalJsonDraft(editProfessionalJsonDraft(full, "pom", "chest-width", "landmarks.value#add", ""), "pom", "chest-width", path, "")).toThrow("current origin");
      return;
    }
    expect(() => editProfessionalJsonDraft(json, "pom", "chest-width", path, "x")).toThrow(ProfessionalDraftEditError);
  });

  it("rejects shape and limit violations in sources, values and facts", () => {
    const shapes = pomDraft([{
      ...pomDefinition("chest-width"),
      method: { status: "SOURCE_CONFIRMED", value: "loose", source: "nowhere" },
      landmarks: { status: "SOURCE_CONFIRMED", value: {}, source: { uri: "a", title: "b", locator: "c" } },
      gradeRuleSource: { status: "CONFLICT", value: null, sourceRefs: Array.from({ length: 8 }, (_, at) => ({ uri: `u${at}`, title: "t", locator: "l" })), unresolvedReason: "r", nextAction: "n" },
      sizeRangeSource: { status: "CONFLICT", value: null, sourceRefs: "none", unresolvedReason: "r", nextAction: "n" },
    }]);
    for (const path of ["method.value.kind", "method.source.uri", "method.value", "landmarks.value#add", "gradeRuleSource.sourceRefs#add",
      "sizeRangeSource.sourceRefs#add", "gradeRuleSource.sourceRefs.0.bogus", "gradeRuleSource.sourceRefs.0"]) {
      expect(() => editProfessionalJsonDraft(shapes, "pom", "chest-width", path, "x"), path).toThrow(ProfessionalDraftEditError);
    }
    const facts = operationsDraft([{ ...unresolvedTechPackOperation("join-side"), facts: [{ factId: "finish", value: unresolved("r") }, { factId: "bogus", value: unresolved("r") }, "loose"] }]);
    for (const [path, raw] of [["facts#add", "finish"], ["facts.1.value.status", "UNRESOLVED"], ["facts.2.value.status", "UNRESOLVED"], ["facts.0#add", ""], ["facts.0.factId", "tests"], ["facts.0.value", ""]]) {
      expect(() => editProfessionalJsonDraft(facts, "operations", "join-side", path!, raw!), path).toThrow(ProfessionalDraftEditError);
    }
    expect(() => editProfessionalJsonDraft(operationsDraft(), "operations", "join-side", "name.value.x", "y")).toThrow("current origin");
  });
});

describe("editProfessionalJsonDraft — text typed under other origins", () => {
  const ORIGINS = ["SOURCE_CONFIRMED", "UNRESOLVED", "CONFLICT", "RECIPE_DEFAULT", "ESTIMATE", "USER_DECISION"] as const;

  function session(json: string, memory: ProfessionalOriginMemory = new Map(), kind: ProfessionalKind = "operations", id = "join-side") {
    let draft = json;
    const edit = (path: string, raw = ""): void => { draft = editProfessionalJsonDraft(draft, kind, id, path, raw, memory); };
    const record = () => (JSON.parse(draft)[kind === "pom" ? "definitions" : "operations"] as Array<Record<string, any>>)
      .find((candidate) => candidate.id === id)!;
    return { memory, edit, record, json: () => draft, choose: (prefix: string, status: string) => edit(`${prefix}.status`, status) };
  }

  it("restores each origin's own text after stepping through every other origin, without extra keys", () => {
    const { edit, record, choose } = session(operationsDraft());
    const refs = [{ uri: "a.md", title: "A", locator: "1" }, { uri: "b.md", title: "B", locator: "2" }];
    choose("name", "SOURCE_CONFIRMED");
    edit("name.value", "Join sides");
    for (const [path, raw] of source("name.source")) edit(path, raw);
    choose("name", "UNRESOLVED");
    edit("name.unresolvedReason", "Waiting on the mill.");
    edit("name.nextAction", "Ask the mill.");
    choose("name", "CONFLICT");
    refs.forEach((ref, at) => Object.entries(ref).forEach(([key, raw]) => edit(`name.sourceRefs.${at}.${key}`, raw)));
    edit("name.unresolvedReason", "Two specs differ.");
    choose("name", "RECIPE_DEFAULT");
    edit("name.recipeVersionMarker", "tee-v1");
    edit("name.inAppLocator", "Pattern panel");
    choose("name", "ESTIMATE");
    edit("name.method", "Prior style");
    edit("name.assumptions", "Same fabric.");
    choose("name", "USER_DECISION");
    edit("name.rationale", "House rule.");

    const expected = {
      SOURCE_CONFIRMED: { value: "Join sides", source: { uri: "https://example.test/spec", title: "Brand spec v3", locator: "Table 2" } },
      UNRESOLVED: { value: null, unresolvedReason: "Waiting on the mill.", nextAction: "Ask the mill." },
      CONFLICT: { value: null, sourceRefs: refs, unresolvedReason: "Two specs differ.", nextAction: "Ask the mill." },
      RECIPE_DEFAULT: { value: "Join sides", recipeId: "tee", recipeVersionMarker: "tee-v1", inAppLocator: "Pattern panel" },
      ESTIMATE: { value: "Join sides", method: "Prior style", assumptions: "Same fabric." },
      USER_DECISION: { value: "Join sides", rationale: "House rule." },
    };
    for (const status of [...ORIGINS, ...[...ORIGINS].reverse()]) {
      choose("name", status);
      expect(record().name, status).toEqual({ status, ...expected[status] });
    }
  });

  it("brings the entered value back after origins that hold none, keeping the latest edit", () => {
    const { edit, record, choose } = session(operationsDraft());
    choose("sequence", "ESTIMATE");
    edit("sequence.value", "4");
    choose("sequence", "UNRESOLVED");
    choose("sequence", "CONFLICT");
    choose("sequence", "USER_DECISION");
    expect(record().sequence.value).toBe(4);
    edit("sequence.value", "");
    choose("sequence", "UNRESOLVED");
    choose("sequence", "ESTIMATE");
    expect(record().sequence.value).toBe("");
  });

  it("carries newer text forward when the remembered entry was blank", () => {
    const { edit, record, choose } = session(operationsDraft([{ ...unresolvedTechPackOperation("join-side"), name: null }]));
    choose("name", "CONFLICT");
    choose("name", "SOURCE_CONFIRMED");
    for (const [path, raw] of source("name.source")) edit(path, raw);
    choose("name", "CONFLICT");
    expect(record().name.sourceRefs[0].title).toBe("Brand spec v3");
    choose("name", "UNRESOLVED");
    edit("name.unresolvedReason", "Newer reason.");
    choose("name", "CONFLICT");
    expect(record().name.unresolvedReason).toBe("Newer reason.");
  });

  it("does not let a value origin without a value replace the remembered value", () => {
    const first = session(operationsDraft());
    first.choose("name", "ESTIMATE");
    first.edit("name.value", "Hem");
    first.choose("name", "UNRESOLVED");
    const broken = JSON.parse(first.json());
    broken.operations[0].name = { status: "USER_DECISION", value: null, rationale: "" };
    const second = session(JSON.stringify(broken), first.memory);
    second.choose("name", "ESTIMATE");
    expect(second.record().name.value).toBe("Hem");
  });

  it("keeps text apart between records, fields and fact IDs, whatever position a fact is in", () => {
    const first = session(operationsDraft([unresolvedTechPackOperation("join-side"), unresolvedTechPackOperation("hem")]));
    first.edit("facts#add", "finish");
    first.edit("facts#add", "pressing");
    first.choose("name", "USER_DECISION");
    first.edit("name.rationale", "Name reason");
    first.choose("name", "UNRESOLVED");
    first.choose("facts.0.value", "USER_DECISION");
    first.edit("facts.0.value.rationale", "Finish reason");
    first.choose("facts.0.value", "UNRESOLVED");

    const other = session(first.json(), first.memory, "operations", "hem");
    other.choose("name", "USER_DECISION");
    expect(other.record().name.rationale).toBe("");
    first.choose("sequence", "USER_DECISION");
    expect(first.record().sequence.rationale).toBe("");
    first.choose("facts.1.value", "USER_DECISION");
    expect(first.record().facts[1].value.rationale).toBe("");

    const reordered = JSON.parse(first.json());
    reordered.operations[0].facts.reverse();
    const moved = session(JSON.stringify(reordered), first.memory);
    moved.choose("facts.1.value", "USER_DECISION");
    expect(moved.record().facts[1].value.rationale).toBe("Finish reason");
  });

  it("remembers nothing for a fact ID that appears twice", () => {
    const twice = { factId: "finish", value: { status: "USER_DECISION", value: "x", rationale: "Only the first" } };
    const { record, choose, memory } = session(operationsDraft([{ ...unresolvedTechPackOperation("join-side"),
      facts: [twice, { factId: "finish", value: unresolved("r") }, "loose"] }]));
    choose("facts.0.value", "UNRESOLVED");
    choose("facts.1.value", "USER_DECISION");
    expect(record().facts[1].value.rationale).toBe("");
    expect(memory.size).toBe(0);
  });

  it("forgets removed records and facts, and leaves memory alone when the draft cannot say", () => {
    const memory: ProfessionalOriginMemory = new Map();
    const operations = session(operationsDraft([unresolvedTechPackOperation("join-side"), unresolvedTechPackOperation("hem")]), memory);
    operations.edit("facts#add", "finish");
    operations.edit("facts#add", "pressing");
    operations.choose("facts.0.value", "ESTIMATE");
    operations.choose("facts.1.value", "ESTIMATE");
    operations.choose("name", "ESTIMATE");
    session(operations.json(), memory, "operations", "hem").choose("name", "ESTIMATE");
    session(pomDraft(), memory, "pom", "chest-width").choose("method", "CONFLICT");
    expect(memory.size).toBe(5);

    for (const unreadable of ["{", "7", "{}"]) pruneProfessionalOrigins(memory, "operations", unreadable);
    pruneProfessionalOrigins(memory, "operations", operations.json());
    expect(memory.size).toBe(5);

    operations.edit("facts.0#remove");
    pruneProfessionalOrigins(memory, "operations", operations.json());
    expect(memory.size).toBe(4);
    const noFactList = JSON.parse(operations.json());
    noFactList.operations[0].facts = {};
    pruneProfessionalOrigins(memory, "operations", JSON.stringify(noFactList));
    expect(memory.size).toBe(3);
    pruneProfessionalOrigins(memory, "operations", operationsDraft(["loose", unresolvedTechPackOperation("hem")]));
    expect(memory.size).toBe(2);
    pruneProfessionalOrigins(memory, "pom", pomDraft([]));
    expect(memory.size).toBe(1);
  });
});

describe("professional field rendering", () => {
  it("emits only paths that the draft editor accepts for both record kinds", () => {
    const pom = apply(pomDraft(), "pom", "chest-width", [
      ["method.status", "SOURCE_CONFIRMED"], ["landmarks.status", "SOURCE_CONFIRMED"], ["landmarks.value#add"],
      ["tolerance.status", "CONFLICT"], ["sizeRangeSource.status", "SOURCE_CONFIRMED"],
    ]);
    const operations = apply(operationsDraft(), "operations", "join-side", [
      ["name.status", "RECIPE_DEFAULT"], ["sequence.status", "ESTIMATE"], ["componentRefs.status", "USER_DECISION"], ["seamRefs.status", "CONFLICT"],
      ["facts#add", "seamAllowance"], ["facts.0.value.status", "SOURCE_CONFIRMED"], ["facts#add", "finish"],
    ]);
    for (const [kind, json, id] of [["pom", pom, "chest-width"], ["operations", operations, "join-side"]] as const) {
      const host = mount(renderProfessionalDraft(kind, json).html);
      const controls = [...host.querySelectorAll<HTMLElement>("[data-professional-path]")];
      expect(controls.length).toBeGreaterThan(20);
      for (const element of controls) {
        expect(element.dataset.professionalKind).toBe(kind);
        expect(element.dataset.professionalRecord).toBe(id);
        const raw = element instanceof HTMLSelectElement ? element.options[element.options.length - 1]!.value : element.dataset.professionalValue ?? "1";
        const path = element.dataset.professionalPath!;
        expect(() => editProfessionalJsonDraft(json, kind, id, path, raw), path).not.toThrow();
        if (element.dataset.professionalEdit) expect(path).toMatch(new RegExp(`#${element.dataset.professionalEdit}$`));
        if (!(element instanceof HTMLButtonElement)) expect(element.closest("label")?.textContent?.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("shows friendly origin, method and fact labels and keeps the stable ID as advanced detail", () => {
    const pom = apply(pomDraft(), "pom", "chest-width", [["method.status", "SOURCE_CONFIRMED"], ["method.value.kind", "EDGE_LENGTH"], ["unit", "in"],
      ["tolerance.status", "SOURCE_CONFIRMED"], ["tolerance.value.lowerDelta", "-0.25"]]);
    const host = mount(renderProfessionalDraft("pom", pom).html);
    expect([...(control(host, "method.status") as HTMLSelectElement).options].map((option) => option.text))
      .toEqual(["Confirmed by a source", "Not yet sourced", "Sources disagree"]);
    expect((control(host, "method.value.kind") as HTMLSelectElement).selectedOptions[0]!.text).toBe("Along an edge");
    expect(host.textContent).toContain("Lower limit (in, zero or below)");
    expect(host.querySelector('[data-professional-fact="landmarks"] summary')!.textContent).toBe("Landmarks · Not yet sourced");
    expect(host.querySelector<HTMLDetailsElement>('[data-professional-fact="landmarks"]')!.open).toBe(false);
    expect(host.querySelector(".pf-id")!.textContent).toContain("chest-width");
    expect(host.querySelector("h5")!.textContent).toBe("Chest width");
    expect(host.textContent).not.toMatch(/SOURCE_CONFIRMED|UNRESOLVED|STRAIGHT_LINE/);
    const operations = mount(renderProfessionalRecords("operations", JSON.parse(apply(operationsDraft(), "operations", "join-side", [
      ["name.status", "RECIPE_DEFAULT"], ["name.value", "Hem <body>"], ["sequence.status", "USER_DECISION"], ["sequence.value", "2"],
      ...Array.from({ length: 11 }, (_, at) => ["facts#add", ["method", "machineSettings", "stitchType", "seamConstruction", "seamAllowance", "finish", "pressing", "labels", "packaging", "tests", "compliance"][at]!] as const),
    ]))).html);
    expect(operations.querySelector("h5")!.textContent).toBe("Hem <body> · step 2");
    expect(operations.textContent).toContain("Recipe tee");
    expect([...(control(operations, "name.status") as HTMLSelectElement).options].map((option) => option.text))
      .toEqual(["Confirmed by a source", "Not yet sourced", "Sources disagree", "Recipe default", "Estimate", "Your decision"]);
    expect(operations.querySelector(".pf-add")).toBeNull();
    expect(operations.textContent).toContain("Seam allowance · Not yet sourced");
    const finish = mount(renderProfessionalDraft("operations", apply(operationsDraft(), "operations", "join-side", [["facts#add", "finish"], ["facts.0.value.status", "ESTIMATE"]])).html);
    expect(control(finish, "facts.0.value.value").closest("label")!.querySelector("span")!.textContent).toBe("Finish");
    expect(control(finish, "facts.0.value.method").closest("label")!.querySelector("span")!.textContent).toBe("How it was estimated");
  });

  it("offers each unused construction fact once and limits version-1 origins", () => {
    const host = mount(renderProfessionalDraft("operations", apply(operationsDraft([unresolvedTechPackOperation("join-side")], 1), "operations", "join-side", [["facts#add", "finish"]])).html);
    const adds = [...host.querySelectorAll<HTMLButtonElement>('[data-professional-edit="add"][data-professional-path="facts#add"]')];
    expect(adds.map((button) => button.dataset.professionalValue)).not.toContain("finish");
    expect(adds).toHaveLength(10);
    expect(adds[0]!.textContent).toBe("Add sewing method");
    expect((control(host, "name.status") as HTMLSelectElement).options).toHaveLength(3);
    expect(host.querySelector("h5")!.textContent).toBe("Choose an origin to name this construction detail");
    const sourcedName = mount(renderProfessionalDraft("operations", apply(operationsDraft([unresolvedTechPackOperation("join-side")]), "operations", "join-side", [["name.status", "USER_DECISION"]])).html);
    expect(sourcedName.querySelector("h5")!.textContent).toBe("Construction detail needs a name");
    expect(control(sourcedName, "name.value")).toBeTruthy();
  });

  it("renders a repair route instead of substituting data for malformed or unsupported drafts", () => {
    const malformed = renderProfessionalDraft("pom", "{ \"definitions\": [");
    expect(malformed.repair).toBe(true);
    expect(mount(malformed.html).querySelector('[role="alert"]')!.textContent).toContain("Your text is kept exactly");
    const shape = renderProfessionalDraft("operations", "[]");
    expect(shape).toMatchObject({ repair: true });
    expect(shape.html).toContain("not a construction operation set");
    expect(renderProfessionalDraft("pom", "null").html).toContain("not a POM definition set");
    const records = mount(renderProfessionalDraft("pom", pomDraft([{ id: 7 }, "loose", pomDefinition("dup"), pomDefinition("dup")])).html);
    expect(records.querySelectorAll("[data-professional-unsupported]")).toHaveLength(4);
    expect(records.querySelector("[data-professional-path]")).toBeNull();
  });

  it("renders invalid shapes and unsupported states safely with field-level repair notes", () => {
    const pom = pomDraft([{
      id: "chest-width", label: 42, unit: "yd",
      method: { status: "SOURCE_CONFIRMED", value: "loose", source: "nowhere" },
      landmarks: { status: "SOURCE_CONFIRMED", value: [], source: { uri: "a", title: "b", locator: "c" } },
      tolerance: { status: "SOURCE_CONFIRMED", value: { lowerDelta: null, upperDelta: { nested: true } }, source: { uri: "a", title: "b", locator: "c" } },
      sizeRangeSource: { status: "CONFLICT", value: null, sourceRefs: "none", unresolvedReason: "", nextAction: "n" },
      gradeRuleSource: { status: "ESTIMATE", value: null },
    }, { ...pomDefinition("body"), method: "loose", landmarks: { status: "SOURCE_CONFIRMED", value: "x", source: {} },
      sizeRangeSource: { status: "SOURCE_CONFIRMED", value: { rangeLabel: "R", sizeIds: "S", baseSizeId: "S" }, source: {} },
      gradeRuleSource: { status: "SOURCE_CONFIRMED", value: { ruleId: "", version: "" }, source: {} } },
    { ...pomDefinition("third"), landmarks: { status: "SOURCE_CONFIRMED", value: ["bad"], source: { uri: "a", title: "b", locator: "c" } } }]);
    const host = mount(renderProfessionalDraft("pom", pom).html);
    const text = host.textContent!;
    expect(host.querySelector("h5")!.textContent).toBe("Unlabelled POM");
    expect((control(host, "label") as HTMLInputElement).value).toBe("42");
    expect((control(host, "unit") as HTMLSelectElement).selectedOptions[0]!.text).toBe("Unsupported: yd");
    expect(text).toContain("This value has an unsupported shape.");
    expect(text).toContain("The source reference has an unsupported shape.");
    expect(text).toContain("Add at least one landmark.");
    expect(text).toContain("The conflicting sources have an unsupported shape.");
    expect(text).toContain("This origin is not supported here.");
    expect(text).toContain("No origin is recorded.");
    expect(text).toContain("This list has an unsupported shape.");
    expect(text).toContain("Enter one ID per line.");
    expect(text).toContain("Enter a number.");
    expect(text).toContain("Entry 1 has an unsupported shape.");
    expect((control(host, "tolerance.value.upperDelta") as HTMLInputElement).value).toBe('{"nested":true}');
    expect(host.querySelector('[data-professional-fact="gradeRuleSource"] summary')!.textContent).toBe("Grade rule · Origin needed · needs attention");
    const operations = mount(renderProfessionalDraft("operations", operationsDraft([
      { ...unresolvedTechPackOperation("a"), facts: "none", sequence: { status: "SOURCE_CONFIRMED", value: "2", source: { uri: "a", title: "b", locator: "c" } } },
      { ...unresolvedTechPackOperation("b"), facts: [{ factId: "bogus" }, "loose"],
        name: { status: "SOURCE_CONFIRMED", value: "  ", source: { uri: "a", title: "b", locator: "c" } },
        seamRefs: { status: "SOURCE_CONFIRMED", value: ["side", ""], source: { uri: "a", title: "b", locator: "c" } },
        componentRefs: { status: "USER_DECISION", value: [], rationale: "r" } },
      { ...unresolvedTechPackOperation("c"), facts: [{ factId: "seamAllowance", value: { status: "SOURCE_CONFIRMED", value: { amount: 1, unit: "ft" }, source: { uri: "a", title: "b", locator: "c" } } }] },
    ])).html);
    expect(operations.textContent).toContain("Construction facts have an unsupported shape.");
    expect(operations.textContent).toContain("Fact 1 is not a supported construction fact.");
    expect(operations.textContent).toContain("Fact 2 is not a supported construction fact.");
    expect(operations.textContent).toContain("Fill in or remove the blank lines.");
    expect(operations.textContent).toContain("Not a number yet: “2”.");
    expect(operations.textContent).toContain("Choose a supported option.");
    expect([...operations.querySelectorAll("h5")].map((heading) => heading.textContent)).toEqual([
      "Choose an origin to name this construction detail",
      "Construction detail needs a name",
      "Choose an origin to name this construction detail",
    ]);
    const malformedName = mount(renderProfessionalDraft("operations", operationsDraft([{
      ...unresolvedTechPackOperation("malformed-name"),
      name: null,
    }])).html);
    expect(malformedName.querySelector("h5")!.textContent).toBe("Construction detail needs a name");
  });

  it("escapes hostile draft content and disables every control when the editor is busy", () => {
    const hostile = `"><script>alert(1)</script>&'`;
    const json = apply(pomDraft([pomDefinition(hostile, hostile)]), "pom", hostile, [["method.status", "CONFLICT"], ["method.sourceRefs.0.title", hostile]]);
    const { html } = renderProfessionalDraft("pom", json, true);
    expect(html).not.toContain("<script>");
    const host = mount(html);
    expect(host.querySelector("h5")!.textContent).toBe(hostile);
    expect((control(host, "method.sourceRefs.0.title") as HTMLInputElement).value).toBe(hostile);
    const controls = [...host.querySelectorAll<HTMLElement>("input, select, textarea, button")];
    expect(controls.length).toBeGreaterThan(10);
    expect(controls.every((element) => element.hasAttribute("disabled"))).toBe(true);
    expect(controls.every((element) => element.dataset.professionalRecord === undefined || element.dataset.professionalRecord === hostile)).toBe(true);
  });

  it("disables add actions at the record limits", () => {
    const landmarks = { status: "SOURCE_CONFIRMED", value: Array.from({ length: 20 }, (_, at) => ({ id: `l${at}`, label: "L" })), source: { uri: "a", title: "b", locator: "c" } };
    const refs = Array.from({ length: 8 }, (_, at) => ({ uri: `u${at}`, title: "t", locator: "l" }));
    const pom = mount(renderProfessionalDraft("pom", pomDraft([{ ...pomDefinition("chest-width"), landmarks,
      gradeRuleSource: { status: "CONFLICT", value: null, sourceRefs: refs, unresolvedReason: "r", nextAction: "n" } }])).html);
    expect((control(pom, "landmarks.value#add") as HTMLButtonElement).disabled).toBe(true);
    expect((control(pom, "gradeRuleSource.sourceRefs#add") as HTMLButtonElement).disabled).toBe(true);
    const ops = mount(renderProfessionalDraft("operations", operationsDraft([{ ...unresolvedTechPackOperation("a"),
      name: { status: "CONFLICT", value: null, sourceRefs: refs, unresolvedReason: "r", nextAction: "n" } }])).html);
    expect((control(ops, "name.sourceRefs#add") as HTMLButtonElement).disabled).toBe(true);
    expect(ops.textContent).toContain("Why the sources disagree");
  });

  it("counts records only for readable record lists", () => {
    expect(professionalRecordCount("pom", pomDraft())).toBe(1);
    expect(professionalRecordCount("operations", operationsDraft([]))).toBe(0);
    expect(professionalRecordCount("pom", "{")).toBeNull();
    expect(professionalRecordCount("operations", "{}")).toBeNull();
    expect(professionalRecordCount("pom", "7")).toBeNull();
  });
});
