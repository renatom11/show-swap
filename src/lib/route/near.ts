// Is one booth on the way to another? For the small favors of ./eyes: nobody is sent anywhere they were not going.
import type { FloorMap } from "@/lib/floormap";
import { gridOf, type Cell, type Grid } from "./grid";

/** Steps from the front of one booth to the front of the next that still count as "right next to it": a few tables along, or across the aisle. */
export const NEAR_STEPS = 3;

export class Nearby {
  private readonly grid: Grid;
  constructor(map: FloorMap) { this.grid = gridOf(map); }

  /** Two booths, each by its labels on the map. */
  close(a: readonly string[], b: readonly string[]): boolean {
    const to = b.flatMap((l) => this.grid.approaches(l));
    return a.some((l) => this.grid.approaches(l).some((s) => to.some((t) => {
      const d = this.grid.distances(s.at)[t.at];
      return d >= 0 && d <= NEAR_STEPS;
    })));
  }
  /** Does this path go along the front of the booth? */
  passes(path: readonly Cell[], booth: readonly string[]): boolean {
    const squares = new Set(path.map((c) => c.y * this.grid.cols + c.x));
    return booth.some((l) => this.grid.approaches(l).some((s) => squares.has(s.at)));
  }
}
