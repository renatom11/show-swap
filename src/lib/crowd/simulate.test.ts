import { expect, it } from "vitest";
import { bigHall, simulate } from "./simulate";

/** Four halls full of people, once with the shortest routes and once keeping out of each other's way. Set SIM=1 to see the figures. */
it.each([[300, 90], [300, 30], [120, 90]])("%i walkers coming in over %i minutes: lower peaks for hardly more walking", (walkers, over) => {
  const map = bigHall();
  expect(map.booths).toHaveLength(200);
  const sum = { plain: { peak: 0, busiest: 0, walked: 0, late: 0 }, crowd: { peak: 0, busiest: 0, walked: 0, late: 0 } };
  for (const seed of [1, 2, 3, 4]) {
    for (const how of ["plain", "crowd"] as const) {
      const r = simulate({ map, walkers, over, seed, crowd: how === "crowd", timed: 5 });
      for (const k of ["peak", "busiest", "walked", "late"] as const) sum[how][k] += r[k] / 4;
      if (process.env.SIM) process.stdout.write(`${JSON.stringify({ walkers, over, seed, how, ...r, peaks: undefined })}\n`);
      if (how === "crowd") {
        // What comes after the stop somebody is walking to hardly ever changes while they do. That the stop itself never does: src/lib/data/crowd.test.ts.
        expect(r.jumps / r.routes).toBeLessThan(0.02);
        expect(r.changed).toBeGreaterThan(0);
      }
    }
  }
  // The one fullest minute of the day differs a lot from hall to hall. Over 30 halls it falls by 10 to 20 percent; the busy hour is steadier.
  expect(sum.crowd.peak).toBeLessThan(sum.plain.peak);
  expect(sum.crowd.busiest).toBeLessThan(sum.plain.busiest * 0.97);
  expect(sum.crowd.walked).toBeLessThan(sum.plain.walked * 1.08);
  expect(sum.crowd.late).toBeLessThanOrEqual(sum.plain.late);
}, 180_000);
