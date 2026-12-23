import { describe, expect, it } from "vitest";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";
import { agoText, quickAnswer } from "./find";
import type { PocketCard } from "./format";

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
  it("tells no search from a search that can match nothing", () => {
    expect(searchNeedles("  ")).toBeNull();
    expect(matchesNeedles("anything", null)).toBe(true);
    expect(matchesNeedles("anything", [])).toBe(false);
  });
});
