/** A centre fold edge: it stays straight and on the fold line whatever is edited. */
export function foldEdgeName(name: string): boolean {
  return /^center(?:Front|Back)?$/i.test(name) || /^fold$/i.test(name);
}
