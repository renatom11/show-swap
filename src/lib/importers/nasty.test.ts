import { describe, expect, it } from "vitest";
import { importCsv, withoutPrices } from "./index";
import { decode, readFile } from "./file";
import { datePairs, splitTitle } from "./normalize";
import { NASTY, REAL_BYTES, xlsx, zip } from "./nasty.testkit";
import type { Answers, ImportedCard } from "./types";

/** From the bytes of a file to its cards, as the import page does it: read, take the prices out, and only then hand it over. */
async function through(name: string, answers?: Answers) {
  const got = await readFile(new Blob([(NASTY[name]?.() ?? REAL_BYTES[name]) as BlobPart]));
  if (got.error !== undefined) return { error: got.error, sent: "", own: [], notes: [], cards: [] as ImportedCard[], warnings: [], flagged: 0, question: undefined, app: undefined };
  const { text, own } = withoutPrices(got.text);
  return { ...importCsv(text, undefined, answers), error: "", sent: text, own, notes: got.notes };
}
const brief = (cards: ImportedCard[]) => cards.map((c) => [c.name, c.set_name, c.card_number, `${c.grader} ${c.grade}`.trim(), c.quantity].join("|"));

describe("whoever saved the file", () => {
  const cards = ["Charizard|Base Set|4/102|PSA 9|1", "Pokémon Pikachu|Jungle|60/64||2", "リザードン|Base Set|6/102|PSA 10|1"];
  it.each(["plain.csv", "bom.csv", "utf16-excel.txt", "utf16-big.csv"])("%s", async (f) => expect(brief((await through(f)).cards)).toEqual(cards));
  it.each(["old-excel.csv", "old-mac-excel.csv"])("%s, from before UTF-8", async (f) => expect(brief((await through(f)).cards)).toEqual(cards.slice(0, 2)));
  it("Japanese Excel", () => expect(decode(Uint8Array.from([0x83, 0x8a, 0x83, 0x55, 0x2c, 0x31]))).toBe("リザ,1"));
  it("semicolons, and a comma for the cents", async () => {
    expect((await through("semicolons.csv")).cards.map((c) => [c.name, c.set_name, c.market_cents])).toEqual([["Charizard", "Base Set", 123450], ["Mew", "Fossil, first print", 1250]]);
  });
  it("sep= in the first line", async () => {
    const r = await through("sep-line.csv");
    expect(r.app).toBe("Dragon Shield");
    expect(r.cards.map((c) => [c.name, c.card_number, c.variant, c.condition, c.quantity])).toEqual([["Hitmonchan", "7", "Holofoil", "NM", 3], ["Clefable", "040/096", "Japanese", "NM", 1]]);
  });
  it("line breaks inside a cell", async () => {
    const { cards } = await through("line-breaks.csv");
    expect(cards.map((c) => c.name)).toEqual(["Charizard (holo)", "Mew"]);
    expect(cards[0].notes).toContain('corners, "sharp"');
  });
});

describe("what Excel did to the numbers", () => {
  it("a card number that became a date is never shown as one, and one tap puts it back", async () => {
    const numbers = (r: { cards: ImportedCard[] }) => r.cards.map((c) => c.card_number);
    const asIs = await through("dates.csv");
    expect(numbers(asIs)).toEqual(["", "", "", "", "58/102", "14/102", "27/64", ""]);
    expect(asIs.warnings).toEqual([expect.stringMatching(/Excel turned 5 card numbers into dates \(Jan-02\)/)]);
    expect(asIs.question).toMatchObject({ id: "dates", text: "Alakazam: is “Jan-02” the card number 1/102?", detail: expect.stringContaining("put back 4") });
    const fixed = await through("dates.csv", { dates: "fix" });
    expect(numbers(fixed)).toEqual(["1/102", "4/102", "1/64", "2/64", "58/102", "14/102", "27/64", ""]);
    expect(fixed.warnings).toEqual([expect.stringMatching(/one card number into a date \(9-Aug\)/)]);
    // Nobody is asked a second thing.
    expect((await through("dates.csv", { dates: "" })).question?.id).toBe("dates");
    expect((await through("dates.csv", { same: "" })).question).toBeUndefined();
  });
  it("reads dates in every dress, and leaves real numbers alone", () => {
    expect(datePairs("25-Apr")).toEqual([[4, 25]]);
    expect(datePairs("4-Feb")).toEqual([[2, 4], [4, 2]]);
    expect(datePairs("1964-01-01")).toEqual([[1, 64]]);
    expect(datePairs("4/25/2026")).toEqual([[4, 25]]);
    for (const real of ["MAR-12", "4/102", "TG12/TG30", "OP01-024", "LOB-001", "12", "US-175", "2021", "Foo-12"]) expect(datePairs(real), real).toBeNull();
  });
  it("a rounded cert is never kept, and 41 of them are one sentence", async () => {
    const r = await through("certs-rounded.csv");
    expect(r.cards).toHaveLength(41);
    expect(r.cards.every((c) => c.cert_number === "")).toBe(true);
    expect(r.warnings).toEqual([expect.stringMatching(/^41 rows came without a cert number/)]);
    expect(r.flagged).toBe(41);
    expect(importCsv("Name,Grade,Cert\nMew,PSA 9,1.2345678E+07").cards[0].cert_number).toBe("12345678"); // nothing is lost here
  });
  it("keeps the cert of a slab whose leading zeros are gone", async () => {
    expect((await through("zeros-lost.csv")).cards.map((c) => c.cert_number)).toEqual(["9876543", "12345678"]);
  });
});

describe("files made by hand", () => {
  it.each([
    ["title-and-totals.csv", ["Charizard|Base Set|4/102|PSA 9|1", "Mew|Fossil|8/62||3"]],
    ["sheets-pasted.csv", ["Charizard|Base Set|4/102||1", "Mew|Fossil|8/62||2", "Ken Griffey Jr.||1|PSA 9|1"]],
    ["empty-columns.csv", ["Charizard|Base Set|||1", "Mew|Fossil|||2"]],
    ["one-column.csv", ["Pokemon Base Set Charizard||4|PSA 9|1", "Upper Deck Ken Griffey Jr.||1|PSA 10|1", "Panini Prizm Cade Cunningham Silver||282|BGS 9.5|1", "Umbreon VMAX Evolving Skies||215/203||1"]],
    ["one-column-heading.csv", ["Pokemon Base Set Charizard||4|PSA 9|1", "Upper Deck Ken Griffey Jr.||1|PSA 10|1"]],
  ])("%s", async (f, cards) => {
    const r = await through(f);
    expect(brief(r.cards)).toEqual(cards);
    expect([r.warnings, r.question]).toEqual([[], undefined]);
  });
  it.each(["no-headings.csv", "strange-headings.csv", "japanese.csv"])("%s: asks which column is the name, and goes on without an answer", async (f) => {
    const r = await through(f);
    expect(r.cards.length).toBeGreaterThan(1);
    expect(r.cards[0].card_number).toMatch(/\//);
    expect(r.question).toMatchObject({ id: "name", options: [{ value: "", label: r.cards[0].name }, { value: "1", label: r.cards[0].set_name }] });
    expect((await through(f, { name: "1" })).cards[0]).toMatchObject({ name: r.cards[0].set_name, set_name: r.cards[0].name });
  });
  it("loses no card of a file without headings", async () => expect((await through("no-headings.csv")).cards).toHaveLength(3));
  it("reads grades however they are written, and keeps a flaw", async () => {
    const r = await through("grades.csv");
    expect(r.cards.map((c) => `${c.grader} ${c.grade} ${c.variant}`.trim())).toEqual(["PSA 10", "10", "BGS 9.5 (Q)", "PSA 8 (OC)", "PSA 9", "CGC 10", "PSA 10", ""]);
  });
  it("asks who graded them when no company is named", async () => {
    expect((await through("bare-grades.csv")).question).toMatchObject({ id: "grader", text: expect.stringContaining("“10”") });
    expect((await through("bare-grades.csv", { grader: "PSA" })).cards.map((c) => c.grader)).toEqual(["PSA", "PSA", ""]);
    expect((await through("bare-grades.csv", { grader: "Dave" })).cards.map((c) => c.grader)).toEqual(["", "", ""]);
  });
  it("words for foil, edition and language", async () => {
    expect((await through("words.csv")).cards.map((c) => c.variant)).toEqual(["Foil", "holo 1st Edition", "Japanese", ""]);
  });
  it("reads the title apart", () => {
    expect(splitTitle("2018-19 Panini Prizm Luka Doncic #280 PSA GEM MT 10")).toEqual({ name: "Panini Prizm Luka Doncic", number: "280" });
    expect(splitTitle("Porygon2")).toEqual({ name: "Porygon2", number: "" });
    expect(splitTitle("1999")).toEqual({ name: "1999", number: "" });
  });
  it("5,000 rows", async () => {
    const start = performance.now();
    expect((await through("big.csv")).cards).toHaveLength(5000);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

describe("prices of the vendor's own", () => {
  it.each([["own-prices.csv", ["Price", "Sticker", "Est.", "My value"]], ["home-made-value.csv", ["Value"]]])("%s: named, and neither sent nor read", async (f, own) => {
    const r = await through(f);
    expect(r.own).toEqual(own);
    expect(r.sent).not.toMatch(/77\d|11\d/);
    expect(r.cards.map((c) => [c.market_cents, c.unpriced])).toEqual([[null, true], [null, true]]);
  });
  it("leaves no cost in what is sent, not even in a note", async () => {
    for (const f of Object.keys(REAL_BYTES)) expect((await through(f)).sent, f).not.toMatch(/55\.55|5555|777/);
    const r = withoutPrices(new TextDecoder().decode(NASTY["notes-of-cost.csv"]()));
    expect(r).toMatchObject({ notes: 1, own: [] });
    expect(r.text).not.toContain("400");
    expect(r.text).toContain("clean back");
    expect(importCsv("Name,Notes\nMew,Paid $40 at the show").cards[0].notes).toBe(""); // and the server takes no such note either
  });
  it("changes nothing else about the file", async () => {
    for (const f of Object.keys(REAL_BYTES)) {
      const text = new TextDecoder().decode(REAL_BYTES[f]);
      expect(importCsv(withoutPrices(text).text), f).toEqual(importCsv(text));
    }
    // A cost under the headings of a second sheet is found too, and row numbers stay right.
    const two = withoutPrices("Name,Set\nMew,Fossil\n\nName,Paid,Quantity\n,3,1\nAbra,444,2\n");
    expect(two.text).not.toContain("444");
    expect(importCsv(two.text).warnings).toEqual(["Row 5 skipped: no card name"]);
  });
});

describe("the wrong file", () => {
  it.each([["photo.jpg", /photo/], ["photo.heic", /photo/], ["list.pdf", /PDF/], ["old.xls", /old Excel file.*Save As.*Google Sheets.*iPhone/]])("%s", async (f, says) => expect((await through(f)).error).toMatch(says));
  it("a zip that is no workbook, and a broken one", async () => {
    expect(await readFile(new Blob([zip({ "Index/Document.iwa": "x" }) as BlobPart]))).toEqual({ error: expect.stringContaining("Numbers") });
    expect(await readFile(new Blob(["PK\u0003\u0004 nothing"]))).toEqual({ error: expect.stringContaining("Save it as CSV") });
    expect(await readFile(new Blob([new Uint8Array(2_000_001)]))).toEqual({ error: expect.stringContaining("over 2 MB") });
  });
  it("an empty one", async () => expect(await through("empty.csv")).toMatchObject({ cards: [], warnings: ["The file has no card rows."] }));
});

describe("an Excel workbook", () => {
  it("is read as it is: whole certs, dates noticed, and only the sheet with cards", async () => {
    const r = await through("excel.xlsx");
    expect(brief(r.cards)).toEqual(["Charizard|Base Set|4/102|PSA 9|1", "Clefable|Jungle|||1", "Snorlax|Jungle|11/64||1", "Pikachu & friends|Jungle|60||1"]);
    expect(r.cards[0].cert_number).toBe("123456789");
    expect(r.sent).not.toContain("555");
    expect(r.notes).toEqual([expect.stringMatching(/sheet “Slabs”. “Sold” is not in this import/)]);
    expect(r.question?.text).toBe("Clefable: is “Jan-64” the card number 1/64?");
    expect((await through("excel.xlsx", { dates: "fix" })).cards[1].card_number).toBe("1/64");
  });
  it("quotes what needs it", async () => {
    const got = await readFile(new Blob([xlsx({ A: [["Name", "Notes"], ['Mew, "the one"', "two\nlines"], ["", ""], ["Abra", ""]] }) as BlobPart]));
    expect(importCsv(got.error === undefined ? got.text : "").cards.map((c) => [c.name, c.notes])).toEqual([['Mew, "the one"', "two\nlines"], ["Abra", ""]]);
  });
});

describe("real layouts", () => {
  const one = async (f: string) => { const r = await through(`${f}.csv`); return { ...r, last: r.cards.at(-1)! }; };
  it.each([
    ["collectr2025", undefined, { name: "Adaman", grader: "CGC", grade: "8.5", market_cents: 1220 }],
    ["collectr2026", undefined, { name: "Snorlax", variant: "1st Edition Holofoil", quantity: 2, market_cents: 105548 }],
    ["tcgplayerApp", "TCGplayer", { name: "Clefable", card_number: "001/064", variant: "1st Edition", condition: "LP", market_cents: null }],
    ["pricecharting", "PriceCharting", { name: "Charizard", variant: "1st Edition", card_number: "4", set_name: "Base Set", category: "Pokemon", grader: "PSA", grade: "10", condition: "", market_cents: null }],
    ["sorted", "Sorted", { name: "Clefable", set_name: "Jungle", condition: "NM", quantity: 2, market_cents: null }],
    ["tcgcollector", "TCG Collector", { name: "Metapod", set_name: "Journey Together", variant: "Reverse Holo", category: "" }],
    ["moxfield", "Moxfield", { name: "Sol Ring", set_name: "cmr", card_number: "472", variant: "foil", category: "Magic", quantity: 1 }],
    ["manabox", "ManaBox", { name: "Sol Ring", set_name: "Commander Legends", variant: "", condition: "NM", category: "Magic" }],
  ])("%s", async (f, app, card) => {
    const r = await one(f);
    expect(r.app).toBe(app);
    expect(r.last).toMatchObject(card);
  });
  it("Collectr's own value, not the figure typed over it, and its long decimals", async () => {
    expect((await one("collectr2026")).cards[0].market_cents).toBe(20559);
    expect(importCsv("Product Name,Set,Variance,Portfolio Name,Market Price (As of 2025-05-08)\nA,S,Normal,Main,1.2406\nB,S,Normal,Main,7.16").cards.map((c) => c.market_cents)).toEqual([124, 716]);
  });
});

describe("a file made to keep the server busy, which works for one person at a time", () => {
  // Each cell alone is as big as a file may be. Before there was a limit, "total 111…" took an hour.
  const N = 1_900_000, fill = (s: string) => s.repeat(Math.ceil(N / s.length)).slice(0, N);
  const cells: [string, string][] = [["total", `total ${fill("1")}z`], ["[", fill("[")], ["blanks", `a${fill(" ")}a`], ["#", fill("#a ")], ["PSA", fill("PSA GEM MINT ")], ["paid", fill("paid ")], ["-", `${fill("-")}x`], ["1", fill("1")], ["1/", fill("1/")]];
  it.each(cells)("one long cell: %s", (_, cell) => {
    const start = performance.now();
    for (const csv of [`Name,Set,Card Number,Grade,Notes\n${cell},A,1,9,\n`, `Name,Set,Card Number,Grade,Notes\nMew,A,1,9,${cell}\n`, `Name,Set,Card Number,Grade,Notes\nMew,${cell},,,\n`, `Title\n${cell}\n`, `id,product-name,console-name,price-in-pennies,include-string\n1,${cell},x,3,\n`]) importCsv(csv);
    expect(performance.now() - start).toBeLessThan(4_000);
  }, 60_000);
  it("many cells as long as a name may be", () => {
    const start = performance.now(), name = `total ${"1".repeat(190)}z`;
    importCsv(`Name\n${`${name}\n`.repeat(9_000)}`);
    importCsv(`id,product-name,console-name,price-in-pennies,include-string\n${`1,${"[".repeat(199)},x,3,\n`.repeat(9_000)}`);
    expect(performance.now() - start).toBeLessThan(8_000);
  }, 60_000);
  it("a workbook whose tags are never closed", async () => {
    const book = {
      "xl/workbook.xml": '<workbook><sheets><sheet name="A" sheetId="1" r:id="r1"/></sheets></workbook>', "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/worksheets/sheet1.xml": '<row r="1"><c r="A1" t="inlineStr"><is><t>a'.repeat(25_000), "xl/sharedStrings.xml": "<si>".repeat(140_000),
    };
    const start = performance.now();
    await readFile(new Blob([zip(book) as BlobPart]));
    expect(performance.now() - start).toBeLessThan(3_000);
  }, 120_000);
});
describe("what is in a name", () => {
  it("is never a sign that turns the text around it, or a book", () => {
    const [a, b] = importCsv(`Name,Set,Notes\n\u202eCharizard\u202c\u0007 \u200bVMAX,Base\u2066 Set,"one\ntwo"\n${"x".repeat(5_000)},B,${"y".repeat(5_000)}\n`).cards;
    expect([a.name, a.set_name, a.notes]).toEqual(["Charizard VMAX", "Base Set", "one\ntwo"]);
    expect([b.name.length, b.notes.length]).toEqual([200, 2000]);
  });
});
