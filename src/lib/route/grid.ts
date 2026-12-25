// The hall as squares you can and cannot walk on, and shortest paths over it.
import type { FloorMap, Landmark } from "@/lib/floormap";

export interface Cell { x: number; y: number }
/** 0 up the map, 1 right, 2 down, 3 left. */
export type Dir = 0 | 1 | 2 | 3;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
export const turned = (d: Dir, by: number) => ((d + by) % 4) as Dir;

/** A free square beside a booth, and the way you face there to look at the booth. */
export interface Approach { at: number; booth: string; facing: Dir }

/** Squares of worked-out distances one grid holds on to: 4 MB of them. */
const MAX_KEPT = 1_000_000;

export class Grid {
  readonly cols: number;
  readonly rows: number;
  /** Label of the booth on each square, "" where there is none. */
  readonly booth: string[];
  readonly landmark: (Landmark | undefined)[];
  private readonly shut: Uint8Array;
  private readonly places = new Map<string, Cell>();
  private readonly known = new Map<number, Int32Array>();

  /** Booths are in the way, and so are the stage, the food and the like unless `throughLandmarks`. An entrance never is. */
  constructor(map: FloorMap, throughLandmarks = false) {
    this.cols = map.cols;
    this.rows = map.rows;
    const n = map.cols * map.rows;
    this.booth = Array<string>(n).fill("");
    this.landmark = Array<Landmark | undefined>(n).fill(undefined);
    this.shut = new Uint8Array(n);
    for (const m of map.landmarks) {
      for (let y = m.y; y < m.y + m.h; y++) {
        for (let x = m.x; x < m.x + m.w; x++) {
          this.landmark[y * this.cols + x] = m;
          if (m.kind !== "entrance" && !throughLandmarks) this.shut[y * this.cols + x] = 1;
        }
      }
    }
    for (const b of map.booths) {
      this.booth[b.y * this.cols + b.x] = b.label;
      this.shut[b.y * this.cols + b.x] = 1;
      this.places.set(b.label, b);
    }
  }

  cell(i: number): Cell { return { x: i % this.cols, y: Math.floor(i / this.cols) }; }
  /** The next square that way, or -1 at the wall. */
  step(i: number, d: Dir): number {
    const x = (i % this.cols) + DX[d];
    const y = Math.floor(i / this.cols) + DY[d];
    return x < 0 || y < 0 || x >= this.cols || y >= this.rows ? -1 : y * this.cols + x;
  }
  open(i: number): boolean { return i >= 0 && !this.shut[i]; }

  /** A booth, or a place written as in ./spot. */
  approaches(label: string): Approach[] {
    if (label[0] === "@") return this.around(label);
    const b = this.places.get(label);
    if (!b) return [];
    const at = b.y * this.cols + b.x;
    return ([0, 1, 2, 3] as Dir[]).flatMap((d) => {
      const next = this.step(at, d);
      return this.open(next) ? [{ at: next, booth: label, facing: turned(d, 2) }] : [];
    });
  }

  /** The squares beside every landmark of one kind. An entrance is walked into, and somebody there faces the wall it is in. */
  private around(label: string): Approach[] {
    return this.landmark.flatMap((m, at) => {
      if (!m || `@${m.kind}` !== label) return [];
      if (m.kind === "entrance") {
        const out = ((m.h > m.w ? [1, 3, 0, 2] : [0, 2, 1, 3]) as Dir[]).find((d) => this.step(at, d) < 0);
        return this.open(at) ? [{ at, booth: label, facing: out ?? 0 }] : [];
      }
      return ([0, 1, 2, 3] as Dir[]).flatMap((d) => {
        const next = this.step(at, d);
        return this.open(next) && this.landmark[next]?.kind !== m.kind ? [{ at: next, booth: label, facing: turned(d, 2) }] : [];
      });
    });
  }

  /** Steps from one square to every other; -1 where there is no way. Kept, because legs share their ends. */
  distances(from: number): Int32Array {
    const have = this.known.get(from);
    if (have) return have;
    // One grid serves everybody at a show, and a big hall has thousands of squares to start from.
    if (this.known.size * this.shut.length > MAX_KEPT) this.known.clear();
    const dist = new Int32Array(this.cols * this.rows).fill(-1);
    const queue = new Int32Array(dist.length);
    let tail = 1;
    queue[0] = from;
    dist[from] = 0;
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      for (let d = 0; d < 4; d++) {
        const next = this.step(i, d as Dir);
        if (next < 0 || this.shut[next] || dist[next] >= 0) continue;
        dist[next] = dist[i] + 1;
        queue[tail++] = next;
      }
    }
    this.known.set(from, dist);
    return dist;
  }

  /** Which connected piece of floor each square belongs to; -1 for squares nobody can stand on. */
  regions(): Int32Array { return (this.pieces ??= this.findPieces()); }
  private pieces: Int32Array | null = null;
  private findPieces(): Int32Array {
    const out = new Int32Array(this.cols * this.rows).fill(-1);
    for (let i = 0, n = 0; i < out.length; i++) {
      if (!this.open(i) || out[i] >= 0) continue;
      const stack = [i];
      out[i] = n;
      while (stack.length) {
        const at = stack.pop()!;
        for (let d = 0; d < 4; d++) {
          const next = this.step(at, d as Dir);
          if (this.open(next) && out[next] < 0) { out[next] = n; stack.push(next); }
        }
      }
      n++;
    }
    return out;
  }

  /** A shortest path, both ends included, and of those the one with the fewest turns: the one a person would describe. */
  path(from: number, to: number): number[] {
    const left = this.distances(to);
    if (left[from] < 0) return [];
    if (from === to) return [from];
    type State = { at: number; dir: Dir; turns: number; back: State | null };
    let layer = new Map<number, State>();
    for (let d = 0 as number; d < 4; d++) {
      const next = this.step(from, d as Dir);
      if (this.open(next) && left[next] === left[from] - 1) layer.set(next * 4 + d, { at: next, dir: d as Dir, turns: 0, back: null });
    }
    for (let togo = left[from] - 1; togo > 0; togo--) {
      const ahead = new Map<number, State>();
      for (const s of layer.values()) {
        for (let d = 0; d < 4; d++) {
          const next = this.step(s.at, d as Dir);
          if (!this.open(next) || left[next] !== togo - 1) continue;
          const turns = s.turns + (d === s.dir ? 0 : 1);
          const key = next * 4 + d;
          const other = ahead.get(key);
          if (!other || turns < other.turns) ahead.set(key, { at: next, dir: d as Dir, turns, back: s });
        }
      }
      layer = ahead;
    }
    let best: State | null = null;
    for (const s of layer.values()) if (!best || s.turns < best.turns) best = s;
    const out: number[] = [];
    for (let s = best; s; s = s.back) out.push(s.at);
    out.push(from);
    return out.reverse();
  }
}

const grids = new WeakMap<FloorMap, [Grid?, Grid?]>();
/** The grid of a map, with what has been worked out on it before. For maps that nobody changes any more (getShowMap hands out the same one). */
export function gridOf(map: FloorMap, throughLandmarks = false): Grid {
  let both = grids.get(map);
  if (!both) grids.set(map, (both = []));
  return (both[throughLandmarks ? 1 : 0] ??= new Grid(map, throughLandmarks));
}
