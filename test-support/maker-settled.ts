import { expect, vi } from "vitest";

// A mounted completion can include multiple fake IndexedDB tasks or a geometry
// redraw under coverage. Keep this allowance on those predicates, separate
// from the outer test deadline and from any interactive performance assertion.
export function waitForMaker<T>(assertion: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(assertion, { timeout: 12_000 });
}

/** Wait for the specific operation started by the test, then await its result. */
export async function makerCall<T>(
  operation: { mock: { results: readonly { type: string; value: T }[] } },
  index = 0,
): Promise<Awaited<T>> {
  await waitForMaker(() => expect(operation.mock.results[index]).toBeDefined());
  const result = operation.mock.results[index]!;
  if (result.type === "throw") throw result.value;
  return await result.value;
}
