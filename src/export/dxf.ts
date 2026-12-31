// DXF export — the format CAD tools and professional cutters read. DXF is just
// text: pairs of (group code, value), one per line. We emit a minimal R12 file
// with old-style POLYLINE entities, which virtually every tool imports.
//
// Two differences from our internal world, both handled here:
//   - layers: cut lines go on a "CUT" layer, sew lines on "SEW", so the user can
//     toggle them apart in CAD.
//   - up is up: our y grows downward (screen style); CAD's y grows upward, so we
//     flip every y to height - y, otherwise the pattern imports upside down.
// Coordinates are in centimetres (same as everywhere else in the app).

import { Piece, AllowanceSpec } from "../drafting";
import { flattenPiece, layoutPieces, Polyline } from "./layout";
import { polylineBounds } from "./layout";
import { patternMarksDxf, translatePatternMarks } from "./pattern-mark";
import { outlinePoints } from "../render";

const num = (n: number, coordinateDecimals: 3 | 6): string => {
  const scale = 10 ** coordinateDecimals;
  return (Math.round(n * scale) / scale).toString();
};

/** One DXF (group code, value) pair: two lines. */
function pair(code: number, value: string | number): string {
  return `${code}\n${value}\n`;
}

/** A closed POLYLINE entity on `layer`, with y flipped to CAD's up-axis. */
function polyline(pts: Polyline, layer: string, height: number, coordinateDecimals: 3 | 6): string {
  let out = pair(0, "POLYLINE") + pair(8, layer) + pair(66, 1) + pair(70, 1);
  for (const p of pts) {
    out += pair(0, "VERTEX") + pair(8, layer) +
      pair(10, num(p.x, coordinateDecimals)) + pair(20, num(height - p.y, coordinateDecimals));
  }
  return out + pair(0, "SEQEND");
}

/** A minimal DXF of the pieces: cut lines on layer CUT, sew lines on layer SEW. */
export function exportDxf(
  pieces: readonly Piece[], allowance: AllowanceSpec, cutOutlines?: readonly Polyline[],
  coordinateDecimals: 3 | 6 = 3,
  buttonholePointStyle: "point" | "cross" = "point",
  layoutGapCm = 2,
): string {
  if (cutOutlines && cutOutlines.length !== pieces.length) {
    throw new Error("DXF cut outline count must match its piece count");
  }
  if (!Number.isFinite(layoutGapCm) || layoutGapCm < 0) {
    throw new Error("DXF layout gap must be a non-negative finite number");
  }
  const flats = pieces.map((piece, index) => {
    return cutOutlines
      ? { name: piece.name, sew: outlinePoints(piece), cut: cutOutlines[index]! }
      : flattenPiece(piece, allowance);
  });
  const layout = layoutPieces(flats, layoutGapCm);
  const entities = layout.pieces
    .map((p, i) => {
      const original = pieces[i];
      const flat = flats[i]!;
      const originalBounds = polylineBounds(flat.cut);
      const placedBounds = polylineBounds(p.cut);
      const marks = translatePatternMarks(original.marks,
        placedBounds.minX - originalBounds.minX, placedBounds.minY - originalBounds.minY);
      return polyline(p.cut, "CUT", layout.height, coordinateDecimals) +
        polyline(p.sew, "SEW", layout.height, coordinateDecimals) +
        patternMarksDxf(marks, layout.height, coordinateDecimals, buttonholePointStyle);
    })
    .join("");
  return pair(0, "SECTION") + pair(2, "ENTITIES") + entities +
    pair(0, "ENDSEC") + pair(0, "EOF");
}
