// The one line about cards that went from a show: when it is New again after somebody has read it. Three weeks before the show, on the evening before, and on the day.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clockAt } from "@/lib/clock";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, correctMyWorth, createCard, createShow, createWant, leaveShow, listNotifications, lookAtShows, markNotificationsRead, registerForShow, removeFromCase, setStatus, sweepWorth, unreadNotificationCount,
} from "./index";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "./testkit";

const ZONE = "America/Detroit", NAMES = ["Garvey", "Bench", "Clemente", "Aaron", "Mays"], MIN = 60_000;
/** The show is on Saturday, January 16. Times are those of the show. */
const WEEKS = Date.parse("2026-12-26T19:00:00-05:00"), EVE = Date.parse("2027-01-15T18:00:00-05:00"), DAY = Date.parse("2027-01-16T07:00:00-05:00");
let n = 0, walt: User, barn: User, show: Show, ids: number[];
const go = (to: number) => vi.setSystemTime(new Date(to + ++n)), wait = (min: number) => vi.setSystemTime(new Date(Date.now() + min * MIN));
const entry = (i: number) => (getDb().prepare("SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sc.card_id = ?").get(show.id, ids[i]) as { id: number }).id;
const join = (...some: number[]) => { registerForShow(barn.id, show.id, "E12"); addCardsToCase(barn.id, show.id, some.length ? some.map((i) => ids[i]) : ids); sweepWorth(show.id); };
const leave = () => { leaveShow(barn.id, show.id); sweepWorth(show.id); };
const out = (i: number) => { removeFromCase(barn.id, entry(i)); sweepWorth(show.id); };
/** They open their alerts, and read all of it. */
const read = () => { correctMyWorth(walt.id); markNotificationsRead(walt.id); };
const line = () => { const l = listNotifications(walt.id).filter((x) => x.kind === "worth"); expect(l.length).toBeLessThan(2); return l[0]; };
/** What the line says, and whether it is New and lights the bell. */
const says = () => [line().text, line().read_at === null, unreadNotificationCount(walt.id) > 0];

beforeEach(() => {
  vi.useFakeTimers({ now: WEEKS - 86_400_000 + ++n, toFake: ["Date"] });
  freshDb();
  const [boss, other] = ["Boss", "Other"].map(makeUser);
  [walt, barn] = ["Walt", "Barn Find Cards"].map(makeUser);
  show = createShow(boss.id, { name: "Great Lakes", city: "Novi", starts_on: "2027-01-16", ends_on: "2027-01-16", timezone: ZONE });
  ids = NAMES.map((name) => createCard(barn.id, { name, category: "Baseball", set_name: "Topps", intent: "for_sale" }).id);
  for (const query of [...NAMES, "Ryan"]) createWant(walt.id, { query });
  registerForShow(other.id, show.id, "A1"); addCardsToCase(other.id, show.id, [createCard(other.id, { name: "Ryan", category: "Baseball", set_name: "Topps", intent: "for_sale" }).id]);
  join(); read();
});
afterEach(() => vi.useRealTimers());

describe("when more goes after they have read the line", () => {
  it("three weeks before it is New once more that day, and the rest on the next", () => {
    go(WEEKS); out(0);
    expect(says()).toEqual(["1 card you want is gone from Great Lakes, 5 are left. See what changed.", true, true]);
    read(); wait(3); out(1);
    expect(says()).toEqual(["2 cards you want are gone from Great Lakes, 4 are left. See what changed.", true, true]);
    read(); wait(3); leave(); correctMyWorth(walt.id);
    expect(says()).toEqual(["5 cards you want are gone from Great Lakes, 1 is left. See what changed.", false, false]);
    wait(24 * 60); sweepWorth(show.id);
    expect(says()[1]).toBe(true);
  });
  it.each([["evening before", EVE, "tomorrow"], ["morning of the show", DAY, "today"]])("on the %s it is New each time, without a wait, and still one line", (_, from, word) => {
    go(from);
    for (const [k, i] of [0, 1, 2, 3].entries()) {
      out(i);
      expect(says()).toEqual([`Great Lakes is ${word}. ${k ? `${k + 1} cards you want are` : "1 card you want is"} gone, ${5 - k} are left. See what changed.`, true, true]);
      // Nothing more has gone.
      read(); wait(2); sweepWorth(show.id);
      expect(unreadNotificationCount(walt.id)).toBe(0);
    }
  });
  it("unread it only counts on", () => {
    go(EVE); out(0); wait(2); leave();
    expect([says()[0], unreadNotificationCount(walt.id)]).toEqual(["Great Lakes is tomorrow. 5 cards you want are gone, 1 is left. See what changed.", 1]);
  });
  it("on the day it is quiet once the doors have closed, and the link names what went", () => {
    go(DAY); setStatus(barn.id, entry(0), "sold"); sweepWorth(show.id);
    expect(lookAtShows(walt.id, new Date(), show.slug).map((g) => [g.left, g.cards.map((c) => c.why)])).toEqual([[5, ["Sold"]]]);
    read(); wait(10 * 60); leave(); correctMyWorth(walt.id);
    expect(says()).toEqual(["Great Lakes: 1 card you want is gone, 5 are left. See what changed.", false, false]);
  });
});

describe("when they are back", () => {
  // "Back again" of the want list says so the first time. From then on, for some hours, only this line can.
  const quiet = () => { leave(); join(); read(); };
  it.each([["three weeks before", WEEKS], ["on the evening before", EVE], ["on the morning of the show", DAY]])("%s one line is New for whoever has read that they went", (_, from) => {
    go(from); leave();
    expect(says()[1]).toBe(true);
    read(); wait(5); join();
    expect(unreadNotificationCount(walt.id)).toBe(1);
    expect(listNotifications(walt.id).find((x) => x.read_at === null)!.text).toMatch(/^Back again: 5 cards/);
    expect(says().slice(0, 2)).toEqual([expect.stringContaining("6 cards for you there now, no fewer than before"), false]);
  });
  it("it is this line when \"Back again\" is an old one", () => {
    go(EVE - 60 * MIN); quiet();
    wait(60); leave(); read(); wait(5); join();
    expect([says(), unreadNotificationCount(walt.id)]).toEqual([[expect.stringContaining("6 cards for you there now"), true, true], 1]);
    // Nobody has read that yet, and off they go again, and are back: what was read last is that they are gone.
    wait(5); leave(); wait(5); join();
    expect([says(), unreadNotificationCount(walt.id)]).toEqual([[expect.stringContaining("6 cards for you there now"), true, true], 1]);
  });
  it("some of them are news as well, once, and then all of them", () => {
    go(EVE - 60 * MIN); quiet();
    wait(60); leave(); read(); wait(5); join(0, 1);
    expect(says()).toEqual(["Great Lakes is tomorrow. 3 cards you want are gone, 3 are left. See what changed.", true, true]);
    read(); addCardsToCase(barn.id, show.id, [ids[2]]); sweepWorth(show.id);
    expect(says()).toEqual(["Great Lakes is tomorrow. 2 cards you want are gone, 4 are left. See what changed.", false, false]);
    addCardsToCase(barn.id, show.id, ids.slice(3)); sweepWorth(show.id);
    expect(says()).toEqual([expect.stringContaining("6 cards for you there now"), true, true]);
  });
  it("nothing is New when nobody had read that they went", () => {
    go(EVE - 60 * MIN); quiet();
    wait(60); leave(); wait(5); join();
    expect(says()).toEqual([expect.stringContaining("6 cards for you there now"), false, false]);
  });
});

describe("a vendor who goes and comes back every five minutes, and somebody who reads it each time", () => {
  /** The times at which the bell lit up, from that moment on, for so many hours. */
  const rung = (from: number, hours: number) => {
    const times: string[] = [];
    go(from);
    for (let t = 0; t < hours * 60; t += 5) {
      if (t % 10) join(); else leave();
      if (unreadNotificationCount(walt.id)) times.push(clockAt(Date.now(), ZONE));
      read(); wait(5);
    }
    return times;
  };
  it("on the evening before: six times until midnight at the most", () => {
    const times = rung(EVE, 6);
    expect(times.length).toBeLessThanOrEqual(6);
    expect(times).toEqual(["6:00 PM", "6:05 PM", "6:30 PM", "6:35 PM", "8:35 PM", "9:05 PM"]);
  });
  it("and whoever has left for good is told when the wait is over", () => {
    rung(EVE, 1); leave(); read();
    expect(unreadNotificationCount(walt.id)).toBe(0);
    wait(120); sweepWorth(show.id);
    expect(says()).toEqual(["Great Lakes is tomorrow. 5 cards you want are gone, 1 is left. See what changed.", true, true]);
  });
  it("three weeks before: four times, and then only \"Back again\" of the want list every three hours", () => {
    expect(rung(WEEKS, 5)).toEqual(["7:00 PM", "7:05 PM", "7:10 PM", "7:15 PM", "10:05 PM"]);
  });
});
