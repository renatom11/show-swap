// One route past a list of booths on a show's floor map. Pure functions: no database, no clock.
// Everything a request needs is worked out here in a few milliseconds: a search from each stop's own squares, then a
// nearest-neighbour order improved by moving and reversing stretches until nothing gets better.
import type { FloorMap } from "@/lib/floormap";
import { describeLeg, type From } from "./directions";
import type { TimeWindow } from "./eta";
import { gridOf, type Approach, type Cell, type Dir, type Grid } from "./grid";
import { improve, type Step } from "./order";

export * from "./eta";
export type { Cell } from "./grid";

export interface RouteStop {
  id: number;
  /** Labels on the map. A vendor with two tables can be reached at either. */
  booths: readonly string[];
  /** When they are expected there today. */
  window?: TimeWindow | null;
  /** Nobody is at the table before this, in minutes after midnight. */
  back?: number | null;
}
export interface RouteInput {
  map: FloorMap;
  stops: readonly RouteStop[];
  /** The booth the person is standing at. Null, or a booth nobody can stand at: the entrance. */
  here?: string | null;
  /** Minutes after midnight at the start. Null: times are not looked at. */
  now?: number | null;
  /** This stop comes first whatever it costs: the person is on their way there. Several: in this order. */
  first?: number | readonly number[] | null;
  /** These come last, in this order. */
  last?: readonly number[];
  /** Full aisles (src/lib/crowd). Only ever changes the order when that costs little extra walking. */
  crowd?: RouteCrowd | null;
}
export interface RouteCrowd {
  /** Stop -> what arriving there costs, in squares, for each `slot` minutes from the start on. After the last one: nothing. */
  costs: ReadonlyMap<number, ArrayLike<number>>;
  slot: number;
  /** The order this person has already been given. It stays unless another one is clearly better. */
  keep?: readonly number[];
  /** Asked before the order is changed, with the shortest route and the other one. No: it stays the shortest. */
  accept?: (plain: readonly Arrival[], other: readonly Arrival[]) => boolean;
}
/** A stop, and about when the route gets there, in minutes after midnight. */
export interface Arrival { id: number; minute: number }
export interface Leg {
  id: number;
  /** Which of the stop's booths to walk up to. */
  booth: string;
  /** Squares to walk, from the previous stop's to the one in front of the booth. */
  path: Cell[];
  steps: string[];
}
export interface RoutePlan {
  legs: Leg[];
  /** Stops with no booth on the map, or one that is walled in, in the order given. */
  unreachable: number[];
  /** Null when the map has no entrance and nobody said where they are: the route starts at its first stop. */
  start: { kind: "entrance" | "booth"; label: string; at: Cell } | null;
  /** The order it would have been without a crowd. Null: it is that order. */
  plain: number[] | null;
}

/** Working figures for keeping to a time. They only decide the order and are never shown to anyone. */
const MINUTES_PER_SQUARE = 0.05;
const MINUTES_PER_STOP = 5;
/** What a minute costs, in squares walked. Waiting stays well under 1 / MINUTES_PER_SQUARE, or a detour would pay for itself. */
const WAITING = 5;
const LATE = 60;
/** With an empty table on the route: what a minute of waiting costs on top for each stop still to come, up to five of them. Without it
 *  the waiting would be free whenever a time later in the day has to be waited for anyway. WAITING + 5 * HELD_UP stays under 20 too. */
const HELD_UP = 2;
/** What going round a crowd may cost, in squares and waiting: a seventh of the walk, at least 6 squares and at most 25 (under two minutes). */
export const detour = (squares: number) => Math.min(25, Math.max(6, squares / 7));
/** An order somebody already has is only given up for one that saves this much, in squares: about two minutes. */
const SETTLED = 30;

/** The way into the hall from an entrance: away from the wall it is on. */
function inward(map: FloorMap, m: { x: number; y: number; w: number; h: number }): Dir {
  const gaps: [number, Dir][] = [[m.y, 2], [map.rows - m.y - m.h, 0], [m.x, 1], [map.cols - m.x - m.w, 3]];
  // In a corner the long side is the one against the wall.
  if (m.h > m.w) gaps.reverse();
  return gaps.reduce((a, b) => (b[0] < a[0] ? b : a))[1];
}

interface Start { at: number; from: From }
function starts(map: FloorMap, grid: Grid, here: string | null | undefined): Start[] {
  const booth = here ? grid.approaches(here).map((a): Start => ({ at: a.at, from: { kind: "booth", label: a.booth, facing: a.facing } })) : [];
  if (booth.length) return booth;
  return map.landmarks.filter((m) => m.kind === "entrance").flatMap((m) => {
    const facing = inward(map, m);
    return Array.from({ length: m.w * m.h }, (_, i): Start => ({
      at: (m.y + Math.floor(i / m.w)) * map.cols + m.x + (i % m.w), from: { kind: "entrance", label: "", facing },
    }));
  });
}

/** Every stop's squares on the piece of floor that reaches the most stops from where the person can start. */
function reach(map: FloorMap, grid: Grid, input: RouteInput) {
  const region = grid.regions();
  const from = starts(map, grid, input.here);
  const sides = new Map(input.stops.map((s) => [s.id, s.booths.flatMap((b) => grid.approaches(b))]));
  const count = new Map<number, number>();
  for (const list of sides.values()) for (const r of new Set(list.map((a) => region[a.at]))) count.set(r, (count.get(r) ?? 0) + 1);
  const choices = from.length ? [...new Set(from.map((s) => region[s.at]))] : [...count.keys()];
  const floor = choices.reduce((a, b) => ((count.get(b) ?? 0) > (count.get(a) ?? 0) ? b : a), choices[0] ?? -1);
  const inside = (a: { at: number }) => region[a.at] === floor;
  return {
    from: from.filter(inside),
    stops: input.stops.map((s) => ({ ...s, sides: sides.get(s.id)!.filter(inside) })).filter((s) => s.sides.length),
  };
}

function findStops(input: RouteInput) {
  const grid = gridOf(input.map);
  const found = reach(input.map, grid, input);
  if (found.stops.length < input.stops.length) {
    // Better a path through the food court than none at all.
    const loose = gridOf(input.map, true);
    const more = reach(input.map, loose, input);
    if (more.stops.length > found.stops.length) return { grid: loose, found: more };
  }
  return { grid, found };
}
/** The stops planRoute() finds a way to, whatever order it puts them in. */
export function reachable(input: Pick<RouteInput, "map" | "stops" | "here">): Set<number> {
  return new Set(findStops(input).found.stops.map((s) => s.id));
}

export function planRoute(input: RouteInput): RoutePlan {
  const { map } = input;
  const { grid, found: { stops, from } } = findStops(input);
  const n = stops.length;
  const unreachable = input.stops.filter((s) => !stops.some((t) => t.id === s.id)).map((s) => s.id);
  const startOf = (s: Start) => ({ kind: s.from.kind, label: s.from.label, at: grid.cell(s.at) });
  if (!n) return { legs: [], unreachable, start: from.length ? startOf(from[0]) : null, plain: null };

  // Row n is the start. Between two stops, the closest pair of squares counts.
  const nearest = (a: readonly { at: number }[], b: readonly Approach[]) => {
    let min = Infinity;
    for (const t of b) {
      const d = grid.distances(t.at);
      for (const s of a) min = Math.min(min, d[s.at]);
    }
    return min;
  };
  // dist[a * n + b]: squares from a to b.
  const dist = new Float64Array((n + 1) * n);
  for (let a = 0; a < n; a++) for (let b = a; b < n; b++) dist[a * n + b] = dist[b * n + a] = nearest(stops[a].sides, stops[b].sides);
  if (from.length) for (let b = 0; b < n; b++) dist[n * n + b] = nearest(from, stops[b].sides);
  const now = input.now ?? null;
  const anyAway = stops.some((s) => s.back != null);
  const timed = now !== null && (anyAway || stops.some((s) => s.window));
  // Flat lists, because this is looked at for every stop of every order. Without a time a stop is never too early or too late.
  const times = (read: (s: (typeof stops)[number]) => number | null | undefined, none: number) => Float64Array.from(stops, (s) => (now === null ? none : read(s) ?? none));
  const back = times((s) => s.back, -Infinity), opens = times((s) => s.window?.from, -Infinity), ends = times((s) => s.window?.to, Infinity);
  /** One stop further: the way there, the waiting and being late. */
  const step: Step = (s, at, i, left) => {
    const waiting = anyAway ? WAITING + HELD_UP * Math.min(5, left) : WAITING;
    let clock = at === n ? now ?? 0 : s.clock + MINUTES_PER_STOP;
    s.total += dist[at * n + i];
    clock += dist[at * n + i] * MINUTES_PER_SQUARE;
    if (clock < back[i]) {
      s.total += (back[i] - clock) * waiting;
      clock = back[i];
    }
    if (clock < opens[i]) {
      s.total += (opens[i] - clock) * waiting;
      clock = opens[i];
    }
    if (clock > ends[i]) s.total += (clock - ends[i]) * LATE;
    s.clock = clock;
    return true;
  };
  const shortest = { n, dist, step: timed ? step : null, saves: anyAway ? WAITING + HELD_UP * 5 : WAITING, pace: MINUTES_PER_SQUARE,
    fussy: Uint8Array.from(stops, (_, i) => Number(back[i] !== -Infinity || opens[i] !== -Infinity || ends[i] !== Infinity)) };
  /** Adds up an order, whole or not yet, and tells `each` when it gets to each stop. */
  const cost = (order: readonly number[], each?: (i: number, minutes: number) => void): number => {
    const s = { total: 0, clock: 0, extra: 0 };
    order.forEach((i, k) => {
      step(s, k ? order[k - 1] : n, i, order.length - k - 1);
      each?.(i, s.clock);
    });
    return s.total;
  };

  const index = new Map(stops.map((s, i) => [s.id, i]));
  const tail = [...new Set(input.last ?? [])].flatMap((id) => index.get(id) ?? []);
  const head = [...new Set([input.first ?? []].flat())].flatMap((id) => index.get(id) ?? []).filter((i) => !tail.includes(i)), since = head.at(-1) ?? n;
  const free = stops.map((_, i) => i).filter((i) => !tail.includes(i) && !head.includes(i));
  const near = [...free].sort((a, b) => dist[since * n + a] - dist[since * n + b] || a - b);
  let order = [...head, ...tail];
  let best = Infinity;
  // A few different first steps, because one greedy start can lead the whole route the wrong way round.
  for (const first of near.slice(0, n > 20 ? 2 : 4)) {
    const left = new Set(free);
    const walk = [...head, first];
    left.delete(first);
    while (left.size) {
      const row = walk[walk.length - 1] * n;
      let next = -1;
      for (const i of left) if (next < 0 || dist[row + i] < dist[row + next]) next = i;
      walk.push(next);
      left.delete(next);
    }
    const whole = [...walk, ...tail];
    const c = improve(whole, head.length, head.length + free.length, shortest);
    if (c < best) [best, order] = [c, whole];
  }

  let plain: number[] | null = null;
  if (input.crowd && free.length > 1) {
    const other = roundCrowds(order, best);
    if (other) [plain, order] = [order.map((i) => stops[i].id), other];
  }

  /** The order that keeps out of full aisles, when it is worth it and allowed. */
  function roundCrowds(plainest: readonly number[], least: number): number[] | null {
    const { costs, slot, keep, accept } = input.crowd!;
    const by = stops.map((s) => Float64Array.from(costs.get(s.id) ?? []));
    if (!by.some((c) => c.some((v) => v > 0)) && !keep?.length) return null;
    const begin = now ?? 0;
    let squares = 0;
    plainest.forEach((i, k) => { squares += dist[(k ? plainest[k - 1] : n) * n + i]; });
    const most = least + detour(squares);
    const crowded = (i: number, minute: number) => by[i][Math.floor((minute - begin) / slot)] ?? 0;
    const round: Step = (s, at, i, left) => {
      step(s, at, i, left);
      s.extra += crowded(i, s.clock);
      return s.total <= most;
    };
    const full = (o: readonly number[]): number => {
      let crowds = 0;
      const base = cost(o, (i, minute) => { crowds += crowded(i, minute); });
      return base > most ? Infinity : base + crowds;
    };
    const [lo, hi] = [head.length, head.length + free.length];
    const fresh = [...plainest];
    let good = improve(fresh, lo, hi, {
      ...shortest, step: round, fussy: shortest.fussy.map((f, i) => Number(f || by[i].some((v) => v > 0))),
      // Up to one slot later is this slot or the next one. The hair on both sides is for sums that end on the border of two.
      least: { within: slot, of: (i, clock) => Math.min(crowded(i, clock - 1e-6), crowded(i, clock), crowded(i, clock + slot), crowded(i, clock + slot + 1e-6)) },
    });
    let settled = false;
    if (keep?.length) {
      // What they had, without what is gone, and what is new where it is the least trouble.
      const had = keep.flatMap((id) => index.get(id) ?? []).filter((i) => free.includes(i));
      const mine = [...head, ...had, ...tail];
      for (const i of free.filter((x) => !had.includes(x))) {
        let [to, c] = [lo, Infinity];
        for (let at = lo; at <= mine.length - tail.length; at++) {
          const next = cost([...mine.slice(0, at), i, ...mine.slice(at)]);
          if (next < c) [to, c] = [at, next];
        }
        mine.splice(to, 0, i);
      }
      const c = full(mine);
      if (c <= good + SETTLED && had.length) { fresh.splice(0, n, ...mine); good = c; settled = true; }
    }
    if (fresh.every((i, k) => i === plainest[k]) || !Number.isFinite(good)) return null;
    const arrivals = (o: readonly number[]) => {
      const out: Arrival[] = [];
      cost(o, (i, minute) => out.push({ id: stops[i].id, minute }));
      return out;
    };
    // What they have already been given is not taken back, but they still hear why.
    const yes = accept?.(arrivals(plainest), arrivals(fresh)) ?? true;
    return yes || settled ? fresh : null;
  }

  // The order is settled; now pick the side of each booth that makes the whole walk shortest.
  interface Node { at: number; steps: number; back: Node | null; side: Approach | null; start: Start | null }
  let layer: Node[] = from.length ? from.map((s) => ({ at: s.at, steps: 0, back: null, side: null, start: s })) : [];
  for (const i of order) {
    layer = stops[i].sides.map((side) => {
      const d = grid.distances(side.at);
      let back: Node | null = null;
      for (const p of layer) if (!back || p.steps + d[p.at] < back.steps + d[back.at]) back = p;
      return { at: side.at, steps: back ? back.steps + d[back.at] : 0, back, side, start: null };
    });
  }
  const chain: Node[] = [];
  for (let p: Node | null = layer.reduce((a, b) => (b.steps < a.steps ? b : a)); p; p = p.back) chain.unshift(p);
  const begin = chain[0].start;
  if (begin) chain.shift();
  let prev = begin ? { at: begin.at, from: begin.from } : null;
  const legs = chain.map((p, k): Leg => {
    const side = p.side!;
    const path = prev ? grid.path(prev.at, p.at) : [p.at];
    const steps = prev ? describeLeg(map, grid, path, prev.from, side) : [`Start at ${side.booth}.`];
    prev = { at: p.at, from: { kind: "booth", label: side.booth, facing: side.facing } };
    return { id: stops[order[k]].id, booth: side.booth, path: path.map((i) => grid.cell(i)), steps };
  });
  return { legs, unreachable, start: begin ? startOf(begin) : null, plain };
}
