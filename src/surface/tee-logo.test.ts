import { describe, expect, it } from "vitest";

import { STANDARD_M, TEE, draftTshirt, type Measurements } from "../drafting";
import { draftRaglanTshirt } from "../drafting/tshirt-raglan";
import { pieceFrames } from "./piece-frames";
import { placementError, type ArtworkPlacement } from "./placement";
import { checkMark, checkPlacement, clearanceText, largestFit, nearestFit, teePrintArea } from "./print-area";
import {
  UNMEASURED, anchoredLogoLines, fileBox, logoName, frontRecordKind, makerNumbers, markCorners, placementWords, readPlacement, writeRecord,
  type InkBox, type LogoPlacement,
} from "./tee-logo";
import { v8TeeFrontFrame } from "./tee-v8-frame";

const BODIES: readonly Measurements[] = [
  STANDARD_M,
  { ...STANDARD_M, chest: 84, shoulderWidth: 38, length: 62, armholeDepth: 20, ease: 6 },
  { ...STANDARD_M, chest: 132, shoulderWidth: 52, length: 80, armholeDepth: 28, ease: 18 },
  { ...STANDARD_M, chest: 80, shoulderWidth: 54, ease: 4 },
];
const OPTION_SETS = [
  {}, { chestEase: 12 }, { teeVNeckDropCm: 7 }, { teeScoopNeckDropCm: 5 },
  { teeVNeckDropCm: 3, teeScoopNeckDropCm: 3 },
] as const;

const frameInput = (m: Measurements, options: Readonly<Record<string, number>> = {}, raglan = false) => ({
  chest: m.chest, ease: m.ease, shoulderWidth: m.shoulderWidth, length: m.length, armholeDepth: m.armholeDepth,
  options, raglan,
});

const area = teePrintArea(draftTshirt(STANDARD_M).roles.front!);
const FULL: InkBox = { x: 0, y: 0, w: 400, h: 200, unitsW: 400, unitsH: 200, method: "test" };
/** The 200 × 100 file whose visible mark is 150 × 60, inset 25 and 20. */
const PADDED: InkBox = { x: 25, y: 20, w: 150, h: 60, unitsW: 200, unitsH: 100, method: "test" };
const level = (widthCm: number, heightCm: number, acrossCm: number, downCm: number, ink = FULL): LogoPlacement =>
  ({ widthCm, heightCm, acrossCm, downCm, rotationDeg: 0, ink });
const base: ArtworkPlacement = {
  id: "logo-1", kind: "print", pieceRole: "front", widthCm: 18, heightCm: 9,
  transform: { dx: -14, dy: -20, scale: 1, rotationDeg: 0 }, zOrder: 3, sourceName: "mark.png",
};

describe("frozen v8 Tee frame", () => {
  it("equals the cut box the v8 app computed, for every neckline and the raglan front", () => {
    for (const m of BODIES) {
      for (const options of OPTION_SETS) {
        const live = pieceFrames(draftTshirt(m, options), TEE.allowances).frames.get("front")!;
        const frozen = v8TeeFrontFrame(frameInput(m, options));
        expect(frozen.centreX).toBeCloseTo((live.minX + live.maxX) / 2, 9);
        expect(frozen.centreY).toBeCloseTo((live.minY + live.maxY) / 2, 9);
      }
      const raglan = pieceFrames(draftRaglanTshirt(m), TEE.allowances).frames.get("front")!;
      const frozen = v8TeeFrontFrame(frameInput(m, {}, true));
      expect(frozen.centreX).toBeCloseTo((raglan.minX + raglan.maxX) / 2, 9);
      expect(frozen.centreY).toBeCloseTo((raglan.minY + raglan.maxY) / 2, 9);
    }
  });

  it("uses the archived default frame for records saved without option inputs", () => {
    const m = STANDARD_M;
    const archived = { chest: m.chest, ease: m.ease, shoulderWidth: m.shoulderWidth,
      length: m.length, armholeDepth: m.armholeDepth };
    const frame = v8TeeFrontFrame(archived);
    const withOptions = v8TeeFrontFrame(frameInput(m));
    expect(frame).toEqual(withOptions);
    expect(readPlacement(base, frame, null)).toEqual(readPlacement(base, withOptions, null));
  });
  it("puts the neck point where the draft does", () => {
    expect(v8TeeFrontFrame(frameInput(STANDARD_M)).neckY).toBe(STANDARD_M.chest / 20 + 3);
    expect(v8TeeFrontFrame(frameInput(STANDARD_M, { teeVNeckDropCm: 4 })).neckY).toBe(STANDARD_M.chest / 20 + 7);
  });
});

describe("saved logo numbers", () => {
  const frame = v8TeeFrontFrame(frameInput(STANDARD_M));

  it("reads a v8 record where the old math put it, without changing it", () => {
    const record = Object.freeze({ ...base, transform: Object.freeze({ ...base.transform }) });
    const read = readPlacement(record, frame, null);
    expect(read.ink.method).toBe(UNMEASURED);
    expect(read.widthCm).toBeCloseTo(18, 6);
    expect(read.heightCm).toBeCloseTo(9, 6);
    expect(read.acrossCm).toBeCloseTo(frame.centreX - 14, 5);
    expect(read.downCm).toBeCloseTo(frame.centreY - 20 - 4.5 - frame.neckY, 5);
  });

  it("measures the visible mark inside the same printed file", () => {
    const read = readPlacement(base, frame, PADDED);
    const whole = readPlacement(base, frame, null);
    expect(read.widthCm).toBeCloseTo(18 * 0.75, 6);
    expect(read.heightCm).toBeCloseTo(9 * 0.6, 6);
    expect(fileBox(read).left).toBeCloseTo(fileBox(whole).left, 5);
    expect(fileBox(read).top).toBeCloseTo(fileBox(whole).top, 5);
    expect(fileBox(read).width).toBeCloseTo(18, 5);
  });

  it("folds an old scale into the printed size", () => {
    const read = readPlacement({ ...base, transform: { ...base.transform, scale: 0.5 } }, frame, null);
    expect(read.widthCm).toBeCloseTo(9, 6);
  });

  it("keeps identity fields and holds position when allowances or the body later change", () => {
    const placement = level(15, 6, 3, 7.5, PADDED);
    const saved = writeRecord(base, placement, frame);
    expect(saved).toMatchObject({ id: "logo-1", kind: "print", pieceRole: "front", zOrder: 3, sourceName: "mark.png" });
    expect(saved.widthCm).toBeCloseTo(20, 6);
    expect(saved.heightCm).toBeCloseTo(10, 6);
    expect(placementError(saved)).toBeNull();
    // A later frame (deeper hem, different body) does not move an anchored logo.
    const later = { centreX: frame.centreX + 3, centreY: frame.centreY + 5, neckY: frame.neckY - 1 };
    expect(readPlacement(JSON.parse(JSON.stringify(saved)), later, PADDED)).toEqual(placement);
    // Older readers still get the cut-box offsets of the frame that wrote them.
    expect(saved.transform.dx).toBeCloseTo(3 - 15 / 2 - 25 * 0.1 + 10 - frame.centreX, 5);
  });

  it("applies a later measurement to an anchor written before the image was checked", () => {
    const saved = writeRecord(base, readPlacement(base, frame, null), frame);
    const read = readPlacement(saved, frame, PADDED);
    expect(read.widthCm).toBeCloseTo(13.5, 5);
    expect(read.ink).toBe(PADDED);
  });

  it("says anchored logos in maker's words and adds nothing for older records", () => {
    const anchored = writeRecord(base, level(15, 6, -9, 6, PADDED), frame);
    expect(anchoredLogoLines({ "tee/Classic tee": { placements: [anchored, base, { ...base, pieceRole: "sleeve" }] } }))
      // Two logos are present, so each is numbered.
      .toEqual([`Tee front, Logo 1 (Classic tee): 15.0 × 6.0 cm, 6.0 cm below the neck seam, 9.0 cm toward the wearer's right; sizes are the visible mark.`]);
    expect([logoName("logo-1", 1, 1), logoName("logo-2", 2, 3), logoName("front-print", 1, 2)])
      .toEqual(["Logo", "Logo 2", "front-print"]);
    expect(anchoredLogoLines({ "tee/Classic tee": { placements: [base] }, "polo/Classic": { placements: [anchored] } })).toEqual([]);
  });

  it("separates logos, kept pieces and entries it cannot read", () => {
    expect(frontRecordKind(base)).toBe("logo");
    expect(frontRecordKind({ ...base, pieceRole: "sleeve", widthCm: -1 })).toBe("kept");
    expect(frontRecordKind({ ...base, widthCm: -1 })).toBe("unreadable");
    expect(frontRecordKind({ ...base, anchor: { v: 2 } })).toBe("unreadable");
    expect(frontRecordKind(writeRecord(base, level(10, 5, 0, 7), frame))).toBe("logo");
    expect(frontRecordKind(null)).toBe("unreadable");
    expect(frontRecordKind({ id: "x" })).toBe("unreadable");
  });

  it("reports a rotated old logo by its highest point and middle", () => {
    const turned = { ...level(10, 4, 2, 8), rotationDeg: 90 };
    const corners = markCorners(turned);
    expect(Math.min(...corners.map((c) => c.x))).toBeCloseTo(0, 5);
    expect(Math.max(...corners.map((c) => c.y))).toBeCloseTo(15, 5);
    expect(makerNumbers(turned)).toEqual({ downCm: 5, acrossCm: 2 });
    expect(placementWords(level(15, 6, 0, 7.5))).toBe("15.0 × 6.0 cm, 7.5 cm below the neck seam, centred on centre front");
  });
});

describe("print area (D2)", () => {
  const check = (placement: LogoPlacement) => checkPlacement(area, placement);

  it("rejects 40 × 20 cm at Down 0.9 and admits exactly 1.0, without moving it", () => {
    const close = level(40, 20, 1.2, 0.9);
    const rejected = check(close);
    expect(rejected.ok).toBe(false);
    if (rejected.ok) return;
    expect(rejected.seam).toBe("neck seam");
    expect(rejected.shortBy).toBeCloseTo(0.1, 3);
    expect(clearanceText(rejected)).toBe("Too close to the neckband: keep 1 cm below the neck seam (short by 0.1 cm).");
    expect(close).toEqual(level(40, 20, 1.2, 0.9));
    expect(check(level(40, 20, 1.2, 1.0)).ok).toBe(true);
  });

  const flips: readonly [string, string, (t: number) => LogoPlacement, number, number, number][] = [
    ["neck seam", "", (t) => level(8, 4, 0, t), 6, 0, 1],
    ["hem", "", (t) => level(8, 4, 0, t), 30, 70, 3],
    ["side seam", "wearer's left", (t) => level(4, 4, t, 30), 0, 40, 1],
    ["side seam", "wearer's right", (t) => level(4, 4, -t, 30), 0, 40, 1],
    ["shoulder seam", "wearer's left", (t) => level(2, 2, 14, t), 3, -9, 1],
    ["shoulder seam", "wearer's right", (t) => level(2, 2, -14, t), 3, -9, 1],
    ["armhole seam", "wearer's left", (t) => level(4, 4, t, 4), 10, 30, 1],
    ["armhole seam", "wearer's right", (t) => level(4, 4, -t, 4), 10, 30, 1],
  ];

  /** Independent dense measurement: points along every seam to the mark's edges. */
  const denseDistance = (placement: LogoPlacement): number => {
    const left = placement.acrossCm - placement.widthCm / 2;
    const right = left + placement.widthCm;
    let best = Infinity;
    for (const element of area.elements) {
      const clearanceOffset = 1 - element.clearance;
      const p = element.points;
      for (let i = 0; i <= 20000; i++) {
        const t = i / 20000;
        const u = 1 - t;
        const x = p.length === 2 ? p[0]!.x * u + p[1]!.x * t
          : u ** 3 * p[0]!.x + 3 * u * u * t * p[1]!.x + 3 * u * t * t * p[2]!.x + t ** 3 * p[3]!.x;
        const y = p.length === 2 ? p[0]!.y * u + p[1]!.y * t
          : u ** 3 * p[0]!.y + 3 * u * u * t * p[1]!.y + 3 * u * t * t * p[2]!.y + t ** 3 * p[3]!.y;
        const dx = Math.max(left - x, 0, x - right);
        const dy = Math.max(placement.downCm - y, 0, y - placement.downCm - placement.heightCm);
        best = Math.min(best, Math.hypot(dx, dy) + clearanceOffset);
      }
    }
    return best;
  };

  it("stops at clearance minus 0.0005 cm on every edge and names that edge", () => {
    for (const [seam, side, at, inside, beyond] of flips) {
      let low = inside;
      let high = beyond;
      expect(check(at(low)).ok, `${seam} ${side} start`).toBe(true);
      expect(check(at(high)).ok, `${seam} ${side} end`).toBe(false);
      for (let i = 0; i < 40; i++) {
        const mid = (low + high) / 2;
        if (check(at(mid)).ok) low = mid;
        else high = mid;
      }
      const rejected = check(at(high));
      expect(rejected.ok).toBe(false);
      if (rejected.ok) continue;
      expect([rejected.seam, rejected.side]).toEqual([seam, side]);
      // `denseDistance` is normalised so that every edge flips at 0.9995.
      expect(denseDistance(at(low)), `${seam} ${side}`).toBeCloseTo(0.9995, 4);
    }
  });

  it("agrees with the dense measurement for scattered marks", () => {
    let seed = 7;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let admitted = 0;
    for (let i = 0; i < 60; i++) {
      const mark = level(1 + random() * 30, 1 + random() * 30, random() * 30 - 15, random() * 45 - 2);
      const truth = denseDistance(mark);
      if (Math.abs(truth - 0.9995) < 0.002) continue;
      const result = check(mark);
      if (result.ok) admitted++;
      expect(result.ok, JSON.stringify(mark)).toBe(truth > 0.9995);
    }
    expect(admitted).toBeGreaterThan(5);
  });

  it("names a mark that is entirely off the Tee", () => {
    const off = check(level(4, 4, 60, 20));
    expect(off.ok).toBe(false);
    if (!off.ok) expect(clearanceText(off)).toBe("Part of the logo is off the Tee front. Move it onto the Tee.");
    expect(checkMark(area, markCorners(level(200, 200, 0, -50))).ok).toBe(false);
  });

  it("follows the real neckline of a V Tee and a raglan seam", () => {
    const vee = teePrintArea(draftTshirt(STANDARD_M, { teeVNeckDropCm: 8 }).roles.front!);
    expect(vee.neckY).toBe(16);
    expect(checkPlacement(vee, level(8, 4, 0, 1)).ok).toBe(true);
    expect(checkPlacement(vee, level(4, 4, 3, -4)).ok).toBe(false);
    const raglan = teePrintArea(draftRaglanTshirt(STANDARD_M).roles.front!);
    const result = checkPlacement(raglan, level(4, 4, 17, 2));
    expect(result.ok ? "" : result.seam).toBe("raglan seam");
  });

  it("offers a nearby spot or a smaller size, only as a new value", () => {
    const high = level(10, 5, 0, -0.5);
    const moved = nearestFit(area, high)!;
    expect(moved.downCm).toBeCloseTo(1, 1);
    expect(check(moved).ok).toBe(true);
    const wide = level(60, 20, 0, 4);
    const smaller = largestFit(area, wide)!;
    expect(smaller.widthCm).toBeLessThan(60);
    expect(smaller.heightCm / smaller.widthCm).toBeCloseTo(1 / 3, 6);
    expect(smaller.acrossCm).toBe(0);
    expect(check(smaller).ok).toBe(true);
    expect(largestFit(area, level(10, 5, 0, -5))).toBeNull();
    expect(nearestFit(area, level(200, 200, 0, 5))).toBeNull();
    expect(high).toEqual(level(10, 5, 0, -0.5));
  });
});

it("requires the centre fold and measures against a reversed fold and renamed hem", () => {
  const front = draftTshirt(STANDARD_M).roles.front!;
  const fold = front.edges.find((edge) => edge.name === "centerFront")!;
  if (fold.kind !== "line") throw Error("Expected straight centre fold");
  expect(() => teePrintArea({ ...front, edges: front.edges.filter((edge) => edge !== fold) })).toThrow("no centre-front fold");
  const reversed = teePrintArea({ ...front, edges: front.edges.map((edge) =>
    edge === fold ? { ...fold, start: fold.end, end: fold.start } : edge) });
  expect(reversed).toEqual(area);
  const altered = teePrintArea({ ...front, edges: front.edges.map((edge) =>
    edge.name === "hem" ? { ...edge, name: "bottom" } : edge) });
  expect(altered.elements.filter((element) => element.seam === "seam")).toHaveLength(2);
  const bottom = Math.max(...area.outline.map(({ y }) => y));
  const near = checkPlacement(area, level(5, 2, 0, bottom - 2.25));
  expect(near).toMatchObject({ ok: false, seam: "hem", outside: false });
  expect(clearanceText(near)).toMatch(/^Too close to the hem/);
  expect(clearanceText(checkPlacement(area, level(8, 3, 0, 12)))).toBe("");
});

it("preserves unreadable legacy artwork without repairing malformed anchors", () => {
  const frame = v8TeeFrontFrame(frameInput(STANDARD_M));
  const written = writeRecord(base, level(15, 6, 0, 7.5), frame);
  const { anchor: savedAnchor } = written as ArtworkPlacement & { readonly anchor: Readonly<Record<string, unknown>> };
  for (const anchor of [null, { ...savedAnchor, markWidthCm: -1 },
    { ...savedAnchor, ink: { ...PADDED, method: undefined } },
    { ...savedAnchor, ink: { ...PADDED, w: 0 } }]) {
    const malformed = { ...written, anchor };
    expect(frontRecordKind(malformed)).toBe("unreadable");
  }
  expect(frontRecordKind({ ...written, widthCm: 0 })).toBe("unreadable");
  expect(frontRecordKind(written)).toBe("logo");
});

it("offers no resize when that would go below the minimum printable width", () => {
  const small = level(0.4, 0.2, 0, 7.5);
  expect(checkPlacement(area, small)).toEqual({ ok: true });
  expect(largestFit(area, small)).toBeNull();
});
