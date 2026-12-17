// Sentence shapes that several garments share, so the same fact always reads the
// same way. Screen text only: nothing here is written to files or saved records.
// Dependency-free, like ./note, so a recipe can import it without a cycle.

/** A number as the user reads it: a true minus sign, never a hyphen. */
export function signed(value: number): string {
  return String(value).replace(/^-/, "−");
}

/** "from 60 to 160 cm in steps of 0.5"; the unit and step are optional. */
export function rangeText(min: number, max: number, unit = "", step?: number): string {
  const suffix = unit === "%" || unit === "°" ? unit : unit ? ` ${unit}` : "";
  const steps = step === undefined ? "" : ` in steps of ${step}`;
  return `from ${signed(min)} to ${signed(max)}${suffix}${steps}`;
}

const BAND_NAMES: Readonly<Record<string, string>> = {
  neckband: "neck band", cuffLeft: "left cuff", cuffRight: "right cuff", hemBand: "hem band",
};

/** The words for a knit band, in place of its internal role id. */
export function bandName(role: string): string {
  return BAND_NAMES[role] ?? "band";
}

/** A control or measurement name as the screen says it: the word "digital" (a software word)
 *  is left out. Stored labels, files and saved records keep it; only what is drawn changes.
 *  "Back armhole cut-in (digital)" reads "Back armhole cut-in"; "Digital casing depth" reads
 *  "Casing depth"; "(walked, digital)" reads "(walked)". */
export function screenLabel(label: string): string {
  const plain = label
    .replace(/\s*\(\s*(?:digital|software setting)\s*\)/gi, "")
    .replace(/,\s*digital\)/gi, ")")
    .replace(/\(digital;\s*/gi, "(")
    .replace(/\bdigital\s+/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return plain.charAt(0).toUpperCase() + plain.slice(1);
}

/** A fabric preset's name as the screen says it. The stored name (saved designs, Tech Pack
 *  material) keeps its note on how its stretch was set; the screen shows the fabric only. */
export function screenFabricName(name: string): string {
  return name.replace(/\s*\(\d+(?:\.\d+)?% width seed\)/i, "");
}

/** The one correction for a number that is blank, outside its limits or off its step. */
export function rangeCorrection(label: string, min: number, max: number, unit = "", step?: number): string {
  return `${screenLabel(label)}: enter a number ${rangeText(min, max, unit, step)}.`;
}
