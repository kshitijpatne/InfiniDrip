import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { STANDARD_M, WOVEN_SHIRT } from "../drafting";
import { createSemanticSourceResolver } from "./semantic-source";

const sourceInputs = { measurements: { chest: STANDARD_M.chest }, options: {} };
beforeEach(() => vi.stubGlobal("crypto", webcrypto));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("verifies a saved Woven source once when only unused inseam changes, and hashes a new chest draft", async () => {
  const digest = vi.spyOn(webcrypto.subtle, "digest");
  const notify = vi.fn();
  const source = createSemanticSourceResolver(() => true, notify);
  const first = source.resolve(WOVEN_SHIRT, STANDARD_M, {}, sourceInputs);
  expect(first.baseBlock?.roles.front).toBeDefined();
  expect(source.resolve(WOVEN_SHIRT, STANDARD_M, {}, sourceInputs)).toBe(first);
  expect(source.resolve(WOVEN_SHIRT, { ...STANDARD_M, inseam: STANDARD_M.inseam + 3 }, {}, sourceInputs)).toBe(first);
  await vi.waitFor(() => expect(first.status).toBe("ready"));
  expect(digest).toHaveBeenCalledTimes(1);
  expect(notify).toHaveBeenCalledTimes(1);
  const changed = { ...STANDARD_M, chest: STANDARD_M.chest + 2 };
  const second = source.resolve(WOVEN_SHIRT, changed, {}, { ...sourceInputs, measurements: { chest: changed.chest } });
  expect(second.baseBlock).not.toEqual(first.baseBlock);
  await vi.waitFor(() => expect(second.status).toBe("ready"));
  expect(second.fingerprint).toBeDefined();
  expect(second.fingerprint).not.toBe(first.fingerprint);
  expect(digest).toHaveBeenCalledTimes(2);
  expect(notify).toHaveBeenCalledTimes(2);
});

it("refuses draft and digest failures and verifies a healthy replacement", async () => {
  const digest = vi.spyOn(webcrypto.subtle, "digest");
  const notify = vi.fn();
  const source = createSemanticSourceResolver(() => true, notify);
  const broken = { ...WOVEN_SHIRT, draft() { throw new Error("The sleeve could not be drawn."); } };
  const first = source.resolve(broken, STANDARD_M, {}, sourceInputs);
  expect(first).toMatchObject({ baseBlock: null, status: "failed", error: "The sleeve could not be drawn." });
  expect(source.resolve(broken, { ...STANDARD_M, inseam: 81 }, {}, sourceInputs)).toBe(first);
  const untyped = { ...WOVEN_SHIRT, draft() { throw Object.create(null); } };
  expect(source.resolve(untyped, STANDARD_M, {}, sourceInputs)).toMatchObject({
    baseBlock: null, status: "failed", error: "This garment could not be opened. Choose it again from the garment catalog.",
  });
  expect(digest).not.toHaveBeenCalled();
  expect(notify).not.toHaveBeenCalled();
  digest.mockRejectedValueOnce("Unavailable").mockRejectedValueOnce(new Error("Digest failed"));
  for (const error of ["Your edits could not be checked on this device.", "Digest failed"]) {
    source.reset();
    const failed = source.resolve(WOVEN_SHIRT, STANDARD_M, {}, sourceInputs);
    await vi.waitFor(() => expect(failed).toMatchObject({ status: "failed", error }));
  }
  source.reset();
  const healthy = source.resolve(WOVEN_SHIRT, STANDARD_M, {}, sourceInputs);
  await vi.waitFor(() => expect(healthy.status).toBe("ready"));
  expect(notify).toHaveBeenCalledTimes(3);
});

it("ignores settlements from a superseded draft or a replaced mount", async () => {
  let finish!: () => Promise<void>;
  let reject!: (error: Error) => void;
  const actual = webcrypto.subtle.digest.bind(webcrypto.subtle);
  vi.spyOn(webcrypto.subtle, "digest")
    .mockImplementationOnce((...args) => new Promise((resolve) => { finish = async () => { resolve(await actual(...args)); }; }))
    .mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }));
  let mounted = true;
  const notify = vi.fn();
  const source = createSemanticSourceResolver(() => mounted, notify);
  const older = source.resolve(WOVEN_SHIRT, STANDARD_M, {}, sourceInputs);
  const pending = source.resolve(WOVEN_SHIRT, { ...STANDARD_M, chest: STANDARD_M.chest + 2 }, {}, sourceInputs);
  await finish();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(older.status).toBe("checking");
  mounted = false;
  const newNotify = vi.fn();
  const replacement = createSemanticSourceResolver(() => true, newNotify).resolve(WOVEN_SHIRT, STANDARD_M, {}, sourceInputs);
  reject(new Error("Old mount digest failed"));
  await vi.waitFor(() => expect(replacement.status).toBe("ready"));
  expect(pending.status).toBe("checking");
  expect(notify).not.toHaveBeenCalled();
  expect(newNotify).toHaveBeenCalledTimes(1);
});
