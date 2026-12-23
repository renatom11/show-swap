// A last lap: as many booths as fit before the doors close, best first, and back to the entrance or to a table of one's own. Pure functions.
import type { FloorMap } from "@/lib/floormap";
import { Grid } from "./grid";
import { planRoute, type Leg, type RoutePlan } from "./index";

/** A square is one table, 8 to 10 feet: about four seconds in a hall with other people in it. Shown rounded up to minutes. */
export const SECONDS_PER_SQUARE = 4;
/** A short talk at each booth. */
export const MINUTES_PER_TALK = 5;
export const MAX_LOOP_STOPS = 6;
/** Squares somebody will go out of their way for a booth that has nothing of theirs: a minute. */
const DETOUR = 15;

export interface LoopStop {
  id: number;
  booths: readonly string[];
  /** Has something for this person: worth crossing the hall for. The others join only when they are close to the way. */
  pulls: boolean;
}
export interface Loop {
  legs: Leg[];
  start: RoutePlan["start"];
  /** Minutes on foot, the way back to the entrance (or `home`) included. Rounded up. */
  walking: number;
}

function wayOut(map: FloorMap, home: string | null): (from: Leg | undefined) => number {
  const grid = new Grid(map, true);
  const doors = home ? grid.approaches(home).map((a) => a.at) : map.landmarks.filter((m) => m.kind === "entrance").flatMap((m) =>
    Array.from({ length: m.w * m.h }, (_, i) => (m.y + Math.floor(i / m.w)) * map.cols + m.x + (i % m.w)));
  return (leg) => {
    const last = leg?.path.at(-1);
    if (!last || !doors.length) return 0;
    const d = grid.distances(last.y * map.cols + last.x);
    const near = doors.map((i) => d[i]).filter((n) => n >= 0);
    return near.length ? Math.min(...near) : 0;
  };
}

/**
 * `stops` come best first, and a better one is never dropped for two lesser ones. `left`: minutes until the doors close, null
 * when nobody has said. When not even one booth fits the time, the best one is still named: that is the one to go to.
 * `home`: the booth to be back at, instead of the entrance. `first`: go there first of all.
 */
export function planLoop(input: { map: FloorMap; stops: readonly LoopStop[]; here?: string | null; left: number | null; home?: string | null; first?: number | null; talk?: number; most?: number }): Loop {
  const { map, here, left, talk = MINUTES_PER_TALK, most = MAX_LOOP_STOPS } = input;
  const out = wayOut(map, input.home ?? null);
  let chosen: LoopStop[] = [];
  let best: { plan: RoutePlan; squares: number } | null = null;
  for (const stop of input.stops) {
    if (chosen.length >= most) break;
    const next = [...chosen, stop];
    const plan = planRoute({ map, here, stops: next, first: input.first });
    if (plan.legs.length < next.length) continue;
    const squares = plan.legs.reduce((n, l) => n + Math.max(0, l.path.length - 1), 0) + out(plan.legs.at(-1));
    if (best) {
      if (left !== null && (squares * SECONDS_PER_SQUARE) / 60 + next.length * talk > left) continue;
      if (!stop.pulls && squares - best.squares > DETOUR) continue;
    }
    chosen = next;
    best = { plan, squares };
  }
  if (!best) return { legs: [], start: planRoute({ map, here, stops: [] }).start, walking: 0 };
  return { legs: best.plan.legs, start: best.plan.start, walking: Math.max(1, Math.ceil((best.squares * SECONDS_PER_SQUARE) / 60)) };
}
