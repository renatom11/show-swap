import { describe, expect, it } from "vitest";
import { EMPTY_MAP, addRows, parseFloorMap, type FloorMap } from "@/lib/floormap";
import { planRoute, type RouteStop } from ".";
import { arrivals, putOff } from "./arrive";

describe("arrivals", () => {
  it("adds up walking, talking and waiting", () => {
    expect(arrivals([{ id: 1, squares: 30, from: null }, { id: 2, squares: 15, from: null }, { id: 3, squares: 0, from: 640 }, { id: 4, squares: 15, from: 600 }], 600))
      .toEqual([{ id: 1, minute: 602 }, { id: 2, minute: 608 }, { id: 3, minute: 640 }, { id: 4, minute: 646 }]);
    expect(arrivals([], 600)).toEqual([]);
  });
});

describe("a list without a map", () => {
  it("puts off who is away until about when they are back, and no further", () => {
    expect(putOff([1, 2, 3, 4], new Map([[1, 609]]), 600)).toEqual([2, 3, 1, 4]);
    expect(putOff([1, 2], new Map(), 600)).toEqual([1, 2]);
  });
  it("goes to whoever is back first when everybody is away", () => {
    expect(putOff([1, 2, 3], new Map([[1, 640], [2, 620], [3, 641]]), 600)).toEqual([2, 1, 3]);
  });
});

describe("routes around an empty table", () => {
  function hall(): FloorMap {
    const m = addRows({ ...EMPTY_MAP, cols: 27, rows: 15 }, { from: "A", to: "H", perRow: 24, aisleEvery: 2, gapEvery: 12, twoDigits: true, direction: "across" });
    return parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 11, y: 14, w: 5, h: 1 }] });
  }
  const stop = (id: number, booth: string, from?: number, to: number | null = null): RouteStop => ({ id, booths: [booth], window: from !== undefined && to !== null ? { from, to } : null, back: to === null ? from : null });
  const order = (stops: RouteStop[], first: number | null = null) => planRoute({ map: hall(), stops, now: 600, first }).legs.map((l) => l.id);

  it("comes back when they are there, not at the very end", () => {
    const others = [stop(2, "G05"), stop(3, "F05"), stop(4, "D05"), stop(5, "C05"), stop(6, "B05"), stop(7, "A05")];
    const got = order([stop(1, "H05", 612), ...others]);
    expect(got.indexOf(1)).toBeGreaterThanOrEqual(2);
    expect(got.indexOf(1)).toBeLessThanOrEqual(4);
  });
  it("does not send anybody across the hall over a minute", () => {
    expect(order([stop(1, "H13", 602), stop(2, "A01")])[0]).toBe(1);
  });
  it("leaves the stop they are walking to where it is", () => {
    expect(order([stop(1, "H05", 640), stop(2, "G05"), stop(3, "F05")], 1)[0]).toBe(1);
  });
  it("keeps to a time somebody else is waiting for", () => {
    expect(order([stop(1, "H05", 610), stop(2, "A05", 605, 615), stop(3, "G05")]).indexOf(2)).toBeLessThan(2);
  });
  it("does not wait at an empty table because there is time to kill before a hold", () => {
    expect(order([stop(1, "H05", 625), stop(2, "G05"), stop(3, "A05", 900, 930)])).toEqual([2, 1, 3]);
    // The same hold at the empty table itself.
    const both: RouteStop = { id: 1, booths: ["H05"], window: { from: 640, to: 670 }, back: 650 };
    expect(order([both, stop(2, "G05"), stop(3, "A05")])).toEqual([2, 3, 1]);
  });
  it("goes to whoever is back first when all of them are away", () => {
    expect(order([stop(1, "H05", 640), stop(2, "G05", 610), stop(3, "F05", 625)])).toEqual([2, 3, 1]);
  });
  it("is quick in the biggest hall with 40 stops, a third of them empty", () => {
    let map: FloorMap = { ...EMPTY_MAP, cols: 60, rows: 60 };
    map = addRows(map, { from: "A", to: "L", perRow: 50, aisleEvery: 1, gapEvery: 10, twoDigits: true, direction: "across" });
    map = parseFloorMap({ ...map, landmarks: [{ kind: "entrance", x: 20, y: 59, w: 10, h: 1 }] });
    const stops = Array.from({ length: 40 }, (_, i) => stop(i, map.booths[(i * 149) % 600].label, i % 3 ? undefined : 605 + i));
    planRoute({ map, stops, now: 600 });
    const t = performance.now();
    expect(planRoute({ map, stops, now: 600 }).legs).toHaveLength(40);
    expect(performance.now() - t).toBeLessThan(400);
  });
});
