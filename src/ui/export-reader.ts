// The Tech Pack read on the Export screen, before anything is downloaded.
//
// Every garment but the Tee reads its production pack here, from the same measurement table, materials and
// construction the PDF prints, and the artwork as the placement pages will show it. Nothing here is a
// separate calculation: the numbers come from `techPackReading` and `placementReference`.

import type { SurfacePlacementReference } from "../export/surface-placement-pdf";

export interface ExportReaderInput {
  readonly garment: string;
  readonly sizes: readonly string[];
  readonly rows: readonly { readonly label: string; readonly values: readonly (number | null)[]; readonly tolerance?: number }[];
  readonly measurementNote?: string;
  readonly showTolerance: boolean;
  readonly bom: readonly { readonly material: string; readonly placement: string; readonly qty: string }[];
  readonly construction: readonly string[];
  readonly constructionNotice?: string;
  readonly artwork: SurfacePlacementReference | null;
  /** Set when the style has its own size plan: the sizes the file prints, which are the table's columns. */
  readonly ownSizes?: readonly string[];
  /** Facts about which design the file is made from: the style, its saved version, whether the screen has moved on. */
  readonly facts?: readonly string[];
}

const esc = (value: string): string =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cm = (value: number): string => (Math.round(value * 10) / 10).toFixed(1);

function artworkSection(ref: SurfacePlacementReference): string {
  const marks = ref.pieces.flatMap((piece) => piece.marks.map((mark) => ({ piece, mark })));
  if (marks.length === 0 && (ref.notes ?? []).length === 0) return "";
  const rows = marks.map(({ piece, mark }) =>
    `<tr><th scope="row">${esc(mark.fileName)}</th><td>${esc(piece.name)}</td>` +
    (mark.visible
      ? `<td>${cm(mark.visible.widthCm)} x ${cm(mark.visible.heightCm)} cm visible mark (picture box ${cm(mark.widthCm)} x ${cm(mark.heightCm)} cm)</td>` +
        `<td>${cm(mark.visible.dx)}, ${cm(mark.visible.dy)} cm from the piece centre</td>`
      : `<td>${cm(mark.widthCm)} x ${cm(mark.heightCm)} cm</td>` +
        `<td>${cm(mark.dx)}, ${cm(mark.dy)} cm from the piece centre</td>`) +
    `<td>${mark.problem ? esc(mark.problem) : "Fits inside the printable area"}</td></tr>`).join("");
  const table = marks.length === 0 ? "" :
    `<table class="export-reader__table"><thead><tr><th scope="col">Artwork</th><th scope="col">Piece</th>` +
    `<th scope="col">Printed size</th><th scope="col">Offset</th><th scope="col">Clearance</th></tr></thead>` +
    `<tbody>${rows}</tbody></table>`;
  const notes = (ref.notes ?? []).map((note) => `<p class="export-reader__note">${esc(note)}</p>`).join("");
  return `<section data-export-reader-section="artwork"><h4>Artwork, size ${esc(ref.sizeLabel)}</h4>${table}${notes}` +
    `<p class="export-reader__note">The file carries a placement page for each size, with the picture at true size.</p></section>`;
}

export function exportReaderMarkup(input: ExportReaderInput): string {
  const plan = input.ownSizes
    ? `<p>This style has its own size plan. The file prints ${input.ownSizes.length} size${input.ownSizes.length === 1 ? "" : "s"}: ` +
      `${input.ownSizes.map(esc).join(", ")}.</p>`
    : "";
  const measurements = plan +
    `<table class="export-reader__table export-reader__table--sizes"><thead><tr><th scope="col">Measurement (cm)</th>` +
    (input.showTolerance ? `<th scope="col">Tol +/-</th>` : "") +
    input.sizes.map((size) => `<th scope="col">${esc(size)}</th>`).join("") + `</tr></thead><tbody>` +
    input.rows.map((row) => `<tr><th scope="row">${esc(row.label)}</th>` +
      (input.showTolerance ? `<td>${row.tolerance === undefined ? "-" : cm(row.tolerance)}</td>` : "") +
      row.values.map((value) => value === null ? `<td title="Approved as not applicable to this size">N/A</td>` : `<td>${cm(value)}</td>`).join("") + `</tr>`).join("") + `</tbody></table>`;
  const facts = input.facts && input.facts.length > 0
    ? `<section data-export-reader-section="design"><h4>Which design this is</h4><ul>${input.facts.map((fact) => `<li>${esc(fact)}</li>`).join("")}</ul></section>` : "";
  const bom = input.bom.length === 0 ? "" :
    `<section data-export-reader-section="materials"><h4>Materials</h4>` +
    `<table class="export-reader__table"><thead><tr><th scope="col">Material</th><th scope="col">Placement</th>` +
    `<th scope="col">Qty</th></tr></thead><tbody>` +
    input.bom.map((row) => `<tr><th scope="row">${esc(row.material)}</th><td>${esc(row.placement)}</td><td>${esc(row.qty)}</td></tr>`).join("") +
    `</tbody></table><p class="export-reader__note">Draft estimates only. Confirm fabric, width, yield and notions before buying.</p></section>`;
  const construction = input.construction.length === 0 ? "" :
    `<section data-export-reader-section="construction"><h4>Construction</h4>` +
    (input.constructionNotice ? `<p class="export-reader__note">${esc(input.constructionNotice)}</p>` : "") +
    `<ol>${input.construction.map((step) => `<li>${esc(step)}</li>`).join("")}</ol></section>`;
  return facts + `<section data-export-reader-section="measurements"><h4>Measurements</h4>` +
    (input.measurementNote ? `<p class="export-reader__note">${esc(input.measurementNote)}</p>` : "") + `${measurements}</section>` +
    bom + construction + (input.artwork ? artworkSection(input.artwork) : "");
}
