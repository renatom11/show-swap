import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectSource, importCsv, IMPORTERS, parseCsv } from "./index";
import { parseGrade, parseIntent, parseMoney } from "./normalize";

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", `${name}.csv`), "utf8");
const find = (r: ReturnType<typeof importCsv>, name: string) => r.cards.filter((c) => c.name.includes(name));

describe("value parsing", () => {
  it.each([
    ["$1,234.50", 123450], ["1234.5", 123450], ["1.234,50 €", 123450], ["1,234", 123400], ["$19.99", 1999],
    ["", null], ["N/A", null], ["$0.00", null], ["-5", null], ["ask", null],
  ])("money %s", (text, cents) => expect(parseMoney(text)).toBe(cents));

  it.each([
    ["PSA 10", "", "PSA", "10"], ["BGS 9.5", "", "BGS", "9.5"], ["CGC 9", "", "CGC", "9"], ["PSA 10.0", "", "PSA", "10"],
    ["GEM MT 10", "PSA", "PSA", "10"], ["9.5", "Beckett", "BGS", "9.5"], ["PSA Authentic", "", "PSA", "Authentic"],
    ["Ungraded", "", "", ""], ["", "Raw", "", ""], ["Near Mint", "", "", ""], ["", "", "", ""],
  ])("grade %s / %s", (text, co, grader, grade) => expect(parseGrade(text, co)).toEqual({ grader, grade }));

  it("only reads intent from whole phrases", () => {
    expect(parseIntent("PC")).toBe("pc");
    expect(parseIntent("Sale/Trade")).toBe("sale_or_trade");
    expect(parseIntent("Trade-in pile from Dallas")).toBeUndefined();
  });
});

describe("parseCsv", () => {
  it("handles BOM, padded and repeated headers, blank lines and semicolons", () => {
    const { headers, rows } = parseCsv("\uFEFF Name ;Set;Set\r\n\r\nPikachu;Base;x\r\n;;\r\n");
    expect(headers).toEqual(["Name", "Set", "Set 2"]);
    expect(rows).toEqual([{ Name: "Pikachu", Set: "Base", "Set 2": "x" }]);
  });
  it("survives empty input", () => {
    expect(parseCsv("")).toEqual({ headers: [], rows: [] });
    expect(importCsv("").warnings).toEqual(["The file has no card rows."]);
  });
});

describe("detectSource", () => {
  it.each([
    ["collectr", "collectr"], ["cardladder", "cardladder"], ["alt", "alt"],
    ["rarecandy", "generic"], // nothing in its headers names the platform
    ["generic", "generic"],
  ])("%s fixture -> %s", (file, source) => expect(detectSource(parseCsv(fixture(file)).headers)).toBe(source));

  it("recognises Card Ladder's collection export by the columns we know of", () => {
    expect(detectSource(["Subject", "Year", "Set", "Current Value"])).toBe("cardladder");
  });
  it("does not claim a plain sports sheet for a platform", () => {
    expect(detectSource(["Player", "Year", "Set", "Number", "Grade", "Price"])).toBe("generic");
    expect(detectSource(["Product Name", "Set Name", "Number", "Condition", "TCG Market Price"])).toBe("generic");
  });
});

describe("collectr", () => {
  const r = importCsv(fixture("collectr"));
  it("maps fields", () => {
    expect(find(r, "Charizard")[0]).toMatchObject({
      category: "Pokemon", set_name: "Base Set", card_number: "4/102", variant: "Unlimited Holofoil", condition: "",
      grader: "PSA", grade: "8", quantity: 1, price_cents: null, market_cents: 123450,
    });
    expect(find(r, "Umbreon")[0]).toMatchObject({ condition: "NM", grader: "", quantity: 2, notes: 'Clean corners, "pack fresh"' });
    expect(find(r, "Ragavan")[0]).toMatchObject({ category: "Magic", variant: "", condition: "MP", quantity: 3 });
  });
  it("uses the price override and reads a PC portfolio as intent", () => {
    expect(find(r, "Lugia")[0]).toMatchObject({ market_cents: 900000, intent: "pc", grader: "BGS", grade: "9.5" });
    expect(find(r, "Charizard")[0].intent).toBeUndefined();
  });
  it("keeps NM and LP copies apart", () => {
    const [nm, lp] = find(r, "Snorlax");
    expect([nm.condition, lp.condition]).toEqual(["NM", "LP"]);
    expect(nm.dedupe_key).not.toBe(lp.dedupe_key);
  });
  it("skips watchlist and nameless rows, with true spreadsheet row numbers", () => {
    expect(r.cards).toHaveLength(6);
    expect(r.warnings).toEqual(["Row 8 skipped: Mew ex is on a watchlist, not owned", "Row 10 skipped: no card name"]);
  });
});

describe("cardladder", () => {
  const r = importCsv(fixture("cardladder"));
  it("maps fields and splits the grade out of Condition", () => {
    expect(r.cards[0]).toMatchObject({
      name: "Cade Cunningham", year: 2021, variant: "Silver", card_number: "282", category: "Basketball", condition: "",
      grader: "PSA", grade: "10", cert_number: "64210987", external_id: "CL-88121", market_cents: 115000, price_cents: null,
    });
    expect(find(r, "Luka")[0]).toMatchObject({ year: 2018, variant: "", grader: "BGS", grade: "9.5" });
    expect(find(r, "Pikachu")[0]).toMatchObject({ grader: "", grade: "", condition: "", quantity: 2 });
  });
  it("does not merge two grades that share a Ladder ID", () => {
    const keys = find(r, "Cade").map((c) => c.dedupe_key);
    expect(new Set(keys).size).toBe(2);
  });
  it("drops sold cards and cert numbers mangled by Excel", () => {
    expect(find(r, "Ohtani")).toEqual([]);
    expect(find(r, "Brady")[0]).toMatchObject({ grader: "PSA", grade: "Authentic", cert_number: "" });
    expect(r.warnings).toHaveLength(2);
  });
});

describe("alt", () => {
  const r = importCsv(fixture("alt"));
  it("maps fields, keeping leading zeros in certs", () => {
    expect(r.cards[0]).toMatchObject({
      name: "LeBron James", grader: "BGS", grade: "9.5", cert_number: "0009876543", market_cents: 1450000,
      price_cents: null, intent: "for_sale", image_url: "https://example.com/lebron.jpg",
    });
    expect(find(r, "Charizard")[0]).toMatchObject({ cert_number: "00456789", intent: "pc", market_cents: null, image_url: "" });
    expect(find(r, "Mahomes")[0]).toMatchObject({ grade: "10", intent: "sale_or_trade" });
    expect(find(r, "Jordan")[0].intent).toBeUndefined();
  });
  it("reads grade and year from a full title, and skips sold cards", () => {
    expect(find(r, "Kobe")[0]).toMatchObject({ year: 1996, grader: "PSA", grade: "9" });
    expect(find(r, "Bedard")).toEqual([]);
  });
});

describe("rarecandy", () => {
  const r = importCsv(fixture("rarecandy"), "rarecandy");
  it("maps fields; the bare price is a market value", () => {
    expect(r.source).toBe("rarecandy");
    expect(r.cards).toHaveLength(7);
    expect(r.cards[0]).toMatchObject({ card_number: "238/191", condition: "NM", market_cents: 31240, price_cents: null });
    expect(find(r, "リザードン")[0]).toMatchObject({ grader: "PSA", grade: "10", condition: "" });
    expect(find(r, "Mewtwo")[0]).toMatchObject({ grader: "CGC", grade: "5.5", market_cents: null });
  });
  it("tolerates odd quantities", () => {
    expect(find(r, "Bulbasaur").map((c) => c.quantity)).toEqual([3, 1]);
    expect(r.warnings).toEqual(['Row 7: could not read quantity "lots" for Bulbasaur, using 1']);
  });
});

describe("generic", () => {
  const r = importCsv(fixture("generic"));
  it("skips title lines and maps loose headers", () => {
    expect(r.cards[0]).toMatchObject({
      name: "Victor Wembanyama", card_number: "136", category: "Basketball", year: 2023, grader: "PSA", grade: "10",
      price_cents: 37500, market_cents: null, intent: "for_trade",
    });
    expect(find(r, "Blastoise")[0].price_cents).toBe(120050);
  });
  it("merges repeated rows and skips nameless or zero-quantity ones", () => {
    expect(find(r, "Skenes").map((c) => c.quantity)).toEqual([3]);
    expect(r.cards).toHaveLength(3);
    expect(r.warnings).toHaveLength(3);
  });
  it("matches headers that merely contain a synonym", () => {
    const { cards } = importCsv("Pokemon Card Name,Which Set,Grade (PSA),Current Market Value USD\nMew,Fossil,9,$12");
    expect(cards[0]).toMatchObject({ name: "Mew", set_name: "Fossil", grade: "9", market_cents: 1200 });
  });
  it("does not treat print runs, yes/no certs or row numbers as a card's identity", () => {
    const { cards } = importCsv("ID,Player,Serial Number,Cert\n1,Curry,10/99,yes\n1,Durant,10/99,yes");
    expect(cards.map((c) => [c.name, c.cert_number, c.external_id])).toEqual([["Curry", "", ""], ["Durant", "", ""]]);
    expect(cards[0].dedupe_key).not.toBe(cards[1].dedupe_key);
  });
  it("explains a file with no name column", () => {
    expect(importCsv("Foo,Bar\n1,2").warnings[0]).toContain("Foo, Bar");
  });
});

describe("every importer", () => {
  it.each(IMPORTERS.map((i) => i.source))("%s never exposes what the vendor paid", (source) => {
    const csv = "Name,Purchase Price,Average Cost Paid,Investment,Total Cost,Cost Basis,Paid\nMew,111,111,111,111,111,111";
    expect(importCsv(csv, source).cards[0]).toMatchObject({ price_cents: null, market_cents: null });
    expect(JSON.stringify(importCsv(csv, source).cards)).not.toContain("111");
  });

  it.each(["collectr", "cardladder", "alt", "rarecandy", "generic"])("%s: keys are unique and survive a re-export", (file) => {
    const text = fixture(file);
    const before = importCsv(text).cards.map((c) => c.dedupe_key);
    expect(new Set(before).size).toBe(before.length);
    const { headers, rows } = parseCsv(text);
    // Same cards with columns reversed and prices moved.
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const cols = [...headers].reverse();
    const again = [cols, ...rows.map((row) => cols.map((h) => row[h].replace(/^\$(\d)/, "$$9$1")))]
      .map((line) => line.map(cell).join(",")).join("\n");
    expect(importCsv(again, detectSource(headers)).cards.map((c) => c.dedupe_key)).toEqual(before);
  });
});
