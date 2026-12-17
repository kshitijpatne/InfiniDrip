// The numbers a t-shirt block is built from. All in centimetres.
// "Raw" inputs are what a person measures; everything else is derived from them
// so the pattern stays internally consistent when any input changes.

export interface Measurements {
  readonly neck: number;         // neck circumference, measured at the neck base
  readonly chest: number;        // full chest circumference
  readonly shoulderWidth: number; // biacromial breadth between lateral acromion borders
  readonly bicep: number;        // upper-arm circumference
  readonly length: number;       // high-point-shoulder down to hem
  readonly armholeDepth: number; // high-point-shoulder down to the underarm line
  readonly sleeveLength: number; // cap top to sleeve hem
  readonly waist: number;        // waist circumference (used by lower-body garments)
  readonly hip: number;          // hip circumference (used by lower-body garments)
  readonly hipDepth: number;     // vertical waist line down to the fullest hip
  readonly crotchDepth: number;  // sitting waist-to-seat depth for lower-body garments
  readonly thigh: number;        // upper-thigh circumference at the documented point
  readonly knee: number;         // knee circumference at the documented landmark
  readonly inseam: number;       // finished lower-body length from crotch seam to hem
  readonly ease: number;         // wearing/design room added by the active garment
  // Slice 63 — sleeveless garments only (today: the tank). Real, user-set
  // measurements, not hardcoded recipe constants: TANK-RESEARCH.md found no
  // single sourced number for either, so the person dials them in, guarded
  // the same "warn, never clamp" way as every other field — not resolved by
  // the engine picking a winner.
  readonly strapWidth: number;   // finished strap span from neckline edge to armhole start
  readonly neckDrop: number;     // extra front-neckline depth beyond the derived default
  readonly neckWidthEase: number; // per-side width adjustment from the derived neckline
}

/** A standard size M, used as the starting point. */
export const STANDARD_M: Measurements = {
  neck: 40,
  chest: 100, shoulderWidth: 45, bicep: 38,
  length: 70, armholeDepth: 24, sleeveLength: 22,
  waist: 84, hip: 100, hipDepth: 20, crotchDepth: 27, thigh: 58, knee: 40, inseam: 78, ease: 10,
  strapWidth: 8, neckDrop: 5, neckWidthEase: 0,
};

// Values the draft computes from the raw measurements. Exposed (not hidden
// inside the draft) so they can be inspected and tested on their own.
export interface Derived {
  readonly chestWidthHalf: number; // width of a half-piece at the chest
  readonly shoulderHalf: number;   // shoulder point, measured from centre
  readonly neckWidthHalf: number;  // half the neck opening width
  readonly frontNeckDepth: number; // how far the front neck dips
  readonly backNeckDepth: number;  // the back neck barely dips
  readonly shoulderSlope: number;  // how far the shoulder falls
}

export function derive(m: Measurements): Derived {
  const neckWidthHalf = m.chest / 20 + 2;
  return {
    chestWidthHalf: (m.chest + m.ease) / 4,
    shoulderHalf: m.shoulderWidth / 2,
    neckWidthHalf,
    frontNeckDepth: neckWidthHalf + 1,
    backNeckDepth: 2.5,
    shoulderSlope: 4,
  };
}
