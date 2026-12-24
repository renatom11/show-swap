import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { instantOf } from "@/lib/trade-night/clock";
import {
  addCardsToCase, arriveAtNight, blockTablemate, blockPerson, bringCards, cancelNight, cardGoneTonight, chairIsEmpty, changeMeTonight, createCard, createShow, createWant, getNight, getNightBinder,
  getNightRoom, getNightSetup, joinNight, keepSeat, leaveNight, listBlocked, listNightPeople, listNotifications, nightLine, nightPulse, otherTable, registerForShow, removeFromNight, report,
  runNight, setLocation, setNight, setWantPaused, sitAlone, sitWithFriend, startSet, type NightInput,
} from "./index";
import { NotAllowedError } from "./errors";
import { takeDown } from "./reports";
import { freshDb, makeUser } from "./testkit";

const DAY = "2027-03-06", MIN = 60_000;
const INPUT: NightInput = { day_no: 0, starts: 19 * 60, ends: 21 * 60, place: "Hall B", tables: 6, seats: 4 };
let organizer: User, show: Show, t0: number;
/** Minutes after the start. */
const at = (min: number) => t0 + min * MIN;
const card = (u: User, name: string, over: object = {}) => createCard(u.id, { name, category: "Pokemon", intent: "for_trade", ...over }).id;
const want = (u: User, query: string) => createWant(u.id, { query });
const me = (u: User, min: number) => getNight(show.id, u.id, { now: at(min) })!.me!;
const join = (u: User, min = -10, over: object = {}) => joinNight(u.id, show.id, { name: u.name, ...over }, at(min));
/** Everybody at this person's table, by name. */
const mates = (u: User, min: number) => me(u, min).mates.map((m) => m.name).sort();

beforeEach(() => {
  // The morning of that day. A few rules ask the clock and not the test, and by the real one the show would be over some day.
  vi.useFakeTimers({ now: instantOf({ timezone: "America/New_York" }, DAY, 9 * 60), toFake: ["Date"] });
  freshDb();
  organizer = makeUser("Olive");
  show = createShow(organizer.id, { name: "Spring Show", starts_on: DAY, ends_on: "2027-03-07" });
  t0 = instantOf(show, DAY, INPUT.starts);
  setNight(organizer.id, show.id, INPUT, at(-600));
});

afterEach(() => vi.useRealTimers());

describe("setting it up", () => {
  it("is the organizer's, and says what does not fit", () => {
    const other = makeUser();
    for (const no of [() => setNight(other.id, show.id, INPUT), () => cancelNight(other.id, show.id), () => runNight(other.id, show.id, "end"), () => getNightRoom(other.id, show.id), () => listNightPeople(other.id, show.id), () => getNightSetup(other.id, show.id), () => removeFromNight(other.id, show.id, 1)]) expect(no).toThrow(NotAllowedError);
    const bad = (over: Partial<NightInput>) => () => setNight(organizer.id, show.id, { ...INPUT, ...over }, at(-600));
    expect(bad({ day_no: 2 })).toThrow(/day of the show/);
    expect(bad({ ends: 19 * 60 + 10 })).toThrow(/one round/);
    expect(bad({ ends: 18 * 60 })).toThrow(/8 hours/);
    expect(bad({ seats: 2 })).toThrow(/seats/);
    expect(bad({ tables: 0 })).toThrow(/tables/);
    expect(() => setNight(organizer.id, show.id, { ...INPUT, starts: 1 * 60, ends: 2 * 60 }, at(0))).toThrow(/over already/);
  });
  it("goes past midnight", () => {
    setNight(organizer.id, show.id, { ...INPUT, starts: 23 * 60, ends: 60 }, at(-600));
    expect(getNight(show.id, null, { now: at(5 * 60) })!.info).toMatchObject({ state: "on", round: 3 });
  });
  it("tells those who are in about a new time and when it is off, and nobody else", () => {
    const ana = makeUser("Ana"), gone = makeUser("Gus");
    join(ana, -500); join(gone, -500); leaveNight(gone.id, show.id, at(-490));
    setNight(organizer.id, show.id, { ...INPUT, tables: 8 }, at(-480));
    expect(listNotifications(ana.id)).toHaveLength(0);
    setNight(organizer.id, show.id, { ...INPUT, place: "Hall C" }, at(-480));
    expect(listNotifications(ana.id)[0].text).toBe("The trade night at Spring Show has changed: Saturday, Mar 6, 7 PM to 9 PM, Hall C.");
    cancelNight(organizer.id, show.id, at(-470));
    expect(listNotifications(ana.id)[0].text).toMatch(/cancelled/);
    expect(listNotifications(gone.id)).toHaveLength(0);
    expect(getNight(show.id, ana.id, { now: at(0) })).toBeNull();
  });
});

describe("a round", () => {
  let marcus: User, ana: User, bo: User;
  beforeEach(() => {
    marcus = makeUser("Marcus"); ana = makeUser("Ana"); bo = makeUser("Bo");
    card(marcus, "Umbreon VMAX"); card(marcus, "Lugia"); want(marcus, "gengar");
    card(ana, "Gengar"); card(ana, "Mew", { intent: "for_sale" }); card(ana, "Ditto", { intent: "pc" }); want(ana, "umbreon");
  });
  it("starts by the clock, and says who to talk to, by the name they typed", () => {
    join(marcus, -10, { name: "  Marcus\u202e the  Trader " }); join(ana); join(bo);
    expect(me(ana, -5)).toMatchObject({ status: "here", table: null, cards: 1 });
    const mine = me(ana, 1);
    expect(mine.table).toBeGreaterThan(0);
    expect(mine.start).toBe("Start with Marcus the Trader, who has the Umbreon you want, and wants your Gengar.");
    expect(mine.mates[0]).toMatchObject({ level: 3, theirs: [{ why: "want", mine: "umbreon" }], mine: [{ title: "Gengar", why: "want", mine: "" }] });
    // Only what matters between the two: Lugia is in Marcus's binder and on nobody's phone.
    expect(JSON.stringify(getNight(show.id, ana.id, { now: at(1) }))).not.toContain("Lugia");
    expect(JSON.stringify(getNight(show.id, bo.id, { now: at(1) }))).not.toMatch(/umbreon|gengar/i);
    expect(getNight(show.id, null, { now: at(1) })).toMatchObject({ me: null, people: 3, info: { round: 1, rounds: 5 } });
  });
  it("tells nobody the words of a want, or which set a hole is in", () => {
    want(marcus, "ditto secret words"); // no match
    const hole = makeUser("Hal");
    card(hole, "Machop", { set_name: "Base Set", card_number: "52/102", intent: "pc" });
    startSet(hole.id, (getDb().prepare("SELECT set_key FROM card_slots WHERE set_key <> ''").get() as { set_key: string }).set_key);
    card(ana, "Haunter", { set_name: "Base Set", card_number: "29/102" });
    join(hole); join(ana);
    const seen = me(ana, 1).mates.find((m) => m.name === "Hal")!;
    expect(seen.reason).toBe("needs your Haunter for a set");
    expect(JSON.stringify(seen)).not.toMatch(/"mine":"[^"]/);
    expect(me(hole, 1).mates[0].theirs[0]).toMatchObject({ why: "set", mine: "Base Set" });
  });
  it("seats nobody who has not come", () => {
    join(ana, -300); join(marcus);
    expect(me(ana, -300).status).toBe("coming");
    expect(() => arriveAtNight(ana.id, show.id, at(-200))).toThrow(/Too early/);
    expect(me(marcus, 1).mates).toHaveLength(0);
    // Late: to the table with the reason to talk, in the middle of the round.
    arriveAtNight(ana.id, show.id, at(8));
    expect(mates(marcus, 8)).toEqual(["Ana"]);
  });
  it("keeps cards out that were sold, taken out or left at home", () => {
    const vendor = makeUser("Vault");
    const home = card(vendor, "Umbreon V"), here = card(vendor, "Umbreon ex");
    registerForShow(vendor.id, show.id, "A1");
    addCardsToCase(vendor.id, show.id, [home, here]);
    const entry = getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(home) as { id: number };
    setLocation(vendor.id, entry.id, "off_site");
    join(vendor); join(ana);
    expect(me(ana, 1).mates[0].theirs.map((c) => c.title)).toEqual(["Umbreon ex"]);
    expect(getNightBinder(vendor.id, show.id, at(1)).cards.map((c) => c.card_id)).toEqual([here]);
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE card_id = ?").run(here);
    expect(me(ana, 2).mates[0].theirs).toEqual([]);
  });
  it("offers the ordinary trade proposal for a card in a case at this show, and only under the name of the account", () => {
    const vendor = makeUser("Vault");
    registerForShow(vendor.id, show.id, "A1");
    addCardsToCase(vendor.id, show.id, [card(vendor, "Umbreon ex")]);
    join(vendor); join(ana); join(marcus);
    const deal = () => me(ana, 1).mates.find((m) => m.name !== "Marcus")!.deal;
    expect(deal()).toMatch(/^\/trades\/new\?card=\d+$/);
    expect(me(ana, 1).mates.find((m) => m.name === "Marcus")!.deal).toBeNull();
    changeMeTonight(vendor.id, show.id, { name: "Moth" }, at(1));
    expect(deal()).toBeNull();
    expect(JSON.stringify(me(ana, 1))).not.toContain("Vault");
  });
  it("lets people choose their cards, take one off, and have found what they looked for", () => {
    join(marcus); join(ana);
    const [mew] = getNightBinder(ana.id, show.id, at(1)).cards.filter((c) => c.name === "Mew");
    expect(getNightBinder(ana.id, show.id, at(1)).cards.map((c) => [c.name, c.along])).toEqual([["Gengar", true], ["Mew", false]]);
    const before = nightPulse(show.id, marcus.id, false, at(1))!.v;
    cardGoneTonight(ana.id, show.id, getNightBinder(ana.id, show.id, at(1)).cards[0].card_id, at(1));
    expect(nightPulse(show.id, marcus.id, false, at(1))!.v).not.toBe(before);
    expect(me(ana, 1).start).toBe("Start with Marcus, who has the Umbreon you want.");
    bringCards(ana.id, show.id, [mew.card_id, card(marcus, "Not Ana's")], at(1));
    expect(me(ana, 1).cards).toBe(1);
    setWantPaused(ana.id, me(ana, 1).mates[0].theirs[0].want_id!, true);
    expect(me(ana, 1).mates[0].theirs).toEqual([]);
  });
});

describe("over the evening", () => {
  const crowd = (n: number) => Array.from({ length: n }, (_, i) => { const u = makeUser(`P${i + 1}`); join(u); return u; });
  it("brings new faces every round, and the same pages after a reload", () => {
    const all = crowd(12);
    const met = new Set<string>();
    let again = 0;
    for (const min of [1, 26]) for (const u of all) for (const m of mates(u, min)) { const k = `${u.name}:${m}`; if (met.has(k)) again++; met.add(k); }
    expect(again).toBeLessThanOrEqual(4);
    expect(me(all[0], 27)).toEqual(me(all[0], 28));
  });
  it("keeps friends together, also those who come with a code, and not more than fit", () => {
    const [a, b, c, d] = crowd(12);
    const code = me(a, -5).code;
    sitWithFriend(b.id, show.id, code.toLowerCase(), at(-5));
    for (const min of [1, 27, 52]) expect(mates(a, min)).toContain(b.name);
    expect(me(a, 1).mates.at(-1)).toMatchObject({ name: b.name, friend: true });
    expect(() => changeMeTonight(a.id, show.id, { name: "A", guests: 2 }, at(1))).toThrow(/Up to 3/);
    sitWithFriend(c.id, show.id, code, at(1));
    expect(() => sitWithFriend(d.id, show.id, code, at(1))).toThrow(/Up to 3/);
    expect(() => sitWithFriend(d.id, show.id, "NOPE12", at(1))).toThrow(/code/);
    sitAlone(b.id, show.id, at(1));
    expect(me(a, 1).friends.map((f) => f.name)).toEqual([c.name]);
    const late = makeUser("Late");
    expect(getNight(show.id, late.id, { now: at(5), code })!.friend).toBe(a.name);
    join(late, 5, { with: code });
    expect(me(late, 5).friends).toHaveLength(2);
    // The next round at the latest.
    expect(mates(late, 77)).toEqual(expect.arrayContaining([a.name, c.name]));
  });
  it("counts chairs for friends without a phone", () => {
    const [a] = crowd(5);
    changeMeTonight(a.id, show.id, { name: a.name, guests: 2 }, at(-5));
    expect(mates(a, 1).length).toBeLessThanOrEqual(1);
    expect(getNight(show.id, null, { now: at(1) })!.people).toBe(7);
  });
  it("never seats people who are apart together, whoever blocked whom", () => {
    const [a, b] = crowd(8);
    blockPerson(b.id, a.id);
    for (const min of [1, 26, 51, 76, 101]) { expect(mates(a, min)).not.toContain(b.name); expect(mates(b, min)).not.toContain(a.name); }
  });
  it("a block at the table: gone from each other's phones at once, another table if there is one, and known by tonight's name", () => {
    const real = makeUser("Real Name"), a = makeUser("Ana");
    join(a); join(real, -10, { name: "Moth" });
    sitWithFriend(a.id, show.id, me(real, -5).code, at(-5));
    const moth = me(a, 1).mates[0];
    expect(moth.name).toBe("Moth");
    // The clock of a block is the real one, so the round is what it was.
    getDb().prepare("UPDATE trade_nights SET round_ends = '2099-01-01T00:00:00.000Z', day_no = 30000").run();
    blockTablemate(a.id, moth.person_id);
    const [x, y] = [getNight(show.id, a.id)!.me!, getNight(show.id, real.id)!.me!];
    expect([x.mates, y.mates, x.friends]).toEqual([[], [], []]);
    expect(x.table).not.toBe(y.table);
    expect(listBlocked(a.id).map((p) => p.name)).toEqual(["Moth"]);
    expect(() => blockTablemate(a.id, 999)).toThrow();
  });
  it("somebody who leaves frees the chair, quietly, and may come back", () => {
    setNight(organizer.id, show.id, { ...INPUT, tables: 1, seats: 4 }, at(-600));
    const all = crowd(5);
    const out = all.find((u) => me(u, 1).table === 0)!;
    const [first, ...rest] = all.filter((u) => u !== out);
    leaveNight(first.id, show.id, at(2));
    expect(me(out, 2).table).toBe(1);
    expect(mates(rest[0], 2)).toContain(out.name);
    expect(rest.flatMap((u) => listNotifications(u.id))).toEqual([]);
    join(first, 3);
    expect(me(first, 3).table).toBe(0);
    // Whoever waited sits first in the next round.
    expect(me(first, 26).table).toBe(1);
  });
  it("an empty chair: one of a few can say so, two of many, and the person has the last word", () => {
    const [a, b] = crowd(2);
    const id = me(a, 1).mates[0].person_id;
    chairIsEmpty(a.id, show.id, id, at(1));
    expect(me(b, 1).status).toBe("away");
    expect(me(a, 1).mates).toEqual([]);
    arriveAtNight(b.id, show.id, at(2));
    expect(mates(a, 2)).toEqual([b.name]);
    expect(() => chairIsEmpty(a.id, show.id, id, at(3))).toThrow(/still here/);
    expect(() => chairIsEmpty(a.id, show.id, 999, at(3))).toThrow(/not at your table/);
    setNight(organizer.id, show.id, { ...INPUT, tables: 1, seats: 6 }, at(3));
    const more = Array.from({ length: 3 }, (_, i) => { const u = makeUser(`Q${i}`); join(u, 4); return u; });
    chairIsEmpty(a.id, show.id, id, at(26));
    expect(me(b, 26).status).toBe("here");
    chairIsEmpty(more[0].id, show.id, id, at(26));
    expect(me(b, 26).status).toBe("away");
  });
  it("a kept seat stays while others change, and another table is one tap", () => {
    const all = crowd(12);
    const child = all[4];
    const t = me(child, 1).table;
    keepSeat(child.id, show.id, true, at(1));
    const seen = new Set(mates(child, 1));
    for (const min of [27, 52, 77]) { expect(me(child, min).table).toBe(t); mates(child, min).forEach((m) => seen.add(m)); }
    expect(seen.size).toBeGreaterThan(4);
    otherTable(child.id, show.id, at(78));
    expect(me(child, 78)).toMatchObject({ keep: false });
    expect(me(child, 78).table).not.toBe(t);
    otherTable(child.id, show.id, at(78));
    expect(() => otherTable(child.id, show.id, at(78))).toThrow(/most/);
  });
  it("the organizer can pause, add a round, take somebody off and end it", () => {
    const [a, b] = crowd(6);
    runNight(organizer.id, show.id, "pause", at(10));
    expect(getNight(show.id, a.id, { now: at(60) })!.info).toMatchObject({ state: "paused", round: 1, left: 15 * MIN });
    runNight(organizer.id, show.id, "carry_on", at(60));
    expect(getNight(show.id, a.id, { now: at(76) })!.info.round).toBe(2);
    const { rounds } = getNight(show.id, a.id, { now: at(76) })!.info;
    runNight(organizer.id, show.id, "one_more", at(76));
    expect(getNight(show.id, a.id, { now: at(76) })!.info.rounds).toBe(rounds + 1);
    const id = listNightPeople(organizer.id, show.id, at(76)).find((p) => p.name === b.name)!.id;
    removeFromNight(organizer.id, show.id, id, at(76));
    expect(me(b, 76)).toMatchObject({ status: "removed", mates: [] });
    expect(() => join(b, 77)).toThrow(/organizer/);
    runNight(organizer.id, show.id, "end", at(80));
    expect(getNight(show.id, a.id, { now: at(81) })!.info.state).toBe("over");
    runNight(organizer.id, show.id, "carry_on", at(82));
    expect(getNight(show.id, a.id, { now: at(83) })!.info.state).toBe("over");
  });
  it("can be started before its time by the organizer, not by the clock", () => {
    crowd(3);
    expect(() => runNight(organizer.id, show.id, "start", at(-90))).toThrow(/60 minutes/);
    runNight(organizer.id, show.id, "start", at(-8));
    expect(getNight(show.id, null, { now: at(-7) })!.info).toMatchObject({ state: "on", round: 1, left: 24 * MIN });
  });
  it("shows the room only the names of those who said yes", () => {
    const [a] = crowd(5);
    changeMeTonight(a.id, show.id, { name: "Ash", on_screen: true }, at(0));
    const room = getNightRoom(organizer.id, show.id, at(1));
    expect(room.tables.flatMap((t) => t.names)).toEqual(["Ash"]);
    expect(room.tables.reduce((n, t) => n + t.more, 0)).toBe(4);
    expect(nightPulse(show.id, a.id, true, at(1))).toBeNull();
  });
  it("forgets: cards when it ends, people a day later, and a new evening starts from nothing", () => {
    const [a, b] = crowd(3);
    card(a, "Umbreon");
    const id = me(a, 1).mates[0].person_id;
    expect(getNight(show.id, a.id, { now: at(121) })!.info.state).toBe("over");
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM trade_night_cards").get()).toEqual({ n: 0 });
    expect(me(a, 121).sat_with).toHaveLength(2);
    expect(() => join(b, 122)).toThrow(/over/);
    // Something that happened there can still be reported.
    report(a.id, "night_person", id, "would not stop");
    expect(() => report(makeUser().id, "night_person", id)).toThrow();
    getNight(show.id, null, { now: at(121 + 24 * 60) });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM trade_night_people").get()).toEqual({ n: 0 });
    setNight(organizer.id, show.id, { ...INPUT, day_no: 1 }, at(121 + 24 * 60 - 200));
    expect(getNight(show.id, null, { now: at(24 * 60) })!.info).toMatchObject({ round: 1 });
  });
  it("somebody taken down by the owner loses the name and the chair", () => {
    const [a, b] = crowd(2);
    const other = me(a, 1).mates[0];
    expect(takeDown("night_person", other.person_id, b.id, { title: other.name, where: "", text: "" })).toBe(true);
    expect(listNightPeople(organizer.id, show.id, at(2)).map((p) => [p.name, p.status])).toEqual([["Guest", "removed"], [a.name, "here"]]);
  });
  it("one line for the show page, that writes nothing", () => {
    expect(nightLine(show, null, at(-100))).toEqual({ note: "Saturday, Mar 6, 7 PM to 9 PM, Hall B", mine: false });
    const [a] = crowd(2);
    expect(nightLine(show, a.id, at(3))).toEqual({ note: "Your table for this round", mine: true });
    expect(getDb().prepare("SELECT round FROM trade_nights").get()).toEqual({ round: 0 });
    expect(nightLine(show, a.id, at(130))).toBeNull();
  });
});

describe("the demo's evening", () => {
  it("is under way at any hour, and undoes what a visitor did", () => {
    getDb().prepare("UPDATE trade_nights SET demo = 1").run();
    const u = makeUser("Dee"), guest = makeUser("Visitor");
    card(u, "Umbreon");
    getDb().prepare("INSERT INTO trade_night_people (night_id, user_id, name, code, status, stays, joined_at) VALUES ((SELECT id FROM trade_nights), ?, 'x', 'AAAAAA', 'left', 1, '')").run(u.id);
    for (let h = 0; h < 48; h += 1.3) {
      const view = getNight(show.id, u.id, { now: at(h * 60) })!;
      expect(view.info.state).toBe("on");
      expect(view.info.round).toBeGreaterThanOrEqual(2);
      expect(view.info.round).toBeLessThanOrEqual(5);
      expect(view.me).toMatchObject({ name: "Dee", status: "here", cards: 1, table: 1 });
    }
    join(guest, 3000);
    expect(mates(guest, 3000)).toEqual(["Dee"]);
    runNight(organizer.id, show.id, "end", at(3001));
    expect(getNight(show.id, u.id, { now: at(3001) })!.info.state).toBe("over");
    const later = getNight(show.id, guest.id, { now: at(3012) })!;
    expect([later.info.state, later.me]).toEqual(["on", null]);
    expect(() => cancelNight(organizer.id, show.id, at(3012))).toThrow(/demo/);
  });
});

describe("200 people", () => {
  it("are seated in one go, by a server with one thread", () => {
    const db = getDb();
    setNight(organizer.id, show.id, { ...INPUT, tables: 40, seats: 6 }, at(-600));
    const names = ["Umbreon", "Gengar", "Lugia", "Mew", "Snorlax", "Eevee", "Pikachu", "Rayquaza", "Lapras", "Scyther"];
    const users = Array.from({ length: 200 }, (_, i) => {
      const id = Number(db.prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, 'x', '')").run(`x${i}@example.com`, `N${i}`).lastInsertRowid);
      for (let k = 0; k < 20; k++) card({ id } as User, `${names[(i * 3 + k * 7) % 10]} ${k}`);
      want({ id } as User, `${names[(i * 7) % 10]} ${i % 20}`);
      return id;
    });
    for (const id of users) joinNight(id, show.id, { name: `N${id}` }, at(-10));
    const start = performance.now();
    getNight(show.id, users[0], { now: at(1) });
    const ms = performance.now() - start;
    if (process.env.SIMULATE) console.log(`200 people, 4000 cards, read and seated in ${Math.round(ms)} ms`);
    expect(ms).toBeLessThan(3000);
    expect(getNightRoom(organizer.id, show.id, at(1)).waiting).toBe(0);
    if (process.env.SIMULATE) { const s = performance.now(); for (let i = 0; i < 100; i++) nightPulse(show.id, users[i], false, at(2)); console.log("one poll", (performance.now() - s) / 100, "ms"); }
  }, 60_000);
});
