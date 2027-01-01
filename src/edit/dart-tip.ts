// A dart's tip (its apex) is the corner where its two legs meet. It is an ordinary corner handle, but it is the
// one a person reaches for to make a dart deeper, shallower or lean; this names it, and reads the dart back in
// the three numbers that describe it: how deep, how wide at the mouth, how far the tip leans from the mouth's middle.

import { distance } from "../geometry";
import { edgeEnd, edgeStart, pieceDarts, type Piece } from "../drafting";

export interface DartTip {
  /** The index of the edge that starts at the tip (the lower leg): a corner handle with this `edge` is the tip. */
  readonly edgeIndex: number;
  /** The upper leg's name, which is how the dart is named everywhere else. */
  readonly upperLeg: string;
  readonly depthCm: number;
  readonly widthCm: number;
  /** Signed distance of the tip along the mouth from its middle, toward the mouth's end. */
  readonly leanCm: number;
}

/** The tip of every dart whose two legs are side by side on the piece. */
export function dartTips(piece: Piece): readonly DartTip[] {
  const count = piece.edges.length;
  return pieceDarts(piece).flatMap((dart) => {
    const upper = piece.edges.findIndex((edge) => edge.name === dart.legs[0]);
    if (upper < 0 || piece.edges[(upper + 1) % count]!.name !== dart.legs[1]) return [];
    const tip = edgeEnd(piece.edges[upper]!);
    const from = edgeStart(piece.edges[upper]!);
    const to = edgeEnd(piece.edges[(upper + 1) % count]!);
    const width = distance(from, to);
    const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const along = width < 1e-9 ? { x: 1, y: 0 } : { x: (to.x - from.x) / width, y: (to.y - from.y) / width };
    const offset = { x: tip.x - middle.x, y: tip.y - middle.y };
    return [{
      edgeIndex: (upper + 1) % count, upperLeg: dart.legs[0],
      depthCm: Math.abs(offset.x * -along.y + offset.y * along.x), widthCm: width, leanCm: offset.x * along.x + offset.y * along.y,
    }];
  });
}

const cm = (value: number): string => (Math.round(value * 10) / 10).toFixed(1);

/** "3.0 cm deep, 1.2 cm wide at the mouth, tip 0.4 cm off centre" */
export function dartWords(tip: DartTip): string {
  const lean = Math.abs(tip.leanCm) < 0.05 ? "tip centred on the mouth" : `tip ${cm(Math.abs(tip.leanCm))} cm off centre`;
  return `${cm(tip.depthCm)} cm deep, ${cm(tip.widthCm)} cm wide at the mouth, ${lean}`;
}
