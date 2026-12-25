import { beforeEach, describe, expect, it } from "vitest";
import {
  addCardsToCase, countBoothMatches, countShowSearch, createShow, narrowSearch, registerForShow, saveImport, searchShow, searchShowPage, setLocation, setStatus,
} from "@/lib/data";
import type { ImportedCard } from "@/lib/importers/types";
import type { Wishes } from "@/lib/search/wishes";
import type { Show, User } from "@/lib/types";
import { freshDb, imported, makeUser } from "./testkit";

let show: Show, vendor: User;
const put = (c: Partial<ImportedCard> & { name: string }, dollars: number | null) => {
  const [id] = saveImport(vendor.id, "collectr", [imported({ dedupe_key: JSON.stringify([c, dollars]), intent: "for_sale", market_cents: dollars === null ? null : dollars * 100, ...c })]).cardIds;
  addCardsToCase(vendor.id, show.id, [id]);
};
const on = (name: string) => searchShow(show.id, { q: name })[0].show_card_id;
const names = (w: Wishes, f = {}) => { const n = narrowSearch(show.id, f, w); return { names: searchShow(show.id, n.filters).map((e) => e.name), noValue: n.noValue, noYear: n.noYear }; };

beforeEach(() => {
  freshDb();
  show = createShow(makeUser("Org").id, { name: "Expo", starts_on: "2030-01-10" });
  vendor = makeUser("Ann");
  registerForShow(vendor.id, show.id, "A05");
  put({ name: "Charizard Cheap", category: "Pokemon", year: 2023 }, 30);
  put({ name: "Charizard Forty", category: "Pokemon", year: 2023 }, 40);
  put({ name: "Charizard Dear", category: "Pokemon", year: 1999, grader: "PSA", grade: "9" }, 2300);
  put({ name: "Charizard Trade", category: "Pokemon", intent: "for_trade" }, 10);
  put({ name: "Charizard Away", category: "Pokemon" }, 12);
  put({ name: "Charizard Sold", category: "Pokemon" }, 14);
  put({ name: "Charizard Unknown", category: "Pokemon" }, null);
  put({ name: "Mickey Mantle", category: "Baseball", set_name: "1956 Topps", year: null }, 900);
  put({ name: "Hank Aaron", category: "Baseball", year: 1961 }, null);
  put({ name: "Aaron Judge", category: "Baseball", year: 2017, grader: "PSA", grade: "10" }, 600);
  put({ name: "Luka Doncic", category: "Basketball", year: 2018, grader: "BGS", grade: "9.5" }, 500);
  setLocation(vendor.id, on("away"), "off_site");
  setStatus(vendor.id, on("sold"), "sold");
});

describe("narrowSearch", () => {
  it("up to $40 and to buy here: only what is for sale, at the show and not sold, and it counts what has no value", () => {
    expect(names({ max: 40, buy: true }, { q: "charizard" })).toEqual({ names: ["Charizard Cheap", "Charizard Forty"], noValue: 1, noYear: 0 });
  });
  it("goes by the figure the page prints", () => {
    const { filters } = narrowSearch(show.id, {}, { min: 500 });
    const page = searchShowPage(show.id, filters, "low");
    expect(page.entries.map((e) => page.values[e.id]!.cents)).toEqual([50000, 60000, 90000, 230000]);
    expect(page.total).toBe(4);
  });
  it("finds the years, also where only the set says them, and says how many have none", () => {
    expect(names({ from: 1950, to: 1969 }, { category: "Baseball" })).toEqual({ names: ["Hank Aaron", "Mickey Mantle"], noValue: 0, noYear: 0 });
    expect(names({ from: 1950, to: 1969 }).noYear).toBe(4);
    expect(countBoothMatches(show.id, narrowSearch(show.id, {}, { from: 1950, to: 1959 }).filters)).toMatchObject([{ booth: "A05", count: 1 }]);
  });
  it("takes several kinds at once, in slabs", () => {
    expect(names({ kinds: ["Baseball", "Basketball"], graded: true, min: 500, buy: true }).names).toEqual(["Aaron Judge", "Luka Doncic"]);
  });
  it("puts what is on hold last in every order when somebody wants to buy, and counts it by itself", () => {
    setStatus(vendor.id, on("luka"), "reserved");
    setStatus(vendor.id, on("dear"), "reserved");
    const wish = { min: 40, buy: true };
    for (const [sort, order] of [["high", ["Mickey Mantle", "Aaron Judge", "Charizard Forty", "Charizard Dear", "Luka Doncic"]], ["low", ["Charizard Forty", "Aaron Judge", "Mickey Mantle", "Luka Doncic", "Charizard Dear"]]] as const) {
      const { filters, held } = narrowSearch(show.id, {}, wish), page = searchShowPage(show.id, filters, sort);
      expect(page.entries.map((e) => e.name)).toEqual(order);
      expect([page.total, held]).toEqual([5, 2]);
    }
    expect(names(wish).names.slice(-2)).toEqual(["Charizard Dear", "Luka Doncic"]);
    // Whoever only looks keeps the order they asked for.
    expect(searchShowPage(show.id, narrowSearch(show.id, {}, { min: 40 }).filters, "high").entries[0].name).toBe("Charizard Dear");
    expect(narrowSearch(show.id, {}, { min: 40 }).held).toBe(0);
  });
  it("finds what lies at the table or behind the case", () => {
    setLocation(vendor.id, on("forty"), "behind_case");
    expect(names({ at: "behind_case" }).names).toEqual(["Charizard Forty"]);
    const there = names({ at: "on_floor" }, { q: "charizard" }).names;
    expect(there).toContain("Charizard Cheap");
    expect(there).not.toContain("Charizard Forty");
    expect(there).not.toContain("Charizard Away");
  });
  it("leaves a search without wishes alone", () => {
    const f = { q: "charizard" };
    expect(narrowSearch(show.id, f, { graded: false, buy: false })).toEqual({ filters: f, noValue: 0, noYear: 0, held: 0 });
    expect(countShowSearch(show.id, narrowSearch(show.id, f, { min: 100000 }).filters)).toBe(0);
  });
});
