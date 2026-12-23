// When somebody on a route gets to each stop, and a list without a map in an order that fits who is at their table. Pure functions.
import { MINUTES_PER_TALK, SECONDS_PER_SQUARE } from "./loop";

export interface Ahead {
  id: number;
  /** Squares to walk from the stop before. */
  squares: number;
  /** No use being there before this: a time they gave, or when the vendor is back. Minutes after midnight. */
  from: number | null;
}

/** Rough, in minutes after midnight: walking, a short talk at each stop before, and waiting where there is something to wait for. */
export function arrivals(stops: readonly Ahead[], left: number): { id: number; minute: number }[] {
  let clock = left;
  return stops.map(({ id, squares, from }) => {
    clock = Math.max(clock + (squares * SECONDS_PER_SQUARE) / 60, from ?? 0);
    const minute = Math.round(clock);
    clock += MINUTES_PER_TALK;
    return { id, minute };
  });
}

/** Without a map: the order given, with everybody who is away put off until about when they are back. `back`: id -> minutes after midnight. */
export function putOff(ids: readonly number[], back: ReadonlyMap<number, number>, now: number): number[] {
  const left = [...ids];
  const out: number[] = [];
  for (let clock = now; left.length; clock += MINUTES_PER_TALK) {
    const until = (id: number) => back.get(id) ?? 0;
    // Nobody is there: whoever is back first.
    const next = left.find((id) => until(id) <= clock) ?? left.reduce((a, b) => (until(b) < until(a) ? b : a));
    clock = Math.max(clock, until(next));
    out.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return out;
}
