/**
 * How a pattern's internal edge or mark name reads to a maker: "sideHipToThigh" and "pocket-opening" become
 * "side hip to thigh" and "pocket opening". Every screen and message that names an edge uses this one reading.
 */
export const plainPatternName = (name: string): string =>
  name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_~]+/g, " ").toLowerCase();
