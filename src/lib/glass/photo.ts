// Marking a whole case in its photo at once. The vendor puts a finger on the outer cards; a photo of a flat case is a square seen at an
// angle, so four of them say where every other card lies (a homography). And the way back: which cards lie in one row, told from the marks.
import { FULL, apart, pitch, type Spot } from "@/lib/casephoto/spot";

const HALF = FULL / 2, whole = (n: number) => Math.min(FULL, Math.max(0, Math.round(n)));

/** The unit square onto four points, clockwise from the back left. x = (a u + b v + c) / w, y = (d u + e v + f) / w, w = g u + h v + 1. */
export function homography([p, q, r, s]: readonly Spot[]): (u: number, v: number) => Spot & { w: number } {
  const dx1 = q.x - r.x, dx2 = s.x - r.x, dx3 = p.x - q.x + r.x - s.x, dy1 = q.y - r.y, dy2 = s.y - r.y, dy3 = p.y - q.y + r.y - s.y;
  const det = dx1 * dy2 - dx2 * dy1;
  let g = det ? (dx3 * dy2 - dx2 * dy3) / det : 0, h = det ? (dx1 * dy3 - dx3 * dy1) / det : 0;
  // Corners that no photo of a flat case can have, half way through a drag: then evenly along the sides.
  if (1 + g <= 0.05 || 1 + h <= 0.05 || 1 + g + h <= 0.05) g = h = NaN;
  return (u, v) => {
    if (Number.isNaN(g)) {
      const mix = (k: "x" | "y") => (1 - v) * ((1 - u) * p[k] + u * q[k]) + v * ((1 - u) * s[k] + u * r[k]);
      return { x: mix("x"), y: mix("y"), w: 1 };
    }
    const w = g * u + h * v + 1;
    return { x: ((q.x - p.x + g * q.x) * u + (s.x - p.x + h * s.x) * v + p.x) / w, y: ((q.y - p.y + g * q.y) * u + (s.y - p.y + h * s.y) * v + p.y) / w, w };
  };
}

export type Ends = readonly [left: Spot, right: Spot];
/**
 * The middle of every card, row by row from the back. `ends`: the first and the last card of each row; of the rows between the outer two,
 * null for where the corners say they are.
 */
export function layMarks(rows: readonly number[], ends: readonly (Ends | null)[]): Spot[][] {
  const last = rows.length - 1, a = ends[0], b = ends[last];
  if (!a || !b) return rows.map(() => []);
  const to = homography([a[0], a[1], b[1], b[0]]);
  return rows.map((n, r) => {
    // One row is a line, seen straight on as far as anybody knows.
    const v = last ? r / last : 0, l = last ? to(0, v) : { ...a[0], w: 1 }, m = last ? to(1, v) : { ...a[1], w: 1 }, own = ends[r];
    const [from, till] = own ?? [l, m];
    return Array.from({ length: n }, (_, j) => {
      const u = n > 1 ? j / (n - 1) : 0.5, p = (1 - u) * l.w, q = u * m.w;
      return { x: whole((p * from.x + q * till.x) / (p + q)), y: whole((p * from.y + q * till.y) / (p + q)) };
    });
  });
}
/** Where the handles are before anybody has moved them: a case photographed from in front of it. */
export function firstEnds(rows: readonly number[]): (Ends | null)[] {
  const at = (y: number, in_: number): Ends => [{ x: in_, y }, { x: FULL - in_, y }];
  return rows.length === 1 ? [at(HALF, 1000)] : rows.map((_, r) => (r === 0 ? at(1800, 1400) : r === rows.length - 1 ? at(8200, 900) : null));
}

/** The rows in a photo that has been marked card by card, back row first. A row is a chain of cards, each beside the next. */
export function rowsOfMarks<T extends Spot>(marks: readonly T[], size: { width: number; height: number }): T[][] {
  const step = pitch(marks, size) * Math.max(size.width, size.height), px = marks.map((m) => ({ m, x: (m.x * size.width) / FULL, y: (m.y * size.height) / FULL }));
  const row = px.map((_, i) => i), root = (i: number): number => (row[i] === i ? i : root(row[i]));
  px.forEach((a, i) => {
    let best = -1, near = Infinity;
    px.forEach((b, j) => {
      const dx = b.x - a.x, dy = Math.abs(b.y - a.y);
      // To the right of it, and hardly higher or lower: the row behind is more than a card away.
      if (dx > 0 && dy < 0.45 * dx && dy < step * 0.6 && dx < near) { best = j; near = dx; }
    });
    if (best >= 0) row[root(best)] = root(i);
  });
  const by = new Map<number, typeof px>();
  px.forEach((p, i) => { const r = root(i); by.set(r, [...(by.get(r) ?? []), p]); });
  const mid = (r: typeof px) => r.reduce((n, p) => n + p.y, 0) / r.length;
  return [...by.values()].sort((a, b) => mid(a) - mid(b)).map((r) => r.sort((a, b) => a.x - b.x).map((p) => p.m));
}
/** Which of these marks lies at which place: each at one, the nearest. */
export function marksAt<T extends Spot>(places: readonly Spot[], marks: readonly T[], size: { width: number; height: number }): (T | null)[] {
  const reach = pitch(places, size) * 0.6, out: (T | null)[] = places.map(() => null), used = new Set<T>();
  const pairs = places.flatMap((p, i) => marks.map((m) => ({ i, m, far: apart(p, m, size) }))).filter((x) => x.far <= reach).sort((x, y) => x.far - y.far);
  for (const { i, m } of pairs) if (!out[i] && !used.has(m)) { out[i] = m; used.add(m); }
  return out;
}

// ---- Naming them ----

export interface Nameable { id: number; name: string; set: string; cat: string; slab: boolean; many: number; status: string }
/** Which card the next one is, the likeliest first: what lies beside it in the row and behind it is mostly of the same kind. `cards`: as the page has them, those in the glass first. */
export function likeliest<T extends Nameable>(cards: readonly T[], used: ReadonlyMap<number, number>, beside: readonly T[]): T[] {
  const gone = (c: T) => c.status !== "available" && c.status !== "reserved", last = (s: string) => s.toLowerCase().split(" ").at(-1);
  const score = (c: T, i: number) => beside.reduce((n, b, k) => n + ((c.set !== "" && c.set === b.set ? 2 : 0) + (c.slab === b.slab ? 2 : 0) + (c.cat === b.cat ? 0.7 : 0) + (last(c.name) === last(b.name) ? 0.5 : 0)) / (k + 1), 0)
    - (5 * i) / Math.max(1, cards.length) - ((used.get(c.id) ?? 0) >= Math.max(1, c.many) ? 50 : 0) - (gone(c) ? 100 : 0);
  return cards.map((c, i) => ({ c, s: score(c, i) })).sort((a, b) => b.s - a.s).map(({ c }) => c);
}
