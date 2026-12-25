import { describe, expect, it } from "vitest";
import { askedFor } from "@/lib/search/spoken";
import type { PocketCard, PocketShow } from "@/lib/pocket/format";
import { NO_FACTS, answerFromCopy, boothsWith, chanceText, whyFirst, type RoomCard, type RoomFacts } from "./index";

let id = 0;
const card = (vendor: number, over: Partial<RoomCard> = {}): RoomCard => ({
  show_card_id: ++id, show_vendor_id: vendor, vendor_name: `V${vendor}`, booth: `B${vendor}`, location: "on_floor", status: "available", intent: "for_sale", lot: 0,
  name: "Lugia", set_name: "Neo Genesis", card_number: "9", year: 2000, variant: "", grader: "", grade: "", condition: "NM", ...over,
});
const order = (cards: RoomCard[], facts: Partial<RoomFacts> = {}) => boothsWith(cards, null, "", { ...NO_FACTS, ...facts });
const ids = (b: ReturnType<typeof order>) => b.map((x) => x.show_vendor_id);

describe("who is named first", () => {
  it("is who can sell it now, then the rest", () => {
    const got = order([card(1, { intent: "pc" }), card(2, { status: "reserved" }), card(3, { lot: 4 }), card(4), card(5)], { away: new Map([[4, { about: "2:15", stand_in: "" }]]) });
    expect(ids(got)).toEqual([5, 4, 3, 2, 1]);
    expect(whyFirst(got)).toBe("Nobody is at the table of V4 right now, so V5 comes first.");
    expect(chanceText(got[1])).toBe("Back about 2:15.");
    expect(chanceText(got[4])).toBe("To see, not for sale.");
  });
  it("does not hold a break against a table that somebody minds", () => {
    const got = order([card(1), card(2)], { away: new Map([[1, { about: "2:15", stand_in: "Riley" }]]) });
    expect(ids(got)).toEqual([1, 2]);
    expect(chanceText(got[0])).toBe("Back about 2:15, Riley minds the table.");
  });
  it("takes turns: my own sends, then other vendors, then who sent me somebody", () => {
    const two = [card(1), card(2)];
    expect(whyFirst(order(two, { mine: new Map([[1, 1]]) }))).toBe("Taking turns: you already sent somebody to V1 today, so V2 comes first.");
    expect(ids(order(two, { others: new Map([[1, 3]]) }))).toEqual([2, 1]);
    expect(ids(order(two, { thanked: new Set([2]) }))).toEqual([2, 1]);
    // Goodwill never beats a turn.
    expect(ids(order(two, { thanked: new Set([2]), mine: new Map([[2, 1]]) }))).toEqual([1, 2]);
  });
  it("shows each vendor once, with the card that is easiest to have", () => {
    const got = order([card(1, { status: "reserved" }), card(1, { name: "Lugia V" })]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ chance: "now", more: 1, card: { name: "Lugia V" } });
    expect(whyFirst(got)).toBe("");
  });
});

it("hears the card in a sentence", () => {
  expect(askedFor("Do you guys have the Lugia from Neo Genesis?")).toBe("Lugia Neo Genesis");
  expect(askedFor("one piece nami")).toBe("one piece nami");
  expect(askedFor("have you got any")).toBe("have you got any");
});

describe("the copy on a phone, asked for a whole name", () => {
  const listed = (vendor: number, name: string, over: Partial<RoomCard> = {}) => ({ ...card(vendor, { name, set_name: "Topps", card_number: "50", year: 1955, ...over }), category: "Baseball", cert_number: "" }) as unknown as PocketCard;
  const at = (cards: PocketCard[], q = "roberto clemente", skip: number[] = []) => answerFromCopy({ cards, vendors: [], map: null } as unknown as PocketShow, 9, q, skip);
  it("names who wrote only the surname, when nobody wrote all of it", () => {
    const got = at([listed(1, "Clemente"), listed(2, "Alex Clemente"), listed(3, "Sandy Koufax")]);
    expect([got.booths.map((b) => b.vendor), got.meant]).toEqual([["V1"], undefined]);
    expect(at([listed(1, "Clemente"), listed(2, "Clemente", { year: 1960 })], "roberto clemente 1955").booths.map((b) => b.vendor)).toEqual(["V1"]);
  });
  it("and not when somebody has the whole name, or it is sold, their own, or of somebody they do not deal with", () => {
    expect(at([listed(1, "Clemente"), listed(2, "Roberto Clemente")]).booths.map((b) => b.vendor)).toEqual(["V2"]);
    expect(at([listed(1, "Clemente"), listed(2, "Roberto Clemente", { status: "sold" })])).toMatchObject({ booths: [{ vendor: "V1" }] });
    expect(at([listed(1, "Clemente", { status: "sold" }), listed(9, "Clemente"), listed(4, "Clemente")], undefined, [4]).booths).toEqual([]);
  });
});
