import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import { LAST_CALL_PHRASE } from "@/lib/last-call";
import type { Show, User } from "@/lib/types";
import {
  LOOKS_KEPT_DAYS, acceptTrade, addCardsToCase, addToWalk, callLimit, calledIds, confirmReservation, createShow, createWant, doorsNow, getCase, getLastCall, getRegistration,
  getShowHours, getWalk, lastCallPicker, listNotifications, packList, passBooth, proposeTrade, pruneLooks, recordLook, registerForShow, requestReservation, saveImport,
  saveLastCall, saveShowMap, setLocation, setShowHours, setStatus, setWalkHere, startSet, sweepLastCall, updateShow,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

// UTC, so a time in a test is the time on the show's clock.
const ZONE = "UTC";
const day = (n = 0) => new Date(Date.parse(`${showToday(ZONE)}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const at = (time: string, n = 0) => `${day(n)}T${time}:00.000Z`;
let organizer: User, fan: User, show: Show;

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org");
  fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: day(), ends_on: day(1), timezone: ZONE });
  setShowHours(organizer.id, show.id, [{ opens: 600, closes: 1020 }, { opens: 600, closes: 960 }]);
});

type Item = string | (Partial<Parameters<typeof imported>[0]> & { name: string });
function vendor(name: string, booth: string, cards: Item[]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  const { cardIds } = saveImport(user.id, "generic", cards.map((c) => imported(typeof c === "string" ? { name: c } : c)));
  addCardsToCase(user.id, show.id, cardIds, "on_floor");
  getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(user.id);
  const id = Object.fromEntries(getCase(getRegistration(user.id, show.id)!.id).map((e) => [e.name, e.show_card_id])) as Record<string, number>;
  return { user, id, at: getRegistration(user.id, show.id)!.id };
}
function withMap() {
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
}
const alerts = (u: User) => listNotifications(u.id).filter((n) => n.kind === "last-call");

describe("door times", () => {
  it("belong to the organizer and have to make sense", () => {
    expect(getShowHours(show)).toEqual([{ opens: 600, closes: 1020 }, { opens: 600, closes: 960 }]);
    expect(() => setShowHours(fan.id, show.id, [])).toThrow("Only the organizer");
    expect(() => setShowHours(organizer.id, show.id, [{ opens: 600, closes: 600 }])).toThrow("close after they open");
    expect(() => setShowHours(organizer.id, show.id, [{ opens: 1440, closes: null }])).toThrow("real door times");
    // A third day of a two-day show is dropped.
    setShowHours(organizer.id, show.id, [{ opens: 540, closes: null }, { opens: null, closes: null }, { opens: 1, closes: 2 }]);
    expect(getShowHours(show)).toEqual([{ opens: 540, closes: null }, { opens: null, closes: null }]);
  });
  it("follow the show when its dates move", () => {
    updateShow(organizer.id, show.id, { name: show.name, starts_on: day(7), ends_on: day(8), timezone: ZONE });
    const moved = { ...show, starts_on: day(7), ends_on: day(8) };
    expect(doorsNow(moved, at("12:00", 8))).toMatchObject({ closes: 960, left: 240 });
  });
  it("say how long is left, and nothing when nobody has said", () => {
    expect(doorsNow(show, at("09:00"))).toMatchObject({ state: "before", left: 480 });
    expect(doorsNow(show, at("16:25"))).toMatchObject({ state: "open", left: 35, closes_at: Date.parse(at("17:00")) });
    expect(doorsNow(show, at("17:00"))).toMatchObject({ state: "closed", left: 0 });
    expect(doorsNow(show, at("16:25", 5))).toBeNull();
    setShowHours(organizer.id, show.id, []);
    expect(doorsNow(show, at("23:00"))).toMatchObject({ state: "open", left: null, closes_at: null });
  });
  it("never run out in the demo, at any minute of the day, until somebody sets other times", () => {
    getDb().prepare("UPDATE show_hours SET demo = 1").run();
    for (let m = 0; m < 1440; m += 7) {
      const d = doorsNow(show, new Date(Date.parse(day()) + m * 60_000))!;
      expect(d.state).toBe("open");
      expect(d.left).toBeGreaterThanOrEqual(35);
      expect(d.left).toBeLessThanOrEqual(95);
    }
    setShowHours(organizer.id, show.id, getShowHours(show));
    expect(doorsNow(show, at("03:00"))!.demo).toBe(true);
    setShowHours(organizer.id, show.id, [{ opens: 600, closes: 1080 }]);
    expect(doorsNow(show, at("03:00"))).toMatchObject({ demo: false, state: "before" });
  });
});

describe("what ShowSwap picks for the vendor", () => {
  it("prefers what is heavy, came home before and drew nobody, and says why", () => {
    const v = vendor("Vault", "A3", [{ name: "Commons", quantity: 40 }, "Lugia", "Mew", "Abra", "Onix", "Seel", "Jynx", "Muk", "Gloom", "Ekans", "Paras", "Zubat"]);
    for (const u of [fan, makeUser("Second"), makeUser("Third")]) addToWalk(u.id, v.id.Lugia, at("11:00"));
    const old = createShow(organizer.id, { name: "Old Show", starts_on: day(-9), timezone: ZONE });
    const reg = getDb().prepare("INSERT INTO show_vendors (show_id, user_id, booth) VALUES (?, ?, '1')").run(old.id, v.user.id).lastInsertRowid;
    getDb().prepare("INSERT INTO show_cards (show_vendor_id, card_id) SELECT ?, id FROM cards WHERE owner_id = ? AND name = 'Mew'").run(reg, v.user.id);

    const p = lastCallPicker(v.user.id, show.id, at("15:00"));
    expect(p.cards.slice(0, 2).map((c) => c.card.name)).toEqual(["Commons", "Mew"]);
    expect(p.cards[0].reasons).toEqual(["40 copies to carry", "Nobody has asked about it here"]);
    expect(p.cards[1].reasons).toEqual(["Came home from an earlier show", "Nobody has asked about it here"]);
    const picked = p.cards.filter((c) => c.picked).map((c) => c.card.name);
    expect(picked).toHaveLength(5);
    expect(picked).not.toContain("Lugia");
    expect(p.called).toBe(0);
  });
  it("shows nothing at all of what one or two people did for themselves", () => {
    const v = vendor("Vault", "A3", ["Lugia", "Mew", "Abra"]);
    const picker = () => lastCallPicker(v.user.id, show.id, at("15:00"));
    const before = picker();
    const people = [fan, makeUser("Second"), makeUser("Third")];
    const quietly = (u: User) => {
      addToWalk(u.id, v.id.Mew, at("11:00"));
      recordLook(u.id, v.id.Lugia, new Date(`${day(0)}T15:00:00Z`));
      createWant(u.id, { query: "abra", show_id: show.id });
    };
    quietly(people[0]);
    expect(picker()).toEqual(before);
    quietly(people[1]);
    expect(picker()).toEqual(before);
    quietly(people[2]);
    const why = Object.fromEntries(picker().cards.map((c) => [c.card.name, c.reasons]));
    expect(why).toEqual({ Lugia: [], Mew: [], Abra: ["Nobody has asked about it here", "Several people coming here are looking for one"] });
  });
  it("never offers held, promised or personal collection cards, and refuses them", () => {
    const v = vendor("Vault", "A3", ["Held", "Asked", "Traded", "Mine", "Home", "Sold", "Free"]);
    confirmReservation(v.user.id, requestReservation(fan.id, v.id.Held, "", "").id);
    requestReservation(fan.id, v.id.Asked, "", "");
    const mine = saveImport(fan.id, "generic", [imported({ name: "Typhlosion" })]).cardIds;
    acceptTrade(v.user.id, proposeTrade(fan.id, { attendeeCards: mine, vendorCards: [v.id.Traded] }).id);
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE name = 'Mine'").run();
    setLocation(v.user.id, v.id.Home, "off_site");
    setStatus(v.user.id, v.id.Sold, "sold");

    const p = lastCallPicker(v.user.id, show.id, at("15:00"));
    expect(p.cards.map((c) => c.card.name)).toEqual(["Free"]);
    expect(p).toMatchObject({ promised: 3, pc: 1 });
    expect(saveLastCall(v.user.id, show.id, Object.values(v.id), at("15:00"))).toEqual({ called: 1, skipped: 6 });
    expect([...calledIds(show, at("15:01"))]).toEqual([v.id.Free]);
  });
  it("is for the vendor's own case, on the day, and stays an invitation", () => {
    const names = Array.from({ length: 12 }, (_, i) => `Card ${i}`);
    const v = vendor("Vault", "A3", names);
    const w = vendor("Other", "B3", ["Lugia"]);
    expect(() => lastCallPicker(fan.id, show.id)).toThrow("not a vendor");
    expect(() => saveLastCall(fan.id, show.id, [v.id["Card 0"]], at("15:00"))).toThrow("not a vendor");
    expect(saveLastCall(w.user.id, show.id, [v.id["Card 0"]], at("15:00"))).toEqual({ called: 0, skipped: 1 });
    expect(callLimit(12)).toBe(6);
    expect(() => saveLastCall(v.user.id, show.id, Object.values(v.id), at("15:00"))).toThrow("Pick up to 6");
    expect(() => saveLastCall(v.user.id, show.id, [], at("15:00", -1))).toThrow("on a day the show is on");
    expect(() => saveLastCall(v.user.id, show.id, [], at("18:00"))).toThrow("closed for today");
  });
  it("has nowhere to put an amount", () => {
    const columns = (t: string) => (getDb().prepare(`SELECT name FROM pragma_table_info('${t}')`).all() as { name: string }[]).map((c) => c.name);
    expect(columns("last_calls")).toEqual(["show_card_id", "day", "called_at"]);
  });
});

describe("it clears itself", () => {
  it("when a card is spoken for, when it is taken off, and when the doors close", () => {
    const v = vendor("Vault", "A3", ["Lugia", "Mew", "Abra"]);
    saveLastCall(v.user.id, show.id, Object.values(v.id), at("15:00"));
    requestReservation(fan.id, v.id.Lugia, "", "");
    expect([...calledIds(show, at("16:59"))].sort()).toEqual([v.id.Mew, v.id.Abra].sort());
    expect(calledIds(show, at("17:00")).size).toBe(0);
    expect(calledIds(show, at("11:00", 1)).size).toBe(0);
    saveLastCall(v.user.id, show.id, [v.id.Mew], at("16:00"));
    expect([...calledIds(show, at("16:01"))]).toEqual([v.id.Mew]);
    saveLastCall(v.user.id, show.id, [], at("16:02"));
    expect(calledIds(show, at("16:03")).size).toBe(0);
  });
  it("and what is left is on the list for the way home", () => {
    const v = vendor("Vault", "A3", ["Lugia", "Mew", "Abra"]);
    saveLastCall(v.user.id, show.id, [v.id.Lugia, v.id.Mew], at("15:00"));
    setStatus(v.user.id, v.id.Mew, "sold");
    const items = packList(v.user.id, show.id, at("17:30")).items;
    expect(items.filter((i) => i.last_call).map((i) => i.name)).toEqual(["Lugia"]);
    expect(packList(v.user.id, show.id, at("12:00", 1)).items.some((i) => i.last_call)).toBe(false);
  });
});

describe("the last lap", () => {
  it("puts the person's own matches first and plans a loop that fits the time", () => {
    withMap();
    const near = vendor("Near", "F2", ["Snorlax"]);
    const wanted = vendor("Wanted", "A12", ["Lugia"]);
    const looked = vendor("Looked", "C5", ["Gengar"]);
    for (const v of [near, wanted, looked]) saveLastCall(v.user.id, show.id, Object.values(v.id), at("15:00"));
    createWant(fan.id, { query: "lugia" });
    recordLook(fan.id, looked.id.Gengar);

    const long = getLastCall(fan.id, show.id, at("16:00"));
    expect(long.matches).toBe(2);
    expect(long.booths.filter((b) => b.number).length).toBe(3);
    expect(long.booths.find((b) => b.vendor_name === "Wanted")!.cards[0]).toMatchObject({ kind: "want", why: "You want “lugia”." });
    expect(long.booths.find((b) => b.vendor_name === "Near")!.cards[0]).toMatchObject({ kind: null, why: "" });
    expect(long.walking).toBeGreaterThan(0);
    // Time for one: it is the one they want, not the one next to the entrance.
    const short = getLastCall(fan.id, show.id, at("16:52"));
    expect(short.booths.filter((b) => b.number).map((b) => b.vendor_name)).toEqual(["Wanted"]);
    expect(getLastCall(null, show.id, at("16:00")).matches).toBe(0);
    expect(getLastCall(fan.id, show.id, at("17:00")).booths).toEqual([]);
  });
  it("goes on from a booth they have been to, until something new is called there", () => {
    withMap();
    const a = vendor("One", "A12", ["Lugia", "Mew"]);
    const b = vendor("Two", "C5", ["Lugia"]);
    createWant(fan.id, { query: "lugia" });
    // Marks carry the real time, so the calls have to be before it.
    getDb().prepare("DELETE FROM show_hours").run();
    const now = new Date();
    saveLastCall(a.user.id, show.id, [a.id.Lugia], new Date(now.getTime() - 1000));
    saveLastCall(b.user.id, show.id, [b.id.Lugia], new Date(now.getTime() - 1000));
    passBooth(fan.id, show.id, a.at, now);
    const after = getLastCall(fan.id, show.id, new Date());
    expect(after).toMatchObject({ here: "A12", matches: 1 });
    expect(after.booths.map((x) => x.vendor_name)).toEqual(["Two"]);
    expect(after.done.map((d) => d.vendor_name)).toEqual(["One"]);
    expect(getWalk(fan.id, show.id).stops.map((s) => s.vendor_name)).toEqual(["Two"]);
  });
  it("reminds them of what is held for them, on last call or not", () => {
    const v = vendor("Vault", "A3", ["Lugia"]);
    confirmReservation(v.user.id, requestReservation(fan.id, v.id.Lugia, "", "").id);
    const [booth] = getLastCall(fan.id, show.id, at("16:00")).booths;
    expect(booth.promises[0].title).toBe("Lugia");
    expect(getLastCall(null, show.id, at("16:00")).booths).toEqual([]);
  });
  it("shows nobody else how much a vendor has on last call", () => {
    const v = vendor("Vault", "A3", Array.from({ length: 6 }, (_, i) => `Card ${i}`));
    saveLastCall(v.user.id, show.id, Object.values(v.id), at("15:00"));
    expect(getLastCall(null, show.id, at("16:00")).booths[0].cards).toHaveLength(3);
  });
});

describe("the walk", () => {
  it("gains a stop for a card that fills a set, and says the phrase", () => {
    const v = vendor("Vault", "A3", [{ name: "Abra", set_name: "Base Set", card_number: "43/102" }, "Lugia"]);
    saveImport(fan.id, "generic", [imported({ name: "Kadabra", set_name: "Base Set", card_number: "32/102" })]);
    startSet(fan.id, "pokemon:base set");
    expect(getWalk(fan.id, show.id, at("15:00")).stops).toEqual([]);
    saveLastCall(v.user.id, show.id, Object.values(v.id), at("15:00"));
    const [stop] = getWalk(fan.id, show.id, at("15:01")).stops;
    expect(stop.items).toHaveLength(1);
    expect(stop.items[0].reason).toBe("call");
    expect(stop.items[0].ask).toContain("Fills #43 in your Base Set.");
    expect(stop.items[0].ask).toContain(LAST_CALL_PHRASE);
    expect(getWalk(fan.id, show.id, at("17:00")).stops).toEqual([]);
  });
  it("is planned from the time the doors open", () => {
    withMap();
    const early = vendor("Early", "F1", ["Lugia"]);
    const late = vendor("Late", "A12", ["Mew"]);
    requestReservation(fan.id, early.id.Lugia, "", "around 11:30");
    requestReservation(fan.id, late.id.Mew, "", "around 8:00");
    // Written before the doors, whatever time these tests run at: "around 8:00" said at noon would be past.
    getDb().prepare("UPDATE reservations SET updated_at = ?").run(at("05:00"));
    // At a show that opens at eight, being on time for eight comes first.
    setShowHours(organizer.id, show.id, [{ opens: 480, closes: null }]);
    expect(getWalk(fan.id, show.id, at("06:00")).stops.map((s) => s.vendor_name)).toEqual(["Late", "Early"]);
  });
});

describe("the one alert", () => {
  it("goes only to people with a match, once a day, about the best one", () => {
    const v = vendor("Vault", "A3", ["Lugia", "Mew"]);
    const w = vendor("Slabs", "B1", ["Lugia"]);
    const other = makeUser("Other"), away = makeUser("Away"), looker = makeUser("Looker");
    createWant(fan.id, { query: "lugia" });
    createWant(away.id, { query: "lugia" }); // has done nothing at this show
    addToWalk(fan.id, v.id.Mew, at("12:00"));
    setWalkHere(other.id, show.id, "", at("12:00"));
    recordLook(looker.id, v.id.Lugia);
    saveLastCall(v.user.id, show.id, Object.values(v.id), at("13:00"));
    expect(sweepLastCall(show.id, at("13:01"))).toBe(0); // too early in the day
    expect(sweepLastCall(show.id, at("15:30"))).toBe(1);
    expect(alerts(fan)).toHaveLength(1);
    expect(alerts(fan)[0].text).toBe(`${LAST_CALL_PHRASE}, says Vault at booth A3 about their Lugia, and the doors close at 5 PM. You want “lugia”.`);
    for (const u of [other, away, looker, v.user, organizer]) expect(alerts(u)).toEqual([]);
    // Another vendor calls one too: no second alert today.
    saveLastCall(w.user.id, show.id, [w.id.Lugia], at("16:00"));
    expect(sweepLastCall(show.id, at("16:01"))).toBe(0);
    expect(sweepLastCall(show.id, at("17:01"))).toBe(0);
    // The next day is a new day.
    saveLastCall(w.user.id, show.id, [w.id.Lugia], at("14:30", 1));
    expect(sweepLastCall(show.id, at("14:31", 1))).toBe(1);
  });
  it("waits for the afternoon when nobody has said when the doors close, and names no time", () => {
    setShowHours(organizer.id, show.id, []);
    const v = vendor("Vault", "A3", ["Lugia"]);
    addToWalk(fan.id, v.id.Lugia, at("10:00"));
    saveLastCall(v.user.id, show.id, [v.id.Lugia], at("10:30"));
    expect(sweepLastCall(show.id, at("14:59"))).toBe(0);
    expect(sweepLastCall(show.id, at("15:00"))).toBe(1);
    expect(alerts(fan)[0].text).not.toContain("doors");
  });
});

describe("looks", () => {
  it("are not kept for own cards, or long after the show", () => {
    const v = vendor("Vault", "A3", ["Lugia"]);
    expect(recordLook(v.user.id, v.id.Lugia)).toBe(false);
    expect(recordLook(fan.id, 999)).toBe(false);
    expect(recordLook(fan.id, v.id.Lugia)).toBe(true);
    expect(pruneLooks(new Date(Date.parse(day(1)) + LOOKS_KEPT_DAYS * 86_400_000))).toBe(0);
    expect(pruneLooks(new Date(Date.parse(day(1)) + (LOOKS_KEPT_DAYS + 1) * 86_400_000))).toBe(1);
  });
});
