import { beforeEach, describe, expect, it } from "vitest";
import { addCardsToCase, countMyCards, createShow, listMyCardIds, listMyCards, registerForShow, saveImport, searchShow } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { cardSearchText } from "@/lib/db/text";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";
import type { Show, User } from "@/lib/types";

let dana: User, lee: User, show: Show, ids: number[];

beforeEach(() => {
  freshDb();
  [dana, lee] = ["Dana", "Lee"].map((n) => makeUser(n));
  show = createShow(makeUser("Org").id, { name: "Expo", starts_on: "2030-01-01" });
  registerForShow(dana.id, show.id, "C3", "");
  ids = saveImport(dana.id, "generic", Array.from({ length: 2100 }, (_, i) => imported({ name: i < 5 ? `Snorlax ${i}` : `Card ${i}`, set_name: "Jungle", card_number: String(i) }))).cardIds;
});

describe("picking what goes in a case", () => {
  it("offers only what is not in it, so a big collection never runs out of reach", () => {
    const left = { notAtShow: show.id };
    expect(countMyCards(dana.id, left)).toBe(2100);
    addCardsToCase(dana.id, show.id, listMyCards(dana.id, { ...left, limit: 100 }).map((c) => c.id));
    expect(countMyCards(dana.id, left)).toBe(2000);
    expect(listMyCards(dana.id, { ...left, limit: 100 })).toHaveLength(100);
  });

  it("reaches every match for 'select all', past any page", () => {
    expect(listMyCardIds(dana.id, { notAtShow: show.id })).toHaveLength(2100);
    addCardsToCase(dana.id, show.id, ids.slice(0, 2));
    expect(listMyCardIds(dana.id, { q: "snorlax", notAtShow: show.id })).toHaveLength(3);
    // Another show, and another person's case at this one, take nothing away.
    const other = createShow(dana.id, { name: "Other", starts_on: "2030-02-01" });
    expect(countMyCards(dana.id, { notAtShow: other.id })).toBe(2100);
    registerForShow(lee.id, show.id, "D4", "");
    expect(listMyCardIds(lee.id, { notAtShow: show.id })).toEqual([]);
  });
});

describe("for sale and for trade", () => {
  it("both take in a card that is both", () => {
    const three = saveImport(dana.id, "alt", (["for_sale", "for_trade", "sale_or_trade", "pc"] as const).map((intent) => imported({ name: `Mew ${intent}`, dedupe_key: intent, intent }))).cardIds;
    addCardsToCase(dana.id, show.id, three);
    const names = (intent: "for_sale" | "for_trade" | "sale_or_trade" | "pc") => searchShow(show.id, { q: "mew", intent }).map((c) => c.intent).sort();
    expect(names("for_sale")).toEqual(["for_sale", "sale_or_trade"]);
    expect(names("for_trade")).toEqual(["for_trade", "sale_or_trade"]);
    expect(names("sale_or_trade")).toEqual(["sale_or_trade"]);
    expect(names("pc")).toEqual(["pc"]);
  });
});

describe("finding a card in your own case", () => {
  it("does not take a PSA 10 numbered 114/197 for a PSA 9", () => {
    const text = (grade: string, card_number: string) => cardSearchText({ name: "Lugia", set_name: "Neo Genesis", card_number, variant: "", grader: "PSA", grade, category: "", year: 2000, condition: "", cert_number: "" });
    const needles = searchNeedles("lugia psa 9");
    expect(matchesNeedles(text("9", "9/111"), needles)).toBe(true);
    expect(matchesNeedles(text("10", "114/197"), needles)).toBe(false);
  });
});
