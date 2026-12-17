/** Source-aware, factual measurement help for the G03 guided route.
 *
 * Each entry separates the field's semantic meaning and reference frame from
 * the actual current draft consumer, states that no capture technique is
 * qualified, and records the relevant unresolved mapping or limit from the
 * M01 source audit and the one-size mapping audit §12 dispositions.
 *
 * The entries give no anatomical measuring steps and claim no fit or
 * standards validation; TEE_PLAIN_CUES only restates method definitions the
 * entries already cite. Guardrails are existing software limits, not
 * industry values. Draft behavior is read from current recipe code and is a
 * digital rule only.
 */
import { GARMENTS } from "../drafting";
import { FITTED_CAP_SLEEVE_ENTRY_ID, FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID } from "../drafting/fitted";
import { TANK_N05_ENTRY_ID } from "../drafting/tank";
import { getFieldDefinitions } from "./field-provenance";
import { FITTED_CAP_SLEEVE_LENGTH_LABEL } from "./starter-registry";

export interface MeasurementHelpSource {
  readonly id: string;
  readonly scope: string;
}

export interface MeasurementHelpEntry {
  readonly recipeId: string;
  readonly fieldId: string;
  readonly inputKey: string;
  readonly inputKind: "measurement" | "option";
  readonly label: string;
  readonly semanticKind: string;
  readonly referenceFrame: "body" | "finished-garment" | "pattern" | "design-control";
  readonly meaning: string;
  readonly draftUse: string;
  readonly techniqueQualified: false;
  readonly qualificationNote: string;
  readonly limits: string;
  readonly guardrailNote: string;
  readonly sources: readonly MeasurementHelpSource[];
}

const QUALIFICATION_NOTE = "There is no tested home measuring method for this field yet.";

const SRC_C03: MeasurementHelpSource = Object.freeze({
  id: "C03",
  scope: "Contract meaning only; no capture procedure.",
});

const SRC_CODE: MeasurementHelpSource = Object.freeze({
  id: "CODE",
  scope: "Current draft code read directly; digital behavior only.",
});

const SRC_S14: MeasurementHelpSource = Object.freeze({
  id: "S14",
  scope: "WCAG label guidance only; supports name, unit, and format; says nothing about anatomy.",
});

const SRC_S13: MeasurementHelpSource = Object.freeze({
  id: "S13",
  scope: "WCAG error guidance only; supports visible text errors and no silent fixes; says nothing about anatomy.",
});

const SRC_S10: MeasurementHelpSource = Object.freeze({
  id: "S10",
  scope: "Teaching guide; plain wording only; not a qualified procedure; heuristics are not standards.",
});

const SRC_SIZE_KOREA_8TH: MeasurementHelpSource = Object.freeze({
  id: "SIZE-KOREA-8TH",
  scope: "Official No. 041 and No. 036 survey methods, taken by a trained examiner.",
});

const SRC_CDC_NHANES_III: MeasurementHelpSource = Object.freeze({
  id: "CDC-NHANES-III",
  scope: "Shoulder breadth method, taken by a trained examiner.",
});

const SRC_S06: MeasurementHelpSource = Object.freeze({
  id: "S06",
  scope: "Health waist protocol at one site; not a garment wear line.",
});

const SRC_S08: MeasurementHelpSource = Object.freeze({
  id: "S08",
  scope: "Midpoint waist protocol; shows sites differ by centimeters; not a garment path.",
});

const SRC_S07: MeasurementHelpSource = Object.freeze({
  id: "S07",
  scope: "Health hip protocol at one site; not a garment seat mapping.",
});

const SRC_S09: MeasurementHelpSource = Object.freeze({
  id: "S09",
  scope: "Small clinical self-measure study; it measures mid-neck, not the neck base.",
});

const SRC_S11: MeasurementHelpSource = Object.freeze({
  id: "S11",
  scope: "Nonprofit sewing guide; plain ease wording only; inches are rules of thumb, not standards.",
});

/** Plain on-screen name; the field definition keeps the sourced term. */
export const TEE_SHOULDER_LABEL = "Shoulder width";

/**
 * One or two plain sentences per Tee field. Each only restates this module's or
 * the field definition's sourced text: chest and bicep the Size Korea method
 * notes, shoulder width the biacromial meaning, the rest the field meaning and
 * current draft use. They add no measuring step of their own.
 */
export const TEE_PLAIN_CUES: Readonly<Record<string, string>> = Object.freeze({
  chest: "Measure around the chest at armpit level, standing, tape level, halfway through a breath.",
  shoulderWidth: "The straight width between the outer tips of the shoulder bones.",
  bicep: "Around the relaxed right upper arm at armpit level.",
  length: "Finished top length from the high point of the shoulder to the hem. This is the garment, not your height.",
  armholeDepth: "A pattern setting, not a body measurement: how far the underarm sits below the high point of the shoulder.",
  sleeveLength: "A finished sleeve target, not your arm. The finished sleeve measure also includes the cap height, so it reads longer.",
});

/** Display wording for audit codes inside source notes; the stored notes are unchanged. */
export function plainSourceNote(note: string): string {
  return note
    // The plain cue restates a cited method, so this sentence would contradict it.
    .replace(" This help explains meaning and digital use only; it gives no measuring steps and claims no fit.", "")
    .replace(/Open gate G-[a-z-]+:/g, "Open question:")
    .replace(/Confidence (?:stays )?NOT_ASSESSED/g, "Confidence not assessed")
    .replace(/NOT_ASSESSED/g, "not assessed");
}

const BASE_SOURCES: readonly MeasurementHelpSource[] = Object.freeze([SRC_C03, SRC_CODE, SRC_S14, SRC_S13]);

const DRAFT_USE_BASE: Readonly<Record<string, string>> = Object.freeze({
  neck: "Neck sets how wide the neckline is cut.",
  chest: "Chest sets the width of the body and, from that, the size of the neck opening.",
  shoulderWidth: "Shoulder width sets where the shoulder ends.",
  bicep: "Bicep sets the width of the sleeve.",
  length: "Length sets how far down the hem sits.",
  armholeDepth: "This sets how far down the underarm sits, which also shapes the sleeve cap.",
  sleeveLength: "This sets where the sleeve hem falls. The finished sleeve measurement includes the cap, so it reads longer.",
  waist: "Waist sets the width at the waist.",
  hip: "Hip sets the width at the hip.",
  hipDepth: "Hip depth sets how far below the waist the hip line sits.",
  crotchDepth: "Crotch depth, with the rise ease, sets the front and back rise.",
  thigh: "This sets the finished width of the leg at the upper thigh.",
  knee: "This sets the finished width of the leg at the knee.",
  inseam: "Inseam sets the length of the leg below the crotch. The measurement along the sewn seam reads slightly longer.",
  ease: "Ease adds room to the garment.",
  strapWidth: "Strap width sets where the strap ends beside the neckline.",
  neckDrop: "This makes the front neckline deeper.",
  neckWidthEase: "This widens the front and back necklines on each side.",
});

const DRAFT_USE_OVERRIDE: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
  jeans: Object.freeze({
    waist: "Waist plus ease sets the waist of the jeans.",
    hip: "Hip plus ease sets the seat of the jeans.",
    hipDepth: "Hip depth sets how far below the waist the seat line sits.",
    crotchDepth: "Crotch depth, with the rise settings, sets the front and back rise.",
    thigh: "This is the finished width you want at the thigh, not your thigh measurement.",
    knee: "This is the finished width you want at the knee, not your knee measurement.",
    inseam: "This is the finished leg length below the crotch, not your body's inseam. The sewn seam may measure slightly longer.",
    ease: "Ease adds room at the waist and seat. Thigh and knee have their own settings.",
  }),
  shorts: Object.freeze({
    waist: "Waist plus ease sets the waist of the shorts.",
    hip: "Hip plus ease sets the seat of the shorts.",
    hipDepth: "Hip depth sets how far below the waist the seat line sits.",
    crotchDepth: "Crotch depth, with the rise settings, sets the front and back rise.",
    thigh: "This is the finished width you want around each leg at the upper thigh.",
    ease: "Ease adds room at the waist and seat. The thigh figure already includes its room.",
    shortsInseam: "This sets the length of the leg from the crotch to the hem.",
    hemOpening: "This sets the distance around each leg opening.",
    frontRiseEase: "This adds length to the front rise.",
    backRiseEase: "This adds length to the back rise.",
    waistbandDepth: "This sets the height of the waistband.",
    flyLength: "This sets the length of the front fly.",
    pocketOpening: "This sets the length of each front pocket opening.",
    pocketAngle: "This sets the slant of each front pocket opening.",
    pocketBagDepth: "This sets how deep the pocket bag is.",
    pocketDrop: "This moves the pocket opening down from the waist seam.",
  }),
  crewneck: Object.freeze({
    neckDrop: "This makes the front neckline deeper.",
    neckWidthEase: "This widens the front and back necklines on each side.",
    ease: "Ease adds room to the body, and the sleeves follow the armholes. Band lengths have their own settings.",
  }),
  hoodie: Object.freeze({
    ease: "Ease adds room to the body and sleeves. Cuff and hem band lengths have their own settings.",
  }),
  jogger: Object.freeze({
    waist: "Waist plus ease sets the waist opening. The elastic cut length is not worked out for you.",
    hip: "Hip plus ease sets the seat.",
    hipDepth: "Hip depth sets how far below the waist the seat line sits.",
    crotchDepth: "Crotch depth, with the rise settings and casing, sets the front and back rise.",
    thigh: "This, plus Thigh ease, sets the width of the leg at the upper thigh.",
    knee: "This, plus Knee ease, sets the width of the leg at the knee.",
    inseam: "This sets the leg length below the crotch. The sewn seam may measure slightly longer.",
    ease: "Ease adds room at the waist and seat. Thigh and knee have their own settings.",
  }),
});

const DRAFT_USE_FALLBACK = "A design setting for this garment.";

const DRAFT_USE_SUFFIX: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
  tank: Object.freeze({
    shoulderWidth: "It changes the body view only, not this tank's strap. Use Strap width for the strap.",
    ease: "Here it applies at the chest only.",
  }),
  fitted: Object.freeze({
    length: "The side hem allows extra for the bust dart.",
  }),
  polo: Object.freeze({
    length: "The back hem can drop below this.",
  }),
  skirt: Object.freeze({
    length: "It is measured from the waist seam, without the waistband.",
    ease: "It applies at the waist and hip.",
  }),
  trouser: Object.freeze({
    ease: "It applies at the waist and seat. Thigh and knee have their own settings.",
  }),
});

const LIMITS_ADDITION: Readonly<Record<string, string>> = Object.freeze({
  neck: "The exact neck line and head position for this measurement are not settled. Do not work it out from your chest.",
  chest: "The exact level to measure the chest at is not settled. The neck opening is calculated from it, not measured.",
  shoulderWidth: "CDC/NCHS NHANES III Body Measurements (Anthropometry) Manual §3.3.1.6 describes examiner-operated sliding calipers and reports biacromial breadth to 0.1 cm. Source: https://wwwn.cdc.gov/nchs/Data/Nhanes3/Manuals/anthro.pdf.",
  bicep: "The level, side and posture for this measurement are not settled.",
  length: "This is the garment length you want, not your height.",
  armholeDepth: "A pattern setting, not a body measurement.",
  sleeveLength: "The sleeve length you want, not your arm length. The draft measures it from the base of the sleeve cap.",
  waist: "Choose one waist line and use it for waist, hip and depth. Different waist lines can differ by centimeters.",
  hip: "Measure the hip at the same level you use for hip depth. One measurement does not describe your shape.",
  hipDepth: "Use the same waist line and hip level as your other measurements.",
  crotchDepth: "The sitting position and starting line are not settled. This one value does not set front and back balance.",
  thigh: "The finished width you want, not a body measurement.",
  knee: "The finished width you want, not a body measurement.",
  inseam: "The finished leg length you want, not your body's inseam. The sewn seam may measure slightly longer.",
  ease: "A design choice. Check it against your fabric.",
  strapWidth: "A design choice, not a body measurement.",
  neckDrop: "A design choice, not a body measurement.",
  neckWidthEase: "A design choice, not a body measurement.",
});

const LIMITS_ADDITION_BY_RECIPE: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
  jeans: Object.freeze({
    waist: "Where to take the waist line for jeans is not settled.",
    hip: "Where to take the hip or seat line for jeans is not settled.",
    hipDepth: "Where this depth starts and ends is not settled.",
    crotchDepth: "The sitting position and starting line are not settled.",
    thigh: "The finished width you want, not a body measurement.",
    knee: "The finished width you want, not a body measurement.",
    inseam: "The finished leg length you want, not your body's inseam.",
    ease: "A design choice. Check it against your fabric.",
  }),
});

const TEE_METHOD_LIMITS: Readonly<Record<string, string>> = Object.freeze({
  chest: "Size Korea 8th Survey, No. 041: chest at armpit level, not the fullest bust; standing, tape level and horizontal, halfway through a breath. Taken by a trained examiner; there is no tested home method. Credit: Korean Agency for Technology and Standards (KATS); KATRI report. Results: https://sizekorea.kr/human-info/meas-report?measDegree=8; protocol: https://sizekorea.kr/support/pds/view?bbsCntntsSeq=725&currentPageNo=1",
  bicep: "Size Korea 8th Survey, No. 036: relaxed right upper arm at armpit level; arm hanging, tape square across the arm, halfway through a breath. Taken by a trained examiner; there is no tested home method. Credit: Korean Agency for Technology and Standards (KATS); KATRI report. Results: https://sizekorea.kr/human-info/meas-report?measDegree=8; protocol: https://sizekorea.kr/support/pds/view?bbsCntntsSeq=725&currentPageNo=1",
});



const LIMITS_SUFFIX: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.freeze({
  skirt: Object.freeze({
    length: "Lengths above 100 cm are not available yet.",
  }),
  "woven-shirt": Object.freeze({
    length: "The hip line has to stay above the hem.",
  }),
  shorts: Object.freeze({
    thigh: "This is the finished width at the upper thigh, not your thigh measurement.",
    shortsInseam: "Lengths up to 45 cm can pass the knee; the pattern marks no knee line.",
  }),
});

const EXTRA_SOURCES: Readonly<Record<string, readonly MeasurementHelpSource[]>> = Object.freeze({
  neck: Object.freeze([SRC_S09]),
  chest: Object.freeze([SRC_S10]),
  shoulderWidth: Object.freeze([SRC_S10, SRC_CDC_NHANES_III]),
  waist: Object.freeze([SRC_S06, SRC_S08]),
  hip: Object.freeze([SRC_S07]),
  crotchDepth: Object.freeze([SRC_S11]),
  inseam: Object.freeze([SRC_S10]),
  ease: Object.freeze([SRC_S11]),
});

const TEE_METHOD_SOURCES: Readonly<Record<string, readonly MeasurementHelpSource[]>> = Object.freeze({
  chest: Object.freeze([SRC_SIZE_KOREA_8TH]),
  bicep: Object.freeze([SRC_SIZE_KOREA_8TH]),
});

function draftUseFor(recipeId: string, inputKey: string): string {
  const override = DRAFT_USE_OVERRIDE[recipeId]?.[inputKey];
  if (override !== undefined) return override;
  const base = DRAFT_USE_BASE[inputKey] ?? DRAFT_USE_FALLBACK;
  const suffix = DRAFT_USE_SUFFIX[recipeId]?.[inputKey];
  return suffix === undefined ? base : `${base} ${suffix}`;
}

function limitsFor(recipeId: string, inputKey: string, captureBoundary: string): string {
  const teeMethod = recipeId === "tee" ? TEE_METHOD_LIMITS[inputKey] : undefined;
  if (teeMethod !== undefined) return teeMethod;
  const base = LIMITS_ADDITION_BY_RECIPE[recipeId]?.[inputKey]
    ?? LIMITS_ADDITION[inputKey] ?? captureBoundary;
  const suffix = LIMITS_SUFFIX[recipeId]?.[inputKey];
  return suffix ? `${base} ${suffix}` : base;
}

function sourcesFor(recipeId: string, inputKey: string): readonly MeasurementHelpSource[] {
  const extra = EXTRA_SOURCES[inputKey] ?? [];
  const teeMethod = recipeId === "tee" ? TEE_METHOD_SOURCES[inputKey] ?? [] : [];
  return Object.freeze([...BASE_SOURCES, ...extra, ...teeMethod]);
}

function guardrailNoteFor(min: number, max: number, unit: string): string {
  return `This app accepts ${min}–${max} ${unit}.`;
}

function buildEntry(
  recipeId: string,
  fieldId: string,
  inputKey: string,
  inputKind: "measurement" | "option",
  label: string,
  semanticKind: string,
  referenceFrame: "body" | "finished-garment" | "pattern" | "design-control",
  meaning: string,
  captureBoundary: string,
  min: number,
  max: number,
  unit: string,
): MeasurementHelpEntry {
  return Object.freeze({
    recipeId,
    fieldId,
    inputKey,
    inputKind,
    label,
    semanticKind,
    referenceFrame,
    meaning,
    draftUse: draftUseFor(recipeId, inputKey),
    techniqueQualified: false as const,
    qualificationNote: QUALIFICATION_NOTE,
    limits: limitsFor(recipeId, inputKey, captureBoundary),
    guardrailNote: guardrailNoteFor(min, max, unit),
    sources: sourcesFor(recipeId, inputKey),
  });
}

function buildCatalog(): Readonly<Record<string, Readonly<Record<string, MeasurementHelpEntry>>>> {
  const catalog: Record<string, Record<string, MeasurementHelpEntry>> = {};
  for (const recipe of GARMENTS) {
    const byField: Record<string, MeasurementHelpEntry> = {};
    for (const definition of getFieldDefinitions(recipe.name)) {
      byField[definition.id] = buildEntry(
        recipe.name,
        definition.id,
        definition.inputKey,
        definition.inputKind,
        definition.label,
        definition.semanticKind,
        definition.referenceFrame,
        definition.meaning,
        definition.captureBoundary,
        definition.min,
        definition.max,
        definition.unit,
      );
    }
    catalog[recipe.name] = Object.freeze(byField);
  }
  return Object.freeze(catalog);
}

export const MEASUREMENT_HELP: Readonly<Record<string, Readonly<Record<string, MeasurementHelpEntry>>>> =
  buildCatalog();

export function measurementHelpFor(recipeId: string, fieldId: string, starterEntryId?: string | null): MeasurementHelpEntry | null {
  const byRecipe = MEASUREMENT_HELP[recipeId];
  if (!byRecipe) return null;
  const entry = byRecipe[fieldId];
  if (!entry) return null;
  if (recipeId === "fitted" && starterEntryId === FITTED_THREE_QUARTER_SLEEVE_ENTRY_ID
    && entry.inputKey === "sleeveLength") {
    return Object.freeze({
      ...entry,
      label: "Sleeve length below modeled cap base",
      meaning: "The sleeve length you want, measured from the base of the sleeve cap. The finished sleeve measurement includes the cap, so it reads longer.",
      draftUse: "This sets how far below the cap the sleeve hem sits.",
      limits: "Three-quarter does not say where it will end on your arm. Check it against your arm.",
      guardrailNote: "This sleeve is drawn from 34 to 44 cm in 1 cm steps.",
    });
  }
  if (recipeId === "fitted" && starterEntryId === FITTED_CAP_SLEEVE_ENTRY_ID
    && entry.inputKey === "sleeveLength") {
    return Object.freeze({
      ...entry,
      label: FITTED_CAP_SLEEVE_LENGTH_LABEL,
      meaning: "The sleeve length from the base of the sleeve cap to the hem. The finished sleeve measurement includes the cap, so it reads longer.",
      draftUse: "This sets how far below the cap the sleeve hem sits.",
      limits: "A garment length, not your arm length.",
      guardrailNote: "This cap sleeve is drawn from 8 to 10 cm in 1 cm steps.",
    });
  }
  if (recipeId === "tank" && starterEntryId === TANK_N05_ENTRY_ID && entry.inputKey === "neckDrop") {
    return Object.freeze({
      ...entry,
      label: "Front neckline drop",
      meaning: "Makes the front V deeper at center front.",
      draftUse: "This drop, with the neckline width adjustment, forms the V. The back stays a crew neck.",
      limits: "A design choice, not a body measurement.",
      guardrailNote: "This app accepts 0–18 cm.",
    });
  }
  if (recipeId === "tank" && starterEntryId === "tank-high-neck-digital-v1"
    && entry.inputKey === "neckDrop") {
    return Object.freeze({
      ...entry,
      label: "Additional front neckline drop",
      meaning: "Adds depth to this high front neckline. At 0 it sits 5 cm higher than the classic scoop.",
      draftUse: "Only the front neckline changes; the back stays as it is.",
      limits: "A design choice, not a body measurement.",
      guardrailNote: "This app accepts 0–18 cm in 0.5 cm steps.",
    });
  }
  return entry;
}
