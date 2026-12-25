import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { refreshPrices, setPricingFetch } from "@/lib/pricing";
import { fakeNetwork, json } from "@/lib/pricing/testkit";
import type { User } from "@/lib/types";
import { addToSell, createCard, createShow, listTrades, marketValues, ownValues, sellPlan, whyNothingChecked, withoutValue, type CardInput } from ".";
import { freshDb, makeUser } from "./testkit";

let jin: User, vendor: User;
const latias = { name: "Latias ex", category: "Pokemon", set_name: "Surging Sparks", card_number: "239/191", condition: "NM" };
const card = (u: User, over: Partial<CardInput> = {}) => createCard(u.id, { ...latias, ...over }).id;
/** A figure as a source left it. The key says what was asked, so it is taken from a real refresh. */
async function quoted(id: number, cents: number, at = new Date()) {
  await refreshPrices([id]);
  const db = getDb();
  db.prepare("INSERT OR REPLACE INTO card_prices (card_id, source, cents, basis, fetched_at) VALUES (?, 'tcgplayer', ?, 'Market price', ?)").run(id, cents, at.toISOString());
}
const mine = (id: number) => ownValues([id])[id];
beforeEach(() => {
  freshDb();
  setPricingFetch(async () => new Response(JSON.stringify({ success: true, results: [] }), { status: 200, headers: { "content-type": "application/json" } }));
  jin = makeUser("Jin"); vendor = makeUser("Paldea");
  return () => setPricingFetch(null);
});

describe("a value for a card of one's own", () => {
  it("is the one the site has for the same card and condition, with its source", async () => {
    const theirs = card(vendor, { variant: "Special Illustration Rare", year: 2024 }), id = card(jin);
    await quoted(theirs, 15042);
    expect(marketValues([theirs])[theirs]).toEqual({ cents: 15042, source: "tcgplayer" });
    expect(mine(id)).toEqual({ cents: 15042, source: "tcgplayer" });
    const show = createShow(vendor.id, { name: "Hall", starts_on: new Date().toISOString().slice(0, 10) }).id;
    addToSell(jin.id, show, [id]);
    expect(sellPlan(jin.id, show)!.cards[`c${id}`].value).toEqual({ cents: 15042, source: "tcgplayer" });
    expect(listTrades(jin.id)).toEqual([]);
  });
  it("is never for another condition, grade, printing, number or language", async () => {
    await quoted(card(vendor), 15042);
    for (const over of [{ condition: "LP" }, { condition: "" }, { grader: "PSA", grade: "10", condition: "" }, { variant: "Reverse Holo" }, { variant: "1st Edition" }, { variant: "Prerelease stamp" }, { card_number: "76/191" }, { card_number: "" }, { set_name: "" }, { variant: "Japanese" }, { name: "Milotic ex" }]) {
      expect(mine(card(jin, over)), JSON.stringify(over)).toBeNull();
    }
  });
  it("is never the number out of somebody's file, nor an old one", async () => {
    const theirs = card(vendor);
    getDb().prepare("UPDATE cards SET source = 'rarecandy', market_cents = 18000 WHERE id = ?").run(theirs);
    const id = card(jin);
    expect(marketValues([theirs])[theirs]).toEqual({ cents: 18000, source: "import" });
    expect(mine(id)).toBeNull();
    await quoted(theirs, 15042, new Date(Date.now() - 15 * 86_400_000));
    expect(mine(id)).toBeNull();
  });
  it("says why there was nothing to check", async () => {
    const id = card(jin);
    expect(whyNothingChecked([id])).toBe("No price source could be asked about these cards.");
    await refreshPrices([id]);
    expect(whyNothingChecked([id])).toMatch(/once an hour at most\.$/);
  });
  it("names the cards without one, and what each still lacks", async () => {
    const has = card(jin), whole = card(jin, { name: "Gengar VMAX" }), noSet = card(jin, { name: "Umbreon ex", set_name: "" }), bare = card(jin, { name: "Mew", set_name: "", card_number: "", condition: "" });
    const box = card(jin, { name: "Evolving Skies Booster Box", set_name: "Evolving Skies", card_number: "", condition: "" }), slab = card(jin, { name: "Zapdos", card_number: "", condition: "", grader: "PSA", grade: "9" });
    await quoted(has, 15042);
    expect(withoutValue(jin.id, [has, whole, noSet, bare, box, slab, card(vendor, { set_name: "" })]).map((c) => [c.name, c.gap?.fill ?? null, c.gap?.words ?? null])).toEqual([
      ["Mew", "set", "Add the set, the number and the condition"], ["Umbreon ex", "set", "Add the set"], ["Zapdos", "number", "Add the number"],
      ["Evolving Skies Booster Box", null, null], ["Gengar VMAX", null, null],
    ]);
    expect(withoutValue(jin.id, [has])).toEqual([]);
    // No site is asked about an ungraded card of no kind.
    expect(withoutValue(jin.id, [card(jin, { name: "Mewtwo ex", category: "" })])[0].gap).toEqual({ fill: "category", words: "Add the category" });
  });
  it("says that a source did not answer, and no price only when all were asked", async () => {
    let down = true;
    fakeNetwork({ override: () => (down ? json({}, 503) : undefined) });
    const id = card(jin, { name: "Snorlax", set_name: "Jungle", card_number: "99/64", year: 1999 }), said = () => withoutValue(jin.id, [id])[0].looked;
    expect(said()).toBe("waiting");
    await refreshPrices([id]);
    expect(said()).toBe("waiting");
    down = false;
    expect(await refreshPrices([id], { force: true })).toMatchObject({ failed: 0 });
    expect(said()).toBe("none");
    // Another card than the one that was asked about.
    getDb().prepare("UPDATE cards SET card_number = '98/64' WHERE id = ?").run(id);
    expect(said()).toBe("waiting");
  });
});
