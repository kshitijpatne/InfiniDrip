// What the starter cards say on screen. The registry (starter-registry.ts) is catalog data that
// saved designs, digests and tests read, so it is not edited; this layer is the only place its
// words reach the person. Each starter is described by its id: what it is and what it gives.
import type { StarterEntry } from "./starter-registry";
import { screenLabel, signed } from "../guidance/wording";

interface StarterWords {
  /** One line on the card. */
  readonly summary: string;
  /** What the starter is and what you can do with it. */
  readonly about: string;
}

const W = (summary: string, about: string): StarterWords => ({ summary, about });

/** Keyed by starter id. Every id in the registry has an entry (checked by a test). */
export const STARTER_WORDS: Readonly<Record<string, StarterWords>> = {
  "tee-classic-custom-v1": W("Classic tee from your own measurements.",
    "A classic crew-neck, short-sleeve tee. You enter your own measurements first and the pattern follows them."),
  "tee-classic-digital-v1": W("Classic crew-neck tee, ready to edit.",
    "A classic crew-neck, short-sleeve tee drawn at standard size M with everyday ease. Change any number to make it yours."),
  "tee-relaxed-digital-v1": W("Relaxed crew-neck tee.",
    "A crew-neck, short-sleeve tee with more room through the body."),
  "tee-boxy-crop-digital-v1": W("Boxy, cropped tee.",
    "A short, wide tee with plenty of room through the body. The shoulder is not dropped."),
  "tee-cropped-digital-v1": W("Cropped tee.",
    "A crew-neck, short-sleeve tee with a shorter body."),
  "tee-longline-digital-v1": W("Longline tee.",
    "A crew-neck, short-sleeve tee with a longer body."),
  "tee-vneck-digital-v1": W("V-neck tee.",
    "A short-sleeve tee with a V-shaped front neckline. You can change how deep the V goes."),
  "tee-scoop-digital-v1": W("Scoop-neck tee.",
    "A short-sleeve tee with a rounded scoop neckline. You can change how deep the scoop goes."),
  "tee-raglan-digital-v1": W("Raglan tee.",
    "A crew-neck, short-sleeve tee with raglan sleeves: each sleeve runs up to the neckline, so there is no shoulder seam."),
  "fitted-tee-digital-v1": W("Fitted crew tee.",
    "A close-fitting crew-neck tee shaped with bust darts."),
  "fitted-waist-dart-tee-digital-v1": W("Waist-darted fitted tee.",
    "A close-fitting crew-neck tee shaped with bust and waist darts."),
  "fitted-princess-tee-digital-v1": W("Princess-seam fitted tee.",
    "A close-fitting crew-neck tee shaped with princess seams."),
  "fitted-vneck-tee-digital-v1": W("Fitted V-neck tee.",
    "A close-fitting, bust-darted tee with a V-shaped neckline and a neckband."),
  "fitted-scoop-tee-digital-v1": W("Fitted scoop-neck tee.",
    "A close-fitting, bust-darted tee with a scoop neckline and a neckband."),
  "fitted-cap-sleeve-tee-digital-v1": W("Fitted cap-sleeve tee.",
    "A close-fitting tee with short cap sleeves. You can change the sleeve length and the underarm taper."),
  "fitted-three-quarter-sleeve-tee-digital-v1": W("Fitted three-quarter-sleeve tee.",
    "A close-fitting tee with three-quarter-length sleeves and bust darts."),
  "fitted-cropped-tee-digital-v1": W("Cropped fitted tee.",
    "A close-fitting tee with bust darts and a shorter body."),
  "tank-classic-scoop-digital-v1": W("Classic scoop tank.",
    "A sleeveless tank with a rounded scoop neckline."),
  "tank-high-neck-digital-v1": W("High-neck tank.",
    "A sleeveless tank with a higher, rounder front neckline. You can change how much deeper it goes. It has no facing or binding pieces, so finish the neckline your own way."),
  "tank-racerback-digital-v1": W("Racerback tank.",
    "A sleeveless tank that narrows across the back. You can change how far the back armholes are cut in."),
  "tank-square-neck-digital-v1": W("Square-neck tank.",
    "A sleeveless tank with a square front neckline. You can round the corners. It has no facing or binding pieces, so finish the neckline your own way."),
  "tank-v-neck-digital-v1": W("V-neck tank.",
    "A sleeveless tank with a V-shaped front neckline. It has no facing or binding pieces, so finish the neckline your own way."),
  "tank-cropped-digital-v1": W("Cropped tank.",
    "A sleeveless tank with a shorter body."),
  "tank-longline-digital-v1": W("Longline tank.",
    "A sleeveless tank with a longer body."),
  "tank-shelf-lined-digital-v1": W("Shelf-lined tank.",
    "A sleeveless tank with an inner shelf layer. You can change how far below the underarm the shelf hem sits. The elastic for the shelf is not specified, so choose your own."),
  "polo-classic-two-button-digital-v1": W("Classic two-button polo.",
    "A short-sleeve polo with a collar and a two-button placket. You can choose two or three buttons."),
  "polo-classic-long-sleeve-digital-v1": W("Classic long-sleeve polo.",
    "A polo with a collar, a button placket and long sleeves."),
  "polo-relaxed-digital-v1": W("Relaxed polo.",
    "A short-sleeve polo with more room through the body."),
  "polo-cropped-digital-v1": W("Cropped polo.",
    "A short-sleeve polo with a shorter body."),
  "polo-low-ease-digital-v1": W("Low-ease polo.",
    "A short-sleeve polo cut closer to the body."),
  "polo-longline-digital-v1": W("Longline polo.",
    "A short-sleeve polo with a longer body."),
  "polo-zip-placket-digital-v1": W("Zip-placket polo.",
    "A short-sleeve polo with a zipper placket in place of buttons. You can change the opening length and the placket width."),
  "polo-band-collar-half-placket-digital-v1": W("Band-collar polo.",
    "A polo with a standing band collar and a short half placket."),
  "woven-shirt-classic-button-front-digital-v1": W("Classic button-front shirt.",
    "A woven shirt with a collar and a full button front."),
  "woven-shirt-relaxed-button-front-digital-v1": W("Relaxed button-front shirt.",
    "A woven shirt with a button front and more room through the body."),
  "woven-shirt-oversized-loose-drop-digital-v1": W("Oversized shirt.",
    "A woven shirt with a loose body and dropped shoulders. You can change the shoulder extension and the drop."),
  "woven-shirt-cropped-boxy-digital-v1": W("Cropped boxy shirt.",
    "A short, boxy woven shirt. You can change the side shape, the button count and the button spacing."),
  "woven-shirt-tunic-longline-digital-v1": W("Tunic shirt.",
    "A long woven shirt that falls well below the hip."),
  "woven-shirt-camp-collar-digital-v1": W("Camp-collar shirt.",
    "A woven shirt with a flat collar and no stand. You can change the collar depth."),
  "woven-shirt-band-collar-digital-v1": W("Band-collar shirt.",
    "A woven shirt with a standing band collar and no fold-over. You can change the band height and the placket."),
  "woven-shirt-darted-blouse-digital-v1": W("Darted blouse.",
    "A woven blouse shaped with a side bust dart."),
  "skirt-a-line-digital-v1": W("A-line skirt.",
    "A skirt without darts that widens toward the hem. You can change how much it widens."),
  "skirt-pencil-digital-v1": W("Pencil skirt.",
    "A straight skirt that narrows toward the hem. You can change how much it narrows."),
  "skirt-gathered-pull-on-digital-v1": W("Gathered pull-on skirt.",
    "A skirt gathered into an elastic waist. You can change the gathering and the casing depth."),
  "skirt-box-pleat-guide-digital-v1": W("Pleated skirt.",
    "A straight skirt with a guide for where box pleats fold, roll and sit."),
  "skirt-tiered-gathered-digital-v1": W("Tiered skirt.",
    "A skirt of two to four tiers, each gathered where it joins the one above."),
  "skirt-wrap-front-overlap-digital-v1": W("Wrap skirt.",
    "A skirt that opens at the front, with one side overlapping the other and a facing on the overlap."),
  "skirt-circle-digital-v1": W("Circle skirt.",
    "A full skirt cut as two curved panels. You can change how full it is."),
  "skirt-bias-cut-45-digital-v1": W("Bias-cut skirt.",
    "A straight skirt cut on the bias, with the grainline at 45 degrees."),
  "trouser-classic-straight-digital-v1": W("Classic straight trousers.",
    "Straight-leg trousers with a fly, a waistband and front pockets."),
  "trouser-wide-leg-digital-v1": W("Wide-leg trousers.",
    "Trousers with a wider leg from the thigh to the hem."),
  "trouser-tapered-digital-v1": W("Tapered trousers.",
    "Trousers that narrow from the thigh to the hem."),
  "trouser-barrel-leg-digital-v1": W("Barrel-leg trousers.",
    "Trousers whose outer leg curves out and back in. You can change the curve."),
  "trouser-bootcut-digital-v1": W("Bootcut trousers.",
    "Trousers that start to flare at the knee. You can change how wide the hem is."),
  "trouser-pleated-front-digital-v1": W("Pleated-front trousers.",
    "Trousers with one pleat on each front panel. You can change the size and position of the pleat."),
  "trouser-elastic-pullon-digital-v1": W("Elastic-waist pull-on trousers.",
    "Pull-on trousers with a folded elastic casing at the waist."),
  "trouser-cargo-digital-v1": W("Cargo trousers.",
    "Trousers with large side pockets, centre pleats on the pockets and matching flaps."),
};

/** A control's name on the card: no "digital", no "(software setting)". */
const controlName = (label: string): string =>
  screenLabel(label).replace(/\s*\((?:software setting|biacromial breadth)\)/gi, "");

const UNIT_TEXT: Readonly<Record<string, (value: number) => string>> = {
  ratio: (value) => String(value),
  "%": (value) => `${value}%`,
  buttons: (value) => `${value} buttons`,
  tiers: (value) => `${value} tiers`,
  groups: (value) => `${value} groups`,
};

/** The words on a starter card and in its "About this starter" details. */
export function starterScreenText(entry: StarterEntry): {
  readonly summary: string;
  readonly about: string;
  readonly startsWith: string;
  readonly changes: readonly string[];
} {
  const words = STARTER_WORDS[entry.entryId] ?? W(`${entry.label.replace(/ · .*$/, "")}.`, `A starting point for the ${entry.label.replace(/ · .*$/, "").toLowerCase()}.`);
  const design = entry.supportedControls.filter((control) => control.kind !== "measurement" && typeof control.defaultValue === "number");
  const starts = design.slice(0, 4).map((control) =>
    `${controlName(control.label).toLowerCase()} ${(UNIT_TEXT[control.unit] ?? ((value: number) => `${value} ${control.unit}`))(control.defaultValue as number)}`);
  const startsWith = starts.length === 0 ? "" : `Starts with ${starts.slice(0, -1).join(", ")}${starts.length > 1 ? " and " : ""}${starts[starts.length - 1]}.`;
  const changes = entry.supportedControls.map((control) => {
    const kind = control.kind === "measurement" ? "body measurement" : control.kind === "design" ? "design input" : "design option";
    return `${controlName(control.label)} (${kind}): ${signed(control.min)}–${signed(control.max)} ${control.unit}`;
  });
  return { summary: words.summary, about: words.about, startsWith, changes };
}

/** A starter or garment name on screen: a "· software …" suffix (software defaults,
 *  software-defined fullness) is left out. Files and the registry keep the full name. */
export function screenGarmentName(label: string): string {
  return label.replace(/ · software[^·]*$/, "");
}
