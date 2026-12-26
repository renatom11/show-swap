// The sheet of somebody who has kept 4,000 cards in bins since the eighties: "YR", "'89", bins as bare numbers, lines between the cards.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { askedPlace, placeIn, placeName, placeWays, skuFirst } from "@/lib/search/sku";
import { importCsv, withoutPrices } from ".";
import { isDivider, yearIn } from "./normalize";

const FILE = readFileSync(new URL("./fixtures/own-sheet.csv", import.meta.url), "utf8"), sent = withoutPrices(FILE), { cards, warnings, unused, marks, flagged } = importCsv(sent.text);
const of = (name: string) => cards.filter((c) => c.name.startsWith(name));
/** This year and the next are of this century, whenever the test runs. */
const next = new Date().getFullYear() + 1;

describe("a sheet with bins", () => {
  it("keeps the bin of every card, however it is written, and uses every column but the money", () => {
    expect(cards.map((c) => [c.name, c.place])).toEqual([
      ["Ray Halvorsen", "Bin 16"], ["Otis Brandt", "Bin 12"], ["MOSSCAT", "Bin 12"], ["Lindqvist, Tor", "Bin 7"], ["Tor Lindqvist RC", "Bin 12"], ["Pete Amador", "Bin 13, Bin 14"],
      ["Walt Pennington", "Bin 10"], ["Walt Pennington", undefined], ["Fernling", "case"], ["Gus Tavares", undefined], ["Ida Kowalczyk", "Bin 11"], ["Ned Farrow", "Bin 40"],
    ]);
    expect([unused, marks, sent.own, sent.money]).toEqual([undefined, { sku: [], place: ["BIN"] }, ["ASK"], ["PAID"]]);
    expect(sent.text).not.toMatch(/9\.72|44\.89|\$1\.00|0\.95/);
  });
  it("a column of prices is no bin, also where it says 40, and is named as not used", () => {
    const r = importCsv("Name,Set,BIN\nMew,Fossil,$40\nAbra,Base,40.00\nOnix,Base,25");
    expect(r.cards.map((c) => c.place)).toEqual([undefined, undefined, undefined]);
    expect([r.unused, r.marks]).toEqual([["BIN"], { sku: [], place: [] }]);
  });
  it("two columns that say where are both kept", () => expect(importCsv("Name,Set,Location,Bin\nMew,Fossil,Garage,4").cards[0].place).toBe("Garage, Bin 4"));
  it("names a place after its heading, and leaves words alone", () => {
    expect([["bin", "12"], ["bin", "12.0"], ["bin number", "7a"], ["bin", "BIN  16"], ["location", "12"], ["loc", "B2"], ["case", "a"], ["bin", "case"], ["loc", "Binder 2"], ["loc", "top shelf"]].map(([h, v]) => placeName(h, v)))
      .toEqual(["Bin 12", "Bin 12", "Bin 7A", "Bin 16", "Location 12", "B2", "Case A", "case", "Binder 2", "top shelf"]);
  });
});

describe("asking for a place", () => {
  const places = ["Bin 1", "Bin 9", "Bin 10", "Bin 12", "Bin 13", "Bin 13, Bin 40", "Case 12", "Location 12", "B2", "case", undefined];
  const at = (q: string) => places.filter(askedPlace(q) ?? (() => false));
  it.each([
    ["bin 12", ["Bin 12", "Location 12"]], ["Bin12", ["Bin 12", "Location 12"]], ["bin #12", ["Bin 12", "Location 12"]], ["What's in bin 12?", ["Bin 12", "Location 12"]], ["bin 012", ["Bin 12", "Location 12"]],
    ["bins 10 to 13", ["Bin 10", "Bin 12", "Bin 13", "Bin 13, Bin 40", "Location 12"]], ["bin 10-13", ["Bin 10", "Bin 12", "Bin 13", "Bin 13, Bin 40", "Location 12"]],
    ["bins 1, 9 and 40", ["Bin 1", "Bin 9", "Bin 13, Bin 40"]], ["bin 10 11 12", ["Bin 10", "Bin 12", "Location 12"]], ["bins 10, 11 and 12", ["Bin 10", "Bin 12", "Location 12"]], ["bins 10, 11 12", ["Bin 10", "Bin 12", "Location 12"]], ["bin 9 10 to 12", ["Bin 9", "Bin 10", "Bin 12", "Location 12"]],
    ["case 12", ["Case 12", "Location 12"]], ["location 12", ["Bin 12", "Case 12", "Location 12"]], ["bin b2", ["B2"]], ["bin 2", []],
  ])("%s", (q, found) => expect(at(q)).toEqual(found));
  it.each(["12", "psa 10", "charizard 151", "casey 12", "box of rain", "bin", "binder", "robin 12", "case 4/102", "binacle", "4/102", ""])("%s is a search for a card", (q) => expect(askedPlace(q)).toBeNull());
  it("brings what lies there at the table, and nothing else", () => {
    const items = [{ name: "a", place: "Bin 12" }, { name: "b", place: "Bin 1" }, { name: "Bin 12 poster" }];
    expect(skuFirst(items, "bin 12", [items[2]])).toEqual({ hits: 1, found: [items[0]] });
    expect(skuFirst(items, "bin 77", [items[2]])).toEqual({ hits: 0, found: [items[2]] });
  });
  it("says how to ask in the words of the file", () => {
    expect([placeWays(["case", "Bin 16", "Bin 2"]), placeWays(["Case A"]), placeWays(["Garage"]), placeWays([])]).toEqual([["Bin 16", "Bin 16 to 19"], ["Case A"], [], []]);
    for (const w of placeWays(["Bin 16"])) expect(askedPlace(w)!("Bin 16")).toBe(true);
  });
  it("comes to an end on anything", () => {
    const start = performance.now();
    for (const q of [`bin ${"1 and ".repeat(50_000)}`, `bin ${"1 ".repeat(50_000)}`, `bin${" ".repeat(100_000)}`, `mew bin ${"1 ".repeat(50_000)}x`, `bin ${"1 ".repeat(50_000)}mew x`]) { askedPlace(q)?.("Bin 1"); placeIn(q); }
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("years", () => {
  it("reads YR, and '89 and 89 as 1989", () => {
    expect(cards.map((c) => c.year)).toEqual([2010, 2011, 1999, 1989, 1989, 1990, 2004, null, null, null, 1996, 1931]);
    for (const h of ["Year", "Yr", "YR.", "Card Yr"]) expect(importCsv(`Name,Set,${h}\nMew,Fossil,'99\nAbra,Base,99`).cards.map((c) => c.year), h).toEqual([1999, 1999]);
  });
  it("turns the century after next year", () => {
    const two = (y: number) => String(y % 100).padStart(2, "0");
    expect([yearIn(two(next), false), yearIn(two(next + 1), false), yearIn("00", false), yearIn("’89", false), yearIn("89'", false), yearIn("1989.0", false), yearIn("2018-19", false)]).toEqual([next, next + 1 - 100, 2000, 1989, 1989, 1989, 2018]);
  });
  it("takes no card number, grade or print run for a year", () => {
    for (const v of ["41T", "PSA 9", "12/64", "9.5", "634", "#35", "10/99", "x2"]) expect(yearIn(v, true), v).toBeNull();
    // One digit is a year only beside others: there a spreadsheet app dropped the 0 of "04".
    expect(importCsv("Name,Set,Year\nMew,Fossil,9\nAbra,Base,8").cards.map((c) => c.year)).toEqual([null, null]);
    expect(importCsv("Name,Set,Number,Grade\nMew,Fossil,89,10").cards[0]).toMatchObject({ year: null, card_number: "89", grade: "10" });
  });
  it("names the cards whose year it could not read, with what stood there", () => {
    expect(warnings).toContain("Row 14: could not read the year “19??” for Walt Pennington, so it has no year");
    const many = importCsv(`Name,Set,Year\n${["Mew,Fossil,1x", "Abra,Base,soon", "Onix,Base,12345", "Muk,Base,1x", "Gloom,Base,?", "Paras,Base,unknown", "Ekans,Base,"].join("\n")}`);
    expect(many.warnings).toEqual(["4 rows have a year we could not read, so those cards have no year: Mew “1x”, Abra “soon”, Onix “12345”, Muk “1x” (rows 2, 3, 4, 5)"]);
  });
});

describe("rows that are no card", () => {
  it("lines between the cards and the headings again are not saved, and said in one line", () => {
    expect(warnings.filter((w) => /heading/.test(w))).toEqual(["4 rows are headings or dividers and not saved as cards: “*** BASEBALL 80s ***”, “BIN 12 STARTS HERE”, “STUFF FROM LOU”, the headings again (rows 7, 11, 12, 15)"]);
    expect(of("PLAYER")).toEqual([]);
  });
  it("a row with a name and nothing else stays a card", () => {
    expect(of("Gus Tavares")).toHaveLength(1);
    expect(importCsv("Name\nPokemon\nMew").cards).toHaveLength(2); // a list of names has no lines between its cards
    expect(importCsv("Name,Set\nMew,Fossil\nMagic,Alpha\nAbra,Base").cards).toHaveLength(3);
  });
  it.each(["POKEMON", "FOOTBALL", "--- hockey ---", "junk wax", "== 1990s ==", "Vintage baseball", "Box 3", "cards from the attic"])("%s is a divider", (t) => expect(isDivider(t)).toBe(true));
  it.each(["Mew", "KEN GRIFFEY JR", "Magic Johnson", "Pokemon Center", "Rookie Mike", "Bo Jackson", "N", "Binacle", "Case Keenum", "Star Raider", "!Mew", "One"])("%s is a card", (t) => expect(isDivider(t)).toBe(false));
  it("the rows to know about say what stood in the cell", () => {
    expect(warnings[0]).toBe("4 rows have a quantity we could not read, so they count as 1: “lot” (rows 8, 14, 19), “5+” (row 9)");
    expect(flagged).toBe(4 + 4 + 1 + 1); // with the year, and the card that stands there twice
    expect(importCsv(`Name,Market Value\n${["Mew", "Abra", "Onix", "Muk"].map((n) => `${n},5 or 6`).join("\n")}`).warnings).toEqual(["4 rows have a value we could not read, so those cards have no market value: “5 or 6” (rows 2, 3, 4, 5)"]);
  });
});
