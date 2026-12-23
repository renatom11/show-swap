import { beforeEach, describe, expect, it } from "vitest";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, bulkUpdateCase, createCard, createShow, getCase, getCaseEntries, listVendors, marketValues, registerForShow,
  searchShow, searchShowIds, searchShowPage, sortByValue, type MarketValues,
} from "@/lib/data";
import { freshDb, makeUser } from "./testkit";

const v = (cents: number): MarketValues[number] => ({ cents, source: "tcgplayer" });

describe("sortByValue", () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }];
  const values: MarketValues = { 1: v(500), 2: null, 3: v(9_000), 4: v(500) };
  const ids = (dir: "high" | "low") => sortByValue(items, (i) => i.id, values, dir).map((i) => i.id);

  it("orders by value, keeps ties in their original order and puts cards with no value last", () => {
    expect(ids("high")).toEqual([3, 1, 4, 2, 5]);
    expect(ids("low")).toEqual([1, 4, 3, 2, 5]);
  });
  it("does not change the list it was given", () => {
    ids("high");
    expect(items.map((i) => i.id)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe("show pages with market values", () => {
  let vendor: User, show: Show;
  let cards: Record<string, number>;
  let fake: (ids: readonly number[]) => MarketValues;
  let reads: number;

  beforeEach(() => {
    freshDb();
    const organizer = makeUser("Organizer");
    vendor = makeUser("Vintage Vault");
    show = createShow(organizer.id, { name: "Motor City Card Show", starts_on: "2030-01-10", ends_on: "2030-01-11" });
    registerForShow(vendor.id, show.id, "A1", "");
    cards = Object.fromEntries(
      ["Alakazam", "Blastoise", "Charizard", "Dragonite", "Eevee"].map((name) => [name, createCard(vendor.id, { name }).id]),
    );
    addCardsToCase(vendor.id, show.id, Object.values(cards));
    const worth: Record<string, number | null> = { Alakazam: 4_000, Blastoise: 40_000, Charizard: 240_000, Dragonite: null, Eevee: 900 };
    reads = 0;
    fake = (ids) => {
      reads += 1;
      return Object.fromEntries(ids.map((id) => {
        const cents = worth[Object.keys(cards).find((n) => cards[n] === id)!];
        return [id, cents === null ? null : v(cents)];
      }));
    };
  });

  it("keeps searchShow's order and page when no sort is asked for", () => {
    const page = searchShowPage(show.id, { limit: 2, offset: 2 }, undefined, fake);
    expect(page.entries.map((e) => e.name)).toEqual(["Charizard", "Dragonite"]);
    expect(page.total).toBe(5);
    expect(Object.keys(page.values).map(Number).sort()).toEqual([cards.Charizard, cards.Dragonite].sort());
    expect(reads).toBe(1);
  });

  it("sorts the whole show by value before paging, with one read of the values", () => {
    const first = searchShowPage(show.id, { limit: 2 }, "high", fake);
    expect(first.entries.map((e) => e.name)).toEqual(["Charizard", "Blastoise"]);
    expect(first.total).toBe(5);
    expect(first.values[cards.Charizard]).toEqual(v(240_000));
    expect(Object.keys(first.values)).toHaveLength(2);
    expect(reads).toBe(1);

    expect(searchShowPage(show.id, { limit: 2, offset: 2 }, "high", fake).entries.map((e) => e.name)).toEqual(["Alakazam", "Eevee"]);
    // No value: last in both directions.
    expect(searchShowPage(show.id, { limit: 2, offset: 4 }, "high", fake).entries.map((e) => e.name)).toEqual(["Dragonite"]);
    expect(searchShowPage(show.id, { limit: 10 }, "low", fake).entries.map((e) => e.name))
      .toEqual(["Eevee", "Alakazam", "Blastoise", "Charizard", "Dragonite"]);
  });

  it("applies the filters before sorting", () => {
    const page = searchShowPage(show.id, { q: "char", limit: 10 }, "low", fake);
    expect(page.entries.map((e) => e.name)).toEqual(["Charizard"]);
    expect(page.total).toBe(1);
  });

  it("lists ids in searchShow's order and loads entries in the order asked", () => {
    const entries = getCase(listVendors(show.id)[0].id);
    bulkUpdateCase(vendor.id, [entries.find((e) => e.name === "Alakazam")!.show_card_id], { status: "sold" });
    const ids = searchShowIds(show.id);
    expect(ids.map((r) => r.show_card_id)).toEqual(searchShow(show.id).map((e) => e.show_card_id));
    expect(ids.map((r) => r.card_id)[4]).toBe(cards.Alakazam); // sold cards go last

    const backwards = ids.map((r) => r.show_card_id).reverse();
    expect(getCaseEntries([...backwards, 999_999]).map((e) => e.show_card_id)).toEqual(backwards);
    expect(getCaseEntries([])).toEqual([]);
  });

  it("gives every card id a key, null when there is no value", () => {
    const values = marketValues([cards.Charizard, cards.Charizard, cards.Eevee]);
    expect(Object.keys(values).map(Number).sort()).toEqual([cards.Charizard, cards.Eevee].sort());
    // These cards were added by hand with no market value, so no source can have one.
    expect(values[cards.Eevee]).toBeNull();
    expect(marketValues([])).toEqual({});
  });
});
