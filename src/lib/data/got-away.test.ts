import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, askToBring, blockPerson, cancelReservation, closeCalls, closedForGood, countAway, createShow, createWant, declineReservation, deleteAccount, getOrCreateThread, getRegistration, getShow,
  gotAway, listNotifications, listWants, planShow, registerForShow, requestBring, requestReservation, saveImport, saveLooks, sendMessage, setLocation, setShowHours, setStatus, sweepAway, tellOfAnother, updateCard, withdrawSightingAsks,
} from "./index";
import { freshDb, imported, makeNewcomer, makeUser } from "./testkit";

// Detroit, one day, doors 10 to 4: 14:00 to 20:00 in UTC.
const DAY = "2026-07-10", NOON = "2026-07-10T16:00:00Z", AFTER = "2026-07-11T18:00:00Z";
let org: User, ann: User, me: User, show: Show, n = 0;
const go = (at: string) => vi.setSystemTime(new Date(at));
const card = (name: string, over: Partial<ImportedCard> = {}) => imported({ name, set_name: "Jungle", card_number: `${++n}/64`, year: 1999, dedupe_key: `k${n}`, ...over });
function put(v: User, s: Show, c: ImportedCard, where: "on_floor" | "off_site" = "on_floor") {
  if (!getRegistration(v.id, s.id)) registerForShow(v.id, s.id, `B${v.id}`);
  const [id] = saveImport(v.id, "generic", [c]).cardIds;
  addCardsToCase(v.id, s.id, [id], where);
  return { id, entry: entryOf(id, s) };
}
const entryOf = (id: number, s: Show) => (getDb().prepare("SELECT sc.id AS id FROM show_cards sc JOIN show_vendors v ON v.id = sc.show_vendor_id WHERE sc.card_id = ? AND v.show_id = ?").get(id, s.id) as { id: number }).id;
const later = (name = "Lansing Show", day = "2026-08-01") => createShow(org.id, { name, city: "Lansing", starts_on: day, timezone: "America/Detroit" });
const mine = (who = me) => gotAway(who.id, show);
const names = (who = me) => mine(who).map((a) => a.card.name);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(NOON) });
  freshDb();
  [org, ann, me] = ["Org", "Ann", "Me"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Flint Show", city: "Flint", starts_on: DAY, timezone: "America/Detroit" });
  setShowHours(org.id, show.id, [{ opens: 600, closes: 960 }]);
});
afterEach(() => vi.useRealTimers());

describe("when it begins", () => {
  it("waits for the doors of the last day, on the show's clock", () => {
    addToWalk(me.id, put(ann, show, card("Jolteon")).entry);
    const at = (iso: string) => [closedForGood(show, new Date(iso)), countAway(me.id, show, new Date(iso))];
    expect(at("2026-07-10T19:59:00Z")).toEqual([false, 0]);
    expect(at("2026-07-10T20:00:00Z")).toEqual([true, 1]);
    // Already the 11th in UTC, still the evening of the 10th in Detroit.
    expect(at("2026-07-11T02:30:00Z")).toEqual([true, 1]);
    expect(at("2026-08-09T12:00:00Z")).toEqual([true, 1]);
    expect(at("2026-08-20T12:00:00Z")).toEqual([true, 0]);
  });
  it("guesses no closing time, and does not take the first evening for the end", () => {
    setShowHours(org.id, show.id, []);
    expect(closedForGood(show, new Date("2026-07-11T03:59:00Z"))).toBe(false);
    expect(closedForGood(show, new Date("2026-07-11T04:00:00Z"))).toBe(true);
    const two = createShow(org.id, { name: "Two days", starts_on: DAY, ends_on: "2026-07-11", timezone: "America/Detroit" });
    setShowHours(org.id, two.id, [{ opens: 600, closes: 960 }, { opens: 600, closes: 960 }]);
    expect(closedForGood(two, new Date("2026-07-11T01:00:00Z"))).toBe(false);
    expect(closedForGood(two, new Date("2026-07-11T20:30:00Z"))).toBe(true);
  });
  it("a show at the end of the date line's day is not over because UTC says so", () => {
    const honolulu = createShow(org.id, { name: "Honolulu", starts_on: DAY, timezone: "Pacific/Honolulu" });
    expect(closedForGood(honolulu, new Date("2026-07-11T09:59:00Z"))).toBe(false);
    expect(closedForGood(honolulu, new Date("2026-07-11T10:00:00Z"))).toBe(true);
  });
});

describe("which cards", () => {
  it("takes the surest signs first, five at most, each card once", () => {
    const c = ["Saved", "Asked", "Held", "Compared", "Offered", "Sixth", "Refused"].map((x) => put(ann, show, card(`${x} Pika`)));
    addToWalk(me.id, c[0].entry); addToWalk(me.id, c[2].entry); addToWalk(me.id, c[4].entry); addToWalk(me.id, c[5].entry);
    sendMessage(me.id, getOrCreateThread(me.id, ann.id, { showId: show.id, showCardId: c[1].entry }).id, "Is it clean?");
    cancelReservation(me.id, requestReservation(me.id, c[2].entry).id);
    declineReservation(ann.id, requestReservation(me.id, c[6].entry).id);
    const look = { at: Date.now(), front: null, back: null, note: "", key: "", vendor: "", booth: "" };
    saveLooks(me.id, show.id, { [c[3].entry]: { ...look, eye: 1 } });
    go(AFTER);
    expect(names()).toEqual(["Refused Pika", "Held Pika", "Asked Pika", "Compared Pika", "Saved Pika"]);
  });
  it("a copy they said was not for them is none, unless they did more about it", () => {
    const [a, b] = [put(ann, show, card("Jolteon")), put(ann, show, card("Flareon"))], look = { at: Date.now(), front: null, back: null, eye: 3 as const, note: "", key: "", vendor: "", booth: "" };
    for (const c of [a, b]) addToWalk(me.id, c.entry);
    requestReservation(me.id, b.entry);
    saveLooks(me.id, show.id, { [a.entry]: look, [b.entry]: look });
    go(AFTER);
    expect(names()).toEqual(["Flareon"]);
  });
  it("does not read which pages somebody opened", () => {
    const { entry } = put(ann, show, card("Jolteon"));
    getDb().prepare("INSERT INTO card_looks (user_id, show_card_id, looked_at) VALUES (?, ?, ?)").run(me.id, entry, NOON);
    go(AFTER);
    expect(names()).toEqual([]);
  });
  it("leaves out what they got, by a hold, by a code or with their own hands, and other copies of it", () => {
    const flareon = card("Flareon"), bo = makeUser("Bo");
    const a = put(ann, show, flareon), copy = put(bo, show, { ...flareon, dedupe_key: "x" }), hand = put(ann, show, card("Vaporeon")), code = put(ann, show, card("Snorlax")), left = put(ann, show, card("Jolteon"));
    for (const c of [a, copy, hand, code, left]) addToWalk(me.id, c.entry);
    const run = (sql: string, ...p: unknown[]) => getDb().prepare(sql).run(...p as number[]);
    run("INSERT INTO reservations (show_card_id, requester_id, status, outcome) VALUES (?, ?, 'completed', 'sold')", a.entry, me.id);
    setStatus(ann.id, a.entry, "sold");
    run("INSERT INTO handovers (from_id, to_id, card_id, show_card_id, show_id, status, sold_at, created_at) VALUES (?, ?, ?, ?, ?, 'done', ?, ?)", ann.id, me.id, code.id, code.entry, show.id, NOON, NOON);
    go(AFTER);
    saveImport(me.id, "generic", [imported({ name: "Vaporeon", set_name: "Jungle", card_number: `${n - 2}/64`, year: 1999, dedupe_key: "own" })]);
    expect(names()).toEqual(["Jolteon"]);
  });
  it("a hold that ended without a word: gone since, it may be theirs", () => {
    const a = put(ann, show, card("Flareon")), b = put(ann, show, card("Jolteon"));
    for (const c of [a, b]) getDb().prepare("INSERT INTO reservations (show_card_id, requester_id, status, outcome) VALUES (?, ?, 'completed', '')").run(c.entry, me.id);
    setStatus(ann.id, a.entry, "sold");
    go(AFTER);
    expect(names()).toEqual(["Jolteon"]);
  });
  it("hides personal cards, taken down cases, blocked and paused vendors, and cards that were taken out", () => {
    const vendors = ["Pc", "Down", "Blocked", "Blocker", "Paused", "Out", "Fine"].map((x) => makeUser(x));
    const cards = vendors.map((v) => { const c = put(v, show, card(`${v.name} card`)); addToWalk(me.id, c.entry); cancelReservation(me.id, requestReservation(me.id, c.entry).id); return c; });
    go(AFTER);
    const db = getDb();
    updateCard(vendors[0].id, cards[0].id, { intent: "pc" });
    db.prepare("UPDATE show_vendors SET removed_at = ? WHERE user_id = ?").run(NOON, vendors[1].id);
    blockPerson(me.id, vendors[2].id); blockPerson(vendors[3].id, me.id);
    db.prepare("INSERT INTO accounts_off (user_id, why, at) VALUES (?, 'paused', ?)").run(vendors[4].id, NOON);
    db.prepare("DELETE FROM show_cards WHERE id = ?").run(cards[5].entry);
    expect(names()).toEqual(["Fine card"]);
  });
});

describe("what can be done", () => {
  it("asks the vendor to bring it to the next show they are signed up for, once, and takes it back", () => {
    const { entry } = put(ann, show, card("Jolteon")), next = later();
    addToWalk(me.id, entry); registerForShow(ann.id, next.id, "A1");
    go(AFTER);
    expect(mine()[0]).toMatchObject({ gone: false, step: { do: "ask", show_id: next.id, asked: null } });
    expect(mine()[0].text).toBe("You put it on your walk. It is not marked sold. Ann is signed up for Lansing Show, Aug 1, 2026 in Lansing, and it is not in their case there yet.");
    askToBring(me.id, entry, next.id); askToBring(me.id, entry, next.id);
    const told = listNotifications(ann.id).filter((x) => x.text.includes("Jolteon"));
    expect(told).toHaveLength(1);
    expect(told[0].text).not.toContain("Me");
    const [want] = listWants(me.id);
    expect(mine()[0].step).toEqual({ do: "ask", show_id: next.id, asked: want.id });
    withdrawSightingAsks(me.id, { wantId: want.id, vendorId: ann.id });
    expect(mine()[0].step).toMatchObject({ asked: null });
  });
  it("asks for two cards of one vendor though one want covers both", () => {
    const a = put(ann, show, card("Jolteon")), b = put(ann, show, card("Jolteon", { set_name: "Fossil" })), next = later();
    addToWalk(me.id, a.entry); addToWalk(me.id, b.entry); registerForShow(ann.id, next.id, "A1");
    createWant(me.id, { query: "jolteon" });
    go(AFTER);
    askToBring(me.id, a.entry, next.id); askToBring(me.id, b.entry, next.id);
    expect(mine().map((x) => x.step.do === "ask" && x.step.asked !== null)).toEqual([true, true]);
  });
  it("leads to the card where it is listed, and to “bring it” when it stays home", () => {
    const { id, entry } = put(ann, show, card("Jolteon")), next = later();
    addToWalk(me.id, entry); registerForShow(ann.id, next.id, "A1"); addCardsToCase(ann.id, next.id, [id], "off_site");
    go(AFTER);
    const there = entryOf(id, next), href = `/shows/${next.slug}/cards/${there}`;
    expect(mine()[0].step).toEqual({ do: "open", href: `${href}#bring`, label: "Ask them to bring it" });
    requestBring(me.id, there);
    expect(mine()[0].step).toMatchObject({ label: "You asked them to bring it" });
    setLocation(ann.id, there, "on_floor");
    expect(mine()[0].step).toEqual({ do: "open", href, label: "See it at Lansing Show" });
  });
  it("offers to tell them when no show is known, and names the want that does so already", () => {
    const { entry } = put(ann, show, card("Jolteon"));
    addToWalk(me.id, entry);
    go(AFTER);
    expect(mine()[0]).toMatchObject({ step: { do: "tell", covered: "" } });
    tellOfAnother(me.id, entry); tellOfAnother(me.id, entry);
    expect(listWants(me.id)).toHaveLength(1);
    expect(mine()[0].step).toEqual({ do: "tell", covered: listWants(me.id)[0].query });
  });
  it("does not say that no show is known while the vendor stands at one", () => {
    const { entry } = put(ann, show, card("Jolteon")), now = createShow(org.id, { name: "Novi Show", city: "Novi", starts_on: "2026-07-11", timezone: "America/Detroit" });
    addToWalk(me.id, entry); registerForShow(ann.id, now.id, "A1");
    go(AFTER);
    expect(mine()[0]).toMatchObject({ step: { do: "tell" }, text: expect.stringContaining("Ann is at Novi Show, on now in Novi, and it is not in their case there.") });
  });
  it("leads to another copy of the same vendor's before it asks for this one", () => {
    const jolteon = card("Jolteon"), { entry } = put(ann, show, jolteon), next = later(), copy = put(ann, next, { ...jolteon, dedupe_key: "second" });
    addToWalk(me.id, entry);
    go(AFTER);
    expect(mine()[0]).toMatchObject({
      step: { do: "open", href: `/shows/${next.slug}/cards/${copy.entry}` },
      text: "You put it on your walk. It is not marked sold. Ann lists the same card for Lansing Show, Aug 1, 2026 in Lansing.",
    });
  });
  it("respects a show they marked as too far", () => {
    const { entry } = put(ann, show, card("Jolteon")), next = later();
    addToWalk(me.id, entry); registerForShow(ann.id, next.id, "A1"); planShow(me.id, next.id, "far");
    go(AFTER);
    expect(mine()[0]).toMatchObject({ step: { do: "tell" }, text: expect.stringContaining("shows you marked as too far") });
  });
  it("says that a card has gone, not to whom, and where the same one is listed; another printing is not the same", () => {
    const jolteon = card("Jolteon", { variant: "Holo" }), { id, entry } = put(ann, show, jolteon), buyer = makeUser("Buyer Bill"), bo = makeUser("Bo"), next = later();
    addToWalk(me.id, entry); registerForShow(ann.id, next.id, "A1");
    getDb().prepare("INSERT INTO reservations (show_card_id, requester_id, status, outcome) VALUES (?, ?, 'completed', 'sold')").run(entry, buyer.id);
    setStatus(ann.id, entry, "sold");
    put(bo, next, { ...jolteon, variant: "1st Edition Holo", dedupe_key: "first" });
    go(AFTER);
    expect(mine()[0]).toMatchObject({ gone: true, step: { do: "tell" }, text: "You put it on your walk. It is gone: Ann marked it sold. We see no other one listed at a coming show." });
    const other = put(bo, next, { ...jolteon, dedupe_key: "same" });
    expect(mine()[0]).toMatchObject({ gone: true, step: { do: "open", href: `/shows/${next.slug}/cards/${other.entry}` } });
    expect(JSON.stringify(mine())).not.toContain("Buyer");
    // Not from somebody they blocked.
    blockPerson(me.id, bo.id);
    expect(mine()[0].step.do).toBe("tell");
    expect(id).toBeGreaterThan(0);
  });
  it("says nothing that only the vendor's collection knows", () => {
    const { id, entry } = put(ann, show, card("Jolteon", { notes: "paid 40" }));
    addToWalk(me.id, entry);
    go(AFTER);
    const before = mine()[0].text;
    updateCard(ann.id, id, { quantity: 0 + 3 });
    expect(mine()[0].text).toBe(before);
    expect(before).not.toMatch(/still has|collection|paid/);
  });
  it("cannot be used on a card nobody may read about, or by a paused person", () => {
    const { id, entry } = put(ann, show, card("Jolteon")), next = later();
    registerForShow(ann.id, next.id, "A1");
    go(AFTER);
    updateCard(ann.id, id, { intent: "pc" });
    expect(() => tellOfAnother(me.id, entry)).toThrow("not on ShowSwap");
    expect(() => askToBring(me.id, entry, next.id)).toThrow("not on ShowSwap");
    getDb().prepare("INSERT INTO accounts_off (user_id, why, at) VALUES (?, 'paused', ?)").run(me.id, NOON);
    expect(() => askToBring(me.id, entry, next.id)).toThrow("paused");
  });
});

describe("the vendor's line", () => {
  const calls = () => closeCalls(ann.id, show, getRegistration(ann.id, show.id)!.id);
  it("needs three settled people, each counted once, and never names them", () => {
    const { entry } = put(ann, show, card("Jolteon")), [sam, jo, kim] = ["Sam", "Jo", "Kim"].map((x) => makeUser(x));
    for (const p of [me, sam]) { addToWalk(p.id, entry); cancelReservation(p.id, requestReservation(p.id, entry).id); }
    addToWalk(makeNewcomer("New").id, entry);
    go("2026-07-10T20:30:00Z");
    expect(calls()).toEqual([]);
    sendMessage(jo.id, getOrCreateThread(jo.id, ann.id, { showId: show.id, showCardId: entry }).id, "Hi");
    expect(calls()).toEqual([{ name: "Jolteon", people: 3 }]);
    addToWalk(kim.id, entry);
    expect(calls()).toEqual([{ name: "Jolteon", people: 4 }]);
    blockPerson(ann.id, kim.id);
    expect(calls()).toEqual([{ name: "Jolteon", people: 3 }]);
    setStatus(ann.id, entry, "sold");
    expect(calls()).toEqual([]);
  });
  it("is silent while the show is open and about personal cards, and compared copies stay private", () => {
    const { id, entry } = put(ann, show, card("Jolteon")), other = put(ann, show, card("Flareon")), people = [me, ...["Sam", "Jo"].map((x) => makeUser(x))];
    for (const p of people) {
      addToWalk(p.id, entry);
      saveLooks(p.id, show.id, { [other.entry]: { at: Date.now(), front: null, back: null, eye: 1, note: "", key: "", vendor: "", booth: "" } });
    }
    expect(calls()).toEqual([]);
    go(AFTER);
    expect(calls()).toEqual([{ name: "Jolteon", people: 3 }]);
    updateCard(ann.id, id, { intent: "pc" });
    expect(calls()).toEqual([]);
  });
});

describe("the one alert", () => {
  const told = (who = me) => listNotifications(who.id).filter((x) => x.kind === "got-away");
  const held = (who: User, entry: number) => cancelReservation(who.id, requestReservation(who.id, entry).id);
  it("comes once for a show, the day after, to people who did more than save a card", () => {
    const { entry } = put(ann, show, card("Jolteon")), sam = makeUser("Sam");
    registerForShow(ann.id, later().id, "A1");
    held(me, entry); addToWalk(sam.id, entry);
    // The 11th in UTC, but not over in Detroit until midnight there.
    expect(sweepAway(new Date("2026-07-11T02:30:00Z"))).toBe(0);
    getDb().prepare("DELETE FROM db_state WHERE key = 'got-away'").run();
    go(AFTER);
    expect([sweepAway(), sweepAway()]).toEqual([1, 0]);
    go("2026-07-12T18:00:00Z");
    expect(sweepAway()).toBe(0);
    expect(told().map((x) => [x.text, x.href])).toEqual([["The ones that got away at Flint Show: the Jolteon. See what you can still do about it.", `/shows/${show.slug}/got-away`]]);
    expect(told(sam)).toEqual([]);
  });
  it("stays quiet when nothing can be done, for paused people, and once the show is a week ago", () => {
    const { entry } = put(ann, show, card("Jolteon"));
    held(me, entry);
    go(AFTER);
    expect(sweepAway()).toBe(0);
    registerForShow(ann.id, later().id, "A1");
    getDb().prepare("INSERT INTO accounts_off (user_id, why, at) VALUES (?, 'paused', ?)").run(me.id, NOON);
    go("2026-07-12T18:00:00Z");
    expect(sweepAway()).toBe(0);
    getDb().prepare("DELETE FROM accounts_off").run();
    go("2026-07-17T18:00:00Z");
    expect(sweepAway()).toBe(0);
  });
  it("leaves nothing behind when somebody deletes their account", () => {
    const { entry } = put(ann, show, card("Jolteon")), next = later();
    registerForShow(ann.id, next.id, "A1"); held(me, entry);
    go(AFTER);
    sweepAway(); askToBring(me.id, entry, next.id);
    deleteAccount(me.id, "password1");
    const count = (t: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).get(me.id) as { n: number }).n;
    expect([count("notifications"), count("wants"), count("sighting_asks")]).toEqual([0, 0, 0]);
    expect(closeCalls(ann.id, getShow(show.id)!, getRegistration(ann.id, show.id)!.id)).toEqual([]);
  });
});

describe("another time zone", () => {
  it("counts a card bought on the first morning, east of Greenwich too", () => {
    // Nine in the morning on the 10th in Auckland is still the 9th in UTC.
    const there = createShow(org.id, { name: "Auckland Show", starts_on: DAY, timezone: "Pacific/Auckland" });
    go("2026-07-09T21:00:00Z");
    addToWalk(me.id, put(ann, there, card("Jolteon", { card_number: "4/64" })).entry);
    const [bought] = saveImport(me.id, "generic", [card("Jolteon", { card_number: "4/64" })]).cardIds;
    getDb().prepare("UPDATE cards SET created_at = '2026-07-09T22:00:00.000Z' WHERE id = ?").run(bought);
    go("2026-07-11T02:00:00Z");
    expect(gotAway(me.id, there)).toEqual([]);
    // One they had before that day is no sign.
    getDb().prepare("UPDATE cards SET created_at = '2026-07-08T22:00:00.000Z' WHERE id = ?").run(bought);
    expect(gotAway(me.id, there)).toHaveLength(1);
  });
});
