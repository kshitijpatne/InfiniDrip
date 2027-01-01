import { describe, expect, it } from "vitest";
import { latestMemo } from "./latest-memo";

describe("latestMemo", () => {
  const draft = (): void => undefined;
  const other = (): void => undefined;

  it("reuses the result only while both the identity and the values are unchanged", () => {
    const memo = latestMemo<{ n: number }>();
    let runs = 0;
    const compute = () => ({ n: ++runs });
    const first = memo([draft, "a"], "k1", compute);
    expect(memo([draft, "a"], "k1", compute)).toBe(first);
    expect(runs).toBe(1);
    expect(memo([draft, "a"], "k2", compute)).not.toBe(first);
    expect(memo([other, "a"], "k2", compute).n).toBe(3);
    expect(memo([other], "k2", compute).n).toBe(4);
  });

  it("never holds or replays a failure", () => {
    const memo = latestMemo<number>();
    let attempts = 0;
    const flaky = (): number => { attempts += 1; if (attempts === 1) throw new RangeError("not drawable"); return 7; };
    expect(() => memo([], "k", flaky)).toThrow("not drawable");
    expect(memo([], "k", flaky)).toBe(7);
    expect(attempts).toBe(2);
  });
});
