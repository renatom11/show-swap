import { describe, expect, it } from "vitest";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";
import { agoText, askPocket, quickAnswer } from "./find";
import "@/lib/search/all";
import type { PocketCard, PocketShow } from "./format";

const card = (over: Partial<PocketCard>) => ({ show_card_id: 1, name: "Mew", booth: "A12", location: "floor", status: "available", ...over }) as PocketCard;

describe("what the phone says", () => {
  it("says how old the copy is", () => {
    const min = 60_000;
    expect([0, 59_000, min, 12 * min, 60 * min, 26 * 60 * min, 50 * 60 * min].map(agoText))
      .toEqual(["just now", "just now", "1 minute ago", "12 minutes ago", "1 hour ago", "26 hours ago", "2 days ago"]);
  });
  it("answers with where the card is, and does not say yes to one that is sold", () => {
    expect(quickAnswer([card({}), card({ booth: "B4" }), card({ booth: "A12" })], true).text).toBe("Yes: 3 cards at booths A12 and B4");
    expect(quickAnswer([card({ status: "reserved" })], true).text).toBe("Yes: 1 card at booth A12, held for someone");
    expect(quickAnswer([card({})], false).text).toBe("Coming: 1 card at booth A12");
    expect(quickAnswer([card({ status: "sold" })], true)).toEqual({ kind: "gone", text: "It was here: sold" });
    expect(quickAnswer([], true)).toEqual({ kind: "no", text: "Nobody has listed that" });
  });
  it("finds the same in the saved copy with an article, and for several", () => {
    const of = (id: number, name: string, variant = "") => card({ show_card_id: id, name, variant, category: "Pokemon", set_name: "Jungle", card_number: "", grader: "", grade: "", condition: "", cert_number: "", year: 1999 });
    const show = { cards: [of(1, "Pikachu"), of(2, "Pikachu", "Alternate Art"), of(3, "Dragonite")], vendors: [], map: null } as unknown as PocketShow;
    for (const q of ["pikachu", "a pikachu", "the pikachus"]) expect(askPocket(show, { q }).cards.map((c) => c.show_card_id), q).toEqual([1, 2]);
    expect(askPocket(show, { q: "dragons" }).cards).toHaveLength(1);
  });
  it("finds a number without its dash, and leaves out how many somebody needs when nothing else fits", () => {
    const show = { cards: [card({ show_card_id: 7, name: "Nami", variant: "", category: "One Piece", set_name: "Romance Dawn", card_number: "OP01-016", grader: "", grade: "", condition: "", cert_number: "" } as Partial<PocketCard>)], vendors: [], map: null } as unknown as PocketShow;
    for (const q of ["OP01-016", "op01016", "OP01 016", "4 nami"]) expect(askPocket(show, { q }).cards.map((c) => c.show_card_id), q).toEqual([7]);
  });
  it("tells no search from a search that can match nothing", () => {
    expect(searchNeedles("  ")).toBeNull();
    expect(matchesNeedles("anything", null)).toBe(true);
    expect(matchesNeedles("anything", [])).toBe(false);
  });
});
