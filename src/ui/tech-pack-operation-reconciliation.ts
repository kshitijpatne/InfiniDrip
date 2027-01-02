/** Code-derived T03 component/seam inventory and read-only T01/T03 reconciliation. */
import type { Block } from "../drafting/block";
import { plainPatternName } from "../edit/plain-names";
import type { GarmentRecipe } from "../drafting/recipe";
import type { InterfaceRef, Stitch } from "../drafting/stitch";
import type { GarmentOptions, Measurements } from "../drafting";
import type { TechPackOperationRecordSet, TechPackOperationSourcedValue } from "./tech-pack-operation-records";
import type { TechPackBomRow, TechPackRecord } from "./tech-pack-records";

export type TechPackReferenceFindingStatus =
  | "MATCHED"
  | "MISSING"
  | "UNRESOLVED"
  | "CONFLICT"
  | "INVALID"
  | "UNKNOWN"
  | "UNSUPPORTED"
  | "DRAFT_ERROR";

export interface TechPackReferenceFinding {
  readonly code: string;
  readonly status: TechPackReferenceFindingStatus;
  readonly path: string;
  readonly message: string;
  readonly nextAction: string;
}

export interface TechPackPatternComponent {
  /** Stable lowercase reference used by new T03 records. */
  readonly id: string;
  /** Exact Block.roles key, retained as the underlying pattern identity. */
  readonly role: string;
  readonly pieceName: string;
  readonly valid: boolean;
}

export interface TechPackPatternSeam {
  /** Label plus deterministic digest of the complete ordered edge/mark topology. */
  readonly id: string;
  readonly label: string;
  readonly topology: string;
  readonly valid: boolean;
}

export interface TechPackPatternInventory {
  readonly recipeId: string;
  readonly available: boolean;
  readonly components: readonly TechPackPatternComponent[];
  readonly seams: readonly TechPackPatternSeam[];
  readonly findings: readonly TechPackReferenceFinding[];
}

export interface TechPackReferenceReconciliation {
  readonly inventory: TechPackPatternInventory;
  readonly findings: readonly TechPackReferenceFinding[];
}

const STABLE_ID = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;

/** How a piece is named to the maker: its pattern name, or its key in words when it has none. */
export function pieceDisplayName(component: Pick<TechPackPatternComponent, "role" | "pieceName">): string {
  return component.pieceName || plainPatternName(component.role);
}

function stableSlug(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function topologyRef(ref: unknown): readonly unknown[] {
  if (!isRecord(ref)) return ["invalid"];
  if ("edge" in ref) return ["edge", ref.piece ?? null, ref.edge ?? null, Boolean(ref.reversed)];
  if ("mark" in ref) return ["mark", ref.piece ?? null, ref.mark ?? null, ref.side ?? null];
  return ["invalid", ref.piece ?? null];
}

function topologyText(ref: unknown): string {
  if (!isRecord(ref) || typeof ref.piece !== "string") return "invalid reference";
  if (typeof ref.edge === "string") return `${ref.piece}.${ref.edge}${ref.reversed ? " (reversed)" : ""}`;
  if (typeof ref.mark === "string") return `${ref.piece}.${ref.mark} (${String(ref.side ?? "side unknown")})`;
  return `${ref.piece}.invalid reference`;
}

function stitchTopology(stitch: unknown): { readonly signature: string; readonly text: string; readonly valid: boolean } {
  if (!isRecord(stitch)) return { signature: JSON.stringify(["invalid"]), text: "invalid stitch", valid: false };
  const sides = [stitch.a, stitch.b];
  const sideRefs = sides.map((side) => isRecord(side) && Array.isArray(side.edges) ? side.edges : []);
  const validSides = sides.every((side, index) => isRecord(side) && Array.isArray(side.edges) && sideRefs[index]!.length > 0);
  const validRefs = sideRefs.every((refs) => refs.every((ref) => isRecord(ref)
    && typeof ref.piece === "string"
    && ((typeof ref.edge === "string" && !("mark" in ref))
      || (typeof ref.mark === "string" && (ref.side === "left" || ref.side === "right") && !("edge" in ref)))));
  const signature = JSON.stringify(sideRefs.map((refs) => refs.map(topologyRef)));
  const text = `A: ${sideRefs[0]!.map(topologyText).join(" + ")} ↔ B: ${sideRefs[1]!.map(topologyText).join(" + ")}`;
  return { signature, text, valid: validSides && validRefs };
}

function topologyTargetsExist(block: Block, stitch: Stitch): boolean {
  for (const side of [stitch.a, stitch.b]) {
    for (const ref of side.edges) {
      const piece = block.roles[ref.piece];
      if (!piece || !isRecord(piece) || !Array.isArray(piece.edges)) return false;
      if ("edge" in ref) {
        if (!piece.edges.some((edge) => edge.name === ref.edge)) return false;
      } else if (!Array.isArray(piece.marks) || !piece.marks.some((mark) => isRecord(mark) && mark.name === ref.mark)) return false;
    }
  }
  return true;
}

function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function finding(
  code: string,
  status: TechPackReferenceFindingStatus,
  path: string,
  message: string,
  nextAction: string,
): TechPackReferenceFinding {
  return { code, status, path, message, nextAction };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unusableInventory(recipeId: string, status: "UNSUPPORTED" | "DRAFT_ERROR", message: string): TechPackPatternInventory {
  return {
    recipeId,
    available: false,
    components: [],
    seams: [],
    findings: [finding(
      "PATTERN_UNAVAILABLE",
      status,
      "pattern",
      message,
      status === "UNSUPPORTED"
        ? "Open a saved style of a supported garment."
        : "Fix the design problems on Check, then save.",
    )],
  };
}

/** Drafts the selected recipe in memory and derives stable reference IDs without changing T01/T03. */
export function deriveTechPackPatternInventory(
  recipe: Pick<GarmentRecipe, "name" | "draft"> | null,
  measurements: Measurements,
  options: GarmentOptions,
): TechPackPatternInventory {
  if (!recipe) return unusableInventory("unknown", "UNSUPPORTED", "This garment is not supported here.");
  let block: Block;
  try {
    block = recipe.draft(measurements, options);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "The pattern could not be drawn.";
    return unusableInventory(recipe.name, "DRAFT_ERROR", `The saved design cannot be drawn: ${detail}`);
  }
  if (!block || !isRecord(block) || !isRecord(block.roles) || !Array.isArray(block.stitches)) {
    return unusableInventory(recipe.name, "DRAFT_ERROR", "The saved design has no pattern pieces and seams to list.");
  }

  const findings: TechPackReferenceFinding[] = [];
  const components = Object.entries(block.roles).map(([role, piece]) => {
    const id = stableSlug(role);
    const valid = STABLE_ID.test(id);
    if (!valid) findings.push(finding(
      "MALFORMED_COMPONENT_ID",
      "INVALID",
      `pattern.components.${role}`,
      `Pattern piece "${isRecord(piece) && typeof piece.name === "string" && piece.name ? piece.name : plainPatternName(role)}" cannot be given an ID.`,
      "This is a pattern fault; report it.",
    ));
    return { id, role, pieceName: isRecord(piece) && typeof piece.name === "string" ? piece.name : "", valid };
  });
  const componentIds = new Map<string, TechPackPatternComponent[]>();
  for (const component of components) {
    if (!component.valid) continue;
    const siblings = componentIds.get(component.id) ?? [];
    siblings.push(component);
    componentIds.set(component.id, siblings);
  }
  const validComponents = components.map((component) => {
    const duplicate = (componentIds.get(component.id)?.length ?? 0) > 1;
    if (duplicate) findings.push(finding(
      "DUPLICATE_COMPONENT_ID",
      "CONFLICT",
      `pattern.components.${component.role}`,
      `More than one pattern piece has the ID "${component.id}".`,
      "This is a pattern fault; report it.",
    ));
    return duplicate ? { ...component, valid: false } : component;
  });

  const seams = block.stitches.map((stitch, index) => {
    const shape = stitchTopology(stitch);
    const label = isRecord(stitch) && typeof stitch.label === "string" ? stitch.label : "";
    const labelSlug = stableSlug(label);
    const id = labelSlug ? `seam-${labelSlug}-${fnv1a(shape.signature)}` : "";
    let valid = STABLE_ID.test(id) && shape.valid;
    if (!STABLE_ID.test(id)) findings.push(finding(
      "MALFORMED_SEAM_ID",
      "INVALID",
      `pattern.seams.${index}`,
      "A seam has no name, so it cannot be given an ID.",
      "This is a pattern fault; report it.",
    ));
    if (shape.valid && !topologyTargetsExist(block, stitch as Stitch)) {
      valid = false;
      findings.push(finding(
        "INVALID_SEAM_TOPOLOGY",
        "CONFLICT",
        `pattern.seams.${index}`,
        `Seam "${label}" refers to a piece or edge that is not in the pattern (${shape.text}).`,
        "This is a pattern fault; report it.",
      ));
    } else if (!shape.valid) {
      valid = false;
      findings.push(finding(
        "INVALID_SEAM_TOPOLOGY",
        "CONFLICT",
        `pattern.seams.${index}`,
        `Seam "${label || "(unnamed)"}" has an empty side (${shape.text}).`,
        "This is a pattern fault; report it.",
      ));
    }
    return { id, label, topology: shape.text, valid };
  });
  const seamIds = new Map<string, number[]>();
  seams.forEach((seam, index) => {
    if (!seam.id) return;
    const siblings = seamIds.get(seam.id) ?? [];
    siblings.push(index);
    seamIds.set(seam.id, siblings);
  });
  const validSeams = seams.map((seam, index) => {
    const duplicate = (seamIds.get(seam.id)?.length ?? 0) > 1;
    if (duplicate) findings.push(finding(
      "DUPLICATE_SEAM_ID",
      "CONFLICT",
      `pattern.seams.${index}`,
      `More than one seam has the ID "${seam.id}".`,
      "This is a pattern fault; report it.",
    ));
    return duplicate ? { ...seam, valid: false } : seam;
  });

  return { recipeId: recipe.name, available: true, components: validComponents, seams: validSeams, findings };
}

type ComponentResolution =
  | { readonly kind: "MATCHED"; readonly component: TechPackPatternComponent }
  | { readonly kind: "UNKNOWN" }
  | { readonly kind: "AMBIGUOUS" }
  | { readonly kind: "INVALID"; readonly component: TechPackPatternComponent };

function resolveComponent(inventory: TechPackPatternInventory, reference: string): ComponentResolution {
  const matches = inventory.components.filter((component) => component.role === reference || component.id === reference);
  const unique = [...new Set(matches)];
  if (unique.length === 0) return { kind: "UNKNOWN" };
  if (unique.length > 1) return { kind: "AMBIGUOUS" };
  const component = unique[0]!;
  return component.valid ? { kind: "MATCHED", component } : { kind: "INVALID", component };
}

function fieldProblem(row: TechPackBomRow): TechPackReferenceFinding | null {
  const field = row.componentRef;
  const path = `bomRows.${row.id}.componentRef`;
  if (field.evidenceStatus === "CONFLICT") return finding(
    "BOM_COMPONENT_CONFLICT",
    "CONFLICT",
    path,
    field.unresolvedReason ?? "This BOM row's pattern piece is marked as conflicting.",
    field.nextAction ?? "Check which piece is right and record it.",
  );
  if (field.provenance === "UNRESOLVED" || field.value === null) return finding(
    "BOM_COMPONENT_UNRESOLVED",
    "UNRESOLVED",
    path,
    field.unresolvedReason ?? "This BOM row has no pattern piece yet.",
    field.nextAction ?? "Enter a piece ID, or say why it is unknown.",
  );
  if (field.validationStatus === "INVALID") return finding(
    "BOM_COMPONENT_INVALID",
    "INVALID",
    path,
    field.unresolvedReason ?? "This BOM row's pattern piece is marked as wrong.",
    field.nextAction ?? "Correct the piece for this row.",
  );
  if (typeof field.value !== "string" || field.value.trim().length === 0) return finding(
    "BOM_COMPONENT_INVALID",
    "INVALID",
    path,
    "This BOM row's piece ID is empty or unreadable.",
    "Enter a piece key or ID from the list.",
  );
  return null;
}

function mapBomRow(
  row: TechPackBomRow,
  inventory: TechPackPatternInventory,
  findings: TechPackReferenceFinding[],
  mappedComponents: Set<string>,
): void {
  const problem = fieldProblem(row);
  if (problem) {
    findings.push(problem);
    return;
  }
  const reference = row.componentRef.value as string;
  const resolution = resolveComponent(inventory, reference);
  const path = `bomRows.${row.id}.componentRef`;
  if (resolution.kind === "MATCHED") {
    mappedComponents.add(resolution.component.id);
    findings.push(finding(
      "BOM_COMPONENT_MATCHED",
      "MATCHED",
      path,
      `This matches the pattern piece "${pieceDisplayName(resolution.component)}".`,
      "No change needed.",
    ));
    return;
  }
  if (resolution.kind === "AMBIGUOUS") {
    findings.push(finding(
      "BOM_COMPONENT_AMBIGUOUS",
      "CONFLICT",
      path,
      `"${reference}" matches more than one pattern piece.`,
      "Choose one piece by its exact key.",
    ));
    return;
  }
  findings.push(finding(
    resolution.kind === "INVALID" ? "BOM_COMPONENT_PATTERN_INVALID" : "BOM_COMPONENT_UNKNOWN",
    resolution.kind === "INVALID" ? "INVALID" : "UNKNOWN",
    path,
    resolution.kind === "INVALID"
      ? `"${reference}" points to a piece whose ID cannot be used.`
      : `"${reference}" is not a piece in this pattern.`,
    resolution.kind === "INVALID"
      ? "This is a pattern fault; report it."
      : "Choose a piece that exists, or say why it is unknown.",
  ));
}

type OperationReferenceState<T> =
  | { readonly kind: "problem"; readonly finding: TechPackReferenceFinding }
  | { readonly kind: "ready"; readonly references: readonly T[] };

function operationReferenceState<T>(
  operationId: string,
  pathPart: "componentRefs" | "seamRefs",
  value: TechPackOperationSourcedValue<readonly T[]>,
): OperationReferenceState<T> {
  const path = `operations.${operationId}.${pathPart}`;
  if (value.status === "UNRESOLVED") return { kind: "problem", finding: finding(
    "OPERATION_REFERENCE_UNRESOLVED", "UNRESOLVED", path, value.unresolvedReason, value.nextAction,
  ) };
  if (value.status === "CONFLICT") return { kind: "problem", finding: finding(
    "OPERATION_REFERENCE_CONFLICT", "CONFLICT", path, value.unresolvedReason, value.nextAction,
  ) };
  if (value.value.length === 0) return { kind: "problem", finding: finding(
    "OPERATION_REFERENCE_MISSING",
    "MISSING",
    path,
    `No ${pathPart === "componentRefs" ? "pieces" : "seams"} are listed for this step.`,
    `Add the ${pathPart === "componentRefs" ? "piece" : "seam"} IDs, or mark this unknown and say why.`,
  ) };
  return { kind: "ready", references: value.value };
}

function reconcileOperationComponents(
  record: TechPackOperationRecordSet,
  inventory: TechPackPatternInventory,
  mappedComponents: ReadonlySet<string>,
  findings: TechPackReferenceFinding[],
): void {
  for (const operation of record.operations) {
    const state = operationReferenceState(operation.id, "componentRefs", operation.componentRefs);
    if (state.kind === "problem") {
      findings.push(state.finding);
      continue;
    }
    const references = state.references;
    references.forEach((reference, index) => {
      const path = `operations.${operation.id}.componentRefs.${index}`;
      if (typeof reference !== "string" || !STABLE_ID.test(reference)) {
        findings.push(finding(
          "OPERATION_COMPONENT_INVALID",
          "INVALID",
          path,
          "This step's piece ID is not in the expected form.",
          "Use a piece ID from the list.",
        ));
        return;
      }
      const resolution = resolveComponent(inventory, reference);
      if (resolution.kind === "AMBIGUOUS") {
        findings.push(finding("OPERATION_COMPONENT_AMBIGUOUS", "CONFLICT", path,
          `"${reference}" matches more than one pattern piece.`,
          "This is a pattern fault; report it."));
        return;
      }
      if (resolution.kind === "UNKNOWN") {
        findings.push(finding("OPERATION_COMPONENT_UNKNOWN", "UNKNOWN", path,
          `"${reference}" is not a piece in this pattern.`,
          "Choose a piece ID from the list."));
        return;
      }
      if (!mappedComponents.has(resolution.component.id)) {
        findings.push(finding("OPERATION_COMPONENT_BOM_MISSING", "MISSING", path,
          `Piece "${pieceDisplayName(resolution.component)}" is in the pattern, but no BOM row lists it.`,
          "Add this piece to a BOM row."));
        return;
      }
      findings.push(finding("OPERATION_COMPONENT_MATCHED", "MATCHED", path,
        `This matches piece "${pieceDisplayName(resolution.component)}" and its BOM row.`,
        "No change needed."));
    });
  }
}

function reconcileOperationSeams(
  record: TechPackOperationRecordSet,
  inventory: TechPackPatternInventory,
  findings: TechPackReferenceFinding[],
): void {
  for (const operation of record.operations) {
    const state = operationReferenceState(operation.id, "seamRefs", operation.seamRefs);
    if (state.kind === "problem") {
      findings.push(state.finding);
      continue;
    }
    state.references.forEach((reference, index) => {
      const path = `operations.${operation.id}.seamRefs.${index}`;
      if (typeof reference !== "string" || !STABLE_ID.test(reference)) {
        findings.push(finding("OPERATION_SEAM_INVALID", "INVALID", path,
          "This step's seam ID is not in the expected form.",
          "Use a seam ID from the list."));
        return;
      }
      const matches = inventory.seams.filter((seam) => seam.id === reference);
      if (matches.length === 0) {
        findings.push(finding("OPERATION_SEAM_UNKNOWN", "UNKNOWN", path,
          `"${reference}" is not a seam in this pattern.`,
          "Choose a seam ID from the list."));
        return;
      }
      if (matches.length > 1) {
        findings.push(finding("OPERATION_SEAM_AMBIGUOUS", "CONFLICT", path,
          `"${reference}" matches more than one seam.`,
          "This is a pattern fault; report it."));
        return;
      }
      if (!matches[0]!.valid) {
        findings.push(finding("OPERATION_SEAM_PATTERN_INVALID", "INVALID", path,
          `Seam "${matches[0]!.label}" cannot be read from the pattern.`,
          "This is a pattern fault; report it."));
        return;
      }
      findings.push(finding("OPERATION_SEAM_MATCHED", "MATCHED", path,
        `This matches seam "${matches[0]!.label}".`,
        "No change needed."));
    });
  }
}

/** Reconciles explicit T01/T03 references with one draft's in-app identifiers. */
export function reconcileTechPackReferences(
  record: TechPackRecord,
  inventory: TechPackPatternInventory,
  operationData: TechPackOperationRecordSet | null,
): TechPackReferenceReconciliation {
  const findings = [...inventory.findings];
  if (!inventory.available) return { inventory, findings };
  if (record.recipeId !== inventory.recipeId) {
    findings.push(finding("TECH_PACK_RECIPE_MISMATCH", "CONFLICT", "recipeId",
      `This specification is for "${record.recipeId}", not "${inventory.recipeId}".`,
      "Open the style this specification belongs to."));
    return { inventory, findings };
  }
  const mappedComponents = new Set<string>();
  for (const row of record.bomRows) mapBomRow(row, inventory, findings, mappedComponents);
  if (!operationData) return { inventory, findings };
  if (operationData.recipeId !== record.recipeId) {
    findings.push(finding("OPERATION_RECIPE_MISMATCH", "CONFLICT", "operationData.recipeId",
      `These construction details are for "${operationData.recipeId}", not "${record.recipeId}".`,
      "Correct the garment in the construction details."));
    return { inventory, findings };
  }
  reconcileOperationComponents(operationData, inventory, mappedComponents, findings);
  reconcileOperationSeams(operationData, inventory, findings);
  return { inventory, findings };
}

export function buildTechPackReferenceReconciliation(
  record: TechPackRecord,
  recipe: Pick<GarmentRecipe, "name" | "draft"> | null,
  measurements: Measurements,
  options: GarmentOptions,
  operationData: TechPackOperationRecordSet | null,
): TechPackReferenceReconciliation {
  return reconcileTechPackReferences(record, deriveTechPackPatternInventory(recipe, measurements, options), operationData);
}

/** Keeps the imported reference type live as part of the public seam-inventory contract. */
export type TechPackPatternReference = InterfaceRef;
