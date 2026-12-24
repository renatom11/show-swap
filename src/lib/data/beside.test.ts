import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Card, User } from "@/lib/types";
import {
  addCardsToCase, besideAt, besidePicks, besideSubject, blockPerson, coverSlab, createCard, createShow, getCase, getRegistration, getShow, hasSlabs, registerForShow, setCardEyes, setCaseEyes, setLocation, setShowHours, setStatus, tapAway,
} from "./index";
import { freshDb, makeUser } from "./testkit";

const NOON = new Date("2026-06-10T12:00:00Z");
let sam: User, raw: Card, showId: number, tables: User[];
const show = () => getShow(showId)!;
const own = (who: User, over: object = {}) => createCard(who.id, { name: "Chansey", category: "Pokemon", set_name: "Base Set", card_number: "3/102", year: 1999, variant: "Holo Unlimited", ...over });
const put = (who: User, over: object = {}) => {
  const card = own(who, { grader: "PSA", grade: "8", ...over });
  addCardsToCase(who.id, showId, [card.id]);
  return getCase(getRegistration(who.id, showId)!.id).find((e) => e.id === card.id)!.show_card_id;
};
const booths = (viewer: number | null = sam.id, seed = 0) => besideAt(show(), { card: raw, whole: false }, viewer, seed).tables.map((t) => t.booth);

beforeEach(() => {
  vi.useFakeTimers({ now: NOON, toFake: ["Date"] });
  freshDb();
  sam = makeUser("Sam");
  tables = ["Ann", "Bo", "Cy", "Di", "Ed"].map(makeUser);
  showId = createShow(tables[0].id, { name: "Hall", starts_on: "2026-06-10", ends_on: "2026-06-10", timezone: "UTC" }).id;
  tables.forEach((t, i) => registerForShow(t.id, showId, `A${i + 1}`));
  raw = own(sam);
});
afterEach(() => vi.useRealTimers());

describe("next to one in a slab", () => {
  it("names the best match first, three tables at most, one slab each", () => {
    put(tables[0], { name: "Onix", card_number: "56/102", variant: "Unlimited" });
    put(tables[1], { name: "Mewtwo", card_number: "10/102" });
    put(tables[2]);
    put(tables[2], { name: "Mewtwo", card_number: "10/102" });
    put(tables[3], { name: "Abra", card_number: "43/102", variant: "Unlimited" });
    const b = besideAt(show(), { card: raw, whole: false }, sam.id);
    expect(b.tables.map((t) => [t.booth, t.name, t.tier])).toEqual([["A3", "Chansey", 1], ["A2", "Mewtwo", 2], [expect.stringMatching(/A1|A4/), expect.any(String), 3]]);
    expect(b).toMatchObject({ same: 1, set: 3 });
    // A table, a booth and what to ask for: nothing a thief could use, and nothing about money.
    expect(Object.keys(b.tables[0]).sort()).toEqual(["booth", "company", "good", "name", "paces", "tier", "vendor", "way"]);
    expect(JSON.stringify(b)).not.toMatch(/PSA 8|cents|cert/);
  });
  it("leaves out what is on hold, sold, personal, behind the case, at home, altered, raw or under a note", () => {
    const [ann] = tables;
    setStatus(ann.id, put(ann), "reserved");
    setStatus(ann.id, put(ann), "sold");
    setLocation(ann.id, put(ann), "behind_case");
    setLocation(ann.id, put(ann), "off_site");
    put(ann, { intent: "pc" });
    put(ann, { grade: "Authentic Altered" });
    put(ann, { grader: "", grade: "", condition: "NM" });
    coverSlab(ann.id, put(ann));
    expect(booths()).toEqual([]);
    expect(hasSlabs(show(), true)).toBe(false);
    put(ann);
    expect(booths()).toEqual(["A1"]);
    expect(hasSlabs(show(), true)).toBe(true);
    expect(hasSlabs(show(), false)).toBe(false);
  });
  it("sends nobody to a table that is away, said no looks, is blocked or paused, or is their own", () => {
    const ids = tables.map((t) => put(t));
    const all = () => { const b = besideAt(show(), { card: raw, whole: false }, sam.id); return b.same; };
    expect(all()).toBe(5);
    tapAway(tables[0].id, showId, { op: "away", minutes: 10, tap: "t", ageMs: 0 });
    expect(all()).toBe(4);
    setCaseEyes(tables[1].id, showId, false);
    expect(all()).toBe(3);
    setCardEyes(tables[2].id, ids[2], false);
    expect(all()).toBe(2);
    blockPerson(tables[3].id, sam.id);
    expect(booths()).toEqual(["A5"]);
    expect(besideAt(show(), { card: raw, whole: false }, tables[4].id).tables.map((t) => t.booth)).not.toContain("A5");
    setCaseEyes(tables[1].id, showId, true);
    expect(all()).toBe(2);
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE user_id = ?").run(tables[4].id);
    expect(booths()).toEqual(["A2"]);
  });
  it("only while the doors are open", () => {
    put(tables[0]);
    setShowHours(tables[0].id, showId, [{ opens: 9 * 60, closes: 17 * 60 }]);
    const at = (h: string) => besideAt(show(), { card: raw, whole: false }, sam.id, 0, new Date(`2026-06-10T${h}:00Z`)).tables.length;
    expect([at("08:59"), at("09:00"), at("16:59"), at("17:00")]).toEqual([0, 1, 1, 0]);
    expect(besideAt(show(), { card: raw, whole: false }, sam.id, 0, new Date("2026-06-11T12:00:00Z")).tables).toEqual([]);
  });
  it("shares visitors out between equally good tables, and gives one person the same answer again", () => {
    for (const t of tables) put(t);
    const firsts = Array.from({ length: 500 }, (_, i) => booths(null, i + 1)[0]), by = tables.map((_, i) => firsts.filter((f) => f === `A${i + 1}`).length);
    for (const n of by) { expect(n).toBeGreaterThan(50); expect(n).toBeLessThan(160); }
    expect(booths(null, 7)).toEqual(booths(null, 7));
  });
  it("writes nothing", () => {
    put(tables[0]);
    booths();
    const changes = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n, before = changes();
    booths();
    besidePicks(show(), "chansey");
    expect(changes()).toBe(before);
  });
});

describe("saying which card it is", () => {
  it("offers each printing once without its table, and the set for a card that nobody lists", () => {
    const id = put(tables[0]);
    put(tables[1]);
    put(tables[2], { variant: "Holo 1st Edition" });
    const { cards, sets } = besidePicks(show(), "chansey base set");
    expect(cards.map((c) => c.line)).toEqual(expect.arrayContaining(["Base Set · #3/102 · Holo Unlimited", "Base Set · #3/102 · Holo 1st Edition"]));
    expect(cards).toHaveLength(2);
    expect(JSON.stringify([cards, sets])).not.toMatch(/Ann|Bo|Cy|A1|PSA/);
    expect(besidePicks(show(), "lass base set")).toMatchObject({ cards: [], sets: [{ name: "Base Set" }] });
    expect(besidePicks(show(), " ")).toEqual({ cards: [], sets: [] });
    expect(besideAt(show(), besideSubject(show(), id, true)!, null).tables.every((t) => t.tier === 3)).toBe(true);
    expect(besideSubject(show(), 999_999, false)).toBeNull();
  });
});
