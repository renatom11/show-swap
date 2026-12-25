import { describe, expect, it } from "vitest";
import { addNumbers, EMPTY_MAP, MAP_LIMITS } from "@/lib/floormap";
import { NUMBER_PART, byName, hallRows, planSheets } from "./print";

describe("who is at which booth, on paper", () => {
  const rows = hallRows([{ booth: "A10", name: "Dot’s Cards, Dot Kowalski, Paid" }, { booth: "A2", name: "Slab City - not paid" }, { booth: "", name: "Kings" }, { booth: "A3", name: "(Ann Lee), Paid" }], [{ booth: "A9", name: "Al’s" }]);
  it("goes by booth as people count, and by name", () => {
    expect(rows.map((r) => [r.booth, r.name])).toEqual([["A2", "Slab City"], ["A3", ""], ["A9", "Al’s"], ["A10", "Dot’s Cards"], ["", "Kings"]]);
    expect(byName(rows).map((r) => r.name)).toEqual(["Al’s", "Dot’s Cards", "Kings", "Slab City", ""]);
  });
  it("keeps the person and who has paid apart, for whoever ticks it", () => {
    expect(JSON.stringify(rows.map(({ booth, name }) => ({ booth, name })))).not.toMatch(/paid|Kowalski|Lee/i);
    expect(rows.map((r) => r.note)).toEqual(["not paid", "(Ann Lee), Paid", "", "Dot Kowalski, Paid", ""]);
  });
});

describe("the plan", () => {
  const LETTER = [612 - 58, 792 - 88] as const;
  it("has 300 numbers that can be read on Letter", () => {
    const map = addNumbers(EMPTY_MAP, { first: 1, last: 300, rows: 10, aisleEvery: 2, gapEvery: 0, direction: "right" } as never), plan = planSheets(map, ...LETTER);
    expect(map.booths).toHaveLength(300);
    expect(plan.cell * NUMBER_PART).toBeGreaterThanOrEqual(7);
    expect(plan.sheets.length).toBeLessThanOrEqual(2);
  });
  it.each([[6, 4], [20, 12], [40, 20], [60, 14], [14, 60], [MAP_LIMITS.maxCols, MAP_LIMITS.maxRows]])("%i by %i: every square is on one sheet, and big enough", (cols, rows) => {
    const plan = planSheets({ cols, rows }, ...LETTER), seen = plan.sheets.flatMap((s) => Array.from({ length: s.cols * s.rows }, (_, i) => `${s.x + (i % s.cols)},${s.y + Math.floor(i / s.cols)}`));
    expect(seen).toHaveLength(cols * rows);
    expect(new Set(seen).size).toBe(cols * rows);
    expect(plan.cell * NUMBER_PART).toBeGreaterThanOrEqual(7);
  });
  it("is one sheet when that is enough", () => expect(planSheets({ cols: 30, rows: 20 }, ...LETTER)).toMatchObject({ landscape: true, sheets: [{ x: 0, y: 0, cols: 30, rows: 20 }] }));
});
