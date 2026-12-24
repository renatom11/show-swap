// "Before the doors": when it is, what it is made of, and what it must not say about anybody.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { MAX_TABLES } from "@/lib/before/round";
import type { ShowInput } from "./shows";
import type { User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, beenBefore, beforeDoors, beforeNote, beforePage, blockPerson, caseForArrival, confirmReservation, createShow, createWant, dealersTakingPart, getOverlap, getRegistration, getShow,
  registerForShow, requestBring, requestReservation, saveBuying, saveImport, setDealerDoors, setLocation, setShowHours, showTable,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

let org: User, me: User, them: User, show: number;
/** 8:20 AM on the first day in Detroit, where the doors open at ten. */
const MORNING = "2027-01-16T13:20:00.000Z", YEAR_AGO = "2026-01-01T00:00:00.000Z";
const make = (o: Partial<ShowInput> = {}, hours: (number | null)[] = [600, 540]) => {
  const s = createShow(org.id, { name: "Expo", starts_on: "2027-01-16", ends_on: "2027-01-17", timezone: "America/Detroit", ...o });
  setShowHours(org.id, s.id, hours.map((opens) => ({ opens, closes: null })));
  return s.id;
};
const at = (iso: string, id = show) => { const b = beforeDoors(getShow(id)!, iso); return b && [b.state, b.day]; };
type Row = Parameters<typeof imported>[0];
function put(u: User, rows: Row[], id = show): Map<string, number> {
  const ids = saveImport(u.id, "collectr", rows.map((r) => imported({ category: "Pokemon", set_name: "Jungle", market_cents: 5000, ...r }))).cardIds;
  addCardsToCase(u.id, id, ids);
  return new Map((getDb().prepare("SELECT c.name, sc.id FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ? AND sv.show_id = ?").all(u.id, id) as { name: string; id: number }[]).map((r) => [r.name, r.id]));
}
const reg = (u: User, id = show) => getRegistration(u.id, id)!.id;
const view = (u: User = me, iso = MORNING) => beforePage(u.id, show, iso)!.view!;
const stop = (u: User, of: User) => view(u).tables.find((t) => t.id === reg(of));
/** People who have a card of `me` on their walk since before the window. */
function customers(n: number, card: number, from = 0): User[] {
  return Array.from({ length: n }, (_, i) => {
    const p = makeUser(`Person ${from + i}`);
    addToWalk(p.id, card);
    getDb().prepare("UPDATE walk_cards SET saved_at = ? WHERE user_id = ?").run(YEAR_AGO, p.id);
    return p;
  });
}

/** Three weeks before the show: everybody signs up and asks for cards then. */
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-26T17:00:00Z"), toFake: ["Date"] });
  freshDb();
  [org, me, them] = ["Org", "Me", "Them"].map((n) => makeUser(n));
  show = make();
  registerForShow(me.id, show, "A1"); registerForShow(them.id, show, "B1");
});

afterEach(() => vi.useRealTimers());

describe("when it is", () => {
  it("runs from the evening before to the doors, and from five on every other morning, on the show's clock", () => {
    expect(at("2027-01-15T21:59:00Z")).toEqual(["later", "2027-01-16"]);
    expect(at("2027-01-15T22:00:00Z")).toEqual(["on", "2027-01-16"]);
    expect(at("2027-01-16T14:59:59Z")).toEqual(["on", "2027-01-16"]);
    expect(at("2027-01-16T15:00:00Z")).toEqual(["open", "2027-01-16"]);
    expect(at("2027-01-17T03:00:00Z")).toEqual(["open", "2027-01-16"]);
    // Day two opens an hour earlier.
    expect(at("2027-01-17T09:59:00Z")).toEqual(["later", "2027-01-17"]);
    expect(at("2027-01-17T10:00:00Z")).toEqual(["on", "2027-01-17"]);
    expect(at("2027-01-17T14:00:00Z")).toEqual(["open", "2027-01-17"]);
    expect(at("2027-01-18T12:00:00Z")).toBeNull();
  });
  it("is another moment in another place, and right on the night the clocks change", () => {
    const west = make({ timezone: "America/Los_Angeles" }), spring = make({ starts_on: "2027-03-14", ends_on: "2027-03-14" }, [600]);
    expect(at("2027-01-16T15:30:00Z", west)).toEqual(["on", "2027-01-16"]);
    expect(at("2027-01-16T18:00:00Z", west)).toEqual(["open", "2027-01-16"]);
    expect(beforeDoors(getShow(spring)!, "2027-03-14T12:00:00Z")).toMatchObject({ from: Date.parse("2027-03-13T22:00:00Z"), until: Date.parse("2027-03-14T14:00:00Z") });
  });
  it("says that it guesses when nobody said when the doors open", () => {
    const quiet = make({}, [null]);
    expect(beforeDoors(getShow(quiet)!, MORNING)).toMatchObject({ state: "on", said: false, until: Date.parse("2027-01-16T14:00:00Z") });
  });
  it("is never on at the demo show that is always open, and is an example at the coming one", () => {
    getDb().prepare("UPDATE show_hours SET demo = 1 WHERE show_id = ?").run(show);
    expect(at(MORNING)![0]).toBe("open");
    getDb().prepare("UPDATE show_hours SET demo = 2 WHERE show_id = ?").run(show);
    expect(beforeDoors(getShow(show)!, "2027-01-01T12:00:00Z")).toMatchObject({ state: "on", example: true, at: Date.parse(MORNING) });
    expect(beforeDoors(getShow(show)!, MORNING)).toMatchObject({ state: "on", example: false });
    expect(at("2027-01-16T15:00:00Z")![0]).toBe("open");
  });
  it("is one line for vendors while it is on, and no page for anybody else", () => {
    expect(beforeNote(getShow(show)!, MORNING)).toMatchObject({ example: false });
    expect(beforeNote(getShow(show)!, "2027-01-16T16:00:00Z")).toBeNull();
    expect(beforePage(org.id, show, MORNING)).toBeNull();
    expect(beforePage(me.id, show, "2027-01-16T16:00:00Z")!.view).toBeNull();
  });
});

describe("the round", () => {
  it("puts the table first where both have what the other looks for", () => {
    const other = makeUser("Other"); registerForShow(other.id, show, "C1");
    put(me, [{ name: "Vaporeon" }, { name: "Scyther" }]); put(them, [{ name: "Lugia", set_name: "Neo Genesis" }]); put(other, [{ name: "Mew" }]);
    createWant(other.id, { query: "scyther" }); createWant(them.id, { query: "vaporeon" }); createWant(me.id, { query: "lugia" });
    expect(view().tables.map((t) => [t.name, t.reason, t.get.map((c) => c.name), t.bring.map((c) => c.name)])).toEqual([["Them", "both", ["Lugia"], ["Vaporeon"]], ["Other", "they", [], ["Scyther"]]]);
    // Reference values with who says so.
    expect(view().tables[0].bring[0].value).toEqual({ cents: 5000, source: "import" });
  });
  it("goes by what they say they buy, and not for one small card of a kind", () => {
    put(me, [{ name: "Vaporeon", market_cents: 2000 }]);
    saveBuying(them.id, { says: { kinds: ["pokemon:old"] } });
    expect(view().tables).toEqual([]);
    put(me, [{ name: "Scyther", market_cents: 2000 }, { name: "Rattata", market_cents: 50 }]);
    expect(stop(me, them)).toMatchObject({ reason: "they", bring: [{ name: "Vaporeon" }, { name: "Scyther" }] });
    // They have one already.
    put(them, [{ name: "Scyther" }]);
    expect(view().tables).toEqual([]);
    saveBuying(them.id, { says: { kinds: ["pokemon:old"], when: "closing" } });
    put(me, [{ name: "Jolteon" }, { name: "Flareon" }]);
    expect(view().tables).toEqual([]);
  });
  it("sends nobody across the hall for one small card of a sort they buy", () => {
    saveBuying(me.id, { says: { kinds: ["pokemon:old"], names: ["1st Edition"] } });
    put(them, [{ name: "Dark Arbok", variant: "1st Edition", market_cents: 1100 }]);
    expect(view().tables).toEqual([]);
    put(them, [{ name: "Dark Dragonite", variant: "1st Edition", market_cents: 1200 }]);
    expect(stop(me, them)).toMatchObject({ reason: "mine", get: [{ name: "Dark Dragonite" }, { name: "Dark Arbok" }] });
  });
  it("never has a card that is held, asked for, on its way to somebody, at home or in the collection", () => {
    const mine = put(me, [{ name: "Vaporeon" }]), theirs = put(them, [{ name: "Lugia" }, { name: "Mew" }]), fan = makeUser("Fan");
    createWant(me.id, { query: "lugia" }); createWant(them.id, { query: "vaporeon" });
    expect(stop(me, them)!.reason).toBe("both");
    const r = requestReservation(fan.id, theirs.get("Lugia")!);
    expect(stop(me, them)!.get).toEqual([]);
    confirmReservation(them.id, r.id);
    expect(stop(me, them)!.get).toEqual([]);
    requestReservation(fan.id, mine.get("Vaporeon")!);
    expect(view().tables).toEqual([]);
    createWant(me.id, { query: "mew" });
    expect(stop(me, them)!.reason).toBe("mine");
    setLocation(them.id, theirs.get("Mew")!, "off_site");
    expect(view().tables).toEqual([]);
  });
  it("leaves out tables closed to this vendor, from either side, taken down, or full of nothing but silence", () => {
    put(them, [{ name: "Lugia" }]); createWant(me.id, { query: "lugia" });
    expect(view().tables).toHaveLength(1);
    blockPerson(them.id, me.id);
    expect(view()).toMatchObject({ tables: [], welcoming: [] });
    getDb().exec("DELETE FROM blocks"); blockPerson(me.id, them.id);
    expect(view().tables).toEqual([]);
    getDb().exec("DELETE FROM blocks"); getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?").run(reg(them));
    expect(view().tables).toEqual([]);
    expect(beforePage(them.id, show, MORNING)!.view).toBeNull();
  });
  it("fills an empty round with a card of one's own kind at a table of something else, and only then", () => {
    put(me, Array.from({ length: 12 }, (_, i) => ({ name: `Holo ${i}` })));
    put(them, [...Array.from({ length: 12 }, (_, i) => ({ name: `Guard ${i}`, category: "Basketball", set_name: "Prizm", year: 2020 })), { name: "Lugia" }]);
    expect(stop(me, them)).toMatchObject({ reason: "fits", get: [{ name: "Lugia" }], bring: [] });
  });
  it("fits the minutes with a map and without one, for a table with two booths and one with none", () => {
    for (let i = 0; i < 12; i++) { const v = makeUser(`V${i}`); registerForShow(v.id, show, i === 0 ? "" : i === 1 ? "C2, C3" : `C${i + 2}`); put(v, [{ name: `Lugia ${i}` }]); }
    createWant(me.id, { query: "lugia" });
    const plain = view().rounds;
    expect(plain.map((r) => r.stops.length)).toEqual([2, 4, 8]);
    for (const r of plain) expect(r.minutes).toBeLessThanOrEqual(r.budget);
    const booths = Array.from({ length: 14 }, (_, i) => ({ label: i === 0 ? "A1" : `C${i + 1}`, x: i * 2, y: 2 }));
    getDb().prepare("INSERT INTO show_maps (show_id, layout, updated_at) VALUES (?, ?, 'x')").run(show, JSON.stringify({ cols: 30, rows: 6, booths, landmarks: [{ kind: "entrance", x: 0, y: 5, w: 2, h: 1 }] }));
    const mapped = view().rounds;
    expect(mapped[0].stops.length).toBeLessThanOrEqual(2);
    expect(mapped[2].stops.length).toBe(MAX_TABLES);
    for (const r of mapped) expect(r.minutes).toBeLessThanOrEqual(r.budget);
    expect(new Set(mapped[2].stops.map((s) => s.id)).size).toBe(MAX_TABLES);
    expect(mapped.flatMap((r) => r.stops).some((s) => s.label === "C2")).toBe(true);
  });
  it("is quick with 2,000 cards", () => {
    put(me, Array.from({ length: 2000 }, (_, i) => ({ name: `Card ${i}`, card_number: String(i), market_cents: 1000 + i })));
    saveBuying(them.id, { says: { kinds: ["pokemon:old"] } });
    view();
    const from = performance.now();
    expect(stop(me, them)!.bring.map((c) => c.name)).toEqual(["Card 1999", "Card 1998", "Card 1997", "Card 1996"]);
    expect(performance.now() - from).toBeLessThan(400);
  });
});

describe("what it says about people", () => {
  const reasons = () => view().tables.map((t) => [t.reason, ...t.get.map((c) => c.why)]);
  let mine: number;
  beforeEach(() => { mine = put(me, [{ name: "Vaporeon" }]).get("Vaporeon")!; put(them, [{ name: "Lugia" }]); });
  it("says nothing for one or two customers, and says three as a crowd", () => {
    customers(5, mine, 10);
    const people = customers(3, mine);
    for (const [i, p] of people.entries()) { expect(reasons(), `${i}`).toEqual([]); createWant(p.id, { query: "lugia", show_id: show }); }
    expect(reasons()).toEqual([["customers", "3 or more of your customers"]]);
    const [four] = customers(1, mine, 30); createWant(four.id, { query: "lugia", show_id: show });
    // One more is no news.
    expect(reasons()).toEqual([["customers", "3 or more of your customers"]]);
    expect(JSON.stringify(view())).not.toMatch(/Person/);
  });
  it("says nothing when it would be nearly all of them: the vendor knows who they are", () => {
    for (const p of customers(3, mine)) createWant(p.id, { query: "lugia", show_id: show });
    expect(reasons()).toEqual([]);
    customers(2, mine, 10);
    expect(reasons()).toEqual([]);
    customers(1, mine, 20);
    expect(reasons()).toHaveLength(1);
  });
  it("does not move when somebody is blocked, or comes in, after it has begun", () => {
    customers(5, mine, 10);
    const people = customers(3, mine);
    for (const p of people.slice(0, 2)) createWant(p.id, { query: "lugia", show_id: show });
    const late = makeUser("Late"); addToWalk(late.id, mine); createWant(late.id, { query: "lugia", show_id: show });
    getDb().prepare("UPDATE walk_cards SET saved_at = '2027-01-16T13:00:00.000Z' WHERE user_id = ?").run(late.id);
    expect(reasons()).toEqual([]);
    createWant(people[2].id, { query: "lugia", show_id: show });
    expect(reasons()).toHaveLength(1);
    blockPerson(me.id, people[0].id);
    getDb().exec("UPDATE blocks SET at = '2027-01-16T13:10:00.000Z'");
    expect(reasons()).toHaveLength(1);
    getDb().exec("UPDATE blocks SET at = '2026-02-01T00:00:00.000Z'");
    expect(reasons()).toEqual([]);
  });
  it("does not count people who have nothing to do with this vendor", () => {
    customers(6, mine);
    for (let i = 0; i < 5; i++) createWant(makeUser(`Stranger ${i}`).id, { query: "lugia", show_id: show });
    expect(reasons()).toEqual([]);
  });
  it("names a person only for what they asked this vendor themselves", () => {
    const fan = makeUser("Casey"), away = put(me, [{ name: "Mew" }]).get("Mew")!;
    put(them, [{ name: "Mew" }]);
    setLocation(me.id, away, "off_site");
    requestBring(fan.id, away, {}, "2027-01-10T12:00:00.000Z");
    expect(reasons()).toEqual([]);
    getDb().exec("UPDATE bring_requests SET status = 'staying'");
    expect(reasons()).toEqual([["asked", "Casey asked you for one"]]);
    // The table that has it learns nothing of it.
    expect(JSON.stringify(view(them))).not.toMatch(/Casey/);
    blockPerson(fan.id, me.id);
    expect(reasons()).toEqual([]);
  });
});

describe("what a table says to dealers", () => {
  beforeEach(() => { put(me, [{ name: "Vaporeon" }]); put(them, [{ name: "Lugia" }]); createWant(me.id, { query: "lugia" }); createWant(them.id, { query: "vaporeon" }); });
  it("shows a welcome and its line, on the round and beside it", () => {
    setDealerDoors(them.id, show, { welcome: "yes", line: "  Deal on lots\nuntil 9 " }, MORNING);
    expect(stop(me, them)).toMatchObject({ welcome: true, line: "Deal on lots until 9" });
    const quiet = makeUser("Quiet"); registerForShow(quiet.id, show, "C9"); setDealerDoors(quiet.id, show, { welcome: "yes" }, MORNING);
    expect(view().welcoming).toMatchObject([{ name: "Quiet", booth: "C9", line: "" }]);
  });
  it("takes a table off everybody's round, and off the list one dealer shows another, until the doors open", () => {
    setDealerDoors(them.id, show, { welcome: "no", line: "x" }, MORNING);
    expect(view()).toMatchObject({ tables: [], welcoming: [] });
    const o = getOverlap(me.id, reg(them), MORNING)!;
    expect(o.closed).toBe("They would rather not deal before the doors open");
    expect(() => showTable(me.id, reg(them), { booth: o.here.map((c) => c.show_card_id!), bag: [] }, MORNING)).toThrow(/rather not/);
    expect(getOverlap(me.id, reg(them), "2027-01-16T15:00:00Z")!.closed).toBeNull();
    // Visitors hear nothing of it.
    expect(getOverlap(makeUser("Fan").id, reg(them), MORNING)!.closed).toBeNull();
    // Theirs is still there.
    expect(stop(them, me)!.reason).toBe("both");
  });
  it("carries no price, and nothing long", () => {
    expect(() => setDealerDoors(me.id, show, { welcome: "yes", line: "80% of comps" }, MORNING)).toThrow(/prices/);
    expect(() => setDealerDoors(me.id, show, { welcome: "yes", line: "a".repeat(81) }, MORNING)).toThrow(/80/);
    expect(() => setDealerDoors(org.id, show, { welcome: "yes" }, MORNING)).toThrow(/vendors/);
    expect(() => setDealerDoors(me.id, show, { welcome: "yes" }, "2027-02-01T12:00:00Z")).toThrow(/over/);
  });
  it("tells the organizer a number from three tables on, their own not counted", () => {
    const more = ["C1", "C2"].map((b) => { const v = makeUser(b); registerForShow(v.id, show, b); return v; });
    registerForShow(org.id, show, "D1"); setDealerDoors(org.id, show, { welcome: "yes" }, MORNING);
    setDealerDoors(me.id, show, { welcome: "yes" }, MORNING); setDealerDoors(them.id, show, { welcome: "no" }, MORNING); setDealerDoors(more[0].id, show, { welcome: "yes" }, MORNING);
    expect(dealersTakingPart(org.id, show)).toBeNull();
    beenBefore(more[1].id, show, [{ id: reg(me), been: true }], MORNING);
    expect(dealersTakingPart(org.id, show)).toBe(3);
    expect(dealersTakingPart(me.id, show)).toBeNull();
  });
});

describe("tables that were seen to", () => {
  it("are shared by a table's people, can be put back, and start afresh the next day", () => {
    put(them, [{ name: "Lugia" }]); createWant(me.id, { query: "lugia" });
    expect(beenBefore(me.id, show, [{ id: reg(them), been: true }, { id: 9999, been: true }, { id: reg(me), been: true }], MORNING)).toEqual([reg(them)]);
    expect(view()).toMatchObject({ tables: [], been: [{ name: "Them" }] });
    // With more to see, a table that was seen to keeps its place, and the page leaves it out.
    const other = makeUser("Other"); registerForShow(other.id, show, "C1"); put(other, [{ name: "Lugia ex" }]);
    expect(view().rounds.at(-1)!.stops.map((s) => s.id)).toEqual([reg(them), reg(other)]);
    beenBefore(me.id, show, [{ id: reg(other), been: true }], MORNING);
    expect(view().rounds.at(-1)!.stops).toEqual([]);
    expect(view(me, "2027-01-17T12:00:00Z")).toMatchObject({ been: [], tables: [{ name: "Them" }, { name: "Other" }] });
    beenBefore(me.id, show, [{ id: reg(them), been: false }], MORNING);
    expect(view().tables).toHaveLength(2);
  });
});

it("offers the case for a card bought at this show, once", () => {
  const theirs = put(them, [{ name: "Lugia" }]).get("Lugia")!, [card] = saveImport(me.id, "generic", [imported({ name: "Lugia" })]).cardIds;
  expect(caseForArrival(me.id, card, MORNING)).toBeNull();
  getDb().prepare("INSERT INTO handovers (from_id, to_id, new_card_id, show_card_id, show_id, status, sold_at, created_at) VALUES (?, ?, ?, ?, ?, 'done', 'x', ?)").run(them.id, me.id, card, theirs, show, MORNING);
  expect(caseForArrival(me.id, card, MORNING)).toMatchObject({ name: "Expo" });
  expect(caseForArrival(them.id, card, MORNING)).toBeNull();
  addCardsToCase(me.id, show, [card]);
  expect(caseForArrival(me.id, card, MORNING)).toBeNull();
});
