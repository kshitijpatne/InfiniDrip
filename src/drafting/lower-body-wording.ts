// Screen sentences that trousers, jeans and joggers share, so one fault reads the
// same way on each. Control names are the words shown on the controls.

const MEASUREMENT_LABELS: Readonly<Record<string, string>> = {
  waist: "Waist", hip: "Hip", hipDepth: "Hip depth", crotchDepth: "Crotch depth (sitting)",
  thigh: "Thigh girth", knee: "Knee girth", inseam: "Inseam (finished)", ease: "Ease",
};

export const lowerBodyLabel = (field: string): string => MEASUREMENT_LABELS[field] ?? field;

const cm = (value: number): string => value.toFixed(1);

export const lowerBodyText = {
  blankMeasurement: (field: string): string => `${lowerBodyLabel(field)}: enter a number.`,
  notPositive: (field: string, value: number): string =>
    `${lowerBodyLabel(field)} is ${value} cm. Enter a number above 0.`,
  waistHip: (waist: number, hip: number): string =>
    `The waist (${waist} cm) is as wide as the hip (${hip} cm) or wider, so this garment cannot be shaped. Check Waist and Hip.`,
  hipCrotch: (hipDepth: number, crotchDepth: number): string =>
    `The hip line (${hipDepth} cm down) is as low as the crotch (${crotchDepth} cm) or lower. Check Hip depth and Crotch depth (sitting).`,
  inseam: "The leg has no length. Check Inseam (finished).",
  waistSeatClosed: "The waist or seat closes up. Check Waist, Hip and Ease.",
  legClosed: "The leg closes up. Check Thigh girth, Knee girth and the leg ease settings.",
  backRise: (back: number, front: number): string =>
    `The back rise (${cm(back)} cm) is no longer than the front rise (${cm(front)} cm), leaving no extra seat room. ` +
    `Increase Back rise ease or reduce Front rise ease.`,
  thighKnee: (thigh: number, knee: number): string =>
    `The thigh (${cm(thigh)} cm) is no wider than the knee (${cm(knee)} cm). Increase Thigh ease or reduce Knee ease.`,
  openingWiderThanKnee: (opening: number, knee: number): string =>
    `The leg opening (${opening} cm) is wider than the knee (${cm(knee)} cm). Reduce Leg opening or increase Knee ease.`,
  sharpTaper: (drop: number): string =>
    `The leg narrows sharply: ${cm(drop)} cm from knee to hem. Increase Leg opening or reduce Knee ease.`,
  pocketLeavesFront: "The front pocket opening leaves the front panel. Shorten it, reduce its angle or drop, or increase Ease.",
  pocketReachesRise: (end: number, rise: number): string =>
    `The front pocket opening (${cm(end)} cm down) reaches the front rise (${cm(rise)} cm). Reduce Pocket drop or Pocket angle, or shorten Pocket opening.`,
  bagReachesKnee: (bottom: number): string =>
    `The pocket bag reaches the knee (${cm(bottom)} cm down). Reduce Pocket bag depth or check Inseam (finished).`,
  bagReachesHem: (bottom: number, hem: number): string =>
    `The pocket bag (${cm(bottom)} cm down) reaches the hem (${cm(hem)} cm). Reduce Pocket bag depth or check Inseam (finished).`,
  bagLeavesSide: "The pocket bag passes the side seam. Reduce Pocket bag depth, Pocket opening or Pocket drop.",
} as const;
