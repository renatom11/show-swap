import { describe, expect, it } from "vitest";
import { addRows, EMPTY_MAP, parseFloorMap } from "@/lib/floormap";
import { splitHall, type SplitTable, type Walker } from "./split";

const map = parseFloorMap({
  ...addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" }),
  landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }],
});
const labels = map.booths.map((b) => b.label);
const table = (id: number, booth: string, can: number[], over: Partial<SplitTable> = {}): SplitTable => ({ id, booths: [booth], can, must: [], back: null, ...over });
const walker = (id: number, over: Partial<Walker> = {}): Walker => ({ id, here: null, next: null, late: 0, ...over });
const counts = (of: Map<number, number>, ids: number[]) => ids.map((id) => [...of.values()].filter((x) => x === id).length);
const many = (n: number, can: number[]) => Array.from({ length: n }, (_, i) => table(i + 1, labels[(i * 7) % labels.length], can));

describe("splitting a hall", () => {
  it("gives every table to one person, and everybody about as many", () => {
    for (const ids of [[1, 2], [1, 2, 3], [1, 2, 3, 4, 5]]) {
      const of = splitHall({ map, tables: many(19, ids), walkers: ids.map((id) => walker(id)), now: 600 });
      expect(of.size).toBe(19);
      const n = counts(of, ids);
      expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(1);
    }
  });
  it("keeps neighbours together", () => {
    const tables = ["A1", "F9", "A2", "F10", "A3", "F11"].map((b, i) => table(i + 1, b, [1, 2]));
    const of = splitHall({ map, tables, walkers: [walker(1), walker(2)], now: 600 });
    expect(of.get(1)).toBe(of.get(3)); expect(of.get(1)).toBe(of.get(5));
    expect(of.get(2)).toBe(of.get(4)); expect(of.get(2)).toBe(of.get(6));
  });
  it("counts what somebody has to do anyway, and does not send two to one table", () => {
    const tables = many(12, [1, 2]).map((t) => (t.id <= 6 ? { ...t, must: [1] } : t));
    const of = splitHall({ map, tables, walkers: [walker(1), walker(2)], now: 600 });
    expect(counts(of, [1, 2])).toEqual([6, 6]);
    expect([1, 2, 3, 4, 5, 6].every((t) => of.get(t) === 1)).toBe(true);
  });
  it("is fair first: two each of four tables, and of fourteen nobody has fewer than five", () => {
    const split = (tables: SplitTable[], over: Partial<Walker>[] = []) => counts(splitHall({ map, tables, walkers: [walker(1, over[0]), walker(2, over[1])], now: 600 }), [1, 2]);
    expect(split(many(4, [1, 2]))).toEqual([2, 2]);
    // One end of the hall and one table far away. And nobody at three of them for an hour: whoever takes the one can wait for the others.
    expect(split(["A1", "A2", "A3", "F12"].map((b, i) => table(i + 1, b, [1, 2])))).toEqual([2, 2]);
    expect(split(many(4, [1, 2]).map((t) => (t.id > 1 ? { ...t, back: 660 } : t)))).toEqual([2, 2]);
    for (const tables of [many(14, [1, 2]), labels.slice(0, 14).map((b, i) => table(i + 1, b, [1, 2])), many(14, [1, 2]).map((t) => (t.id % 2 ? { ...t, back: 700 } : t))]) {
      for (const over of [[], [{ late: 60 }], [{}, { here: "F12" }]]) expect(Math.min(...split(tables, over))).toBeGreaterThanOrEqual(5);
    }
  });
  it("gives somebody without a table one of the others', and moves none they are on their way to", () => {
    const tables = many(4, [1, 2]), before = new Map(tables.map((t) => [t.id, 1]));
    const of = splitHall({ map, tables, walkers: [walker(1, { next: 3 }), walker(2)], now: 600, before });
    expect(counts(of, [1, 2])).toEqual([2, 2]);
    expect(of.get(3)).toBe(1);
    // Of two as well: one each.
    expect(counts(splitHall({ map, tables: tables.slice(0, 2), walkers: [walker(1), walker(2)], now: 600, before }), [1, 2])).toEqual([1, 1]);
    // However late somebody is.
    expect(Math.min(...counts(splitHall({ map, tables: tables.slice(0, 2), walkers: [walker(1, { late: 60 }), walker(2)], now: 600 }), [1, 2]))).toBe(1);
  });
  it("takes nobody's last table for somebody who has none", () => {
    // The first can give nothing away: one is their own, and they are on their way to the other.
    const tables = [table(1, "A1", [1, 2, 3], { must: [1] }), table(2, "A2", [1, 2, 3]), table(3, "F12", [1, 2, 3])], before = new Map([[1, 1], [2, 1], [3, 3]]);
    expect(counts(splitHall({ map, tables, walkers: [walker(1, { next: 2 }), walker(2, { here: "F11" }), walker(3)], now: 600, before }), [1, 2, 3])).toEqual([2, 0, 1]);
  });
  it("lets whoever is on the way to a table for the others go on, also when one of those has to go there too", () => {
    const tables = [table(1, "A1", [1, 2], { must: [1] }), table(2, "B4", [1, 2])], before = new Map([[1, 2], [2, 1]]);
    expect(splitHall({ map, tables, walkers: [walker(1), walker(2, { next: 1 })], now: 600, before }).get(1)).toBe(2);
    expect(splitHall({ map, tables, walkers: [walker(1), walker(2)], now: 600, before }).get(1)).toBe(1);
  });
  it("shares out again when somebody's own stops have come in and another has next to nothing", () => {
    // Waiting for one vendor, the first is done no sooner with fewer tables: time saved is not what decides here.
    const ids = [1, 2, 3], tables = labels.slice(0, 16).map((b, i) => table(i + 1, b, ids, i < 7 ? { must: [1], back: i ? null : 700 } : {})), before = new Map(tables.map((t) => [t.id, t.id <= 9 ? 1 : t.id <= 14 ? 2 : 3]));
    const n = counts(splitHall({ map, tables, walkers: ids.map((id) => walker(id)), now: 600, before }), ids);
    expect(n[0]).toBeLessThanOrEqual(8);
    expect(Math.min(n[1], n[2])).toBeGreaterThanOrEqual(4);
  });
  it("sends nobody where they may not go, and leaves out what nobody may see to", () => {
    const of = splitHall({ map, tables: [table(1, "A1", [2]), table(2, "A2", [])], walkers: [walker(1), walker(2)], now: 600 });
    expect([...of]).toEqual([[1, 2]]);
  });
  it("leaves an arrangement alone for a small gain, and gives it up for a big one", () => {
    const tables = many(10, [1, 2]);
    const uneven = new Map(tables.map((t) => [t.id, t.id <= 6 ? 1 : 2]));
    expect(splitHall({ map, tables, walkers: [walker(1), walker(2)], now: 600, before: uneven })).toEqual(uneven);
    const all = new Map(tables.map((t) => [t.id, 1]));
    expect(counts(splitHall({ map, tables, walkers: [walker(1), walker(2)], now: 600, before: all }), [1, 2])).toEqual([5, 5]);
  });
  it("takes tables off somebody who has fallen behind, but not the one they are on their way to", () => {
    const tables = many(8, [1, 2]);
    const before = splitHall({ map, tables, walkers: [walker(1), walker(2)], now: 600 });
    const next = [...before].filter(([, id]) => id === 1).map(([t]) => t).at(-1)!;
    const of = splitHall({ map, tables, walkers: [walker(1, { late: 45, next }), walker(2)], now: 600, before });
    expect(counts(of, [1])[0]).toBeLessThan(4);
    expect(of.get(next)).toBe(1);
  });
  it("works without a map, and for a hall full of tables in no time", () => {
    expect(counts(splitHall({ map: null, tables: many(9, [1, 2, 3]), walkers: [1, 2, 3].map((id) => walker(id)), now: 0 }), [1, 2, 3])).toEqual([3, 3, 3]);
    const ids = [1, 2, 3, 4, 5], tables = labels.map((b, i) => table(i + 1, b, ids)), t = performance.now();
    expect(splitHall({ map, tables, walkers: ids.map((id) => walker(id)), now: 0 }).size).toBe(72);
    expect(performance.now() - t).toBeLessThan(1500);
  });
});
