// How far it is to a booth, for "about 40 steps from your table". Pure functions.
import type { FloorMap } from "@/lib/floormap";
import { gridOf } from "./grid";

/** A square on the map is one table, 8 to 10 feet: about four steps. Rough, so it is only ever shown rounded to tens. */
const STEPS_PER_SQUARE = 4;
/** One stretch of the way, to the nearest five: "about 45 steps". */
export const stretch = (squares: number) => Math.max(5, Math.round((squares * STEPS_PER_SQUARE) / 5) * 5);

/** Steps to walk from a booth (or, for null, the entrance) to the nearest of some booths. Null when the map cannot say. */
export function stepsFrom(map: FloorMap, from: readonly string[] | null): (to: readonly string[]) => number | null {
  const grid = gridOf(map);
  const starts = from
    ? from.flatMap((b) => grid.approaches(b).map((a) => a.at))
    : map.landmarks.filter((m) => m.kind === "entrance").flatMap((m) =>
        Array.from({ length: m.w * m.h }, (_, i) => (m.y + Math.floor(i / m.w)) * map.cols + m.x + (i % m.w)));
  return (to) => {
    let min = Infinity;
    for (const b of to) for (const a of grid.approaches(b)) for (const s of starts) {
      const d = grid.distances(s)[a.at];
      if (d >= 0) min = Math.min(min, d);
    }
    return min === Infinity ? null : Math.max(10, Math.round((min * STEPS_PER_SQUARE) / 10) * 10);
  };
}
