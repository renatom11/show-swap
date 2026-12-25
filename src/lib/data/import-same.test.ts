import { getDb } from "@/lib/db";
import { headlineQuote, getQuotes } from "@/lib/pricing";
import { beforeEach, describe, expect, it } from "vitest";
import { importCsv } from "@/lib/importers";
import { plainList } from "@/lib/importers/plain-list";
import { REAL } from "@/lib/importers/nasty.testkit";
import type { CardSource } from "@/lib/types";
import { fillSame, getCard, marketValues, matchImport, notInFile, rowsByKey, sameCards, saveImport, createCard, listMyCards, updateCard } from "./index";
import { freshDb, makeUser } from "./testkit";

beforeEach(freshDb);

const COLLECTR = `Portfolio Name,Category,Set,Product Name,Card Number,Rarity,Variance,Grade,Card Condition,Average Cost Paid,Quantity,Market Price (As of 2026-08-26),Watchlist
Main,Pokemon,Evolving Skies,Umbreon VMAX (Alternate Art Secret),215/203,Secret Rare,Holofoil,PSA 10.0 GEM MT,Near Mint,,1,1900.00,false
Main,Pokemon,Jungle,Clefable,1/64,Holo Rare,1st Edition Holofoil,Ungraded,Near Mint,,1,40.00,false
Main,Pokemon,Jungle,Clefable,1/64,Holo Rare,Unlimited Holofoil,Ungraded,Near Mint,,1,12.00,false
Main,Pokemon,Base Set,Charizard,4/102,Holo Rare,Holofoil,PSA 7.0 NM,Near Mint,,1,400.00,false
`;
const SHEET = `Name,Set,Card Number,Printing,Condition,Grade
Umbreon VMAX,SWSH07: Evolving Skies,215/203,Holofoil,,PSA 10
Clefable,Jungle,001/064,1st Edition,Near Mint,
Charizard,Base Set,4/102,,,PSA 8
Mewtwo,Base Set,10/102,,NM,
`;
const read = (userId: number, csv: string, source?: CardSource) => {
  const r = importCsv(csv, source);
  const owned = rowsByKey(userId, r.source);
  return { ...r, owned, cards: matchImport(owned, r.cards) };
};
const twins = (userId: number, csv: string) => { const r = read(userId, csv); const s = sameCards(userId, r.source, r.owned, r.cards); return { from: s.from, names: r.cards.filter((c) => s.keys.has(c.dedupe_key)).map((c) => `${c.name} ${c.variant}`.trim()) }; };
const load = (userId: number, csv: string, source?: CardSource) => { const r = importCsv(csv, source); return saveImport(userId, r.source, r.cards); };

describe("one collection from two apps", () => {
  it("knows the same card by what is printed on it, and tells another printing or grade apart", () => {
    const me = makeUser(), you = makeUser();
    load(me.id, COLLECTR);
    expect(twins(me.id, SHEET)).toEqual({ from: "collectr", names: ["Umbreon VMAX Holofoil", "Clefable 1st Edition"] });
    expect(twins(you.id, SHEET)).toEqual({ from: null, names: [] });
    expect(twins(me.id, COLLECTR).names).toEqual([]); // the same app again is the ordinary update
  });
  it("a card here stands for one row of the file", () => {
    const me = makeUser();
    createCard(me.id, { name: "Mewtwo", set_name: "Base Set", card_number: "10/102", condition: "NM" });
    expect(twins(me.id, "Name,Set,Card Number,Condition,Notes,For Trade\nMewtwo,Base Set,10/102,NM,one,yes\nMewtwo,Base Set,10/102,LP,two,no\n").names).toEqual(["Mewtwo"]);
  });
  it("goes by the cert when both have one", () => {
    const me = makeUser();
    createCard(me.id, { name: "Griffey", grader: "PSA", grade: "9", cert_number: "00123456" });
    expect(twins(me.id, "Name,Grade,Cert Number\nKen Griffey Jr. Rookie,PSA 9,123456\nGriffey,PSA 9,999999\n").names).toEqual(["Ken Griffey Jr. Rookie"]);
  });
  it("two sheets of one's own are two apps as well, whole titles included", () => {
    const me = makeUser();
    load(me.id, SHEET);
    expect(twins(me.id, "Title\n1999 Pokemon Base Set Charizard #4 PSA 8\n1999 Pokemon Base Set Charizard #4 PSA 9\n")).toEqual({ from: "generic", names: ["Pokemon Base Set Charizard"] });
  });
  it("is quick for a big collection", () => {
    const me = makeUser();
    const rows = (head: string, set: string) => `${head}\n${Array.from({ length: 5000 }, (_, i) => `Pikachu ${i % 50},${set}${i % 40},${i}`).join("\n")}`;
    load(me.id, rows("Name,Set,Card Number", "Set "), "rarecandy");
    const start = performance.now();
    expect(twins(me.id, rows("Name,Set,Card Number", "Set ")).names).toHaveLength(5000);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

describe("the same file after changes", () => {
  it("adds what is new, doubles nothing, and names what is gone", () => {
    const me = makeUser();
    load(me.id, COLLECTR);
    const lines = COLLECTR.trim().split("\n");
    const later = [...lines.slice(0, 4), lines[1].replace("Umbreon", "Sylveon").replace("215", "212")].join("\n");
    const r = read(me.id, later);
    expect(notInFile(r.owned, r.cards).rows.map((c) => c.name)).toEqual(["Charizard"]);
    expect(load(me.id, later)).toMatchObject({ created: 1, updated: 3 });
    expect(listMyCards(me.id)).toHaveLength(5);
    // Another part of the collection is not "everything is gone".
    const other = read(me.id, REAL.collectr2026);
    expect(notInFile(other.owned, other.cards).rows).toEqual([]);
  });
});

describe("a price of the vendor's own that was saved as a market value", () => {
  it("goes with the next import of that file", () => {
    const me = makeUser();
    const file = "Name,Set,Price\nMew,Fossil,300\n";
    const before = importCsv(file, "rarecandy").cards.map((c) => ({ ...c, unpriced: undefined, market_cents: 30_000 })); // as it was read until now
    const [id] = saveImport(me.id, "rarecandy", before).cardIds;
    expect(marketValues([id])[id]).toEqual({ cents: 30_000, source: "import" });
    expect(load(me.id, file, "rarecandy")).toMatchObject({ created: 0, updated: 1 });
    expect(marketValues([id])[id]).toBeNull();
    // A file that has no price column at all says nothing about the value.
    saveImport(me.id, "rarecandy", before);
    load(me.id, "Name,Set\nMew,Fossil\n", "rarecandy");
    expect(marketValues([id])[id]).toMatchObject({ cents: 30_000 });
  });
});

describe("whose figure it is", () => {
  const HEAD = COLLECTR.split("\n")[0], csv = (head = HEAD, price = "1900.00") => `${head}\n${COLLECTR.split("\n")[1].replace("1900.00", price)}\n`;
  const put = (text: string, source?: CardSource) => { const u = makeUser("V"), r = importCsv(text, source); const [id] = saveImport(u.id, r.source, r.cards, r.marketFrom).cardIds; return { u, id, value: () => marketValues([id])[id], quote: () => headlineQuote(getQuotes([id])[id]) }; };
  it("Collectr's own file is named, with its day", () => {
    const c = put(csv());
    expect(c.value()).toEqual({ cents: 190000, source: "import", from: "collectr 2026-08-26" });
    expect(c.quote()!.basis).toMatch(/not checked by ShowSwap/);
  });
  it("without a day, or with one that cannot be, it says no day", () => {
    for (const head of [HEAD.replace(" (As of 2026-08-26)", ""), HEAD.replace("2026-08-26", "2099-01-01"), HEAD.replace("2026-08-26", "2026-02-31")]) expect(put(csv(head)).value(), head).toMatchObject({ from: "collectr" });
  });
  it("a sheet of one's own never gets the name, whatever the vendor says it is", () => {
    for (const source of [undefined, "collectr"] as const) {
      const c = put("Product Name,Set,Market Price (As of 2026-08-26),Quantity\nCharizard,Base Set,400,1\n", source);
      expect(JSON.stringify([c.value(), c.quote()]), String(source)).not.toMatch(/collectr/i);
    }
  });
  it("a new file brings a new day, one without a value leaves the old one, and a figure of one's own ends it", () => {
    const c = put(csv()), again = (text: string) => { const r = importCsv(text); saveImport(c.u.id, r.source, r.cards, r.marketFrom); };
    again(csv(HEAD.replace("2026-08-26", "2026-09-01"), "2000"));
    expect(c.value()).toMatchObject({ cents: 200000, from: "collectr 2026-09-01" });
    again(csv(HEAD.replace("2026-08-26", "2026-10-01"), ""));
    expect(c.value()).toMatchObject({ cents: 200000, from: "collectr 2026-09-01" });
    updateCard(c.u.id, c.id, { market_cents: 5 });
    expect(getDb().prepare("SELECT market_from FROM cards WHERE id = ?").get(c.id)).toEqual({ market_from: "" });
  });
});
describe("lists read before the set came out of the name", () => {
  it("are known again", () => {
    const u = makeUser("V");
    saveImport(u.id, "generic", importCsv("Card Name,Quantity\numbreon vmax alt evolving skies,1\n", "generic").cards);
    const next = importCsv(plainList("umbreon vmax alt evolving skies\nmew nm\nlugia lp", true)!.text, "generic"), owned = rowsByKey(u.id, "generic"), cards = matchImport(owned, next.cards);
    const { keys } = sameCards(u.id, "generic", owned, cards);
    expect(cards.filter((c) => keys.has(c.dedupe_key) || owned.has(c.dedupe_key)).map((c) => c.name)).toEqual(["Umbreon VMAX Alt"]);
  });
});

describe("yes, the same cards", () => {
  const again = (userId: number, csv: string) => { const r = read(userId, csv), s = sameCards(userId, r.source, r.owned, r.cards); return fillSame(userId, r.cards, s.rows); };
  it("fills in what was missing, and changes nothing that is there", () => {
    const me = makeUser();
    const mew = createCard(me.id, { name: "Mew ex 151", card_number: "205/165" }), onix = createCard(me.id, { name: "My Onix", set_name: "Jungle", card_number: "56/102", condition: "LP" });
    const list = plainList("mew ex 151 205/165 nm\nonix base set 56/102", true)!.text;
    expect(again(me.id, list)).toBe(1);
    expect(getCard(mew.id)).toMatchObject({ name: "Mew ex 151", set_name: "151", condition: "NM" });
    expect(getCard(onix.id)).toMatchObject({ name: "My Onix", set_name: "Jungle", condition: "LP" });
    expect(again(me.id, list)).toBe(0);
    expect(listMyCards(me.id)).toHaveLength(2);
  });
  it("a file read before NM under Grade was a condition gets it now, with and without a SKU", () => {
    const me = makeUser(), you = makeUser(), sku = "SKU,Name,Set,Card Number,Grade\nA-1,Mew,Fossil,8/62,NM\n", none = "Name,Set,Card Number,Grade\nMew,Fossil,8/62,NM\n";
    load(me.id, sku.replace(",NM", ",")); load(me.id, sku);
    load(you.id, none.replace(",NM", ","));
    expect(again(you.id, none)).toBe(1);
    for (const u of [me, you]) expect(listMyCards(u.id).map((c) => [c.name, c.condition])).toEqual([["Mew", "NM"]]);
  });
  it("leaves the cards of other people alone", () => {
    const me = makeUser(), you = makeUser(), card = createCard(you.id, { name: "Mew" });
    const [c] = importCsv("Name,Set\nMew,Fossil").cards;
    expect(fillSame(me.id, [c], new Map([[c.dedupe_key, card.id]]))).toBe(0);
    expect(getCard(card.id)!.set_name).toBe("");
  });
});
