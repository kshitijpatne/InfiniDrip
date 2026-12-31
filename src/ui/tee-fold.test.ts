import { describe, expect, it } from "vitest";
import { GARMENTS, STANDARD_M } from "../drafting";
import type { Piece } from "../drafting";
import { teeFoldNeckY, teeLiveFrame } from "./tee-fold";

const front = (): Piece => GARMENTS.find((recipe) => recipe.name === "tee")!.draft(STANDARD_M, {}).roles.front!;

describe("teeFoldNeckY", () => {
  it("reads the neck end of the real Tee front's centre-front fold", () => {
    const piece = front();
    const fold = piece.edges.find((edge) => edge.name === "centerFront")!;
    expect(fold.kind).toBe("line");
    const y = teeFoldNeckY(piece);
    expect(y).toBe(Math.min((fold as { start: { y: number } }).start.y, (fold as { end: { y: number } }).end.y));
  });

  it("answers null for a front with no centre-front edge", () => {
    const piece = front();
    expect(teeFoldNeckY({ ...piece, edges: piece.edges.filter((edge) => edge.name !== "centerFront") })).toBeNull();
  });

  it("answers null when the centre-front edge is not a straight line", () => {
    const piece = front();
    const cubic = piece.edges.find((edge) => edge.kind === "curve");
    if (cubic?.kind !== "curve") throw new Error("The Tee front has a curved edge.");
    const curved = piece.edges.map((edge) => edge.name === "centerFront" ? { ...cubic, name: "centerFront" } : edge);
    expect(teeFoldNeckY({ ...piece, edges: curved })).toBeNull();
  });
});

describe("teeLiveFrame", () => {
  const frame = { minX: 10, maxX: 30, minY: 4, maxY: 12 };

  it("centres the frame and carries the fold's neck end", () => {
    const piece = front();
    expect(teeLiveFrame(frame, piece)).toEqual({ centreX: 20, centreY: 8, neckY: teeFoldNeckY(piece) });
  });

  it("answers null when the fold cannot be read", () => {
    const piece = front();
    expect(teeLiveFrame(frame, { ...piece, edges: piece.edges.filter((edge) => edge.name !== "centerFront") })).toBeNull();
  });
});
