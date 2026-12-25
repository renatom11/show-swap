// Who of a few friends goes to which table, so that all of them are through the hall at about the same time and nobody crosses it for
// nothing. Pure functions: no database, no clock. The order in which one person walks is ../route's business.
import type { FloorMap } from "@/lib/floormap";
import { gridOf } from "@/lib/route/grid";
import { MINUTES_PER_TALK, SECONDS_PER_SQUARE } from "@/lib/route/loop";
import { improve } from "@/lib/route/order";

export interface SplitTable {
  id: number;
  /** Labels on the map. */
  booths: readonly string[];
  /** Who may be sent there. */
  can: readonly number[];
  /** Who goes there anyway. The table then costs everybody else nothing. */
  must: readonly number[];
  /** Nobody is at the table before this, in minutes after midnight. */
  back: number | null;
}
export interface Walker {
  id: number;
  /** The booth they are at. Null: the entrance. */
  here: string | null;
  /** The table they are on their way to. It is not taken from them. */
  next: number | null;
  /** Minutes they have fallen behind. */
  late: number;
}
export interface SplitInput {
  map: FloorMap | null;
  tables: readonly SplitTable[];
  walkers: readonly Walker[];
  now: number;
  /** Who each table was given to before. People know that one: it stays unless that costs somebody a lot. */
  before?: ReadonlyMap<number, number>;
  /** Somebody has just joined, and everybody expects other tables: any better arrangement will do. */
  fresh?: boolean;
}

/** Squares between two tables when the map does not say. */
const SOME_WAY = 30;
/** An arrangement people know is only given up when, of those it changes something for, the last one is through this many minutes sooner. */
export const WORTH_CHANGING = 10;
/** Tables are split evenly first, and only then for a short way: with so many tables each, one of them is no matter, so that somebody can
 *  have the near half of the hall. Beyond that a table costs more than any way through the hall. */
const TABLES_A_LOOSE_ONE = 4, MOST_LOOSE = 3, UNEVEN = 1e6;
const SQUARE = SECONDS_PER_SQUARE / 60;
/** Changes smaller than this are not worth a new arrangement (minutes squared, see `cost`). */
const WORTH = 1;
const ROUNDS = 40;

/** Squares from every table to every other. The last rows are where the walkers start, in their order. */
export function distances(map: FloorMap | null, tables: readonly SplitTable[], walkers: readonly Walker[]): Float64Array {
  const n = tables.length, size = n + walkers.length, out = new Float64Array(size * size);
  const grid = map && gridOf(map);
  const doors = !map || !grid ? [] : map.landmarks.filter((m) => m.kind === "entrance")
    .flatMap((m) => Array.from({ length: m.w * m.h }, (_, i) => (m.y + Math.floor(i / m.w)) * map.cols + m.x + (i % m.w)));
  const squares = (booths: readonly string[]) => (grid ? booths.flatMap((b) => grid.approaches(b).map((a) => a.at)) : []);
  const at = [...tables.map((t) => squares(t.booths)), ...walkers.map((w) => { const own = w.here ? squares([w.here]) : []; return own.length ? own : doors; })];
  for (let a = 0; a < size; a++) {
    for (let b = a + 1; b < size; b++) {
      let best = Infinity;
      for (const from of at[a]) {
        const d = grid!.distances(from);
        for (const to of at[b]) if (d[to] >= 0 && d[to] < best) best = d[to];
      }
      out[a * size + b] = out[b * size + a] = best === Infinity ? SOME_WAY : best;
    }
  }
  return out;
}

/** Table -> who goes there for all of them. A table that somebody goes to anyway names one of those. */
export function splitHall({ map, tables, walkers, now, before = new Map(), fresh = false }: SplitInput): Map<number, number> {
  const out = new Map<number, number>();
  if (!walkers.length) return out;
  const n = tables.length, k = walkers.length, size = n + k, dist = distances(map, tables, walkers);
  const who = new Map(walkers.map((w, i) => [w.id, i]));
  const routes: number[][] = walkers.map(() => []);
  const squares = walkers.map(() => 0);
  /** The latest any of their tables has somebody at it again. */
  const waits = walkers.map(() => 0);
  const leg = (w: number, route: readonly number[], i: number) => (i < 0 ? n + w : route[i]);
  const d = (a: number, b: number) => dist[a * size + b];
  const load = (w: number, stops: number, walked: number, wait: number) => Math.max(walkers[w].late + stops * MINUTES_PER_TALK + walked * SQUARE, wait);
  /** What an even share is for each, and how far from it is still even. Set once it is known who has to go where anyway. */
  const share = walkers.map(() => 0);
  // With somebody who has fallen behind it is one more.
  const late = Number(walkers.some((w) => w.late > 0));
  const loose = (w: number) => (share[w] < TABLES_A_LOOSE_ONE ? 0 : Math.min(MOST_LOOSE, Math.floor(share[w] / TABLES_A_LOOSE_ONE)) + late);
  // However late somebody is: nobody is left without a table while there is one for each.
  const uneven = (w: number, stops: number) => Math.max(0, Math.abs(stops - share[w]) - loose(w), Number(!stops && share[w] >= 1));
  const cost = (w: number, stops: number, minutes: number) => minutes * minutes + UNEVEN * uneven(w, stops) ** 2;
  const waitOf = (t: number) => (tables[t].back === null ? 0 : Math.max(0, tables[t].back! - now) + MINUTES_PER_TALK);
  const loadOf = (w: number) => load(w, routes[w].length, squares[w], waits[w]);
  const costOf = (w: number) => cost(w, routes[w].length, loadOf(w));

  /** The cheapest place for a table on a route, and what it adds. */
  const into = (w: number, t: number, route: readonly number[] = routes[w]): { at: number; more: number } => {
    let at = 0, more = Infinity;
    for (let i = 0; i <= route.length; i++) {
      const from = leg(w, route, i - 1), plus = d(from, t) + (i < route.length ? d(t, route[i]) - d(from, route[i]) : 0);
      if (plus < more) { more = plus; at = i; }
    }
    return { at, more };
  };
  const lengthOf = (w: number, route: readonly number[]) => route.reduce((sum, t, i) => sum + d(leg(w, route, i - 1), t), 0);
  const settle = (w: number) => {
    const m = routes[w].length;
    if (m > 2) {
      // improve() takes the start as its last row.
      const own = new Float64Array((m + 1) * m), stops = routes[w];
      for (let a = 0; a <= m; a++) for (let b = 0; b < m; b++) own[a * m + b] = d(a < m ? stops[a] : n + w, stops[b]);
      const order = stops.map((_, i) => i);
      improve(order, 0, m, { n: m, dist: own, step: null, fussy: new Uint8Array(m), saves: 0, pace: 0 });
      routes[w] = order.map((i) => stops[i]);
    }
    squares[w] = lengthOf(w, routes[w]);
    waits[w] = routes[w].reduce((most, t) => Math.max(most, waitOf(t)), 0);
  };

  // First what is not up for discussion: tables somebody goes to anyway, and the ones people are on their way to.
  const stuck = new Uint8Array(n), owner = new Int32Array(n).fill(-1);
  const able = (i: number, w: number) => tables[i].can.includes(walkers[w].id);
  /** Who is walking there right now, if it is theirs. -1: nobody. */
  const onWay = (i: number, had = who.get(before.get(tables[i].id) ?? 0)) => walkers.findIndex((w, x) => w.next === tables[i].id && able(i, x) && (had === undefined || had === x));
  const free: number[] = [];
  tables.forEach((t, i) => {
    const must = t.must.flatMap((id) => who.get(id) ?? []);
    if (!must.length) { if (t.can.some((id) => who.has(id))) free.push(i); return; }
    for (const w of must) routes[w].push(i);
    const had = who.get(before.get(t.id) ?? 0);
    // Whoever is on the way there for the others goes on, also when one of those has to come as well.
    const going = onWay(i);
    owner[i] = had !== undefined && must.includes(had) ? had : going >= 0 ? going : must[0];
    if (!must.includes(owner[i])) routes[owner[i]].push(i);
    stuck[i] = 1;
  });
  // Of several who go there anyway, the one with the least to do looks for the others.
  tables.forEach((t, i) => {
    if (owner[i] < 0 || before.has(t.id) || walkers[owner[i]].next === t.id) return;
    for (const id of t.must) { const w = who.get(id); if (w !== undefined && routes[w].length < routes[owner[i]].length) owner[i] = w; }
  });
  const given: number[] = [], left: number[] = [];
  for (const i of free) {
    const had = who.get(before.get(tables[i].id) ?? 0);
    const going = onWay(i);
    const w = going >= 0 ? going : had !== undefined && able(i, had) ? had : -1;
    if (w < 0) { left.push(i); continue; }
    owner[i] = w;
    routes[w].push(i);
    if (going >= 0) stuck[i] = 1; else given.push(i);
  }
  walkers.forEach((_, w) => settle(w));
  // Whoever has to go to more tables than the others anyway gets no more. The rest is even among the others.
  const fixed = routes.map((r) => r.filter((t) => stuck[t]).length), least = [...fixed].sort((a, b) => a - b);
  let sum = given.length + left.length, level = 0;
  for (let i = 0; i < k && (i === 0 || level > least[i]); i++) level = (sum += least[i]) / (i + 1);
  fixed.forEach((n, w) => { share[w] = Math.max(n, level); });

  // Then every table nobody has yet, one at a time, always the one that costs least where it costs least.
  while (left.length) {
    let best = { cost: Infinity, x: 0, w: 0, at: 0, more: 0 };
    left.forEach((i, x) => {
      for (let w = 0; w < k; w++) {
        if (!able(i, w)) continue;
        const { at, more } = into(w, i);
        const c = cost(w, routes[w].length + 1, load(w, routes[w].length + 1, squares[w] + more, Math.max(waits[w], waitOf(i)))) - costOf(w);
        if (c < best.cost) best = { cost: c, x, w, at, more };
      }
    });
    const [i] = left.splice(best.x, 1);
    routes[best.w].splice(best.at, 0, i);
    owner[i] = best.w;
    given.push(i);
    settle(best.w);
  }
  const known = given.some((i) => before.has(tables[i].id));
  const kept = Int32Array.from(owner), was = walkers.map((_, w) => loadOf(w)), had = routes.map((r) => r.length);

  // Last, move and swap for as long as that helps.
  const without = (w: number, t: number) => {
    const route = routes[w].filter((x) => x !== t);
    return { route, squares: lengthOf(w, route), wait: route.reduce((most, x) => Math.max(most, waitOf(x)), 0) };
  };
  for (let round = 0, better = true; better && round < ROUNDS; round++) {
    better = false;
    for (const i of given) {
      const a = owner[i], less = without(a, i), old = costOf(a);
      const lighter = cost(a, less.route.length, load(a, less.route.length, less.squares, less.wait));
      let best = { gain: WORTH, w: -1, swap: -1 };
      for (let w = 0; w < k; w++) {
        if (w === a || !able(i, w)) continue;
        const { more } = into(w, i);
        const gain = old + costOf(w) - lighter - cost(w, routes[w].length + 1, load(w, routes[w].length + 1, squares[w] + more, Math.max(waits[w], waitOf(i))));
        if (gain > best.gain) best = { gain, w, swap: -1 };
      }
      for (const j of given) {
        const b = owner[j];
        if (b === a || !able(i, b) || !able(j, a)) continue;
        const other = without(b, j);
        const toA = into(a, j, less.route), toB = into(b, i, other.route);
        const gain = old + costOf(b)
          - cost(a, routes[a].length, load(a, routes[a].length, less.squares + toA.more, Math.max(less.wait, waitOf(j)))) - cost(b, routes[b].length, load(b, routes[b].length, other.squares + toB.more, Math.max(other.wait, waitOf(i))));
        if (gain > best.gain) best = { gain, w: b, swap: j };
      }
      if (best.w < 0) continue;
      routes[a] = less.route;
      routes[best.w] = routes[best.w].filter((x) => x !== best.swap);
      routes[best.w].push(i);
      owner[i] = best.w;
      if (best.swap >= 0) { routes[a].push(best.swap); owner[best.swap] = a; }
      settle(a);
      settle(best.w);
      better = true;
    }
  }
  const is = walkers.map((_, w) => loadOf(w));
  const other = walkers.map((_, w) => w).filter((w) => Math.abs(is[w] - was[w]) > 0.01);
  const better = Math.max(0, ...other.map((w) => was[w])) - Math.max(0, ...other.map((w) => is[w])) >= WORTH_CHANGING;
  // But nobody gives their last table away: with one between two, it stays where it is.
  const stripped = had.some((h, w) => h > 0 && !routes[w].length);
  // Nor does somebody stand there without a table while another has one to spare.
  const idle = had.some((h, w) => !h && routes[w].length > 0) && Math.max(...had) > 1;
  // Nor does one go on with two too many while another has two too few: somebody's own stops can come in after the hall was split.
  const lopsided = (n: readonly number[]) => Math.max(...n.map((x, w) => x - share[w])) >= 2 && Math.min(...n.map((x, w) => x - share[w])) <= -2;
  const final = known && !fresh && (stripped || (!better && !idle && !(lopsided(had) && !lopsided(routes.map((r) => r.length))))) ? kept : owner;
  tables.forEach((t, i) => { if (final[i] >= 0) out.set(t.id, walkers[final[i]].id); });
  return out;
}
