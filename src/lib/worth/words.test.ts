import { describe, expect, it } from "vitest";
import { isThin, isWorthIt, lookingLine, monthOf, sightingText, verdict, worthAlert, type ShowFacts, type SightingFacts } from "./words";

const facts = (over: Partial<ShowFacts> = {}): ShowFacts => ({ phase: "upcoming", vendors: 10, posted: 8, cards: 0, only: 0, wants: 0, sets: [], liked: null, ...over });

describe("the answer for one show", () => {
  it("gives the reason in one sentence", () => {
    const v = verdict(facts({ cards: 14, only: 3, wants: 4, sets: [{ name: "Base Set", holes: 6 }] }));
    expect(v).toEqual({ tone: "worth", text: "14 cards you want are already in cases there, 3 of them at no other show. 6 cards missing from your Base Set are there too.", how: "8 of 10 vendors have posted." });
    expect(verdict(facts({ sets: [{ name: "Jungle", holes: 1 }] })).text).toBe("1 card missing from your Jungle is already in cases there.");
    expect(verdict(facts({ cards: 1, only: 1, wants: 1 })).text).toBe("1 card you want is already in cases there, and it is at no other show.");
    expect(verdict(facts({ cards: 2, only: 2, wants: 1 }), true).text).toBe("2 cards you want are already in cases there, both of them at no other show near enough for you.");
    expect(verdict(facts({ sets: [{ name: "A", holes: 2 }, { name: "B", holes: 2 }, { name: "C", holes: 1 }] })).text).toContain("5 cards missing from 3 of your sets");
    expect(verdict(facts({ liked: { cards: 31, things: "vintage holos" } })).text).toBe("31 vintage holos there, the kind you said yes to.");
  });
  it("tells nothing-for-you from too-early-to-say", () => {
    expect(verdict(facts({ vendors: 9, posted: 4 }))).toEqual({ tone: "none", text: "Nothing for you yet.", how: "4 of 9 vendors have posted. Vendors usually fill their cases in the last days." });
    expect(verdict(facts({ vendors: 9, posted: 1 }))).toEqual({ tone: "early", text: "Too early to say.", how: "1 of 9 vendors has posted. Vendors usually fill their cases in the last days." });
    expect(verdict(facts({ vendors: 0, posted: 0 })).how).toMatch(/^No vendor has signed up yet\./);
    expect(verdict(facts({ vendors: 40, posted: 9 })).tone).toBe("early");
    expect(verdict(facts({ phase: "live", vendors: 9, posted: 1 }))).toMatchObject({ tone: "none", text: "Nothing for you in the cases there.", how: "1 of 9 vendors has posted." });
  });
  it("never calls a show worth it while few have posted, and still says what is there", () => {
    const early = facts({ vendors: 30, posted: 2, cards: 9, wants: 5 });
    expect(isThin(early)).toBe(true);
    expect(isWorthIt(early)).toBe(false);
    expect(verdict(early)).toMatchObject({ tone: "some", how: "2 of 30 vendors have posted. Too early to say what else is coming." });
    expect(isWorthIt(facts({ wants: 3, cards: 3 }))).toBe(true);
    expect(isWorthIt(facts({ wants: 2, cards: 30 }))).toBe(false);
  });
  it("says it in the alert and to vendors", () => {
    expect(worthAlert({ name: "Great Lakes", city: "Novi", when: "Jan 16–17, 2027" }, facts({ cards: 3, wants: 3 }))).toBe("Great Lakes looks worth the drive. 3 cards you want are already in cases there. Jan 16–17, 2027, Novi.");
    expect(lookingLine(9, false)).toBe("9 people are looking for cards you own.");
  });
});

describe("a sighting", () => {
  const now = new Date("2026-12-23T17:00:00Z");
  const s = (over: Partial<SightingFacts> = {}): SightingFacts => ({
    shows: 3, since: "2026-10-11", copies: 2, last: { place: "Novi", on: "2026-11-15", vendor: "Vintage Vault", gone: false }, next: { vendor: "Vintage Vault", show: "Great Lakes", on: "2027-01-16" }, ...over,
  });
  it("says where, who, and where next", () => {
    expect(sightingText(s(), now)).toBe("Seen at 3 shows since October. Last in Novi with Vintage Vault, who will be at Great Lakes in January.");
    expect(sightingText(s({ shows: 1, copies: 1, next: null }), now)).toBe("Seen once, in Novi in November with Vintage Vault.");
    expect(sightingText(s({ next: { vendor: "Blue Line", show: "Toledo", on: "2027-01-02" } }), now)).toBe("Seen at 3 shows since October. Last in Novi with Vintage Vault. Blue Line has shown one too and will be at Toledo in January.");
  });
  it("tells one card travelling from several, and says when it has gone", () => {
    expect(sightingText(s({ copies: 1 }), now)).toMatch(/It was the same copy each time\.$/);
    expect(sightingText(s({ copies: 1, last: { ...s().last, gone: true } }), now)).toMatch(/It was the same copy each time, and it has gone since\.$/);
    expect(sightingText(s({ copies: null, last: { ...s().last, gone: true } }), now)).toMatch(/That copy has gone since\.$/);
  });
  it("names the year when the month alone would mislead", () => {
    expect([monthOf("2026-10-01", "2026-12-23"), monthOf("2025-12-06", "2026-12-23")]).toEqual(["October", "December 2025"]);
  });
});
