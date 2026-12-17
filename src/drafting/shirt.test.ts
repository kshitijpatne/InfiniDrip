import { describe, expect, it } from "vitest";
import { block, blockPieces, edgeEnd, edgeLength, edgeStart, pieceEdge, rolePiece, stitchChecks, STANDARD_M } from "./index";
import { point } from "../geometry";
import { seamAllowance } from "../render/allowance";
import { dartIntake, dartOf } from "./dart";
import { addWovenShirtCollar, addWovenShirtHemVent, addWovenShirtPlackets, addWovenShirtYoke, draftWovenShirt, draftWovenShirtBody, draftWovenShirtCollar, draftWovenShirtPlackets, draftWovenShirtPocket, draftWovenShirtSleeves, draftWovenShirtYoke, frontButtonPositions, wovenHipStationY, wovenShirtHipStationY, wovenShirtBodyHalfWidths, wovenShirtAllowances, wovenShirtGuidance, WOVEN_SHIRT_ALLOWANCES, WOVEN_SHIRT_BODY_STITCHES, WOVEN_SHIRT_BAND_COLLAR_POMS, WOVEN_SHIRT_CAMP_COLLAR_POMS, WOVEN_SHIRT_COLLAR_STITCHES, WOVEN_SHIRT_POMS } from "./shirt";

describe("W04 cropped boxy Woven Shirt profile", () => {
  const measurements = { ...STANDARD_M, chest: 88, waist: 96, hip: 104, ease: 24, length: 54 };

  it("blends all body widths toward the largest girth without changing measurements", () => {
    const original = { ...measurements };
    expect(wovenShirtBodyHalfWidths(measurements, 0)).toEqual({ chestHalf: 28, waistHalf: 30, hipHalf: 32 });
    expect(wovenShirtBodyHalfWidths(measurements, 50)).toEqual({ chestHalf: 30, waistHalf: 31, hipHalf: 32 });
    expect(wovenShirtBodyHalfWidths(measurements, 100)).toEqual({ chestHalf: 32, waistHalf: 32, hipHalf: 32 });

    const body = draftWovenShirtBody(measurements, { boxySideProfile: 100 });
    const front = body.roles.front;
    expect(edgeEnd(pieceEdge(front, "armhole")).x).toBe(32);
    expect(edgeEnd(pieceEdge(front, "sideUpper")).x).toBe(32);
    expect(edgeEnd(pieceEdge(front, "sideMiddle")).x).toBe(32);
    expect(edgeEnd(pieceEdge(front, "sideLower")).x).toBe(32);
    expect(measurements).toEqual(original);
  });

  it("preserves invalid profile values and gives range, step and sleeve guidance", () => {
    const offStep = { boxySideProfile: 55 };
    expect(wovenShirtGuidance(draftWovenShirtBody(measurements, offStep), measurements, offStep)
      .find((note) => note.field === "option-boxySideProfile")?.text).toContain("in steps of 10");
    const outside = { boxySideProfile: 110 };
    expect(wovenShirtGuidance(draftWovenShirtBody(measurements, outside), measurements, outside)
      .find((note) => note.field === "option-boxySideProfile")?.text).toContain("from 0 to 100%");
    const conflictMeasurements = { ...measurements, bicep: 100 };
    expect(wovenShirtGuidance(draftWovenShirtBody(conflictMeasurements, { boxySideProfile: 100 }),
      conflictMeasurements, { boxySideProfile: 100 }).find((note) => note.field === "bicep")?.text)
      .toContain("armhole seam");
    expect(wovenShirtGuidance(draftWovenShirtBody(measurements, { boxySideProfile: 0 }),
      measurements, { boxySideProfile: 0 }).some((note) => note.field === "bicep")).toBe(false);
  });

  it("recomputes the W04 sleeve from the transformed armhole and keeps seam checks available", () => {
    const legacy = draftWovenShirt(measurements, { boxySideProfile: 0 });
    const boxy = draftWovenShirt(measurements, { boxySideProfile: 100 });
    const legacySleeve = edgeLength(pieceEdge(legacy.roles.sleeve, "capLeft"))
      + edgeLength(pieceEdge(legacy.roles.sleeve, "capRight"));
    const boxySleeve = edgeLength(pieceEdge(boxy.roles.sleeve, "capLeft"))
      + edgeLength(pieceEdge(boxy.roles.sleeve, "capRight"));
    expect(boxySleeve).not.toBe(legacySleeve);
    expect(stitchChecks(boxy, boxy.stitches).every((check) => check.ok)).toBe(true);
  });

  it("keeps the W04 hip-width station inside the crop without changing body measurements", () => {
    const cropped = { ...measurements };
    const original = { ...cropped };
    expect(wovenHipStationY(cropped.length, cropped.armholeDepth, cropped.hipDepth)).toBeGreaterThan(cropped.length);

    const block = draftWovenShirt(cropped, { boxySideProfile: 100 });
    expect(wovenShirtHipStationY(cropped, 3, true)).toBe(cropped.length - 4);
    expect(edgeEnd(pieceEdge(block.roles.front, "sideMiddle")).y).toBe(cropped.length - 4);
    expect(edgeLength(pieceEdge(block.roles.front, "sideLower"))).toBe(1);
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
    const notes = wovenShirtGuidance(block, cropped, { boxySideProfile: 100 });
    expect(notes.some((note) => note.level === "warn" && note.field === "hipDepth")).toBe(false);
    expect(notes.find((note) => note.level === "info" && note.field === "hipDepth")?.text)
      .toBeUndefined();
    expect(cropped).toEqual(original);
  });
});

describe("woven shirt body", () => {
  it("closes a zero-depth vent without a degenerate edge, marker, or non-finite cut coordinates", () => {
    const block = draftWovenShirt(STANDARD_M, { sideVentDepth: 0 });
    expect(WOVEN_SHIRT_POMS.find((pom) => pom.label === "Side vent depth")?.anchorAvailable?.(block)).toBe(false);
    const pieces = blockPieces(block);
    for (const role of ["front", "back"]) {
      const piece = block.roles[role];
      expect(piece.edges.some((edge) => edge.name === "vent")).toBe(false);
      expect(piece.marks?.some((mark) => mark.name === "ventTop") ?? false).toBe(false);
      const side = pieceEdge(piece, "sideLower");
      const hem = pieceEdge(piece, "hem");
      expect(edgeEnd(side)).toEqual(edgeStart(hem));
      const cut = seamAllowance(piece, WOVEN_SHIRT_ALLOWANCES);
      expect(cut.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    }
    expect(pieces.flatMap((piece) => seamAllowance(piece, WOVEN_SHIRT_ALLOWANCES))
      .every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
  });

  it("preserves a nonzero vent edge and exact vent-top mark geometry", () => {
    const block = draftWovenShirt(STANDARD_M, { sideVentDepth: 0.5 });
    expect(WOVEN_SHIRT_POMS.find((pom) => pom.label === "Side vent depth")?.anchorAvailable?.(block)).toBe(true);
    const front = block.roles.front;
    const back = block.roles.back;
    for (const piece of [front, back]) {
      const vent = pieceEdge(piece, "vent");
      expect(edgeLength(vent)).toBe(0.5);
      expect(piece.marks?.find((mark) => mark.name === "ventTop")).toMatchObject({ at: edgeStart(vent) });
    }
  });

  it("applies the selected hem-turn allowance only to the two body hems", () => {
    expect(wovenShirtAllowances(1.25).byPieceEdge).toMatchObject({
      "woven front": { hem: 1.25 }, "woven back lower": { hem: 1.25 },
    });
    expect(() => wovenShirtAllowances(Number.NaN)).toThrow("Hem turn is outside its supported range.");
    expect(() => wovenShirtAllowances(-0.1)).toThrow("Hem turn is outside its supported range.");
    expect(() => wovenShirtAllowances(9)).toThrow("Hem turn is outside its supported range.");
  });

  it("drafts separate front/back panels with the required named boundaries", () => {
    const block = draftWovenShirtBody(STANDARD_M);
    const front = rolePiece(block, "front");
    const back = rolePiece(block, "back");
    expect(front.onFold).toBe(false);
    expect(back.onFold).toBe(true);
    expect(front.edges.map((e) => e.name)).toEqual([
      "neckline", "shoulder", "armhole", "sideUpper", "sideMiddle", "sideLower", "hem", "centerFront",
    ]);
    expect(back.edges.map((e) => e.name)).toContain("centerBack");
    expect(stitchChecks(block, WOVEN_SHIRT_BODY_STITCHES).every((check) => check.ok)).toBe(true);
  });

  it("uses the independent neck measurement and neck ease", () => {
    const standard = rolePiece(draftWovenShirtBody(STANDARD_M), "front");
    const wider = rolePiece(draftWovenShirtBody({ ...STANDARD_M, neck: 48 }), "front");
    const eased = rolePiece(draftWovenShirtBody(STANDARD_M, { neckEase: 3 }), "front");
    expect(edgeStart(pieceEdge(wider, "neckline")).y).toBeGreaterThan(edgeStart(pieceEdge(standard, "neckline")).y);
    expect(edgeStart(pieceEdge(eased, "neckline")).x).toBe(edgeStart(pieceEdge(standard, "neckline")).x);
    expect(edgeLength(pieceEdge(eased, "neckline"))).toBeGreaterThan(edgeLength(pieceEdge(standard, "neckline")));
  });

  it("uses waist and hip inputs in the relaxed lower shape", () => {
    const base = rolePiece(draftWovenShirtBody(STANDARD_M), "front");
    const shaped = rolePiece(draftWovenShirtBody({ ...STANDARD_M, waist: 100, hip: 120 }), "front");
    expect(edgeStart(pieceEdge(shaped, "sideMiddle")).x).toBeGreaterThan(edgeStart(pieceEdge(base, "sideMiddle")).x);
    expect(edgeStart(pieceEdge(shaped, "sideLower")).x).toBeGreaterThan(edgeStart(pieceEdge(base, "sideLower")).x);
  });

  it("adds layered point collar and stand pieces that sew to the real neckline", () => {
    const block = draftWovenShirtCollar(STANDARD_M);
    expect(Object.keys(block.roles)).toEqual(["front", "back", "outerStand", "innerStand", "upperCollar", "underCollar"]);
    expect(block.roles.outerStand.onFold).toBe(true);
    expect(block.roles.upperCollar.edges.map((e) => e.name)).toEqual(["centerBack", "stand", "frontTip", "outer"]);
    expect(WOVEN_SHIRT_COLLAR_STITCHES).toHaveLength(4);
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
  });

  it("keeps collar and stand dimensions live", () => {
    const base = draftWovenShirtCollar(STANDARD_M);
    const changed = draftWovenShirtCollar(STANDARD_M, { standHeight: 3, collarLeafDepth: 8 });
    expect(edgeLength(pieceEdge(changed.roles.outerStand, "frontEnd"))).toBeGreaterThan(edgeLength(pieceEdge(base.roles.outerStand, "frontEnd")));
    expect(edgeLength(pieceEdge(changed.roles.upperCollar, "frontTip"))).toBeGreaterThan(edgeLength(pieceEdge(base.roles.upperCollar, "frontTip")));
    expect(edgeStart(pieceEdge(changed.roles.upperCollar, "outer")).y).toBeGreaterThan(edgeStart(pieceEdge(base.roles.upperCollar, "outer")).y);
  });

  it("adds full plackets with six or seven evenly spaced front marks", () => {
    const block = draftWovenShirtPlackets(STANDARD_M, { buttonCount: 6, buttonSpacing: 7 });
    const buttons = block.roles.buttonPlacket.marks!.filter((mark) => mark.kind === "button");
    const holes = block.roles.buttonholePlacket.marks!.filter((mark) => mark.kind === "buttonhole");
    expect(buttons).toHaveLength(6);
    expect(holes).toHaveLength(6);
    expect(frontButtonPositions(6, 7)).toEqual([5, 12, 19, 26, 33, 40]);
    expect(frontButtonPositions(6.5, 7)).toEqual([]);
    expect(block.roles.outerStand.marks!.filter((mark) => mark.name === "stand-button")).toHaveLength(1);
    expect(block.roles.innerStand.marks!.filter((mark) => mark.name === "stand-buttonhole")).toHaveLength(1);
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
  });

  it("adds separate front plackets without stand pieces for the camp-collar helper", () => {
    const block = draftWovenShirtPlackets(STANDARD_M, { campCollarDepth: 6, buttonCount: 6 });
    expect(block.roles).not.toHaveProperty("outerStand");
    expect(block.roles).not.toHaveProperty("innerStand");
    expect(block.roles.buttonPlacket.marks?.filter((mark) => mark.kind === "button")).toHaveLength(6);
    expect(block.roles.buttonholePlacket.marks?.filter((mark) => mark.kind === "buttonhole")).toHaveLength(6);
    expect(blockPieces(block).every((piece) => !piece.marks?.some((mark) =>
      mark.name === "stand-button" || mark.name === "stand-buttonhole"))).toBe(true);
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
  });

  it("keeps placket length and closure position tied to the live body/options", () => {
    const base = draftWovenShirtPlackets(STANDARD_M);
    const changed = draftWovenShirtPlackets(STANDARD_M, { frontOverlap: 2.5, placketWidth: 4 });
    expect(edgeLength(pieceEdge(base.roles.buttonPlacket, "attachmentRaw"))).toBe(edgeLength(pieceEdge(base.roles.front, "centerFront")));
    const baseButton = base.roles.buttonPlacket.marks!.find((mark) => mark.name === "button-1")!;
    const changedButton = changed.roles.buttonPlacket.marks!.find((mark) => mark.name === "button-1")!;
    if (!("at" in baseButton) || !("at" in changedButton)) throw new Error("button mark missing");
    expect(changedButton.at.x).toBeGreaterThan(baseButton.at.x);
    expect(edgeLength(pieceEdge(changed.roles.buttonPlacket, "top"))).toBeGreaterThan(edgeLength(pieceEdge(base.roles.buttonPlacket, "top")));
  });

  it("can add plackets to a collar block whose construction marks are absent", () => {
    const collar = draftWovenShirtCollar(STANDARD_M);
    const withoutMarks = {
      ...collar,
      roles: {
        ...collar.roles,
        outerStand: { ...collar.roles.outerStand, marks: undefined },
        innerStand: { ...collar.roles.innerStand, marks: undefined },
      },
    };
    const result = addWovenShirtPlackets(withoutMarks);
    expect(result.roles.outerStand.marks).toHaveLength(1);
    expect(result.roles.innerStand.marks).toHaveLength(1);
  });

  it("splits the real back armhole into a lower back and two-layer yoke", () => {
    const block = draftWovenShirtYoke(STANDARD_M);
    const back = block.roles.back;
    const yoke = block.roles.yoke;
    expect(back.edges.map((e) => e.name)).toEqual(["centerBack", "yokeSeam", "armholeLower", "sideUpper", "sideMiddle", "sideLower", "hem"]);
    expect(yoke.edges.map((e) => e.name)).toEqual(["centerBack", "neckline", "shoulder", "armholeUpper", "yokeSeam"]);
    expect(back.onFold).toBe(true);
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
    expect(edgeLength(pieceEdge(back, "yokeSeam"))).toBe(edgeLength(pieceEdge(yoke, "yokeSeam")));
  });

  it("keeps yoke depth live and places one patch pocket on the front", () => {
    const base = draftWovenShirtPocket(STANDARD_M);
    const changed = draftWovenShirtPocket(STANDARD_M, { yokeDepth: 13, pocketWidth: 14, pocketHeight: 15 });
    expect(edgeStart(pieceEdge(changed.roles.back, "yokeSeam")).y).toBe(13);
    expect(edgeLength(pieceEdge(changed.roles.pocket, "sideRight"))).toBe(15);
    expect(edgeLength(pieceEdge(changed.roles.pocket, "top"))).toBe(14);
    expect(changed.roles.front.marks!.some((mark) => mark.name === "pocketPlacement")).toBe(true);
    expect(stitchChecks(changed, changed.stitches).every((check) => check.ok)).toBe(true);
    expect(edgeLength(pieceEdge(base.roles.pocket, "top"))).not.toBe(edgeLength(pieceEdge(changed.roles.pocket, "top")));
  });

  it("routes collar measurement through the yoke neckline and rejects a non-curve armhole", () => {
    const collaredYoke = addWovenShirtCollar(draftWovenShirtYoke(STANDARD_M));
    expect(collaredYoke.stitches.some((stitch) => stitch.label === "Outer stand ↔ woven neckline" && stitch.b.edges.some((ref) => ref.piece === "yoke"))).toBe(true);
    const body = draftWovenShirtBody(STANDARD_M);
    const back = body.roles.back;
    const nonCurve = {
      ...body,
      roles: {
        ...body.roles,
        back: { ...back, edges: back.edges.map((edge) => edge.name === "armhole"
          ? { kind: "line" as const, name: "armhole", start: point(1, 1), end: point(2, 2) }
          : edge) },
      },
    };
    expect(() => addWovenShirtYoke(nonCurve)).toThrow("must be a curve");
  });

  it("drafts a standless camp collar directly to the neckline at the contracted depth bounds", () => {
    for (const depth of [4, 6, 8]) {
      const options = { campCollarDepth: depth };
      const block = draftWovenShirt(STANDARD_M, options);
      expect(block.roles).not.toHaveProperty("outerStand");
      expect(block.roles).not.toHaveProperty("innerStand");
      const backRole = block.roles.yoke ? "yoke" : "back";
      const necklineLength = edgeLength(pieceEdge(block.roles.front, "neckline"))
        + edgeLength(pieceEdge(block.roles[backRole]!, "neckline"));
      for (const roleId of ["upperCollar", "underCollar"] as const) {
        const collar = block.roles[roleId];
        expect(collar.edges.map((edge) => edge.name)).toEqual(["centerBack", "neckline", "frontTip", "outer"]);
        expect(edgeLength(pieceEdge(collar, "centerBack"))).toBe(depth);
        expect(edgeLength(pieceEdge(collar, "neckline"))).toBeCloseTo(necklineLength, 8);
        expect(collar.marks?.some((mark) => mark.name === "stand-button" || mark.name === "stand-buttonhole")).toBe(false);
      }
      expect(block.stitches).toContainEqual(expect.objectContaining({
        label: "Upper camp collar ↔ woven neckline",
        a: { edges: [{ piece: "upperCollar", edge: "neckline" }] },
        b: { edges: [{ piece: "front", edge: "neckline" }, { piece: backRole, edge: "neckline" }] },
      }));
      expect(block.stitches).toContainEqual(expect.objectContaining({
        label: "Under camp collar ↔ woven neckline",
        a: { edges: [{ piece: "underCollar", edge: "neckline" }] },
      }));
      expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
    }
    const offStep = { campCollarDepth: 6.25 };
    expect(wovenShirtGuidance(draftWovenShirt(STANDARD_M, offStep), STANDARD_M, offStep)
      .find((note) => note.field === "option-campCollarDepth")?.text).toContain("in steps of 0.5");
    const outside = { campCollarDepth: 8.5 };
    expect(wovenShirtGuidance(draftWovenShirt(STANDARD_M, outside), STANDARD_M, outside)
      .find((note) => note.field === "option-campCollarDepth")?.text).toContain("from 4 to 8 cm");
    const campDepthPom = WOVEN_SHIRT_CAMP_COLLAR_POMS.find((pom) => pom.label === "Camp collar depth (modeled)")!;
    expect(campDepthPom.anchor?.(draftWovenShirt(STANDARD_M, { campCollarDepth: 6 }))).toEqual({ x: 0, y: 6 });
  });

  it("drafts W07 as two matched band layers with no pointed leaves or collar closure marks", () => {
    const body = draftWovenShirtBody(STANDARD_M);
    const yoke = draftWovenShirtYoke(STANDARD_M);
    const neckLength = edgeLength(pieceEdge(body.roles.front, "neckline"))
      + edgeLength(pieceEdge(yoke.roles.yoke, "neckline"));
    for (const height of [1.5, 2.5, 3.5]) {
      const options = { bandCollarHeight: height };
      const block = draftWovenShirt(STANDARD_M, options);
      expect(Object.keys(block.roles)).toContain("outerStand");
      expect(Object.keys(block.roles)).toContain("innerStand");
      expect(Object.keys(block.roles)).not.toContain("upperCollar");
      expect(Object.keys(block.roles)).not.toContain("underCollar");
      expect(block.roles.outerStand.name).toBe("outer woven collar band");
      expect(block.roles.innerStand.name).toBe("inner woven collar band");
      for (const band of [block.roles.outerStand, block.roles.innerStand]) {
        expect(edgeLength(pieceEdge(band, "neckline"))).toBeCloseTo(neckLength, 8);
        expect(edgeLength(pieceEdge(band, "collar"))).toBeCloseTo(neckLength, 8);
        expect(edgeLength(pieceEdge(band, "frontEnd"))).toBe(height);
        expect(band.marks?.some((mark) => mark.name === "stand-button" || mark.name === "stand-buttonhole")).toBe(false);
      }
      expect(block.stitches.map((stitch) => stitch.label)).toContain("Outer collar band ↔ woven neckline");
      expect(block.stitches.map((stitch) => stitch.label)).toContain("Inner collar band ↔ outer band neckline");
      expect(block.stitches.map((stitch) => stitch.label)).toContain("Outer ↔ inner collar band finish");
      expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
      expect(block.roles.buttonPlacket.name).toBe("woven button placket");
      expect(block.roles.buttonholePlacket.name).toBe("woven buttonhole placket");
      expect(block.roles.buttonPlacket.marks?.filter((mark) => mark.kind === "button")).toHaveLength(7);
      expect(block.roles.buttonholePlacket.marks?.filter((mark) => mark.kind === "buttonhole")).toHaveLength(7);
    }
    const bandPom = WOVEN_SHIRT_BAND_COLLAR_POMS.find((pom) => pom.label === "Finished collar-band height (modeled)");
    const bandDraft = draftWovenShirt(STANDARD_M, { bandCollarHeight: 3 });
    expect(bandPom?.measure(bandDraft)).toBe(3);
    expect(bandPom?.anchor?.(bandDraft)).toEqual(point(0, 3));
  });

  it("adds W07 through the direct collar helper on a body-only Woven block", () => {
    const banded = addWovenShirtCollar(draftWovenShirtBody(STANDARD_M), { bandCollarHeight: 2.5 });
    expect(banded.roles.outerStand.name).toBe("outer woven collar band");
    expect(banded.roles.innerStand.name).toBe("inner woven collar band");
    expect(banded.roles).not.toHaveProperty("upperCollar");
    expect(banded.roles).not.toHaveProperty("underCollar");
    expect(banded.stitches).toContainEqual(expect.objectContaining({
      label: "Outer collar band ↔ woven neckline",
      b: { edges: [{ piece: "front", edge: "neckline" }, { piece: "back", edge: "neckline" }] },
    }));
    expect(stitchChecks(banded, banded.stitches).every((check) => check.ok)).toBe(true);
  });

  it("keeps invalid W07 band heights visible in actionable guidance without point-collar warnings", () => {
    for (const [height, expected] of [[4, "from 1.5 to 3.5 cm"],
      [2.25, "in steps of 0.5"], [Number.NaN, "from 1.5 to 3.5 cm"]] as const) {
      const options = { bandCollarHeight: height };
      const notes = wovenShirtGuidance(draftWovenShirt(STANDARD_M, options), STANDARD_M, options);
      expect(notes.find((note) => note.field === "option-bandCollarHeight")?.text).toContain(expected);
      expect(notes.some((note) => note.field === "option-standHeight")).toBe(false);
    }
  });

  it("uses the standless collar branch in the Woven collar-only helper", () => {
    const collar = draftWovenShirtCollar(STANDARD_M, { campCollarDepth: 6 });
    expect(collar.roles).not.toHaveProperty("outerStand");
    expect(collar.roles).not.toHaveProperty("innerStand");
    expect(collar.roles.upperCollar.name).toBe("upper camp collar");
    expect(collar.roles.underCollar.name).toBe("under camp collar");
    expect(collar.stitches.map((stitch) => stitch.label)).toEqual([
      "Shoulder seam (front ↔ back)",
      "Side seam (front ↔ back)",
      "Under camp collar ↔ woven neckline",
      "Upper camp collar ↔ woven neckline",
      "Camp collar outer seam (upper ↔ under)",
    ]);
  });

  it("adds a woven sleeve and folded band fitted to the assembled armscye", () => {
    const block = draftWovenShirtSleeves(STANDARD_M);
    expect(block.roles.sleeve.name).toBe("woven short sleeve");
    expect(block.roles.sleeveBand.name).toBe("woven folded sleeve band");
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
    const capChecks = block.stitches.filter((stitch) => stitch.label === "Woven sleeve-cap ease");
    expect(capChecks).toHaveLength(1);
    const band = draftWovenShirtSleeves(STANDARD_M, { sleeveBandDepth: 4 }).roles.sleeveBand;
    expect(edgeLength(pieceEdge(band, "sideRight"))).toBe(4);
  });

  it("turns body hems into curved edges and keeps the vent open segment explicit", () => {
    const base = draftWovenShirtPocket(STANDARD_M);
    const block = addWovenShirtHemVent(base, { sideVentDepth: 4 });
    for (const role of ["front", "back"]) {
      expect(pieceEdge(block.roles[role], "hem").kind).toBe("curve");
      expect(edgeLength(pieceEdge(block.roles[role], "vent"))).toBe(4);
      expect(block.roles[role].marks!.some((mark) => mark.name === "ventTop")).toBe(true);
    }
    expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
  });

  it("reports actionable warnings for invalid combinations instead of hiding them", () => {
    const notes = wovenShirtGuidance(draftWovenShirtBody(STANDARD_M),
      { ...STANDARD_M, neck: 50, shoulderWidth: 20, armholeDepth: 8 }, {
        neckEase: 3, buttonCount: 5, buttonSpacing: 9, frontOverlap: 4,
        placketWidth: 2, standHeight: 8, collarLeafDepth: 4, yokeDepth: 2,
        pocketWidth: 8, pocketHeight: 9, sleeveBandDepth: 1, sideVentDepth: -1, hemTurn: 0,
      });
    expect(notes.filter((note) => note.level === "warn").length).toBeGreaterThanOrEqual(13);
    expect(notes.some((note) => note.text === "Choose 6 or 7 front buttons.")).toBe(true);
    expect(notes.some((note) => note.text.includes("shoulder seam"))).toBe(true);
    expect(notes.some((note) => note.text.includes("below the underarm"))).toBe(true);
    const shortBlock = draftWovenShirtBody({ ...STANDARD_M, length: 55 });
    const shortNotes = wovenShirtGuidance(shortBlock, { ...STANDARD_M, length: 55 }, { buttonCount: 7, buttonSpacing: 9 });
    expect(shortNotes.some((note) => note.text.includes("last button"))).toBe(true);
  });

  it("moves both W03 shoulder endpoints and recalculates the armhole curves", () => {
    const options = { shoulderExtension: 4, shoulderDrop: 3 };
    const base = draftWovenShirtBody(STANDARD_M);
    const w03 = draftWovenShirtBody(STANDARD_M, options);
    for (const role of ["front", "back"] as const) {
      const baseShoulder = pieceEdge(base.roles[role], "shoulder");
      const shoulder = pieceEdge(w03.roles[role], "shoulder");
      const armhole = pieceEdge(w03.roles[role], "armhole");
      expect(edgeStart(shoulder)).toEqual(edgeStart(baseShoulder));
      expect(edgeEnd(shoulder)).toEqual(point(STANDARD_M.shoulderWidth / 2 + 4, 5.5));
      expect(armhole.kind).toBe("curve");
      if (armhole.kind !== "curve") throw new Error("W03 armhole must remain a curve");
      expect(armhole.curve.start).toEqual(edgeEnd(shoulder));
      expect(armhole.curve.control1).toEqual(point(STANDARD_M.shoulderWidth / 2 + 4, 5.5 + (STANDARD_M.armholeDepth - 5.5) * 0.45));
      expect(armhole).not.toEqual(pieceEdge(base.roles[role], "armhole"));
    }
    expect(stitchChecks(w03, w03.stitches).every((check) => check.ok)).toBe(true);
  });

  it("matches the sleeve cap to the changed W03 armhole and keeps body chest POM derived", () => {
    const measurements = { ...STANDARD_M, ease: 28 };
    const options = { shoulderExtension: 4, shoulderDrop: 3 };
    const base = draftWovenShirt(STANDARD_M);
    const w03 = draftWovenShirt(measurements, options);
    const armholeLength = edgeLength(pieceEdge(w03.roles.front, "armhole"))
      + edgeLength(pieceEdge(w03.roles.yoke, "armholeUpper"))
      + edgeLength(pieceEdge(w03.roles.back, "armholeLower"));
    const capLength = edgeLength(pieceEdge(w03.roles.sleeve, "capLeft"))
      + edgeLength(pieceEdge(w03.roles.sleeve, "capRight"));
    expect(capLength - armholeLength).toBeCloseTo(1.5, 1);
    expect(stitchChecks(w03, w03.stitches).every((check) => check.ok)).toBe(true);
    const bodyChest = WOVEN_SHIRT_POMS.find((pom) => pom.label === "Body chest (finished)")!;
    expect(bodyChest.measure(base)).toBe(STANDARD_M.chest + STANDARD_M.ease);
    expect(bodyChest.measure(w03)).toBe(measurements.chest + measurements.ease);
    expect(bodyChest.measure(w03)).toBeGreaterThan(bodyChest.measure(base));
    expect(wovenShirtGuidance(w03, measurements, options).some((note) => note.field === "bicep")).toBe(false);
  });

  it("adds sleeve caps for legacy and partial or complete W03 shoulder options", () => {
    for (const options of [{}, { shoulderExtension: 4 }, { shoulderDrop: 3 }, { shoulderExtension: 4, shoulderDrop: 3 }]) {
      const block = draftWovenShirtSleeves(STANDARD_M, options);
      const backEdge = block.roles.back.edges.some((edge) => edge.name === "armholeLower") ? "armholeLower" : "armhole";
      const yokeUpper = block.roles.yoke.edges.some((edge) => edge.name === "armholeUpper")
        ? edgeLength(pieceEdge(block.roles.yoke, "armholeUpper"))
        : 0;
      const armholeLength = edgeLength(pieceEdge(block.roles.front, "armhole"))
        + yokeUpper + edgeLength(pieceEdge(block.roles.back, backEdge));
      const capLength = edgeLength(pieceEdge(block.roles.sleeve, "capLeft"))
        + edgeLength(pieceEdge(block.roles.sleeve, "capRight"));
      expect(capLength - armholeLength).toBeCloseTo(1.5, 1);
      expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
    }
  });

  it("warns on W03 shoulder/underarm and yoke conflicts while preserving authored values", () => {
    const measurements = { ...STANDARD_M, chest: 60, shoulderWidth: 60, ease: 0, armholeDepth: 6 };
    const options = { shoulderExtension: 8, shoulderDrop: 4, yokeDepth: 7 };
    const notes = wovenShirtGuidance(draftWovenShirtBody(measurements, options), measurements, options);
    expect(notes.find((note) => note.field === "option-shoulderExtension")?.text)
      .toContain("shoulder extension");
    expect(notes.find((note) => note.field === "option-shoulderDrop")?.text)
      .toContain("shoulder drop");
    expect(notes.find((note) => note.field === "option-yokeDepth")?.text)
      .toContain("below the shoulder at 6.5 cm and above the underarm at 6 cm");
    expect(options).toEqual({ shoulderExtension: 8, shoulderDrop: 4, yokeDepth: 7 });

    const shallowOptions = { yokeDepth: 7, shoulderExtension: 4, shoulderDrop: 4.5 };
    const shallowYoke = wovenShirtGuidance(draftWovenShirtBody(STANDARD_M, shallowOptions), STANDARD_M, shallowOptions);
    expect(shallowYoke.find((note) => note.field === "option-yokeDepth")?.text)
      .toContain("below the shoulder at 7 cm");

    const bicepConflict = { ...STANDARD_M, bicep: 100 };
    const bicepNotes = wovenShirtGuidance(draftWovenShirtBody(bicepConflict, { shoulderExtension: 4, shoulderDrop: 3 }), bicepConflict, { shoulderExtension: 4, shoulderDrop: 3 });
    expect(bicepNotes.find((note) => note.field === "bicep")?.text)
      .toContain("Reduce Bicep");
    expect(bicepConflict.bicep).toBe(100);
  });

  it("flags a woven hip station below the hem and keeps all three inputs unchanged", () => {
    const invalid = { ...STANDARD_M, length: 45, armholeDepth: 24, hipDepth: 20 };
    expect(wovenHipStationY(invalid.length, invalid.armholeDepth, invalid.hipDepth)).toBeCloseTo(51.35, 8);
    const note = wovenShirtGuidance(draftWovenShirtBody(invalid), invalid)
      .find((candidate) => candidate.field === "hipDepth");
    expect(note).toMatchObject({ level: "warn" });
    expect(note!.text).toContain("below the hem");
    expect(note!.text).toContain("Increase Length");
    expect(note!.text).toContain("Hip depth");
    expect(note!.field).toBe("hipDepth");
    expect(invalid).toMatchObject({ length: 45, armholeDepth: 24, hipDepth: 20 });

    const ordinary = { ...STANDARD_M };
    expect(wovenHipStationY(ordinary.length, ordinary.armholeDepth, ordinary.hipDepth))
      .toBeLessThan(ordinary.length);
    expect(wovenShirtGuidance(draftWovenShirtBody(ordinary), ordinary)
      .some((candidate) => candidate.field === "hipDepth")).toBe(false);
  });

  it("uses button units without duplicating the whole-number warning", () => {
    const block = draftWovenShirtBody(STANDARD_M);
    const outOfRange = wovenShirtGuidance(block, STANDARD_M, { buttonCount: 8 });
    expect(outOfRange.filter((note) => note.text.includes("front buttons"))).toHaveLength(1);
    expect(outOfRange.find((note) => note.text.includes("front buttons"))!.text).toContain("6 or 7");
    const fractional = wovenShirtGuidance(block, STANDARD_M, { buttonCount: 6.5 });
    expect(fractional).toHaveLength(1);
    expect(fractional[0].text).toContain("6 or 7");
  });

  it("fails loudly when a button POM loses its point mark", () => {
    const block = draftWovenShirtPlackets(STANDARD_M);
    const broken = {
      ...block,
      roles: { ...block.roles, buttonPlacket: { ...block.roles.buttonPlacket, marks: [] } },
    };
    expect(() => WOVEN_SHIRT_POMS[5].measure(broken)).toThrow("has no point mark");
  });

  it("opens finite, equal-leg side darts whose measured intake follows each supported boundary", () => {
    for (const intake of [0.5, 4, 8]) {
      const block = draftWovenShirtBody(STANDARD_M, { bustDartIntakeCm: intake });
      const front = block.roles.front;
      const dart = dartOf(front);
      const upper = pieceEdge(front, "bustDartUpper");
      const lower = pieceEdge(front, "bustDartLower");
      const coordinates = front.edges.flatMap((edge) => edge.kind === "line"
        ? [edge.start, edge.end]
        : [edge.curve.start, edge.curve.control1, edge.curve.control2, edge.curve.end]);

      expect(front.dart?.legs).toEqual(["bustDartUpper", "bustDartLower"]);
      expect(dart).not.toBeNull();
      expect(dartIntake(front)).toBeCloseTo(intake, 8);
      expect(edgeLength(upper)).toBeCloseTo(edgeLength(lower), 8);
      expect(coordinates.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
      expect(stitchChecks(block, block.stitches).every((check) => check.ok)).toBe(true);
    }
  });

  it("keeps the dart opening continuous when its mouth splits the lower side seam", () => {
    const options = {
      bustDartIntakeCm: 0.5,
      bustDartTargetAcrossFrontPercent: 55,
      bustDartTargetFromUnderarmToHemPercent: 80,
    };
    const drafted = draftWovenShirtBody(STANDARD_M, options);
    const front = drafted.roles.front;

    expect(front.dart?.legs).toEqual(["bustDartUpper", "bustDartLower"]);
    expect(stitchChecks(drafted, drafted.stitches).every((check) => check.ok)).toBe(true);
  });

  it("skips a horizontal waist-to-hip edge while locating the side dart mouth", () => {
    const measurements = { ...STANDARD_M, hipDepth: 0 };
    const options = {
      bustDartIntakeCm: 4,
      bustDartTargetAcrossFrontPercent: 55,
      bustDartTargetFromUnderarmToHemPercent: 40,
    };
    const drafted = draftWovenShirtBody(measurements, options);

    expect(drafted.roles.front.dart?.legs).toEqual(["bustDartUpper", "bustDartLower"]);
    expect(stitchChecks(drafted, drafted.stitches).every((check) => check.ok)).toBe(true);
  });

  it("withholds the dart when its mouth target misses a very short front side seam", () => {
    const measurements = { ...STANDARD_M, length: 32 };
    const options = {
      bustDartIntakeCm: 8,
      bustDartTargetAcrossFrontPercent: 55,
      bustDartTargetFromUnderarmToHemPercent: 20,
    };
    const block = draftWovenShirtBody(measurements, options);

    expect(block.roles.front.dart).toBeUndefined();
    expect(wovenShirtGuidance(block, measurements, options).map((note) => note.text).join(" "))
      .toContain("does not fit inside the front");
  });

  it("withholds the dart when the remaining side seam is shorter than the vent", () => {
    const measurements = { ...STANDARD_M, length: 32, hipDepth: 4 };
    const options = {
      bustDartIntakeCm: 0.5,
      bustDartTargetAcrossFrontPercent: 55,
      bustDartTargetFromUnderarmToHemPercent: 80,
      sideVentDepth: 8,
    };
    const drafted = draftWovenShirtBody(measurements, options);

    expect(drafted.roles.front.dart).toBeUndefined();
    expect(wovenShirtGuidance(drafted, measurements, options).map((note) => note.text).join(" "))
      .toContain("does not fit inside the front");
  });

  it("keeps a curved vent boundary intact and safely falls back when the boundary is absent", () => {
    const options = {
      bustDartIntakeCm: 4,
      bustDartTargetAcrossFrontPercent: 55,
      bustDartTargetFromUnderarmToHemPercent: 28,
    };
    const source = draftWovenShirtBody(STANDARD_M, options);
    const sourceFront = source.roles.front;
    const sideLower = pieceEdge(sourceFront, "sideLower");
    const curvedSideLower = {
      kind: "curve" as const,
      name: "sideLower",
      curve: {
        start: edgeStart(sideLower),
        control1: point(34, 64),
        control2: point(34, 68),
        end: edgeEnd(sideLower),
      },
    };
    const curvedFront = {
      ...sourceFront,
      edges: sourceFront.edges.map((edge) => edge.name === "sideLower" ? curvedSideLower : edge),
    };
    const curved = addWovenShirtHemVent(block({ ...source.roles, front: curvedFront }, source.stitches), options);
    expect(pieceEdge(curved.roles.front, "sideLower")).toEqual(curvedSideLower);

    const missingBoundaryFront = {
      ...sourceFront,
      edges: sourceFront.edges.filter((edge) => edge.name !== "sideLower"),
    };
    const missingBoundary = addWovenShirtHemVent(
      block({ ...source.roles, front: missingBoundaryFront }, source.stitches), options,
    );
    expect(pieceEdge(missingBoundary.roles.front, "hem").kind).toBe("curve");
  });

  it.each([
    { name: "an out-of-range value", options: { bustDartIntakeCm: 8.5 }, expected: "from 0.5 to 8 cm" },
    { name: "an off-step value", options: { bustDartIntakeCm: 4.25 }, expected: "in steps of 0.5" },
    { name: "a non-finite restored value", options: { bustDartIntakeCm: Number.NaN }, expected: "Bust-dart intake: enter a number" },
    { name: "a dart target inside the placket boundary", options: {
      bustDartIntakeCm: 4,
      bustDartTargetAcrossFrontPercent: 20,
      frontOverlap: 3,
      placketWidth: 4,
    }, expected: "does not fit inside the front" },
  ])("keeps $name out of the pattern and explains the correction", ({ options, expected }) => {
    const block = draftWovenShirtBody(STANDARD_M, options);
    const guidance = wovenShirtGuidance(block, STANDARD_M, options);

    expect(block.roles.front.dart).toBeUndefined();
    expect(guidance.map((note) => note.text).join(" ")).toContain(expected);
  });

  it("keeps W02 free of W08 dart geometry and equal-leg checks", () => {
    const ordinary = draftWovenShirtBody(STANDARD_M);
    expect(ordinary.roles.front.dart).toBeUndefined();
    expect(ordinary.stitches.some((stitch) => stitch.label === "W08 bust-dart legs equal")).toBe(false);
  });

  it("keeps an infeasible in-range W08 rotation inside centerFront and recovers without clamping", () => {
    const invalidOptions = {
      bustDartIntakeCm: 4,
      bustDartTargetAcrossFrontPercent: 80,
      bustDartTargetFromUnderarmToHemPercent: 28,
    };
    const invalid = draftWovenShirtBody(STANDARD_M, invalidOptions);
    const invalidFront = invalid.roles.front;
    const points = invalidFront.edges.flatMap((edge) => edge.kind === "line"
      ? [edge.start, edge.end]
      : [edge.curve.start, edge.curve.control1, edge.curve.control2, edge.curve.end]);

    expect(invalidOptions.bustDartTargetAcrossFrontPercent).toBe(80);
    expect(invalidOptions.bustDartIntakeCm).toBe(4);
    expect(invalidFront.dart).toBeUndefined();
    expect(points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y) && x >= 0)).toBe(true);
    expect(wovenShirtGuidance(invalid, STANDARD_M, invalidOptions).map((note) => note.text).join(" "))
      .toContain("does not fit inside the front");

    const recoveredOptions = { ...invalidOptions, bustDartIntakeCm: 0.5 };
    const recovered = draftWovenShirtBody(STANDARD_M, recoveredOptions);
    expect(recovered.roles.front.dart).toBeDefined();
  });
});
