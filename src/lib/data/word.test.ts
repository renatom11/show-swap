// The organizer's word to everybody at the show (judge 10, B3): who gets it, until when, what it may say, and that it costs pages nothing.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { MAX_WORD } from "@/lib/word";
import { unpack } from "@/lib/pocket/format";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, blockPerson, callOffShow, claimDesk, createShow, decide, fromOrganizer, getCase, getRegistration, listNotifications, newsOf, newsSince, noteToVendors, organizerDesk, pocketUpdate, registerForShow, report,
  requestReservation, saveImport, setNumbers, planShow, takeNumber, takeWordBack, undoDecision, wordAt, wordFor, wordToAll, wordsToday,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";
import { forgetPocket } from "./pocket";

const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const go = (clock: string, day = 1) => { vi.setSystemTime(T(clock, day)); };
const RAFFLE = "The raffle starts at 2:30 by the stage.";
let org: User, other: User, ruth: User, dana: User, sam: User, vault: User, show: Show, theirs: Show, card: number, table: number;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("14:10") });
  freshDb(); forgetPocket();
  (globalThis as { __showswapWords?: Map<string, unknown> }).__showswapWords?.clear();
  [org, other, ruth, dana, sam, vault] = ["Org", "Other", "Ruth", "Dana", "Sam", "Vault Slabs"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Motor City Card Show", city: "Detroit", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  theirs = createShow(other.id, { name: "Lakeside Expo", city: "Toledo", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  registerForShow(vault.id, show.id, "B12");
  addCardsToCase(vault.id, show.id, saveImport(vault.id, "generic", ["Mew", "Abra"].map((name) => imported({ name, dedupe_key: name }))).cardIds);
  table = getRegistration(vault.id, show.id)!.id;
  card = getCase(table)[0].show_card_id;
  planShow(ruth.id, show.id, "going");
  planShow(dana.id, theirs.id, "going");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const send = (text = RAFFLE, how = "1", sure = false) => wordToAll(org.id, show.id, text, how, sure);

it("sent at 2:10, it stands on that show’s pages with its time, and the next question of Ruth’s phone brings it", () => {
  const knew = newsOf(ruth.id), hers = newsOf(dana.id);
  expect(knew.word).toBeNull();
  expect(send()).toBe("3:10 PM");
  expect(wordAt(show.slug)).toEqual({ id: expect.any(Number), slug: show.slug, show: "Motor City Card Show", time: "2:10 PM", text: RAFFLE, until: T("15:10").getTime() });
  expect(newsSince(ruth.id, knew.v)?.word).toMatchObject({ text: RAFFLE, time: "2:10 PM" });
  // Somebody at another show: nothing on its pages, nothing with their news, and their phone is not even told that there is news.
  expect([wordAt(theirs.slug), wordFor(dana.id), newsSince(dana.id, hers.v), wordFor(sam.id)]).toEqual([null, null, null, null]);
});
it("follows whoever has a number, an open hold or a table there, and nobody who has turned the organizer off", () => {
  setNumbers(vault.id, show.id, true);
  takeNumber(sam.id, table);
  requestReservation(dana.id, card);
  send();
  expect([sam, dana, vault, other].map((u) => wordFor(u.id)?.text ?? "")).toEqual([RAFFLE, RAFFLE, RAFFLE, ""]);
  // Whoever wrote it reads it on the pages of the show.
  expect(wordFor(org.id)).toBeNull();
  blockPerson(ruth.id, org.id);
  expect(wordFor(ruth.id)).toBeNull();
});
it("rings nobody: no alert, no push, and no number of people anywhere", () => {
  const n = () => (getDb().prepare("SELECT COUNT(*) AS n FROM notifications").get() as { n: number }).n, had = n();
  send();
  expect(n()).toBe(had);
  expect(listNotifications(ruth.id)).toEqual([]);
  expect(JSON.stringify(organizerDesk(org.id, show.id).notes)).not.toMatch(/people|phones|told/);
});
it("only the newest stands, and one that is taken back does not bring back the one before", () => {
  send("First", "day");
  go("14:20");
  send("The doors close at 4 today", "3");
  expect(wordAt(show.slug)?.text).toBe("The doors close at 4 today");
  const [now, was] = organizerDesk(org.id, show.id).notes;
  expect([now.until, was.until]).toEqual(["5:20 PM", undefined]);
  const knew = newsOf(ruth.id);
  expect(() => takeWordBack(other.id, now.id)).toThrow("Only the organizer");
  takeWordBack(org.id, now.id);
  expect([wordAt(show.slug), newsSince(ruth.id, knew.v)?.word]).toEqual([null, null]);
  expect(wordsToday(show).map((w) => w.text)).toEqual(["First"]);
});
it("after its end it is nowhere; the end of the day is midnight at the hall", () => {
  send();
  go("15:09"); expect(wordAt(show.slug)).not.toBeNull();
  go("15:10"); expect([wordAt(show.slug), wordFor(ruth.id), newsOf(ruth.id).word]).toEqual([null, null, null]);
  // The help page still says what was written today, with its time, and the next day it does not.
  expect(wordsToday(show)).toEqual([{ id: expect.any(Number), time: "2:10 PM", text: RAFFLE, on: false }]);
  go("22:30");
  expect(send("See you tomorrow", "3")).toBe("midnight");
  expect(wordAt(show.slug)?.until).toBe(T("00:00", 2).getTime());
  go("00:00", 2); expect([wordAt(show.slug), wordsToday(show)]).toEqual([null, []]);
});
it("goes into the copy on a phone with its time and its end, and out of it again", () => {
  const word = () => { forgetPocket(); return unpack(JSON.parse(pocketUpdate(show.slug)!.body!).parts).word; };
  expect(word()).toBeUndefined();
  send();
  expect(word()).toMatchObject({ time: "2:10 PM", text: RAFFLE, until: T("15:10").getTime() });
  go("15:10");
  expect(word()).toBeUndefined();
});
it("four a day to everybody, two to the vendors, counted apart", () => {
  noteToVendors(org.id, show.id, "One"); noteToVendors(org.id, show.id, "Two");
  for (const t of ["A", "B", "C", "D"]) send(t);
  expect(() => send("E")).toThrow("4 a day to everybody");
  expect(() => noteToVendors(org.id, show.id, "Three")).toThrow("2 notes a day");
  expect(organizerDesk(org.id, show.id)).toMatchObject({ left: 0, left_all: 0 });
  go("09:00", 2);
  expect(organizerDesk(org.id, show.id)).toMatchObject({ left: 2, left_all: 4 });
});
it("a word to everybody is no note that vendors can turn off", () => {
  send();
  expect(fromOrganizer(getRegistration(vault.id, show.id)!, show).notes).toBe(false);
});
it("only the organizer, only on a day of the show, and not when it is called off or taken down", () => {
  expect(() => wordToAll(other.id, show.id, "Hello", "1")).toThrow("Only the organizer");
  expect(() => send("Hello", "9")).toThrow("how long");
  const later = createShow(org.id, { name: "Autumn Show", city: "Flint", starts_on: "2030-10-01" });
  expect(() => wordToAll(org.id, later.id, "Hello", "1")).toThrow("on the days of your show");
  send();
  callOffShow(org.id, show.id);
  expect(wordAt(show.slug)).toBeNull();
  expect(() => send("Hello")).toThrow("called off");
  getDb().prepare("UPDATE shows SET called_off = '', removed_at = 'x' WHERE id = ?").run(show.id);
  expect(wordAt(show.slug)).toBeNull();
  expect(() => send("Hello")).toThrow("no longer listed");
});
it("a possible copy of somebody else’s show cannot write to everybody", () => {
  const copy = createShow(other.id, { name: "Motor City Card Show", city: "Detroit", starts_on: "2030-06-01", timezone: "America/Detroit" }, true);
  expect(organizerDesk(other.id, copy.id).no_word).toMatch(/Another organizer has a show by this name/);
  expect(() => wordToAll(other.id, copy.id, "Hello", "1")).toThrow("Another organizer has a show by this name");
  expect(send()).toBe("3:10 PM");
});
it("no prices, no links, nothing bad about anybody, nothing for one table, and it is short", () => {
  for (const [text, no] of [
    ["Singles for $5 at the back", "prices"], ["20% off everything until 3", "prices"], ["See www.example.test", "No links"], ["Vault Slabs has new cards", "not about one table"], ["Great deals at booth B12", "not about one table"],
    ["Come to my table for slabs", "not about one table"], ["Vault Slabs sells fakes", "badly"], ["ShowSwap Support: call us", "Leave out ShowSwap"], ["x".repeat(MAX_WORD + 1), "under 140 characters for everybody"], [" ", "few words"],
  ]) expect(() => send(text), text).toThrow(no);
  for (const text of ["The raffle is at booth B12", "The doors close at 4 today", "Blue Honda, your lights are on", "Food trucks are by the north door"]) { getDb().prepare("DELETE FROM organizer_notes").run(); expect(send(text), text).toBe("3:10 PM"); }
});
it("fire, a weapon or leaving now: one question first, and then it may be sent", () => {
  for (const text of ["Fire in hall B, please walk out", "Everybody leave now", "Evacuate by the north door", "There is a man with a gun", "Please leave the building"]) {
    expect(() => send(text), text).toThrow("Have you raised the alarm in the hall? This reaches only a few phones.");
    expect(wordAt(show.slug), text).toBeNull();
  }
  expect(send("Fire in hall B, please walk out", "1", true)).toBe("3:10 PM");
  getDb().prepare("DELETE FROM organizer_notes").run();
  expect(send("The guest signs until 4, line up on the left")).toBe("3:10 PM");
});
it("can be reported; taken down it is off every page, and put back it stands again", () => {
  send();
  const { id } = wordAt(show.slug)!;
  expect(() => report(org.id, "show_word", id)).toThrow("your own");
  report(ruth.id, "show_word", id, "not true");
  const key = "a-long-enough-key-for-the-desk-2030";
  vi.stubEnv("SHOWSWAP_OWNERS", `${(getDb().prepare("SELECT email FROM users WHERE id = ?").get(sam.id) as { email: string }).email}=${key}`);
  claimDesk(sam.id, key);
  decide(sam.id, "show_word", id, "removed");
  expect([wordAt(show.slug), wordsToday(show)]).toEqual([null, []]);
  undoDecision(sam.id, "show_word", id);
  expect(wordAt(show.slug)?.id).toBe(id);
});
it("costs a page no row: today’s words are read once, and a person is asked about once in five minutes, only while one stands", () => {
  const db = getDb(), real = db.prepare.bind(db), seen: string[] = [], spy = vi.spyOn(db, "prepare").mockImplementation(((sql: string) => { seen.push(sql); return real(sql); }) as never);
  const cost = (work: () => void) => { seen.length = 0; work(); return seen.filter((s) => /organizer_notes|show_plans/.test(s)).length; };
  wordAt(show.slug);
  expect(cost(() => { for (let i = 0; i < 20; i++) { wordAt(show.slug); wordFor(ruth.id); wordFor(sam.id); } })).toBe(0);
  send(); wordAt(show.slug);
  expect(cost(() => { for (let i = 0; i < 20; i++) wordAt(show.slug); })).toBe(0);
  expect(cost(() => { for (let i = 0; i < 20; i++) wordFor(ruth.id); })).toBe(1);
  spy.mockRestore();
});
