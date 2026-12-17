// FROZEN copy of the save-format-v8 Classic Tee front cut box.
//
// A v8 artwork record stores dx/dy from the centre of the Tee front's cut
// bounding box (seam allowance included). Those numbers only mean something
// together with the draft and allowances that wrote them, so they are repeated
// here and must NEVER follow later changes to drafting, allowances or
// offsetting. Nothing in this file may import a live helper.

interface P { readonly x: number; readonly y: number }
type Cubic = readonly [P, P, P, P];

export interface V8TeeInput {
  readonly chest: number;
  readonly ease: number;
  readonly shoulderWidth: number;
  readonly length: number;
  readonly armholeDepth: number;
  /** The Tee's optional garment settings as they applied to the saved style. */
  readonly options?: Readonly<Record<string, number>>;
  readonly raglan?: boolean;
}

export interface V8TeeFrame {
  /** Centre of the cut box, in drafting-plane centimetres. */
  readonly centreX: number;
  readonly centreY: number;
  /** The centre-front neck seam point sits at (0, neckY). */
  readonly neckY: number;
}

const SAMPLES = 14;
const K = 0.5523;
const FLAT = 1e-9;
const at = (x: number, y: number): P => ({ x, y });
const mix = (a: P, b: P, t: number): P => at(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);

const cubicAt = (c: Cubic, t: number): P => {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const d = 3 * u * t * t;
  const e = t * t * t;
  return at(a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x, a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y);
};

/** A line (two points) or a cubic (four), with the allowance its name carried. */
interface V8Edge { readonly points: readonly P[]; readonly allowance: number }

function frontEdges(input: V8TeeInput): { readonly edges: readonly V8Edge[]; readonly neckY: number } {
  const options = input.options ?? {};
  const has = (id: string): boolean => Object.prototype.hasOwnProperty.call(options, id);
  const chestHalf = (input.chest + (options.chestEase ?? input.ease)) / 4;
  const shoulderHalf = input.shoulderWidth / 2;
  const neckHalf = input.chest / 20 + 2;
  const slope = 4;
  const vee = !input.raglan && has("teeVNeckDropCm") && !has("teeScoopNeckDropCm");
  const scoop = !input.raglan && has("teeScoopNeckDropCm") && !has("teeVNeckDropCm");
  const drop = vee ? options.teeVNeckDropCm! : scoop ? options.teeScoopNeckDropCm! : 0;
  const depth = neckHalf + 1 + drop;
  const cNeck = at(0, depth);
  const hps = at(neckHalf, 0);
  const neck: Cubic = [cNeck, at(neckHalf * K, depth), at(neckHalf, depth * K), hps];
  const underarm = at(chestHalf, input.armholeDepth);
  const sideHem = at(chestHalf, input.length);
  const hemFold = at(0, input.length);
  const side: V8Edge = { points: [underarm, sideHem], allowance: 1 };
  const hem: V8Edge = { points: [sideHem, hemFold], allowance: 2 };
  if (input.raglan) {
    // The first 78 % of the crew neck, then the raglan seam to the underarm.
    const t = 0.78;
    const p01 = mix(neck[0], neck[1], t);
    const p12 = mix(neck[1], neck[2], t);
    const p23 = mix(neck[2], neck[3], t);
    const p012 = mix(p01, p12, t);
    const p123 = mix(p12, p23, t);
    const split = mix(p012, p123, t);
    const chord = Math.hypot(underarm.x - split.x, underarm.y - split.y);
    const normal = chord === 0 ? at(0, 0) : at(-(underarm.y - split.y) / chord, (underarm.x - split.x) / chord);
    const bend = chord * 0.08;
    const c1 = mix(split, underarm, 0.28);
    const c2 = mix(split, underarm, 0.72);
    return {
      neckY: depth,
      edges: [
        { points: [cNeck, p01, p012, split], allowance: 0.6 },
        { points: [split, at(c1.x + normal.x * bend, c1.y + normal.y * bend),
          at(c2.x + normal.x * bend, c2.y + normal.y * bend), underarm], allowance: 1 },
        side, hem,
        { points: [hemFold, cNeck], allowance: 0 },
      ],
    };
  }
  const shoulder = at(shoulderHalf, slope);
  return {
    neckY: depth,
    edges: [
      { points: vee ? [cNeck, hps] : neck, allowance: 0.6 },
      { points: [hps, shoulder], allowance: 1 },
      { points: [shoulder, at(shoulderHalf, slope + (input.armholeDepth - slope) * 0.45),
        at(chestHalf - 2, input.armholeDepth - 3), underarm], allowance: 1 },
      side, hem,
      { points: [hemFold, cNeck], allowance: 0 },
    ],
  };
}

interface Sample { readonly point: P; readonly allowance: number }

const normalOf = (dx: number, dy: number): P => {
  const length = Math.hypot(dx, dy);
  return at(dy / length, -dx / length);
};

function offset(samples: readonly Sample[], sign: number): P[] {
  const n = samples.length;
  return samples.map((s, i) => {
    const prev = samples[(i - 1 + n) % n]!;
    const next = samples[(i + 1) % n]!;
    const p = s.point;
    const nIn = normalOf(p.x - prev.point.x, p.y - prev.point.y);
    const nOut = normalOf(next.point.x - p.x, next.point.y - p.y);
    const dIn = sign * prev.allowance;
    const dOut = sign * s.allowance;
    const det = nIn.x * nOut.y - nIn.y * nOut.x;
    if (Math.abs(det) < FLAT) return at(p.x + nIn.x * dIn, p.y + nIn.y * dIn);
    return at(p.x + (dIn * nOut.y - dOut * nIn.y) / det, p.y + (dOut * nIn.x - dIn * nOut.x) / det);
  });
}

const cross = (a: P, b: P): number => a.x * b.y - a.y * b.x;

function crossing(a: P, b: P, c: P, d: P): P | null {
  const ab = at(b.x - a.x, b.y - a.y);
  const cd = at(d.x - c.x, d.y - c.y);
  const denominator = cross(ab, cd);
  if (Math.abs(denominator) < 1e-9) return null;
  const ca = at(c.x - a.x, c.y - a.y);
  const t = cross(ca, cd) / denominator;
  const u = cross(ca, ab) / denominator;
  if (t <= 1e-9 || t >= 1 - 1e-9 || u <= 1e-9 || u >= 1 - 1e-9) return null;
  return at(a.x + t * ab.x, a.y + t * ab.y);
}

function trimLoops(points: P[]): P[] {
  let current = points;
  for (;;) {
    let trimmed: P[] | null = null;
    const n = current.length;
    for (let i = 0; i < n && trimmed === null; i++) {
      for (let j = i + 2; j < n; j++) {
        if (i === 0 && j === n - 1) continue;
        const hit = crossing(current[i]!, current[(i + 1) % n]!, current[j]!, current[(j + 1) % n]!);
        if (hit === null) continue;
        trimmed = [...current.slice(0, i + 1), hit, ...current.slice(j + 1)];
        break;
      }
    }
    if (trimmed === null) return current;
    current = trimmed;
  }
}

const area = (points: readonly P[]): number => {
  let sum = 0;
  for (let i = 0; i < points.length; i++) sum += cross(points[i]!, points[(i + 1) % points.length]!);
  return Math.abs(sum) / 2;
};

/** The v8 Tee front cut-box centre and neck point for one saved body. */
export function v8TeeFrontFrame(input: V8TeeInput): V8TeeFrame {
  const { edges, neckY } = frontEdges(input);
  const samples: Sample[] = [];
  for (const edge of edges) {
    if (edge.points.length === 2) samples.push({ point: edge.points[0]!, allowance: edge.allowance });
    else for (let i = 0; i < SAMPLES; i++) {
      samples.push({ point: cubicAt(edge.points as Cubic, i / SAMPLES), allowance: edge.allowance });
    }
  }
  const out = trimLoops(offset(samples, 1));
  const inner = trimLoops(offset(samples, -1));
  const cut = area(out) > area(inner) ? out : inner;
  const xs = cut.map((p) => p.x);
  const ys = cut.map((p) => p.y);
  return {
    centreX: (Math.min(...xs) + Math.max(...xs)) / 2,
    centreY: (Math.min(...ys) + Math.max(...ys)) / 2,
    neckY,
  };
}
