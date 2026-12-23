import { describe, expect, it } from "vitest";
import { findPath, refusalOf, type FindInput, type Grade, type Item, type Offer, type Path } from "./find";
import { gapWords, ladderLine, sayThis } from "./words";

const item = (key: string, dollars: number | null, face = key): Item => ({ key, face, cents: dollars === null ? null : dollars * 100 });
const offer = (key: string, table: number, dollars: number | null, face = key): Offer => ({ ...item(key, dollars, face), table });
/** "1:a" -> 2 means that table 1 looks for a by name. */
const find = (known: Record<string, Grade>, input: Omit<FindInput, "wants">) => findPath({ ...input, wants: (t, i) => known[`${t}:${i.key}`] ?? 0 });
const said = (p: Path | null) => p?.steps.map((s) => `${s.give.map((g) => g.key).join("+")}>${s.get.key}@${s.table}`) ?? null;
const D = offer("D", 9, 100);

describe("a path", () => {
  it("only goes past tables that look for what they are given", () => {
    const have = [item("a", 100)];
    expect(find({}, { have, dream: D, offers: [offer("x", 1, 100)] })).toBeNull();
    expect(said(find({ "9:a": 1 }, { have, dream: D, offers: [] }))).toEqual(["a>D@9"]);
    // Table 1 looks for a, but nothing says that table 9 looks for x.
    expect(find({ "1:a": 2 }, { have, dream: D, offers: [offer("x", 1, 100)] })).toBeNull();
    expect(said(find({ "1:a": 2, "9:x": 1 }, { have, dream: D, offers: [offer("x", 1, 100)] }))).toEqual(["a>x@1", "x>D@9"]);
  });
  it("goes by evidence, then by the number of trades, then by even values, then by the walk", () => {
    const have = [item("a", 100)], offers = [offer("x", 1, 100), offer("y", 2, 100), offer("z", 3, 70)];
    const known: Record<string, Grade> = { "1:a": 2, "2:a": 2, "3:a": 2, "9:x": 2, "9:y": 2, "9:z": 2 };
    // Asked for by name in two trades is better than "they buy that kind" in one.
    expect(said(find({ ...known, "9:a": 1 }, { have, dream: D, offers }))).toHaveLength(2);
    expect(said(find({ ...known, "9:a": 2 }, { have, dream: D, offers }))).toHaveLength(1);
    const walk = (t: readonly number[]) => (t[0] === 2 ? 50 : t[0] === 1 ? 200 : 10);
    expect(said(find(known, { have, dream: D, offers, walk }))).toEqual(["a>y@2", "y>D@9"]);
    // A map that cannot say comes last.
    expect(said(find(known, { have, dream: D, offers, walk: (t) => (t[0] === 2 ? null : 500) }))).toEqual(["a>x@1", "x>D@9"]);
  });
  it("finds three trades, and never four", () => {
    const have = [item("a", 100)], offers = [offer("x", 1, 100), offer("y", 2, 100), offer("z", 3, 100)];
    expect(said(find({ "1:a": 2, "2:x": 2, "9:y": 2 }, { have, dream: D, offers }))).toEqual(["a>x@1", "x>y@2", "y>D@9"]);
    expect(find({ "1:a": 2, "2:x": 2, "3:y": 2, "9:z": 2 }, { have, dream: D, offers })).toBeNull();
  });
  it("uses a card once and a table once", () => {
    // a is wanted by both, but it is gone after the first trade: the second needs x alone, or with b.
    const p = find({ "1:a": 2, "9:a": 2, "9:x": 2, "9:b": 2 }, { have: [item("a", 50), item("b", 20)], dream: D, offers: [offer("x", 1, 50)] })!;
    const given = p.steps.flatMap((s) => s.give.map((g) => g.key));
    expect(new Set(given).size).toBe(given.length);
    // Two cards of one table cannot be two steps, nor can the table with the dream be one on the way.
    expect(find({ "1:a": 2, "1:x": 2, "9:y": 2 }, { have: [item("a", 55)], dream: D, offers: [offer("x", 1, 70), offer("y", 1, 100)] })).toBeNull();
    expect(find({ "9:a": 0, "1:a": 0, "9:x": 2 }, { have: [item("a", 100)], dream: D, offers: [offer("x", 9, 100)] })).toBeNull();
  });
  it("puts cards together, four at the most, and tops up a later trade with one that is left", () => {
    expect(said(find({ "9:a": 2, "9:b": 2, "9:c": 2 }, { have: [item("a", 40), item("b", 60), item("c", 10)], dream: D, offers: [] }))).toEqual(["a+b>D@9"]);
    const five = ["a", "b", "c", "d", "e"].map((k) => item(k, 14));
    expect(find(Object.fromEntries(five.map((i) => [`9:${i.key}`, 2 as const])), { have: five, dream: D, offers: [] })).toBeNull();
    expect(said(find({ "1:a": 2, "9:x": 2, "9:b": 2 }, { have: [item("a", 50), item("b", 50)], dream: D, offers: [offer("x", 1, 50)] }))).toEqual(["a>x@1", "x+b>D@9"]);
  });
  it("is worth doing at every step", () => {
    const known: Record<string, Grade> = { "9:a": 2 };
    expect(find(known, { have: [item("a", 55)], dream: D, offers: [] })).toBeNull();
    expect(find(known, { have: [item("a", 60)], dream: D, offers: [] })).toMatchObject({ band: 1, short: 4000 });
    expect(find(known, { have: [item("a", 130)], dream: D, offers: [] })).toBeNull();
    // Each trade a bit short, too much in all.
    expect(find({ "1:a": 2, "9:x": 2 }, { have: [item("a", 45)], dream: D, offers: [offer("x", 1, 70)] })).toBeNull();
  });
  it("only guesses without a value when nothing better is known, and only straight for the dream", () => {
    expect(find({ "9:a": 2 }, { have: [item("a", null)], dream: D, offers: [] })).toMatchObject({ band: 2 });
    expect(find({ "9:a": 2 }, { have: [item("a", 100)], dream: { ...D, cents: null }, offers: [] })).toMatchObject({ band: 2 });
    expect(find({ "1:a": 2, "9:x": 2 }, { have: [item("a", null)], dream: D, offers: [offer("x", 1, 100)] })).toBeNull();
    expect(find({ "1:a": 2, "9:x": 2 }, { have: [item("a", 100)], dream: D, offers: [offer("x", 1, null)] })).toBeNull();
    expect(said(find({ "9:a": 2, "9:b": 1 }, { have: [item("a", null), item("b", 100)], dream: D, offers: [] }))).toEqual(["b>D@9"]);
  });
  it("does not trade a card for the same card", () => {
    expect(find({ "9:a": 2 }, { have: [item("a", 100, "same")], dream: { ...D, face: "same" }, offers: [] })).toBeNull();
    expect(find({ "1:a": 2, "9:x": 2 }, { have: [item("a", 100, "same")], dream: D, offers: [offer("x", 1, 100, "same")] })).toBeNull();
  });
  it("leaves out a table that said no, and asks the one with the dream only for something else", () => {
    const have = [item("a", 100), item("b", 100)], offers = [offer("x", 1, 100), offer("y", 2, 100)];
    const known: Record<string, Grade> = { "1:a": 2, "2:a": 2, "9:x": 2, "9:y": 2 };
    const first = find(known, { have, dream: D, offers })!, no = new Set([refusalOf(first.steps[0], "D")]);
    expect(find(known, { have, dream: D, offers, no })!.steps[0].table).not.toBe(first.steps[0].table);
    const last = find({ "9:a": 2, "9:b": 2 }, { have, dream: D, offers: [] })!, with2 = find({ "9:a": 2, "9:b": 2 }, { have, dream: D, offers: [], no: new Set([refusalOf(last.steps[0], "D")]) })!;
    expect([last, with2].map((p) => p.steps[0].give[0].key).sort()).toEqual(["a", "b"]);
  });
  it("stays quick when every table looks for everything", () => {
    const have = Array.from({ length: 40 }, (_, i) => item(`h${i}`, 20 + i)), offers = Array.from({ length: 6000 }, (_, i) => offer(`o${i}`, 10 + (i % 60), 20 + (i % 160)));
    let asked = 0;
    const from = performance.now(), p = findPath({ have, dream: D, offers, wants: () => { asked++; return 1; } });
    expect(p?.steps).toHaveLength(1);
    expect(asked).toBeLessThan(12_000);
    expect(performance.now() - from).toBeLessThan(2_000);
  });
});

it("says how two sides compare without a word about what a table will take", () => {
  expect(gapWords(9500, 10000)).toBe("About even by market value");
  expect(gapWords(6000, 10000)).toBe("By market value you would be about $40 short: bring cash or another card");
  expect(gapWords(12000, 10000)).toBe("By market value you would give about $20 more than you get");
  expect(gapWords(0, 10000, ["Slowking"])).toMatch(/no market value for Slowking/);
  expect(ladderLine(["Umbreon V"], "Charizard", 3)).toBe("Three trades: from an Umbreon V to a Charizard");
  expect(ladderLine(["Gengar"], "Charizard", 1)).toBe("One trade: from a Gengar to a Charizard");
  expect(ladderLine(["Gengar", "Umbreon V"], "Charizard", 2)).toBe("Two trades: from Gengar and Umbreon V to a Charizard");
  expect(sayThis(["Umbreon V", "Gengar"], "Lugia")).toBe("Hi, I have an Umbreon V and a Gengar. Would you trade your Lugia for them?");
});
