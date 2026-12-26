import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectSource, importCsv, IMPORTERS, parseCsv, withoutPrices } from "./index";
import { isCostHeader, normalizeHeader } from "./columns";
import { parseGrade, parseIntent, parseMoney } from "./normalize";

const fixture = (name: string) => readFileSync(join(__dirname, "fixtures", `${name}.csv`), "utf8");
const find = (r: ReturnType<typeof importCsv>, name: string) => r.cards.filter((c) => c.name.includes(name));

describe("value parsing", () => {
  it.each([
    ["$1,234.50", 123450], ["1234.5", 123450], ["1.234,50 €", 123450], ["1,234", 123400], ["$19.99", 1999],
    ["", null], ["N/A", null], ["$0.00", null], ["-5", null], ["ask", null],
    ["USD 20", 2000], ["$20 USD", 2000], ["$20 OBO", 2000], ["$.50", 50], ["Rs.500", 50000], ["(20.00)", null], ["-$5", null],
    // More than one number is never one price.
    ["$45-50", null], ["$45 – $50", null], ["45/50", null], ["2 for $5", null], ["$20 (was 25)", null], ["PSA 10 $500", null],
    ["1.2k", 120000], ["$1.2K", 120000], ["12k USD", 1200000], ["1,5k", 150000], ["$1.5M", 150000000], ["1k-2k", null], ["45 kr", 4500],
    ["1.234.567,89", 123456789], ["1\u00a0234,50 €", 123450], ["1 234,50", 123450], ["1'234.50", 123450],
    ["1.234", null], ["0.125", 13], ["1,234,50", null], ["12.01.2026", null], ["10%", null],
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
      grader: "PSA", grade: "8", quantity: 1, market_cents: 123450,
    });
    expect(find(r, "Umbreon")[0]).toMatchObject({ condition: "NM", grader: "", quantity: 2, notes: 'Clean corners, "pack fresh"' });
    expect(find(r, "Ragavan")[0]).toMatchObject({ category: "Magic", variant: "", condition: "MP", quantity: 3 });
  });
  it("takes Collectr's value and not the owner's override, and reads a PC portfolio as intent", () => {
    expect(parseCsv(fixture("collectr")).rows.find((x) => x["Product Name"] === "Lugia")!["Price Override"]).toMatch(/9,?000/);
    expect(find(r, "Lugia")[0]).toMatchObject({ market_cents: 825000, intent: "pc", grader: "BGS", grade: "9.5" });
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
      grader: "PSA", grade: "10", cert_number: "64210987", external_id: "CL-88121", market_cents: null, // "Estimated Value" is what the user typed into the upload template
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
      intent: "for_sale", image_url: "https://example.com/lebron.jpg",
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
  it("maps fields; a bare price is nobody's market value", () => {
    expect(r.source).toBe("rarecandy");
    expect(r.cards).toHaveLength(7);
    expect(r.cards[0]).toMatchObject({ card_number: "238/191", condition: "NM", market_cents: null, unpriced: true });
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
      market_cents: null, intent: "for_trade",
    });
  });
  it("never imports the vendor's own asking price", () => {
    // The fixture has a "My Price" column: $375 and "1.200,50".
    expect(r.cards.every((c) => c.market_cents === null && !("price_cents" in c))).toBe(true);
    expect(JSON.stringify(r.cards)).not.toMatch(/375|1200|120050/);
    for (const h of ["Asking Price", "Ask", "List Price", "Listing Price (USD)", "My Price", "Sticker Price", "Sale Price",
      "Price (asking)", "Price (Buy It Now)", "BIN Price", "Selling Price"]) {
      const { cards } = importCsv(`Name,Set,"${h}"\nMew,Fossil,300`);
      expect(cards[0], h).toMatchObject({ name: "Mew", market_cents: null });
      expect(JSON.stringify(cards), h).not.toContain("300");
    }
  });
  it("takes a market value only from a heading that cannot be the vendor's own price", () => {
    const value = (h: string, source?: Parameters<typeof importCsv>[1]) => importCsv(`Name,Set,"${h}"\nMew,Fossil,300`, source).cards[0].market_cents;
    for (const h of ["Price", "Price (USD)", "Value", "My value", "Current Value", "Estimated Value", "Est.", "Est. Value", "Worth", "Comp", "Comps", "Sticker",
      "Card Price", "Card Value", "My Market Price", "90% of Market", "Market %", "Market Price (asking)", "TCG Marketplace Price", "$", "Total Market Value", "Price Override", "Custom Price"]) {
      for (const { source } of IMPORTERS) expect(value(h, source), `${h} as ${source}`).toBeNull();
      expect(importCsv(`Name,Set,"${h}"\nMew,Fossil,300`).cards[0], h).toMatchObject({ name: "Mew", unpriced: true });
    }
    for (const h of ["Market Value", "Market Price", "TCG Market Price", "Market Price (As of 2026-12-01)", "Price (Market)", "Fair Market Value", "FMV", "MARKET", "Alt Value"]) expect(value(h), h).toBe(30000);
    expect(importCsv("Name,Asking Price,Market Value\nMew,60,45").cards[0]).toMatchObject({ market_cents: 4500 });
    // Card Ladder's own name for its value counts in a file that is Card Ladder's, and not because somebody picked the app.
    expect(importCsv("Subject,Set,Current Value\nMew,Fossil,300")).toMatchObject({ source: "cardladder", cards: [{ market_cents: 30000 }] });
  });
  it("merges repeated rows and skips nameless or zero-quantity ones", () => {
    expect(find(r, "Skenes").map((c) => c.quantity)).toEqual([3]);
    expect(r.cards).toHaveLength(3);
    expect(r.warnings).toHaveLength(2);
    expect(r.zero).toMatchObject([{ quantity: 0 }]); // whether it is here already, only the import knows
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
    expect(importCsv(csv, source).cards[0]).toMatchObject({ market_cents: null });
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

describe("what the vendor paid", () => {
  const COST = ["Price (Paid)", "Price (Cost)", "Price (I paid)", "Price (Purchase)", "Price (Bought)", "Price (Invested)",
    "Price (Investment)", "Value (Basis)", "Price (Acquisition)", "Price (Buy)", "Price (PricePaid)", "Price (\nPaid)", "Price [cost]",
    "(Cost) Price", "Price (USD) (paid)", "Market Value (Purchase)", "Asking Price (my cost)", "Price (Paid", "Price (Pa\u200bid)"];
  it.each(IMPORTERS.flatMap((i) => COST.map((h) => [i.source, h] as const)))("%s skips %j", (source, heading) => {
    const { cards } = importCsv(`Name,Set,"${heading}"\nMew,Fossil,300`, source);
    expect(cards[0]).toMatchObject({ name: "Mew", market_cents: null });
    expect(JSON.stringify(cards)).not.toContain("300");
  });
  it("still reads the market value beside it", () => {
    expect(importCsv("Name,Price (Paid),Market Price (USD)\nMew,300,450").cards[0].market_cents).toBe(45000);
  });
  it("does not mistake other headings for a cost", () => {
    for (const h of ["Price (USD)", "Market Price (As of 2026-12-01)", "Price (Buy It Now)", "Card #", "Set (Expansion)"]) {
      expect(isCostHeader(h)).toBe(false);
    }
  });
});

describe("keys for raw cards", () => {
  const head = "Name,Set,Number,Condition,Price\n";
  const nm = "Snorlax,Jungle,11/64,Near Mint,$80\n", lp = "Snorlax,Jungle,11/64,LP,$50\n";
  const keys = (csv: string) => Object.fromEntries(importCsv(head + csv).cards.map((c) => [c.condition, c.dedupe_key]));
  it("give each condition the same key in any order and on its own", () => {
    const both = keys(nm + lp);
    expect(both.NM).not.toBe(both.LP);
    expect(keys(lp + nm)).toEqual(both);
    expect(keys(lp)).toEqual({ LP: both.LP });
    expect(keys(nm)).toEqual({ NM: both.NM });
    expect(keys(nm.replace("Near Mint", "nm"))).toEqual({ NM: both.NM });
  });
});

describe("unreadable values", () => {
  it("are reported, not guessed", () => {
    const r = importCsv("Name,Market Price\nMew,$45-50");
    expect(r.cards[0].market_cents).toBeNull();
    expect(r.warnings).toEqual(['Row 2: could not read the value "$45-50" for Mew, so it has no market value']);
  });
});

describe("hostile files", () => {
  // Best of three. Another program can take the processor away during one run; code that is really slow is slow every time.
  const timed = <T>(run: () => T): T => {
    const took: number[] = [];
    for (;;) {
      const start = performance.now();
      const result = run();
      took.push(performance.now() - start);
      if (took.at(-1)! < 500) return result;
      if (took.length === 3) throw new Error(`took ${took.map(Math.round).join(", ")} ms; the limit is 500`);
    }
  };
  importCsv(fixture("generic")); // warm up, so the timings measure the input

  it("refuses too many columns", () => {
    const text = `${Array(2000).fill("a").join(",")}\n1`;
    const r = timed(() => importCsv(text));
    expect(r.cards).toEqual([]);
    expect(r.warnings).toEqual([expect.stringMatching(/2,000 columns and the limit is 200/)]);
    expect(timed(() => parseCsv(text))).toEqual({ headers: [], rows: [] });
  });
  it("accepts 200 columns, ignoring empty ones to the right", () => {
    const { headers } = parseCsv(`name,${Array(199).fill("a").join(",")}${",".repeat(300)}\nMew`);
    expect(headers).toHaveLength(200);
    expect([headers[1], headers[2], headers[199]]).toEqual(["a", "a 2", "a 199"]);
  });
  it("keeps headings unique when one already ends in a number", () => {
    expect(parseCsv("a 2,a,a,a\n1").headers).toEqual(["a 2", "a", "a 3", "a 4"]);
  });
  it("adds up 10,000 rows of one card, whatever value each row gives", () => {
    const text = `Name,Market Price\n${Array.from({ length: 10_000 }, (_, i) => `Mew,${i + 1}`).join("\n")}`;
    const { cards } = timed(() => importCsv(text));
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ quantity: 10_000, market_cents: 100 });
  });
  it("ignores a column with an endless heading", () => {
    const parens = "(".repeat(100_000);
    const r = timed(() => importCsv(`Name,Set,${parens}\nMew,Fossil,1`));
    expect(r.cards).toHaveLength(1);
    expect(r.warnings).toEqual(["Column 3 was ignored: its heading is longer than 200 characters"]);
    expect(timed(() => normalizeHeader(parens))).toBe("");
    expect(timed(() => isCostHeader(parens))).toBe(false);
  });
  it("does not publish a cost column whose heading hides it past the limit", () => {
    expect(importCsv(`Name,Set,Price (${" ".repeat(200)}paid)\nMew,Fossil,300`).cards[0].market_cents).toBeNull();
  });
  it("refuses more than 50,000 rows", () => {
    const refused = [expect.stringContaining("more than 50,000 rows")];
    for (const n of [50_001, 400_000]) {
      const text = `Name\n${"Mew\n".repeat(n)}`;
      const r = timed(() => importCsv(text));
      expect(r.cards).toEqual([]);
      expect(r.warnings).toEqual(refused);
    }
    expect(parseCsv(`Name\n${"Mew\n".repeat(50_000)}`).rows).toHaveLength(50_000);
  });
  it("refuses short rows under many columns", () => {
    const text = `name,${Array(199).fill("a").join(",")}\n${"Mew\n".repeat(50_000)}`;
    expect(timed(() => importCsv(text)).warnings).toEqual([expect.stringContaining("too many rows and columns together")]);
  });
  it("is not slowed by one very long cell", () => {
    const digits = "1".repeat(200_000);
    timed(() => importCsv(`Name,Price\nMew,${"234 ".repeat(100_000)}`));
    timed(() => importCsv(`Name,Cert,Price,Quantity,Grade,Year\nMew,${digits}!,${digits}!,${digits}!,${digits}!,${digits}!`));
  });
});

describe("a shop's own spreadsheet", () => {
  const FILE = `SKU,Title,Qty on hand,Grade,Loc,List price,Cost,Rack colour,Empty
SKU-1,Gardevoir ex 245/198,2,NM,Binder 2,$25.00,$15.00,red,
SKU-2,Bulbasaur 166/165,3,LP,Binder 1,$101.00,$60.60,,
SKU-3,Snorlax 143/165,1,Near Mint,Case A,$1.00,$1.00,,
SKU-4,Sylveon V 184/203,1,Raw NM,Binder 1,$34.00,$20.40,,
SKU-5,1989 Upper Deck Ken Griffey Jr #1,1,SGC 9,Sports,"$2,360.00","$1,416.00",,
SKU-6,Charizard ex 199/165 151,1,PSA 10,Case A,$933.00,$559.80,,
`;
  const sent = withoutPrices(FILE), { cards, unused, marks } = importCsv(sent.text);
  it("a condition under Grade is the condition, and a grade stays one", () => {
    expect(cards.map((c) => c.condition || `${c.grader} ${c.grade}`)).toEqual(["NM", "LP", "NM", "NM", "SGC 9", "PSA 10"]);
    // The file's own column for it wins.
    expect(importCsv("Name,Grade,Condition\nMew,NM,LP").cards[0].condition).toBe("LP");
  });
  it("names every column that is used for nothing, money too", () => {
    expect([sent.own, sent.money, unused]).toEqual([["List price"], ["Cost"], ["Rack colour"]]);
    expect(marks).toEqual({ sku: ["SKU"], place: ["Loc"] });
    expect(importCsv("Name,Set\nMew,Fossil")).not.toHaveProperty("unused");
  });
  it("keeps the SKU and the place, and takes no price for a place", () => {
    expect(cards.map((c) => [c.sku, c.place])).toEqual([["SKU-1", "Binder 2"], ["SKU-2", "Binder 1"], ["SKU-3", "Case A"], ["SKU-4", "Binder 1"], ["SKU-5", "Sports"], ["SKU-6", "Case A"]]);
    expect(importCsv("Name,BIN\nMew,$40\nAbra,40.00\nOnix,A7").cards.map((c) => c.place)).toEqual([undefined, undefined, "A7"]);
  });
  it("151 beside one of its numbers is the set", () => {
    expect(cards[5]).toMatchObject({ name: "Charizard ex", set_name: "151", card_number: "199/165" });
  });
});
