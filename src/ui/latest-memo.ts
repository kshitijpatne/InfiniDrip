/**
 * Holds the latest result of a pure computation while its inputs are unchanged. `identity` lists the functions and
 * tables the result depends on (compared by reference), `key` the values it depends on (compared as text). A
 * different identity or key recomputes; a computation that throws keeps nothing, so a failure is never replayed.
 */
export function latestMemo<R>(): (identity: readonly unknown[], key: string, compute: () => R) => R {
  let held: { readonly identity: readonly unknown[]; readonly key: string; readonly value: R } | null = null;
  return (identity, key, compute) => {
    if (held && held.key === key && held.identity.length === identity.length
      && held.identity.every((part, index) => part === identity[index])) return held.value;
    const value = compute();
    held = { identity, key, value };
    return value;
  };
}
