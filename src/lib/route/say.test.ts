import { describe, expect, it } from "vitest";
import { EMPTY_MAP, addRows, parseFloorMap, type FloorMap } from "@/lib/floormap";
import { spotOf } from "./spot";
import { waysFrom, wayTo } from "./say";

// A and B stand back to back, C and D, E and F: people walk above A, between B and C, between D and E, below F.
const hall = (over: object = {}): FloorMap =>
  parseFloorMap({ ...addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across", ...over }), landmarks: [{ kind: "food", x: 13, y: 0, w: 1, h: 1 }, { kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] });
const say = (map: FloorMap, from: string, to: string, at?: string) => waysFrom(map, from, [to], at)[0]?.say;

describe("the way in one breath", () => {
  const map = hall();
  const front = (label: string) => map.booths.find((b) => b.label === label)!;
  it("agrees with the map about left and right", () => {
    // Somebody in front of B5 looks at it. Whether they look up or down the map decides which hand the lower numbers are on.
    expect(front("A5").y).toBeLessThan(front("B5").y);
    expect(front("B4").x).toBeLessThan(front("B5").x);
    const b = say(map, "B5", "B2")!, c = say(map, "C5", "C2")!;
    expect([b, c].sort()).toEqual(["Along this row, three tables to your left.", "Along this row, three tables to your right."].sort());
  });
  it("turns people round for what is behind them, and left becomes right", () => {
    const along = say(map, "C5", "C2")!;
    const back = say(map, "C5", "B2")!;
    expect(back).toMatch(/^Turn around: the next row, three tables to the (left|right)\.$/);
    expect(back.includes("left")).toBe(along.includes("right"));
    expect(say(map, "C5", "B5")).toBe("Turn around: the next row, straight ahead.");
  });
  it("goes past the table for the rows behind it, and can name the booth", () => {
    expect(say(map, "C5", "D5")).toBe("Behind this table: the next row, straight through.");
    expect(say(map, "C5", "D5", "booth C5")).toBe("Behind booth C5: the next row, straight through.");
  });
  it("counts tables roughly when they are many, and says when it is the last one", () => {
    expect(say(map, "C1", "D8")).toMatch(/about 5 tables/);
    expect(say(map, "C1", "D12")).toMatch(/at the far (left|right) end/);
  });
  it("works for rows that run up the hall", () => {
    const up = hall({ direction: "up", cols: 13, rows: 14 });
    for (const to of ["B2", "D2"]) expect(say(up, "C5", to) ?? "").not.toBe("");
  });
  it("says nothing it does not know", () => {
    expect(say(map, "C5", "Z99")).toBeUndefined();
    expect(say(map, "C5", "C5")).toBe("Right here, at the same table.");
    // No idea where the vendor is: from the door, turn by turn.
    expect(say(map, "", "C5")).not.toMatch(/this table|Turn around/);
  });
});

describe("turn by turn, with a number for every stretch", () => {
  const big = parseFloorMap({
    ...addRows({ ...EMPTY_MAP, cols: 27, rows: 16 }, { from: "A", to: "H", perRow: 24, aisleEvery: 2, gapEvery: 12, twoDigits: true, direction: "across" }),
    landmarks: [{ kind: "restrooms", x: 1, y: 15, w: 4, h: 1 }, { kind: "entrance", x: 11, y: 15, w: 5, h: 1 }, { kind: "grading", x: 22, y: 14, w: 3, h: 2 }],
  });
  const numbers = (s: string[]) => s.flatMap((x) => [...x.matchAll(/About (\d+) steps/g)].map((m) => Number(m[1])));
  it("says how many steps each stretch is, and together they are about the whole way", () => {
    for (const [from, to] of [["", "A05"], ["A05", "D21"], ["D21", "H04"], ["", spotOf("restrooms")], [spotOf("restrooms"), "C20"]]) {
      const { steps, paces } = wayTo(big, from, to)!, each = numbers(steps);
      expect(each).toHaveLength(steps.length - 1);
      expect(Math.abs(each.reduce((a, b) => a + b, 0) - paces!)).toBeLessThanOrEqual(10);
    }
  });
  it("says which opening a turn is, and which booth on that side", () => {
    expect(wayTo(big, "A05", "D21")!.steps).toEqual([
      expect.stringMatching(/^Facing A05, go (left|right)\. About \d+ steps/), expect.stringMatching(/^Turn (left|right) at the first opening\./),
      expect.stringMatching(/^Turn left at the second opening\. About \d+ steps, between rows D and E\.$/), "D21 is the ninth booth on your left. Between D20 and D22.",
    ]);
  });
  it("keeps every sentence to one line of a phone", () => {
    for (const b of big.booths) for (const from of ["", "A05", spotOf("grading")]) {
      for (const s of (wayTo(big, from, b.label)?.steps ?? []).flatMap((x) => x.split(/(?<=\.) /))) expect(s.length, s).toBeLessThanOrEqual(46);
    }
  });
  it("leads to a place and from it, and back to the way out", () => {
    expect(wayTo(big, "", spotOf("restrooms"))!.steps.at(-1)).toMatch(/^The restrooms are (straight ahead|on your (left|right))\.$/);
    expect(wayTo(big, spotOf("grading"), "H24")!.steps.join(" ")).toMatch(/the grading table/);
    expect(wayTo(big, "D21", spotOf("entrance"))!.steps.at(-1)).toBe("The entrance is straight ahead.");
    expect(wayTo(big, "", spotOf("stage"))).toBeNull();
    // It goes round the restrooms, not through them, and does not say it passes what it leads to.
    expect(wayTo(big, "A05", spotOf("restrooms"))!.steps.join(" ")).not.toContain("past the restrooms");
  });
});
