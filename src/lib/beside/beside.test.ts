import { describe, expect, it } from "vitest";
import type { PrintedCard } from "@/lib/best/printing";
import { checksFor, ownPart } from "./checks";
import { goodFor, matchOf, type Tier } from "./match";

const card = (over: Partial<PrintedCard> = {}): PrintedCard => ({ name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo Unlimited", condition: "", grader: "", grade: "", ...over });
const slab = (over: Partial<PrintedCard> = {}) => card({ grader: "PSA", grade: "8", ...over });
const tier = (a: PrintedCard, b: PrintedCard, whole = false) => matchOf(a, b, whole)?.tier ?? null;

describe("which slab is good to compare with", () => {
  it("the same printing, then the same set and finish, then the same set", () => {
    expect(tier(card(), slab({ set_name: "1999 Pokemon Base", variant: "Unlimited Holo" }))).toBe(1);
    expect(tier(card(), slab({ name: "Chansey", card_number: "3/102" }))).toBe(2);
    expect(tier(card(), slab({ name: "Onix", card_number: "56/102", variant: "Unlimited" }))).toBe(3);
    expect(tier(card(), slab({ name: "Scyther", set_name: "Jungle", card_number: "10/64" }))).toBeNull();
  });
  it("never one from another print run of the set, and one that does not say is the lesser match with a word about it", () => {
    for (const variant of ["Holo 1st Edition", "Holo Shadowless", "1st Edition Holo Shadowless"]) {
      expect(tier(card(), slab({ variant }))).toBeNull();
      expect(tier(card(), slab({ name: "Chansey", card_number: "3/102", variant }))).toBeNull();
    }
    const m = matchOf(card({ variant: "Holo" }), slab({ name: "Chansey", card_number: "3/102" }))!;
    expect(m).toEqual({ tier: 3, unsure: "run" });
    expect(goodFor(m)).toMatch(/1st Edition stamp first/);
  });
  it("never a reprint, a later release or an outsized one, however it is written", () => {
    for (const over of [
      { set_name: "Base Set 2", card_number: "4/130", year: 2000 }, { set_name: "Base Set", card_number: "4/130" }, { set_name: "Celebrations: Classic Collection", year: 2021 }, { set_name: "Base Set", year: 2021 },
      { set_name: "Base Set", variant: "Holo Unlimited Celebrations", year: null }, { set_name: "Base Set", variant: "Jumbo Holo Unlimited" }, { set_name: "Base Set", variant: "World Championships Holo Unlimited" },
    ]) expect(tier(card(), slab(over)), JSON.stringify(over)).toBeNull();
    const mantle = { name: "Mickey Mantle", category: "Baseball", set_name: "Topps", card_number: "311", variant: "" };
    expect(tier(card({ ...mantle, year: 1952 }), slab({ ...mantle, year: 1952 }))).toBe(1);
    for (const over of [{ year: 1991 }, { year: 1952, variant: "Reprint" }, { year: 1952, set_name: "Topps Heritage" }, { year: 1952, set_name: "Topps Archives" }]) expect(tier(card({ ...mantle, year: 1952 }), slab({ ...mantle, ...over })), JSON.stringify(over)).toBeNull();
  });
  it("never one in another language, in any game", () => {
    expect(tier(card(), slab({ set_name: "Base Set Japanese" }))).toBeNull();
    expect(tier(card(), slab({ name: "Chansey", card_number: "3/102", variant: "German Holo Unlimited" }))).toBeNull();
    const magic = { name: "Black Lotus", category: "Magic", set_name: "Unlimited Edition", card_number: "233", year: 1993, variant: "" };
    expect(tier(card(magic), slab({ ...magic, name: "Mox Jet", card_number: "263", variant: "Italian" }))).toBeNull();
  });
  it("says so when a year is missing and it could be a later reprint", () => {
    const blue = { name: "Blue-Eyes White Dragon", category: "Yu-Gi-Oh", set_name: "Legend of Blue Eyes", card_number: "LOB-001", variant: "Ultra Rare" };
    expect(matchOf(card({ ...blue, year: null }), slab({ ...blue, year: 2002 }))).toEqual({ tier: 1, unsure: "year" });
  });
  it("is never fooled by how vendors write one card twice", () => {
    const of = (name: string, set_name: string, card_number: string, year: number | null, variant = "", category = "Pokemon") => ({ name, set_name, card_number, year, variant, category });
    const zard = of("Charizard", "Base Set", "4/102", 1999, "Holo"), luka = of("Luka Doncic", "Prizm", "280", 2018, "", "Basketball"), mantle = of("Mickey Mantle", "Topps", "311", 1952, "", "Baseball");
    const blue = of("Blue-Eyes White Dragon", "Yu-Gi-Oh", "LOB-001", 2002, "Ultra Rare", "Yu-Gi-Oh"), luffy = of("Monkey.D.Luffy", "Paramount War", "OP02-012", 2023, "", "One Piece");
    const both = (a: object, b: object) => [matchOf(card(a), slab(b)), matchOf(card(b), slab(a))];
    // Two printings, languages, products or cards: nothing to hold next to each other.
    for (const [a, b] of [
      [zard, { ...zard, category: "Pokemon Japan" }], [zard, { ...zard, variant: "Holo JAP" }], [zard, { ...zard, variant: "Holo FR" }], [zard, { ...zard, variant: "Holo fan made" }], [zard, { ...zard, variant: "Metal" }],
      [{ ...zard, name: "Charizard Shadowless" }, { ...zard, variant: "Holo Unlimited" }], [{ ...zard, card_number: "4/102 1st Edition" }, { ...zard, variant: "Holo Unlimited" }], [{ ...zard, variant: "1st Holo" }, { ...zard, variant: "Holo Shadowless" }],
      [luka, { ...luka, set_name: "2018 Panini Prizm Silver" }], [of("Barry Bonds Tiffany", "Topps Traded", "11T", 1986, "", "Baseball"), of("Barry Bonds", "Topps Traded", "11T", 1986, "", "Baseball")],
      [mantle, { ...mantle, variant: "RP" }], [mantle, { ...mantle, name: "Mickey Mantle (Commemorative)" }], [of("LeBron James", "Topps", "221", 2003, "Chrome", "Basketball"), of("LeBron James", "Topps", "221", 2003, "", "Basketball")],
      [of("Michael Jordan", "Fleer", "8", 1986, "Sticker", "Basketball"), of("Michael Jordan", "Fleer", "8", 1986, "", "Basketball")],
      [blue, { ...blue, card_number: "SDK-001" }], [blue, { ...blue, card_number: "LOB-EN001" }], [blue, { ...blue, card_number: "LOB-G001" }], [luffy, { ...luffy, card_number: "ST01-012" }],
      [of("Lightning Bolt", "Magic 2010", "146", 2009, "The List", "Magic"), of("Lightning Bolt", "Magic 2010", "146", 2009, "", "Magic")], [of("Pikachu", "Promo", "4", 1999), of("Pikachu", "Promo", "4", 2000)],
    ] as const) expect(both(a, b), JSON.stringify([a, b])).toEqual([null, null]);
    // One says its print run, or neither does where there were several; a reprint of 2021 has the old number and may not say its year.
    for (const [a, b, unsure] of [
      [{ ...zard, name: "Charizard Shadowless" }, zard, "run"], [{ ...zard, card_number: "4/102 1st Edition" }, zard, "run"], [{ ...zard, variant: "1st Holo" }, zard, "run"], [zard, zard, "run"], [zard, { ...zard, year: null }, "year"],
    ] as const) for (const m of both(a, b)) expect(m, JSON.stringify([a, b])).toMatchObject({ unsure });
    // The same card with another finish is not "another card", and never the same.
    for (const m of [...both(luka, { ...luka, variant: "Silver" }), ...both({ ...luka, variant: "Gold /10" }, { ...luka, variant: "Gold /99" }), ...both(luffy, { ...luffy, variant: "Alternate Art" })]) {
      expect(m).toEqual({ tier: 3, unsure: "", version: true });
      expect(goodFor(m!)).toMatch(/another version/);
    }
    expect(both(luka, { ...luka, variant: "Base Rookie" }).map((m) => m?.tier)).toEqual([1, 1]);
    // "1st Bowman" is a kind of card, not a print run.
    const bowman = of("Bobby Witt Jr.", "Bowman Chrome", "BCP-25", 2020, "1st Bowman", "Baseball");
    expect(both(bowman, bowman)).toMatchObject([{ tier: 1, unsure: "" }, { tier: 1 }]);
  });
  it("only the set is known: never more than another card of the set", () => expect(tier(card({ name: "Lass" }), slab(), true)).toBe(3));
  it("a box, or a card without a set, has nothing to compare with", () => {
    expect(tier(card({ name: "Booster Box" }), slab())).toBeNull();
    expect(tier(card({ set_name: "", card_number: "", year: null }), slab())).toBeNull();
  });
});

describe("what to look at", () => {
  const kinds = [
    card(), card({ set_name: "Aquapolis", card_number: "3/147", year: 2003, variant: "" }), card({ set_name: "Evolving Skies", card_number: "215/203", year: 2021, variant: "Alternate Art" }), card({ category: "Magic", set_name: "Alpha" }),
    card({ category: "Yu-Gi-Oh" }), card({ category: "One Piece" }), card({ category: "Basketball", set_name: "Fleer", year: 1986, variant: "" }), card({ category: "", set_name: "", variant: "" }),
  ];
  it("is three to five questions for every kind of card, and none that the slab cannot answer", () => {
    for (const c of kinds) for (const t of [1, 2, 3] as Tier[]) {
      const list = checksFor(c, t), looks = list.map((x) => x.look);
      expect(list.length).toBeGreaterThanOrEqual(3);
      expect(list.length).toBeLessThanOrEqual(5);
      expect(new Set(looks).size).toBe(looks.length);
      for (const { ask } of list) expect(ask).toMatch(/\?$/);
      if (t > 1) expect(looks).not.toContain("The picture");
      if (t > 2) expect(looks).not.toContain("The shine");
      expect(JSON.stringify(list)).not.toMatch(/fake|counterfeit|genuine|real\b|authentic|\brip\b|tear|bend|weigh|thick|feel|\$/i);
    }
  });
  it("asks for the print run only where there was more than one", () => {
    const asks = (set_name: string, year: number) => checksFor(card({ set_name, year }), 3).map((c) => c.ask).join();
    expect(asks("Base Set", 1999)).toMatch(/shadow/);
    expect(asks("Fossil", 1999)).toMatch(/stamp/);
    expect(asks("Fossil", 1999)).not.toMatch(/shadow/);
    for (const s of ["Base Set 2", "Aquapolis", "Legendary Collection"]) expect(asks(s, 2002)).not.toMatch(/stamp/);
  });
  it("knows a signature when it is written", () => expect([ownPart({ name: "Luka", variant: "Patch Auto" }), ownPart({ name: "Luka", variant: "Silver" })]).toEqual([true, false]));
});
