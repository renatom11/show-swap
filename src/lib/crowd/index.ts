// Traffic for the aisles: how full each stretch of aisle is in three plain levels, and what going there costs a route. Pure.
import { SLOT_MS, AHEAD_MS, type Ledger } from "./ledger";
import type { Areas } from "./areas";

export { areasOf, type Area, type Areas } from "./areas";
export { AHEAD_MS, Ledger, SLOT_MS, present, type Walker } from "./ledger";

/** Nothing is said about a stretch with fewer people than this in it. */
export const MIN_CROWD = 5;
/** Nor about any of them while fewer people than this are walking a route: in a small show everybody knows who that is. */
export const MIN_WALKERS = 15;

/** Not marked at all: fewer people than MIN_CROWD, which is not the same as nobody. */
export type CrowdLevel = 1 | 2 | 3;
export const LEVEL_WORD: Record<CrowdLevel, string> = { 1: "Some people", 2: "Busy", 3: "Packed" };

/**
 * One stretch, compared with its own size and with the rest of the hall: ShowSwap knows only some of the people there, so the
 * comparison says more than the number. `extra`: 0 to 2, how many more than MIN_CROWD it takes here and now, so that nobody can
 * count others by adding themselves (see src/lib/data/crowd.ts).
 */
export function levelOf(people: number, squares: number, mean: number, extra = 0): CrowdLevel | null {
  if (people < MIN_CROWD + extra) return null;
  const each = people / Math.max(6, squares);
  if (people >= 8 + extra && (each >= 1 || (each >= 0.5 && each >= mean * 2))) return 3;
  return each >= 0.65 || each >= mean * 1.6 ? 2 : 1;
}

/**
 * What it costs to arrive in a crowd, in squares walked: 15 squares are a minute. Two minutes for a stretch twice as full as the hall
 * is on average, at most four. Compared with the average, so it works the same in a half empty hall and at noon on Saturday.
 */
const MOST = 60;
const STEEP = 30;
/** People per square that are no trouble to anyone. */
const FREE = 0.3;
/** Nothing for a stretch it could not say anything about. */
export function crowdCost(people: number, squares: number, mean: number): number {
  if (people < MIN_CROWD) return 0;
  return Math.min(MOST, STEEP * Math.max(0, people / Math.max(6, squares) / Math.max(FREE, mean) - 1));
}

/** For planRoute(): what arriving at each stop costs, by time. `start`: when the route begins. */
export function costsFor(ledger: Ledger, stops: readonly { id: number; booths: readonly string[] }[], me: number, start: number): { slotMs: number; costs: Map<number, Float64Array> } {
  const { areas } = ledger;
  const n = Math.ceil(AHEAD_MS / SLOT_MS);
  const costs = new Map(stops.map((s) => [s.id, new Float64Array(n)]));
  for (let k = 0; k < n; k++) {
    const load = ledger.load(start + k * SLOT_MS, me);
    const mean = ledger.mean(load);
    const each = areas.list.map((a, i) => crowdCost(load[i], a.cells.length, mean));
    for (const s of stops) {
      // A table with an aisle on both sides can be reached from the emptier one.
      const at = s.booths.flatMap((b) => areas.at.get(b) ?? []);
      if (at.length) costs.get(s.id)![k] = Math.min(...at.map((a) => each[a]));
    }
  }
  return { slotMs: SLOT_MS, costs };
}

/** The levels of a whole hall. `extra`: by stretch, see levelOf. */
export function levels(areas: Areas, people: Float64Array, extra: (area: number) => number): (CrowdLevel | null)[] {
  const mean = people.reduce((a, b) => a + b, 0) / (areas.list.reduce((n, a) => n + a.cells.length, 0) || 1);
  return areas.list.map((a, i) => levelOf(people[i], a.cells.length, mean, extra(i)));
}
