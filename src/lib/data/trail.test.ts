import { saying } from "./same-day";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import type { CardLocation, Show, User } from "@/lib/types";
import {
  CLAIM_MS, MAX_STORY, MAX_WRONG_CODES, MAX_WRONG_CODES_SIGNED_OUT, STAMP_CODE_MS, addCardsToCase, addToWalk, bulkUpdateCase, claimWithCode, countTrail, createCard,
  createShow, declineStory, deleteCard, getStories, getTrail, getWalk, myStampsAt, myTrailPieces, redeemClaims, registerForShow, removeFromCase, saveShowMap, seenCounts, seenInPerson,
  seenLine, setStory, stampCode, stampTotals, stampWithCode, storyPrompt, thanksLine, trailAtHome, trailThanks, updateCard, walkOverview, walkTrail,
} from ".";
import { freshDb, makeUser } from "./testkit";

const ZONE = "America/Detroit";
let organizer: User, fan: User;
let show: Show;
const plus = (n: number) => new Date(Date.parse(`${showToday(ZONE)}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The start of a code's window, early enough in the show day that a few windows on it is still the same day. */
const T0 = Math.floor(Date.parse(`${plus(0)}T18:00:00Z`) / STAMP_CODE_MS) * STAMP_CODE_MS;
const at = (ms = 0) => new Date(T0 + ms);

function vendor(name: string, booth: string, cards: [name: string, location?: CardLocation, year?: number, intent?: "pc" | "for_sale"][], s: Show = show) {
  const user = makeUser(name);
  const reg = registerForShow(user.id, s.id, booth);
  const card: Record<string, number> = {};
  const id: Record<string, number> = {};
  for (const [n, location = "behind_case", year, intent = "pc"] of cards) {
    card[n] = createCard(user.id, { name: n, year, intent }).id;
    addCardsToCase(user.id, s.id, [card[n]], location);
    id[n] = (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ? AND show_vendor_id = ?").get(card[n], reg.id) as { id: number }).id;
  }
  return { user, reg, card, id };
}
const see = (who: User, owner: User, showCardId: number, when = at()) =>
  stampWithCode(who.id, { showCardId }, stampCode(owner.id, showCardId, when).code, when);

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org");
  fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: plus(0), ends_on: plus(1), timezone: ZONE });
});

describe("the trail", () => {
  it("holds personal collection cards that are in the room, and nothing else", () => {
    const v = vendor("Vault", "A1", [["Lugia"], ["Mew", "on_floor"], ["Home", "off_site"], ["Sale", "on_floor", 1999, "for_sale"], ["Gone"]]);
    bulkUpdateCase(v.user.id, [v.id.Gone], { status: "traded" });
    expect(getTrail(show.id).map((e) => e.name)).toEqual(["Lugia", "Mew"]);
    expect(countTrail(show.id)).toBe(2);
    expect(trailAtHome(show.id).map((e) => e.name)).toEqual(["Home"]);
  });
  it("numbers by booth without a map, oldest card first at a booth", () => {
    vendor("Late", "B10", [["C"]]);
    vendor("None", "", [["D"]]);
    vendor("Early", "B2", [["New", "behind_case", 2020], ["Old", "behind_case", 1986]]);
    expect(getTrail(show.id).map((e) => [e.number, e.name])).toEqual([[1, "Old"], [2, "New"], [3, "C"], [4, "D"]]);
  });
  it("follows the hall from the entrance when there is a map", () => {
    const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
    saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
    vendor("Far", "A1", [["Far"]]);
    vendor("Near", "F1", [["Near"]]);
    expect(getTrail(show.id).map((e) => e.name)).toEqual(["Near", "Far"]);
  });
  it("puts what is left of it on the walk", () => {
    const a = vendor("A", "A1", [["One"], ["Two"]]);
    vendor("B", "B1", [["Three"]]);
    see(fan, a.user, a.id.One);
    expect(walkTrail(fan.id, show.id, at())).toBe(2);
    expect(Object.values(walkOverview(fan.id, show.id, at()).cards)).toEqual(["saved", "saved"]);
    expect(getWalk(fan.id, show.id, at()).stops.map((s) => s.booth).sort()).toEqual(["A1", "B1"]);
    // A vendor's own cards are not somewhere to walk to.
    walkTrail(a.user.id, show.id, at());
    expect(getWalk(a.user.id, show.id, at()).stops.map((s) => s.booth)).toEqual(["B1"]);
  });
});

describe("the owner's story", () => {
  it("is the owner's, for personal collection cards, and short", () => {
    const v = vendor("Vault", "A1", [["Lugia"], ["Sale", "on_floor", 1999, "for_sale"]]);
    expect(setStory(v.user.id, v.card.Lugia, "  First pack\n my dad bought me ")).toBe("First pack my dad bought me");
    expect(getTrail(show.id)[0].story).toBe("First pack my dad bought me");
    expect(() => setStory(fan.id, v.card.Lugia, "mine")).toThrow(/someone else/);
    expect(() => setStory(v.user.id, v.card.Sale, "x")).toThrow(/personal collection/);
    expect(() => setStory(v.user.id, v.card.Lugia, "x".repeat(MAX_STORY + 1))).toThrow(/characters/);
    setStory(v.user.id, v.card.Lugia, "");
    expect(getStories([v.card.Lugia]).size).toBe(0);
  });
  it("is asked for once somebody has come to see the card, and not again after a no", () => {
    const v = vendor("Vault", "A1", [["Lugia"], ["Mew"]]);
    expect(storyPrompt(v.user.id, show.id)).toBeNull();
    see(fan, v.user, v.id.Lugia);
    expect(storyPrompt(v.user.id, show.id)).toMatchObject({ name: "Lugia", people: 1 });
    expect(() => declineStory(fan.id, v.card.Lugia)).toThrow(/someone else/);
    declineStory(v.user.id, v.card.Lugia);
    expect(storyPrompt(v.user.id, show.id)).toBeNull();
    see(fan, v.user, v.id.Mew);
    setStory(v.user.id, v.card.Mew, "Swapped a bike for it");
    declineStory(v.user.id, v.card.Mew);
    expect(getStories([v.card.Mew]).get(v.card.Mew)).toBe("Swapped a bike for it");
    expect(storyPrompt(v.user.id, show.id)).toBeNull();
  });
});

describe("codes", () => {
  it("is good for its own window and the next, then only recognised", () => {
    const v = vendor("Vault", "A1", [["Lugia"]]);
    const first = stampCode(v.user.id, v.id.Lugia, at());
    expect(first.code).toMatch(/^[2-9A-HJKMNP-TW-Z]{6}$/);
    expect(first.left_ms).toBe(STAMP_CODE_MS);
    expect(stampCode(v.user.id, v.id.Lugia, at(STAMP_CODE_MS - 1)).code).toBe(first.code);
    expect(stampCode(v.user.id, v.id.Lugia, at(STAMP_CODE_MS)).code).not.toBe(first.code);
    expect(stampWithCode(fan.id, { showCardId: v.id.Lugia }, first.code, at(2 * STAMP_CODE_MS))).toMatchObject({ ok: false, why: "old" });
    expect(stampWithCode(fan.id, { showCardId: v.id.Lugia }, first.code, at(2 * STAMP_CODE_MS - 1))).toMatchObject({ ok: true, fresh: true });
    expect(stampWithCode(fan.id, { showCardId: v.id.Lugia }, first.code, at())).toMatchObject({ ok: true, fresh: false });
    expect(myStampsAt(fan.id, show.id)).toHaveLength(1);
  });
  it("reads however it is typed, and finds the card at the show by itself", () => {
    const v = vendor("Vault", "A1", [["Lugia"], ["Mew"]]);
    const { code } = stampCode(v.user.id, v.id.Mew, at());
    const typed = ` ${code.slice(0, 3).toLowerCase()} - ${code.slice(3)}`;
    expect(stampWithCode(fan.id, { showCardId: v.id.Lugia }, typed, at())).toMatchObject({ ok: false, why: "wrong" });
    expect(stampWithCode(fan.id, { showId: show.id }, typed, at())).toEqual({ ok: true, show_card_id: v.id.Mew, fresh: true });
  });
  it("is shown to the owner only, and gives the owner no stamp", () => {
    const v = vendor("Vault", "A1", [["Lugia"]]);
    expect(() => stampCode(fan.id, v.id.Lugia, at())).toThrow(/someone else/);
    expect(see(v.user, v.user, v.id.Lugia)).toMatchObject({ ok: false, why: "own" });
  });
  it("is closed before and after the show, and for a card that is not there or not pc", () => {
    const v = vendor("Vault", "A1", [["Lugia"], ["Home", "off_site"], ["Sale", "on_floor", 1999, "for_sale"]]);
    expect(() => stampCode(v.user.id, v.id.Home, at())).toThrow(/not at the show/);
    expect(() => stampCode(v.user.id, v.id.Sale, at())).toThrow(/personal collection/);
    expect(() => stampCode(v.user.id, v.id.Lugia, plus(-1))).toThrow(/start when/);
    expect(() => stampCode(v.user.id, v.id.Lugia, plus(2))).toThrow(/over/);
    const { code } = stampCode(v.user.id, v.id.Lugia, at());
    bulkUpdateCase(v.user.id, [v.id.Lugia], { location: "off_site" });
    expect(stampWithCode(fan.id, { showCardId: v.id.Lugia }, code, at())).toMatchObject({ ok: false, why: "closed" });
    expect(stampWithCode(fan.id, { showId: show.id }, code, at())).toMatchObject({ ok: false, why: "wrong" });
  });
  it("stops somebody guessing, for a while, without stopping anyone else", () => {
    const v = vendor("Vault", "A1", [["Lugia"]]);
    const target = { showCardId: v.id.Lugia };
    for (let i = 0; i < MAX_WRONG_CODES; i++) expect(stampWithCode(fan.id, target, "222222", at())).toMatchObject({ why: "wrong" });
    expect(see(fan, v.user, v.id.Lugia)).toMatchObject({ ok: false, why: "wait" });
    expect(see(makeUser(), v.user, v.id.Lugia)).toMatchObject({ ok: true });
    const later = at(11 * 60_000);
    expect(see(fan, v.user, v.id.Lugia, later)).toMatchObject({ ok: true });
    for (let i = 0; i < MAX_WRONG_CODES_SIGNED_OUT; i++) claimWithCode(target, "222222", at());
    // Signed out they cannot be told apart, so only a wrong code is answered differently. A right one works.
    expect(claimWithCode(target, "222222", at())).toMatchObject({ ok: false, why: "wait", message: expect.stringMatching(/Sign in/) });
    expect(claimWithCode(target, stampCode(v.user.id, v.id.Lugia, at()).code, at())).toMatchObject({ ok: true });
  });
  it("uses a different secret in every database", () => {
    const code = () => { const v = vendor("Vault", "A1", [["Lugia"]]); return [v.id.Lugia, stampCode(v.user.id, v.id.Lugia, at()).code] as const; };
    const a = code();
    freshDb();
    organizer = makeUser(); show = createShow(organizer.id, { name: "Big Show", starts_on: plus(0), timezone: ZONE });
    const b = code();
    expect(a[0]).toBe(b[0]);
    expect(a[1]).not.toBe(b[1]);
  });
});

describe("signing in after the scan", () => {
  it("turns a claim into a stamp dated when it was scanned, even when the code or the show has gone since", () => {
    const v = vendor("Vault", "A1", [["Lugia"]]);
    const r = claimWithCode({ showCardId: v.id.Lugia }, stampCode(v.user.id, v.id.Lugia, at()).code, at());
    if (!r.ok) throw new Error(r.message);
    bulkUpdateCase(v.user.id, [v.id.Lugia], { location: "off_site" });
    const later = at(CLAIM_MS - 1000);
    expect(redeemClaims(v.user.id, [r.claim], later)).toEqual([]);
    expect(redeemClaims(fan.id, [r.claim, r.claim], later)).toEqual([v.id.Lugia]);
    expect(myStampsAt(fan.id, show.id)[0].seen_at).toBe(at().toISOString());
  });
  it("refuses one that was changed, made up or kept too long", () => {
    const v = vendor("Vault", "A1", [["Lugia"], ["Mew"]]);
    const r = claimWithCode({ showCardId: v.id.Lugia }, stampCode(v.user.id, v.id.Lugia, at()).code, at());
    if (!r.ok) throw new Error(r.message);
    const forged = r.claim.replace(/^\d+/, String(v.id.Mew));
    expect(redeemClaims(fan.id, [forged, "", "1-2-3", `${r.claim}x`], at())).toEqual([]);
    expect(redeemClaims(fan.id, [r.claim], at(CLAIM_MS + 1000))).toEqual([]);
  });
});

describe("what a stamp does", () => {
  it("ticks the card off the walk and moves the person to that booth", () => {
    const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
    saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
    const a = vendor("A", "A1", [["One"]]);
    const b = vendor("B", "C5", [["Two"]]);
    addToWalk(fan.id, a.id.One, at());
    addToWalk(fan.id, b.id.Two, at());
    see(fan, a.user, a.id.One);
    const walk = getWalk(fan.id, show.id, at());
    expect(walk.here).toBe("A1");
    expect(walk.stops.map((s) => s.booth)).toEqual(["C5"]);
    // Someone who is not walking gets no walk out of it.
    const other = makeUser();
    see(other, a.user, a.id.One);
    expect(getWalk(other.id, show.id, at()).done).toEqual([]);
  });
  it("outlives the case and the card, and is not given twice for a card put back", () => {
    const v = vendor("Vault", "A1", [["Lugia"]]);
    see(fan, v.user, v.id.Lugia);
    removeFromCase(v.user.id, v.id.Lugia);
    expect(myStampsAt(fan.id, show.id)[0]).toMatchObject({ name: "Lugia", show_card_id: null });
    addCardsToCase(v.user.id, show.id, [v.card.Lugia], "behind_case");
    const again = getTrail(show.id)[0].show_card_id;
    expect(see(fan, v.user, again)).toMatchObject({ ok: true, fresh: false });
    deleteCard(v.user.id, v.card.Lugia);
    expect(seenInPerson(fan.id)[0]).toMatchObject({ name: "Lugia", vendor_name: "Vault", booth: "A1", show_name: "Big Show", card_id: null });
  });
});

describe("counts", () => {
  it("are people across shows, and public from three on", () => {
    const v = vendor("Vault", "A1", [["Lugia"]]);
    const next = createShow(organizer.id, { name: "Second", starts_on: plus(0), timezone: ZONE });
    registerForShow(v.user.id, next.id, "B2");
    // At both shows on one day: that is asked now, and they decide later.
    saying({ do: "later" }, () => addCardsToCase(v.user.id, next.id, [v.card.Lugia], "on_floor"));
    see(fan, v.user, v.id.Lugia);
    see(makeUser(), v.user, v.id.Lugia);
    const count = (s: Show) => seenCounts([v.card.Lugia], s.id).get(v.card.Lugia)!;
    expect(count(show)).toEqual({ total: 2, here: 2 });
    expect(seenLine(count(show))).toBeNull();
    see(makeUser(), v.user, v.id.Lugia);
    expect(seenLine(count(show))).toBe("3 people have seen this in person, all at this show");
    const there = getTrail(next.id)[0].show_card_id;
    see(fan, v.user, there);
    // The same person again, at another show: a second stamp, still one person.
    expect(count(next)).toEqual({ total: 3, here: 1 });
    expect(seenLine(count(next))).toBe("3 people have seen this in person");
    expect(seenLine({ total: 23, here: 6 })).toBe("23 people have seen this in person, 6 at this show");
  });
  it("thank the vendor, and keep the organizer's totals to the organizer", () => {
    const v = vendor("Vault", "A1", [["Lugia"], ["Mew"]]);
    expect(thanksLine(trailThanks(v.user.id, show.id))).toBeNull();
    const other = makeUser();
    see(fan, v.user, v.id.Lugia);
    expect(thanksLine(trailThanks(v.user.id, show.id))).toBe("One person came to your table to see a card you were never going to sell. Thank you for bringing it.");
    see(other, v.user, v.id.Lugia);
    see(fan, v.user, v.id.Mew);
    expect(thanksLine(trailThanks(v.user.id, show.id))).toBe(
      "2 people came to your table to see cards you were never going to sell. Every one of them stood in front of the Lugia. Thank you for bringing them.",
    );
    expect(myTrailPieces(v.user.id, show.id).map((p) => [p.name, p.seen.here])).toEqual([["Lugia", 2], ["Mew", 1]]);
    expect(stampTotals(organizer.id, show.id)).toEqual({ stamps: 3, people: 2, cards: 2 });
    expect(() => stampTotals(fan.id, show.id)).toThrow(/organizer/);
  });
  it("drops off the trail when the card goes up for sale", () => {
    const v = vendor("Vault", "A1", [["Lugia"]]);
    updateCard(v.user.id, v.card.Lugia, { intent: "for_sale" });
    expect(getTrail(show.id)).toEqual([]);
  });
});
