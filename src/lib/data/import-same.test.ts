import { beforeEach, describe, expect, it } from "vitest";
import { importCsv } from "@/lib/importers";
import { REAL } from "@/lib/importers/nasty.testkit";
import type { CardSource } from "@/lib/types";
import { marketValues, matchImport, notInFile, rowsByKey, sameCards, saveImport, createCard, listMyCards } from "./index";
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
    expect(notInFile(r.owned, r.cards)).toEqual(["Charizard"]);
    expect(load(me.id, later)).toMatchObject({ created: 1, updated: 3 });
    expect(listMyCards(me.id)).toHaveLength(5);
    // Another part of the collection is not "everything is gone".
    const other = read(me.id, REAL.collectr2026);
    expect(notInFile(other.owned, other.cards)).toEqual([]);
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
