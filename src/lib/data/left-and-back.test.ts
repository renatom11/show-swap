// A vendor leaves a show, comes back, and does it again. What people were told about the cards has to be true each time, and is news once, not each time.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { stillThere } from "@/lib/worth/words";
import {
  addCardsToCase, addMissingList, confirmReservation, correctMyWorth, createCard, createShow, createWant, dismissGone, getWalk, leaveShow, listNotifications, lookAtShows, markNotificationsRead, registerForShow, rememberWalk, requestReservation,
  setStatus, sweepWorth, unreadNotificationCount, addToWalk, removeFromCase,
} from "./index";
import { newsOf } from "./news";
import { freshDb, makeUser } from "./testkit";
import { wantLines } from "./want-lines";

const NOW = Date.parse("2026-12-23T15:00:00Z"), HOUR = 3600_000;
let n = 0, boss: User, walt: User, vault: User, blue: User, show: Show;
const NAMES = ["Namath", "Bench", "Clemente", "Aaron", "Mays"];
let ids: number[];
const later = (hours: number) => vi.setSystemTime(new Date(Date.now() + hours * HOUR));
const entry = (i: number) => (getDb().prepare("SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sc.card_id = ?").get(show.id, ids[i]) as { id: number } | undefined)?.id ?? 0;
const free = () => ids.filter((id) => !getDb().prepare("SELECT 1 FROM sales_kept WHERE card_id = ? UNION SELECT 1 FROM show_cards WHERE card_id = ? AND status = 'sold'").get(id, id));
const join = () => { registerForShow(vault.id, show.id, "B6"); addCardsToCase(vault.id, show.id, free()); sweepWorth(show.id); };
const leave = () => { leaveShow(vault.id, show.id); sweepWorth(show.id); };
const alerts = (kind: string) => { correctMyWorth(walt.id); return listNotifications(walt.id).filter((n) => n.kind === kind); };
const texts = (kind: string) => alerts(kind).map((n) => n.text);
const less = () => alerts("worth").filter((n) => n.href.endsWith("#gone"));

beforeEach(() => {
  // What was swept is remembered by show and the moment it was made: another one each time.
  vi.useFakeTimers({ now: NOW + ++n * 1000, toFake: ["Date"] });
  freshDb();
  [boss, walt, vault, blue] = ["Boss", "Walt", "Gridiron", "Blue Line"].map(makeUser);
  show = createShow(boss.id, { name: "Great Lakes", city: "Novi", starts_on: "2027-01-16", ends_on: "2027-01-16", timezone: "America/Detroit" });
  ids = NAMES.map((name) => createCard(vault.id, { name, category: "Football", set_name: "Topps", intent: "for_sale" }).id);
});
afterEach(() => vi.useRealTimers());

describe("the walk", () => {
  const gone = () => { const g = getWalk(walt.id, show.id).gone.map((x) => x.text); rememberWalk(walt.id, show.id); return g; };
  it("says sold only of the card that was sold, however often its vendor left and came back", () => {
    join();
    addToWalk(walt.id, entry(0)); addToWalk(walt.id, entry(1)); rememberWalk(walt.id, show.id);
    setStatus(vault.id, entry(1), "sold");
    expect(gone()).toEqual([expect.stringMatching(/^Bench Topps has been sold\./)]);
    for (let i = 0; i < 4; i++) {
      leave();
      expect(gone()).toEqual(["Bench", "Namath"].map((n) => `${n} Topps is not here any more: Gridiron does not have a table at this show now.`));
      join();
      confirmReservation(vault.id, requestReservation(walt.id, entry(0)).id);
      expect(gone()).toEqual([expect.stringMatching(/^Bench Topps has been sold\./)]);
    }
    // "Got it" is for the card, under every number it had.
    dismissGone(walt.id, show.id, getWalk(walt.id, show.id).gone.map((g) => g.show_card_id));
    leave(); join();
    expect(gone()).toEqual([]);
  });
  it("is not taken in by a number that went to another card before numbers were kept", () => {
    join(); addToWalk(walt.id, entry(0)); rememberWalk(walt.id, show.id);
    setStatus(vault.id, entry(1), "sold");
    getDb().prepare("UPDATE walk_seen SET show_card_id = ?").run(entry(1));
    expect(getWalk(walt.id, show.id).gone).toEqual([]);
  });
  it("says of a booth that is on the walk that it is, also with another number, another booth, and only for a hold", () => {
    join();
    addToWalk(walt.id, entry(1)); rememberWalk(walt.id, show.id);
    leave(); registerForShow(vault.id, show.id, "E12"); addCardsToCase(vault.id, show.id, free());
    confirmReservation(vault.id, requestReservation(walt.id, entry(0)).id);
    setStatus(vault.id, entry(1), "sold");
    const on = () => { const w = getWalk(walt.id, show.id); return [w.stops.map((s) => s.booth), w.gone.map((g) => g.text)]; };
    expect(on()).toEqual([["E12"], ["Bench Topps has been sold. Gridiron (E12) is still on your route for the rest."]]);
    // The card has left the case, so nothing says which table it was.
    removeFromCase(vault.id, entry(1));
    expect(on()).toEqual([["E12"], ["Bench Topps is no longer in Gridiron’s case. Gridiron (E12) is still on your route for the rest."]]);
    removeFromCase(vault.id, entry(0));
    expect(on()).toEqual([[], [expect.stringMatching(/Gridiron \(B6\) is off your route\.$/)]]);
  });
  it("never gives a number twice", () => {
    join(); const had = ids.map((_, i) => entry(i));
    leave(); join();
    for (const i of ids.keys()) expect(had).not.toContain(entry(i));
  });
});

it("drops the end of an old hold once there is a new one on the same card, and only that", () => {
  join();
  for (const i of [0, 1]) confirmReservation(vault.id, requestReservation(walt.id, entry(i)).id);
  leave();
  const strip = () => newsOf(walt.id).holds.map((h) => h.text);
  expect(strip()).toHaveLength(2);
  join();
  confirmReservation(vault.id, requestReservation(walt.id, entry(0)).id);
  expect(strip().sort()).toEqual([expect.stringMatching(/^Gridiron is holding Namath for you/), expect.stringMatching(/^Gridiron was holding Bench .*your hold has ended\.$/)]);
});

describe("the alerts of whoever wants the cards", () => {
  beforeEach(() => { for (const query of NAMES) createWant(walt.id, { query }); registerForShow(blue.id, show.id); join(); });
  const read = () => { correctMyWorth(walt.id); markNotificationsRead(walt.id); };

  it("are news again when the cards go a second time, after a few hours", () => {
    leave();
    expect(less().map((n) => n.text)).toEqual(["All 5 cards you want are gone from Great Lakes. See what changed."]);
    expect(texts("want")).toEqual(NAMES.map(() => expect.stringMatching(/^\w+.* is no longer listed for Great Lakes\. You want “\w+”\.$/)));
    later(1); join();
    // One alert for all of them.
    expect(texts("want").filter((t) => t.startsWith("Back again: "))).toEqual([expect.stringMatching(/^Back again: 5 cards you want will be at Great Lakes with Gridiron, booth B6: .*Namath/)]);
    expect(less().map((n) => n.text)).toEqual([expect.stringContaining("5 cards for you there now, no fewer than before")]);
    read(); later(4); leave();
    expect(less()).toEqual([expect.objectContaining({ read_at: null, created_at: new Date().toISOString(), text: "All 5 cards you want are gone from Great Lakes. See what changed." })]);
    expect(unreadNotificationCount(walt.id)).toBe(1);
    expect(texts("want").filter((t) => /will be at|Back again/.test(t))).toEqual([]);
    expect(texts("want")).toContain("5 cards you want were back at Great Lakes. They are not there any more.");
    read(); later(4); join();
    expect(unreadNotificationCount(walt.id)).toBe(1);
    expect(texts("want").filter((t) => t.startsWith("Back again: "))).toHaveLength(1);
  });
  it("are one of each kind while the vendor goes in and out, and true all the time", () => {
    leave(); join(); read();
    for (let i = 0; i < 4; i++) {
      later(0.05); leave();
      expect(less().map((n) => n.text)).toEqual(["All 5 cards you want are gone from Great Lakes. See what changed."]);
      expect(texts("want").some((t) => /will be at/.test(t))).toBe(false);
      later(0.05); join();
      expect(less().map((n) => n.text)).toEqual([expect.stringContaining("5 cards for you there now")]);
      expect(texts("want").some((t) => /no longer|not there/.test(t))).toBe(false);
      expect(unreadNotificationCount(walt.id)).toBe(0);
    }
    // Gone for good, three weeks before the show and New twice today: that is told on the next day.
    later(0.05); leave();
    expect(unreadNotificationCount(walt.id)).toBe(0);
    later(24); sweepWorth(show.id);
    expect(unreadNotificationCount(walt.id)).toBe(1);
    later(1); sweepWorth(show.id);
    expect(unreadNotificationCount(walt.id)).toBe(1);
  });
  it("ring down again when the vendor is back before anybody has read that they left", () => {
    markNotificationsRead(walt.id);
    leave();
    expect(unreadNotificationCount(walt.id)).toBe(1);
    later(0.05); join();
    expect(less().map((n) => [n.text, n.read_at !== null])).toEqual([[expect.stringContaining("5 cards for you there now"), true]]);
  });
  it("are one line for the show, New and with the time of the last change, while more and more goes", () => {
    markNotificationsRead(walt.id);
    for (const i of [0, 1, 2]) { later(0.05); removeFromCase(vault.id, entry(i)); sweepWorth(show.id); }
    expect(less()).toEqual([expect.objectContaining({ read_at: null, created_at: new Date().toISOString(), text: "3 cards you want are gone from Great Lakes, 2 are left. See what changed." })]);
    expect(listNotifications(walt.id)[0].text).toMatch(/^3 cards/);
    expect(unreadNotificationCount(walt.id)).toBe(1);
    markNotificationsRead(walt.id); later(1); sweepWorth(show.id);
    expect(unreadNotificationCount(walt.id)).toBe(0);
  });
  it("say how many of those that were back have gone again, and nothing extra while nothing changes", () => {
    const before = texts("want");
    expect(before.every((t) => t.includes("will be at Great Lakes"))).toBe(true);
    leave(); join();
    removeFromCase(vault.id, entry(2));
    expect(texts("want")[0]).toMatch(/^Back again: 5 cards .* 1 of them is not there any more\.$/);
    expect(texts("want").slice(1).filter((t) => t.includes("no longer listed"))).toEqual([expect.stringContaining("Clemente")]);
  });
  it("name a card that was typed again as there", () => {
    getDb().prepare("DELETE FROM cards WHERE id = ?").run(ids[0]);
    ids[0] = createCard(vault.id, { name: "Namath", category: "Football", set_name: "Topps", intent: "for_sale" }).id;
    expect(texts("want").filter((t) => t.includes("no longer listed"))).toHaveLength(1);
    addCardsToCase(vault.id, show.id, [ids[0]]);
    expect(texts("want").filter((t) => t.includes("no longer listed"))).toEqual([]);
  });
});

describe("the want list", () => {
  it("counts what is still there as the list below it does, and names what comes from My sets", () => {
    createWant(walt.id, { query: "Namath" }); createWant(walt.id, { query: "Bench" });
    addMissingList(walt.id, { name: "Skyridge", numbers: "1-4" });
    ids.push(createCard(vault.id, { name: "Lugia 3", category: "Pokemon", set_name: "Skyridge", card_number: "3", intent: "for_sale" }).id);
    join();
    expect(lookAtShows(walt.id)).toEqual([]);
    removeFromCase(vault.id, entry(1)); later(24);
    const [g] = lookAtShows(walt.id), wants = getDb().prepare("SELECT * FROM wants WHERE user_id = ?").all(walt.id) as Parameters<typeof wantLines>[0];
    const lines = wantLines(wants, new Date(), show.slug).here.length;
    expect([g.left, g.sets, lines]).toEqual([2, 1, 1]);
    expect(stillThere(g.left, g.sets, lines)).toBe("1 card from your want list is still there, and 1 from My sets.");
  });
  it("has words for every mix", () => {
    expect([[0, 0, 0], [2, 0, 2], [2, 2, 0], [3, 0, 1], [3, 1, 1]].map(([l, s, n]) => stillThere(l, s, n))).toEqual([
      "nothing for you is left there.", "2 cards for you are still there.", "2 cards from My sets are still there.", "3 cards for 1 of your wants are still there.", "2 cards for 1 of your wants are still there, and 1 from My sets.",
    ]);
  });
});
