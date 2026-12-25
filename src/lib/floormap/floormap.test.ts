import { describe, expect, it } from "vitest";
import {
  EMPTY_MAP, MAP_LIMITS, addNumbers, addRows, boothIndex, boothKey, cleanLabel, describeBooth, isNoBooth, matchBooths, nextLabel, parseFloorMap, placeVendors, rowOf,
  type RowsInput,
} from ".";

const ROWS: RowsInput = { from: "A", to: "D", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" };
const map = (over: Record<string, unknown> = {}) => ({ cols: 10, rows: 10, booths: [], landmarks: [], ...over });

describe("boothKey", () => {
  it("reads the ways people write one booth as the same booth", () => {
    for (const t of ["B14", "b14", "b-14", "B 14", "Booth B14", "booth b-14", "BoothB14", "#B14", "Table B14", "B014", "B.14", " b14 ", "Row B, 14", "B14 (corner)", "Ｂ14"]) {
      expect(boothKey(t), t).toBe("B14");
    }
  });
  it("keeps a break between two numbers", () => {
    expect(boothKey("1-14")).toBe("1-14");
    expect(boothKey("114")).toBe("114");
    expect(boothKey("B1-4")).not.toBe("B14");
  });
  it("knows when no booth is named", () => {
    for (const t of ["", "  ", "TBA", "tbd", "n/a", "Booth", "Booth TBA", "-"]) expect(isNoBooth(t), t).toBe(true);
    expect(isNoBooth("B99")).toBe(false);
  });
});

describe("matchBooths", () => {
  const index = boothIndex(["B1", "B2", "B3", "B14", "B15", "B16", "C02", "101", "102", "2-7"]);
  it.each([
    ["Booth b-14", ["B14"]],
    ["C2", ["C02"]],
    ["B14 / B15", ["B14", "B15"]],
    ["B14, 15 and C2", ["B14", "B15", "C02"]],
    ["Booths B14 & 16", ["B14", "B16"]],
    ["B14-B16", ["B14", "B15", "B16"]],
    ["B1-3", ["B1", "B2", "B3"]],
    ["101-102", ["101", "102"]],
    ["2-7", ["2-7"]],
    ["B14/B99", ["B14"]],
    ["B99", []],
    ["14", []],
    ["101102", []],
    ["B1-900", []],
    ["ask at the door", []],
    ["", []],
  ])("%s", (text, want) => expect(matchBooths(text, index)).toEqual(want));
  it("stays quick on hostile text", () => {
    const t = performance.now();
    for (const s of ["B".repeat(5000), "1-".repeat(3000), "(".repeat(5000), "B1".repeat(3000)]) matchBooths(s, index);
    expect(performance.now() - t).toBeLessThan(1000);
  });
});

describe("labels", () => {
  it("tidies and refuses", () => {
    expect(cleanLabel("  a1 ")).toBe("A1");
    for (const bad of ["", "ABCDEFGH9", "<b>", "Booth", "A1!", 7, null]) expect(() => cleanLabel(bad), String(bad)).toThrow();
  });
  it("counts on, and knows the row", () => {
    expect([nextLabel("A09"), nextLabel("A9"), nextLabel("112"), nextLabel("VIP")]).toEqual(["A10", "A10", "113", ""]);
    expect([rowOf("A12"), rowOf("214"), rowOf("1204"), rowOf("7"), rowOf("VIP")]).toEqual(["A", "2", "12", "", ""]);
  });
});

describe("parseFloorMap", () => {
  it("returns only known fields, in reading order", () => {
    const got = parseFloorMap(map({ booths: [{ label: "a2", x: 2, y: 1, extra: "x" }, { label: "A1", x: 1, y: 1 }], landmarks: [{ kind: "food", x: 0, y: 5, w: 3, h: 2, onclick: "x" }], more: 1 }));
    expect(got).toEqual({ cols: 10, rows: 10, booths: [{ label: "A1", x: 1, y: 1 }, { label: "A2", x: 2, y: 1 }], landmarks: [{ kind: "food", x: 0, y: 5, w: 3, h: 2 }] });
  });
  it.each<[string, unknown]>([
    ["not a floor map", null],
    ["not a floor map", "x"],
    ["not a floor map", map({ booths: "x" })],
    ["not a floor map", map({ booths: [null] })],
    ["squares wide", map({ cols: 61 })],
    ["squares wide", map({ cols: 9.5 })],
    ["squares deep", map({ rows: "10" })],
    ["outside", map({ booths: [{ label: "A1", x: 10, y: 0 }] })],
    ["outside", map({ booths: [{ label: "A1", x: -1, y: 0 }] })],
    ["outside", map({ landmarks: [{ kind: "stage", x: 8, y: 0, w: 3, h: 1 }] })],
    ["two booths called A1", map({ booths: [{ label: "A1", x: 0, y: 0 }, { label: "a1", x: 1, y: 0 }] })],
    ["same booth", map({ booths: [{ label: "A1", x: 0, y: 0 }, { label: "A-01", x: 1, y: 0 }] })],
    ["on top of", map({ booths: [{ label: "A1", x: 0, y: 0 }, { label: "A2", x: 0, y: 0 }] })],
    ["on top of", map({ booths: [{ label: "A1", x: 1, y: 1 }], landmarks: [{ kind: "food", x: 0, y: 0, w: 2, h: 2 }] })],
    ["Unknown landmark", map({ landmarks: [{ kind: "constructor", x: 0, y: 0, w: 1, h: 1 }] })],
    ["up to 600", map({ booths: Array(601).fill({}) })],
    ["up to 30", map({ landmarks: Array(31).fill({}) })],
  ])("refuses: %s", (message, input) => expect(() => parseFloorMap(input)).toThrow(message));
});

describe("addRows", () => {
  it("lays out rows A to D with an aisle after every two", () => {
    const m = addRows(EMPTY_MAP, ROWS);
    expect(m.booths).toHaveLength(48);
    const y = (l: string) => m.booths.find((b) => b.label === l)!.y;
    expect([y("A1"), y("B1"), y("C1"), y("D12")]).toEqual([1, 2, 4, 5]);
  });
  it("adds under what is there and grows the hall", () => {
    const m = addRows(addRows(EMPTY_MAP, ROWS), { ...ROWS, from: "e", to: "f", perRow: 24, gapEvery: 12, twoDigits: true });
    expect(m.cols).toBe(27);
    expect(m.booths.find((b) => b.label === "E13")).toMatchObject({ x: 14, y: 7 });
    expect(m.booths.some((b) => b.label === "E01")).toBe(true);
  });
  it("runs rows down the hall, and names them by hundreds", () => {
    const m = addRows(EMPTY_MAP, { ...ROWS, from: "1", to: "2", perRow: 3, direction: "down" });
    expect(m.booths.map((b) => b.label)).toEqual(["101", "201", "102", "202", "103", "203"]);
    expect(m.booths.find((b) => b.label === "203")).toMatchObject({ x: 2, y: 3 });
  });
  it.each<[string, Partial<RowsInput>]>([
    ["one letter", { from: "AA" }],
    ["one letter", { from: "A", to: "4" }],
    ["before the last", { from: "D", to: "A" }],
    ["1 to 60 booths", { perRow: 0 }],
    ["1 to 60 booths", { perRow: NaN }],
    ["do not fit", { perRow: 60, to: "A" }],
    ["up to 600", { to: "Z", perRow: 40 }],
  ])("refuses: %s", (message, over) => expect(() => addRows(EMPTY_MAP, { ...ROWS, ...over })).toThrow(message));
  it("refuses labels that are already there", () => {
    expect(() => addRows(addRows(EMPTY_MAP, ROWS), { ...ROWS, twoDigits: true })).toThrow("A01 is already on the map");
  });
  it("keeps the biggest hall inside the limits", () => {
    const m = addRows(EMPTY_MAP, { ...ROWS, to: "T", perRow: 30 });
    expect(m.booths).toHaveLength(MAP_LIMITS.maxBooths);
  });
});

describe("addNumbers", () => {
  const four = { first: 1, last: 35, rows: 4, aisleEvery: 2, gapEvery: 0, direction: "across" as const };
  it("lays out tables 1 to 35 in 4 rows, in one go", () => {
    const m = addNumbers(EMPTY_MAP, four), row = (y: number) => m.booths.filter((b) => b.y === y).map((b) => b.label);
    expect(m.booths).toHaveLength(35);
    expect([1, 2, 4, 5].map((y) => [row(y)[0], row(y).at(-1), row(y).length])).toEqual([["1", "9", 9], ["10", "18", 9], ["19", "27", 9], ["28", "35", 8]]);
    expect(matchBooths("Table 17", boothIndex(m.booths.map((b) => b.label)))).toEqual(["17"]);
    expect(describeBooth(m, "17")).toBe("Between 16 and 18.");
  });
  it("goes on after rows with letters, and refuses what cannot be", () => {
    expect(addNumbers(addRows(EMPTY_MAP, ROWS), four).booths).toHaveLength(48 + 35);
    expect(() => addNumbers(addNumbers(EMPTY_MAP, four), { ...four, first: 30, last: 40 })).toThrow("already on the map");
    expect(() => addNumbers(EMPTY_MAP, { ...four, last: 0 })).toThrow("End with a number");
    expect(() => addNumbers(EMPTY_MAP, { ...four, first: 9, last: 3 })).toThrow("before the last");
    expect(() => addNumbers(EMPTY_MAP, { ...four, last: 3 })).toThrow("3 tables fit in 3 rows");
    expect(() => addNumbers(EMPTY_MAP, { ...four, last: 200, rows: 2 })).toThrow("Use more rows");
    expect(() => addNumbers(EMPTY_MAP, { ...four, last: 9999, rows: 60 })).toThrow();
  });
});

it("describes where a booth is in words", () => {
  const m = parseFloorMap({ ...addRows(EMPTY_MAP, ROWS), landmarks: [{ kind: "food", x: 0, y: 10, w: 3, h: 2 }, { kind: "stage", x: 15, y: 0, w: 5, h: 2 }] });
  expect(describeBooth(m, "D2")).toBe("Between D1 and D3. Closest landmark: food.");
  expect(describeBooth(m, "A12")).toBe("Next to A11. Closest landmark: stage.");
  expect(describeBooth(m, "Z1")).toBe("");
});

it("puts vendors at their booths", () => {
  const m = addRows(EMPTY_MAP, ROWS);
  const v = (name: string, booth: string) => ({ name, booth });
  const { at, offMap } = placeVendors(m, [v("a", "a-01"), v("b", "A1/A2"), v("c", "Z9"), v("d", "")]);
  expect(Object.fromEntries(Object.entries(at).map(([k, l]) => [k, l.map((x) => x.name)]))).toEqual({ A1: ["a", "b"], A2: ["b"] });
  expect(offMap.map((x) => x.name)).toEqual(["c", "d"]);
});
