import { describe, expect, it } from "vitest";
import type { PocketCard, PocketShow } from "@/lib/pocket/format";
import { START, moveLine, shareOf, worst, type Lines } from "./center";
import { CLEAN, MAX_LOOKS, MAX_NOTE, blank, cleanLook, cleanLooks, isDone, isLooked, mergeLooks, setMark, type Level, type Look, type Side } from "./look";
import { printingOf, relation, type PrintedCard } from "./printing";
import { copiesFor, countLine, mostly, names, planStops, pocketRound, type BestCopy, type BestRound } from "./round";
import { centering, lookWords, rawVerdict, sideWords, slabVerdict } from "./words";

const NOW = 1_800_000_000_000;
const card = (over: Partial<PrintedCard>): PrintedCard => ({ name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "", condition: "NM", grader: "", grade: "", ...over });
const side = (marks: Record<number, Level> = {}, over: Partial<Side> = {}): Side => Object.entries(marks).reduce((s, [z, l]) => setMark(s, Number(z), l), { ...CLEAN, ...over });
const look = (front: Side | null, back: Side | null = null, over: Partial<Look> = {}): Look => ({ ...blank("k", "V", "B1"), at: NOW, front, back, ...over });

describe("centering", () => {
  it("divides the borders", () => {
    expect(shareOf([0.1, 0.155, 0.855, 0.9])).toBe(55);
    expect(shareOf([0.1, 0.15, 0.85, 0.9])).toBe(50);
    expect(shareOf([0.1, 0.1, 0.8, 0.9])).toBe(0);
    expect(shareOf([0, 0.5, 0.5, 1])).toBe(50);
    expect(shareOf(START)).toBe(50);
  });
  it("says nothing without a border, or when lines are the wrong way round", () => {
    expect(shareOf([0.1, 0.1, 0.9, 0.9])).toBeNull();
    expect(shareOf([0.2, 0.1, 0.8, 0.9])).toBeNull();
    expect(shareOf([NaN, 0.1, 0.8, 0.9])).toBeNull();
  });
  it("never lets lines cross or leave the picture", () => {
    for (let i = 0; i < 4; i++) for (const to of [-5, 0, 0.5, 1, 5]) {
      const l: Lines = moveLine(START, i, to);
      expect([...l].sort((a, b) => a - b)).toEqual(l);
      expect(Math.min(...l)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...l)).toBeLessThanOrEqual(1);
    }
  });
  it("goes by the worse direction, whichever side it is on", () => {
    expect(worst(45, 38)).toBe(62);
    expect(worst(undefined, undefined)).toBe(50);
    expect([60, 61, 70, 71, 40, 39, 29].map((lr) => centering({ ...CLEAN, off: 2, lr }))).toEqual([0, 1, 1, 2, 0, 1, 2]);
  });
});

describe("the same card", () => {
  it("is the same printing", () => {
    expect(relation(card({ variant: "Holo Unlimited" }), card({ variant: "Unlimited Holo", card_number: "4" }))).toBe("same");
    expect(relation(card({ variant: "Holo 1st Edition" }), card({ variant: "Holo Unlimited" }))).toBe("other");
    const pika = { name: "Pikachu", set_name: "151", card_number: "25/165", year: 2023 };
    expect(relation(card({ ...pika, variant: "Reverse Holo" }), card(pika))).toBe("other");
    expect(relation(card({ ...pika, variant: "Japanese" }), card(pika))).not.toBe("same");
    expect(relation(card(pika), card({ ...pika, name: "Raichu", card_number: "26/165" }))).toBeNull();
  });
  it("is not guessed from too little", () => {
    expect(printingOf(card({ set_name: "", card_number: "", year: null }))).toBeNull();
    expect(printingOf(card({ name: "Evolving Skies Booster Box", set_name: "Evolving Skies", card_number: "" }))).toBeNull();
  });
});

describe("what a phone sends", () => {
  it("is cleaned", () => {
    expect(cleanLook({ at: NOW + 9e9, front: { marks: "012012012", off: 7, lr: 55.4, tb: 900 }, back: { marks: "9" }, eye: 9, note: "x".repeat(999), key: 5 }, NOW))
      .toEqual({ at: NOW, front: { marks: "012012012", off: 0, lr: 55 }, back: null, eye: 0, note: "x".repeat(MAX_NOTE), key: "", vendor: "", booth: "" });
    for (const bad of [null, 5, {}, { at: "1" }, { at: -1 }, { at: NaN }]) expect(cleanLook(bad, NOW)).toBeNull();
    expect(cleanLooks({ x: look(CLEAN), "-1": look(CLEAN), __proto__: 1 }, NOW)).toEqual({});
  });
  it("keeps nothing of a photo or of anything else that is no remark", () => {
    expect(JSON.stringify(cleanLook({ ...look(CLEAN), photo: "data:image/jpeg;base64,xx", price: 50 }, NOW))).not.toMatch(/photo|price/);
  });
  it("has a limit, and the newest stay", () => {
    const many = Object.fromEntries(Array.from({ length: MAX_LOOKS + 5 }, (_, i) => [i + 1, look(CLEAN, null, { at: NOW - 1000 + i })]));
    const kept = cleanLooks(many, NOW);
    expect(Object.keys(kept)).toHaveLength(MAX_LOOKS);
    expect(kept[1]).toBeUndefined();
  });
  it("merges by the newest, in either order", () => {
    const a = { 1: look(CLEAN, null, { at: 5 }) }, b = { 1: look(null, null, { at: 9, off: 1 }) };
    expect(mergeLooks(a, b)).toEqual(mergeLooks(b, a));
    expect(isLooked(mergeLooks(a, b)[1])).toBe(false);
    expect(isDone(look(null, null, { none: 1 }))).toBe(true);
  });
});

describe("the answer", () => {
  it("names the cleanest and why", () => {
    const v = rawVerdict([{ id: 1, at: "B07", look: look(side({ 0: 1, 2: 1 }), CLEAN) }, { id: 2, at: "D09", look: look(CLEAN, side({ 8: 1 })) }, { id: 3, at: "E10", look: undefined }])!;
    expect(v).toMatchObject({ kind: "best", ids: [2] });
    expect(v.text).toBe("The one at D09 is the cleanest: nothing on the front, a soft corner on the back, against two soft corners on the front at B07.");
  });
  it("says so when two are equal", () => {
    expect(rawVerdict([{ id: 1, at: "A1", look: look(CLEAN, CLEAN) }, { id: 2, at: "A2", look: look(CLEAN, CLEAN) }])!.text).toBe("The ones at A1 and A2 are equal: you noted nothing on either of them.");
    expect(rawVerdict([{ id: 1, at: "A1", look: look(side({ 0: 1 }), CLEAN) }, { id: 2, at: "A2", look: look(side({ 1: 1 }), CLEAN) }])!).toMatchObject({ kind: "equal", ids: [1, 2] });
  });
  it("lets a measured border tell two apart, but not by a hair", () => {
    const at = (a: number, b: number) => rawVerdict([{ id: 1, at: "A1", look: look(side({}, { lr: a }), CLEAN) }, { id: 2, at: "A2", look: look(side({}, { lr: b }), CLEAN) }])!;
    expect(at(58, 48)).toMatchObject({ kind: "best", ids: [2] });
    expect(at(58, 48).text).toContain("52/48 against 58/42");
    expect(at(52, 49).kind).toBe("equal");
  });
  it("does not set a side nobody saw against one that was seen", () => {
    const v = rawVerdict([{ id: 1, at: "A1", look: look(CLEAN) }, { id: 2, at: "A2", look: look(CLEAN, side({ 4: 2 })) }])!;
    expect(v.kind).toBe("equal");
    expect(v.text).toMatch(/^Going by the front alone/);
    expect(rawVerdict([{ id: 1, at: "A1", look: look(CLEAN, CLEAN) }])).toBeNull();
  });
  it("never sounds like a grade", () => {
    const all = [side({ 0: 2, 1: 1, 4: 2 }, { off: 2 }), side({ 0: 2, 2: 2, 6: 2, 8: 2 })].flatMap((s) => [...sideWords(s), lookWords(look(s, s))]).join(" ");
    expect(all).not.toMatch(/PSA|BGS|gem|mint|grade|\b(9|10)\b/i);
  });
  it("goes by the label for slabs, and then by the eye", () => {
    const s = (id: number, grader: string, grade: string, eye: Look["eye"]) => ({ id, at: `A${id}`, grader, grade, look: look(null, null, { eye }) });
    expect(slabVerdict([s(1, "PSA", "9", 1), s(2, "PSA", "10", 2)])!.ids).toEqual([2]);
    expect(slabVerdict([s(1, "PSA", "9", 1), s(2, "PSA", "10", 3)])!.ids).toEqual([1]);
    expect(slabVerdict([s(1, "PSA", "9", 1), s(2, "PSA", "9", 1)])!.text).toContain("equal: both PSA 9");
    expect(slabVerdict([s(1, "PSA", "9", 1), s(2, "BGS", "9", 1)])!.text).toContain("from different graders");
  });
});

describe("the round", () => {
  const copy = (id: number, booth: string, over: Partial<BestCopy> = {}): BestCopy => ({ ...card({ variant: "Unlimited" }), image_url: "", id, vendorId: id, vendor: `V${id}`, booth, location: "on_floor", status: "available", intent: "for_sale", quantity: 1, lot: null, hold: "", away: null, ...over });
  const booths = Array.from({ length: 10 }, (_, i) => ({ label: `A${i + 1}`, x: i, y: 0 }));
  const round = (copies: BestCopy[]): BestRound => ({ showId: 1, slug: "s", id: 1, kind: "raw", key: "k", title: "", line: "", copies, others: [], otherKind: null, map: { cols: 10, rows: 3, booths, landmarks: [] }, here: "A1", now: 600, crowd: null, live: true, walk: null });
  const order = (r: BestRound, looks = {}, from: string | null = "A1", later: number[] = [], first: number | null = null) => planStops(r, looks, from, later, first).stops.map((s) => s.booth);
  const three = round([copy(1, "A9"), copy(2, "A3"), copy(3, "A6")]);
  it("goes in walking order, and leaves out what was seen, sold or is at home", () => {
    expect(order(three)).toEqual(["A3", "A6", "A9"]);
    expect(order(three, { 3: look(CLEAN) })).toEqual(["A3", "A9"]);
    expect(order(round([copy(1, "A9", { status: "sold" }), copy(2, "A3", { location: "off_site" }), copy(3, "A6")]))).toEqual(["A6"]);
  });
  it("puts off a table, and does not turn somebody round who is on the way", () => {
    expect(order(three, {}, "A1", [2])).toEqual(["A6", "A9", "A3"]);
    expect(order(three, {}, "A1", [], 1)[0]).toBe("A9");
  });
  it("goes to slabs of the company they came from first, then to others for sale, and last to what they cannot buy", () => {
    const slab = (id: number, booth: string, grader: string, over: Partial<BestCopy> = {}) => copy(id, booth, { grader, grade: "10", ...over });
    const r = round([slab(1, "A9", "PSA"), slab(2, "A2", "PSA", { intent: "for_trade" }), slab(3, "A3", "CGC"), slab(4, "A5", "PSA", { status: "reserved" }), slab(5, "A7", "psa", { intent: "sale_or_trade" }), slab(6, "A8", "BGS")]);
    // The others in the order that the way back from the last one gives.
    expect(order(r)).toEqual(["A7", "A9", "A8", "A3", "A2", "A5"]);
    expect(order({ ...r, id: 3 })[0]).toBe("A3");
    expect(order(r, {}, "A1", [5]).at(-1)).toBe("A7");
    expect(order({ ...r, map: null })).toEqual(["A9", "A7", "A3", "A8", "A2", "A5"]);
    // At one table too; one that is held for them can be had.
    const [stop] = planStops(round([slab(1, "A9", "PSA", { vendorId: 1, intent: "for_trade" }), slab(2, "A9", "CGC", { vendorId: 1 }), slab(3, "A9", "PSA", { vendorId: 1, status: "reserved", hold: "held" })]), {}, null, [], null).stops;
    expect(stop.copies.map((c) => c.id)).toEqual([3, 2, 1]);
  });
  it("keeps a table that is not on the map, at the end", () => {
    expect(order(round([copy(1, "TBA"), copy(2, "A3")]))).toEqual(["A3", "TBA"]);
    expect(order({ ...three, map: null })).toHaveLength(3);
  });
  it("keeps a copy that was looked at when it is sold or gone from the case", () => {
    const r = round([copy(1, "A9", { status: "sold" }), copy(2, "A3")]);
    expect(copiesFor(r, {}).map((c) => c.id)).toEqual([2]);
    const seen = copiesFor(r, { 1: look(CLEAN), 7: look(CLEAN, null, { booth: "A5" }), 8: look(CLEAN, null, { key: "another card" }) });
    expect(seen.map((c) => [c.id, c.left])).toEqual([[1, undefined], [2, undefined], [7, true]]);
  });
  it("tells two copies at one table apart, and counts plainly", () => {
    expect([...names([copy(1, "A9"), copy(2, "A9"), copy(3, "A6")]).values()]).toEqual(["A9, copy 1", "A9, copy 2", "A6"]);
    expect(countLine([copy(1, "A9", { quantity: 2 }), copy(3, "A6")])).toBe("3 copies at this show, at 2 tables");
    expect(countLine([copy(1, "A9")])).toBe("One copy at this show");
  });
  it("offers a round for a search only when most of it is one card", () => {
    const other = (id: number) => copy(id, "A1", { name: "Pidgey", card_number: `${id}/102` });
    expect(mostly([copy(1, "A9"), copy(2, "A3"), other(57)])?.id).toBe(1);
    expect(mostly([copy(1, "A9"), copy(2, "A3"), other(57), other(58), other(59)])).toBeNull();
    expect(mostly([copy(1, "A9"), copy(2, "A3", { status: "sold" })])).toBeNull();
    expect(mostly([copy(1, "A9"), copy(2, "A3", { grader: "PSA", grade: "9" })])).toBeNull();
  });
  it("is the same from the copy on the phone", () => {
    const p = (id: number, booth: string, over: Partial<BestCopy> = {}) => ({ ...copy(id, booth, over), show_card_id: id, show_vendor_id: id, vendor_name: `V${id}`, lot: 0, value: null, vendor_id: 9 }) as unknown as PocketCard;
    const show = { show: { slug: "s" }, map: three.map, vendors: [], cards: [p(1, "A9"), p(2, "A3"), p(3, "A6", { variant: "1st Edition" }), p(4, "A5", { grader: "PSA", grade: "8" }), p(5, "A5", { intent: "pc" })] } as unknown as PocketShow;
    const r = pocketRound(show, null, 1, { title: (c) => c.name, line: () => "" })!;
    expect(r.copies.map((c) => c.id)).toEqual([1, 2]);
    expect(r.others.map((o) => o.id)).toEqual([3]);
    expect(r.otherKind).toEqual({ id: 4, count: 1 });
    expect(pocketRound(show, null, 99, { title: () => "", line: () => "" })).toBeNull();
  });
});
