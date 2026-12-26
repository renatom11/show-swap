// The organizer's word to everybody at the show (judge 10, B3): who gets it, until when, what it may say, and that it costs pages nothing.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { MAX_WORD, linesOf } from "@/lib/word";
import { unpack } from "@/lib/pocket/format";
import type { Show, User } from "@/lib/types";
import {
  StandsError, addCardsToCase, blockPerson, callOffShow, claimDesk, createShow, decide, fromOrganizer, getCase, getRegistration, listNotifications, newsOf, newsSince, noteToVendors, organizerDesk, pocketUpdate, registerForShow, report,
  requestReservation, saveImport, setNumbers, planShow, takeNumber, takeWordBack, correctWord, boardAnswer, boardOf, undoDecision, wordAt, wordFor, wordToAll, wordsToday,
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
/** `goes`: what they answer when one still stands. Unless said otherwise the new one takes its place. */
const send = (text = RAFFLE, how = "1", sure = false, goes: number | undefined = wordAt(show.slug)?.id) => wordToAll(org.id, show.id, text, how, sure, new Date(), goes);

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
it("one that took the place of another stands alone, and taken back it does not bring the other back", () => {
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
  expect(wordsToday(show)).toEqual([{ id: expect.any(Number), time: "2:10 PM", text: RAFFLE, on: false, corrected: false }]);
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

// ---- behind the table, and on the television (PRIYA-26)
it("is on My case at once for somebody who signs up a table while it stands, also when they had been asked about a moment before", () => {
  send();
  expect(wordFor(sam.id)).toBeNull();
  registerForShow(sam.id, show.id, "C4");
  go("14:11");
  expect(wordFor(sam.id)?.text).toBe(RAFFLE);
});
it("is on My case of a table at a show that was moved to today after it had been signed up", () => {
  const moved = createShow(other.id, { name: "February Show", city: "Novi", starts_on: "2030-07-01", timezone: "America/Detroit" });
  registerForShow(sam.id, moved.id, "30");
  expect(() => wordToAll(other.id, moved.id, "We close at 1", "1")).toThrow("on the days of your show");
  getDb().prepare("UPDATE shows SET starts_on = '2030-06-01', ends_on = '2030-06-01' WHERE id = ?").run(moved.id);
  wordToAll(other.id, moved.id, "We close at 1", "1");
  expect(wordFor(sam.id)?.text).toBe("We close at 1");
});
it("follows whoever helps at a table, and not once they have stopped", () => {
  getDb().prepare("INSERT INTO table_helpers (show_vendor_id, helper_id, last_day) VALUES (?, ?, '2030-06-02')").run(table, sam.id);
  const knew = newsOf(sam.id);
  send();
  expect([wordFor(sam.id)?.text, newsSince(sam.id, knew.v)?.word?.text]).toEqual([RAFFLE, RAFFLE]);
  getDb().prepare("UPDATE table_helpers SET last_day = ''").run();
  go("14:20");
  expect(wordFor(sam.id)).toBeNull();
});
it("stands on the big board with its time while it holds, and what is taken back or taken down is off it with the next question", () => {
  const word = () => (JSON.parse(boardAnswer(show.slug, Date.now())!) as { word: unknown }).word;
  expect(word()).toBeNull();
  send();
  expect(word()).toEqual({ from: "From the organizer, 2:10 PM", text: RAFFLE, until: T("15:10").getTime() });
  takeWordBack(org.id, wordAt(show.slug)!.id);
  expect(word()).toBeNull();
  send("The doors close at 4 today");
  getDb().prepare("UPDATE organizer_notes SET off = 'down 2030-06-01T18:10:00.000Z' WHERE off = ''").run();
  expect(boardOf(show).word).toBeNull();
  go("15:10");
  send("Food trucks are here");
  callOffShow(org.id, show.id);
  expect(word()).toBeNull();
});

// ---- a correction (PRIYA-27)
const fix = (text: string, id = organizerDesk(org.id, show.id).notes.find((n) => n.all)!.id, sure = false) => correctWord(org.id, id, text, sure);
it("after four, the last one can still be corrected: a new word for every phone, marked, and none of the four", () => {
  for (const t of ["A", "B", "C", "The show closes at 1 PM"]) send(t);
  const was = wordAt(show.slug)!, knew = newsOf(ruth.id);
  go("14:12");
  takeWordBack(org.id, was.id);
  expect(organizerDesk(org.id, show.id)).toMatchObject({ left_all: 0, left_fixes: 3, notes: [{ id: was.id, fix: true, became: "Taken back at 2:12 PM" }, { fix: false }, { fix: false }, { fix: false }] });
  expect(fix("The show closes at 3 PM")).toBe("3:12 PM");
  const now = wordAt(show.slug)!;
  expect(now).toMatchObject({ text: "The show closes at 3 PM", time: "2:12 PM", corrected: true });
  expect(now.id).toBeGreaterThan(was.id);
  expect(newsSince(ruth.id, knew.v)?.word).toMatchObject({ id: now.id, corrected: true });
  expect(boardOf(show).word?.from).toBe("From the organizer, 2:12 PM, corrected");
  expect(() => send("E")).toThrow("4 a day");
  // Visitors do not find the wrong one on the help page.
  expect(wordsToday(show).map((w) => [w.text, w.corrected])).toEqual([["The show closes at 3 PM", true], ["C", false], ["B", false], ["A", false]]);
});
it("keeps the end of the one it corrects when that is later", () => {
  send("The raffle is at 2", "day");
  expect(fix("The raffle is at 3")).toBe("midnight");
});
it("is no way around the four: only the newest, while it stands or ten minutes after it was taken back, and three a day", () => {
  send("First"); send("Second");
  const [second, first] = organizerDesk(org.id, show.id).notes;
  expect(() => fix("Other", first.id)).toThrow("newer one");
  expect(() => correctWord(other.id, second.id, "Other")).toThrow("Only the organizer");
  expect(() => fix("Second")).toThrow("same words");
  takeWordBack(org.id, second.id);
  go("14:20");
  expect(organizerDesk(org.id, show.id).notes[0].fix).toBe(false);
  expect(() => fix("Other")).toThrow("10 minutes after");
  send("Third");
  for (const t of ["One", "Two", "Three"]) fix(t);
  expect(() => fix("Four")).toThrow("3 corrections a day");
  expect(organizerDesk(org.id, show.id)).toMatchObject({ left_all: 1, left_fixes: 0 });
  expect(organizerDesk(org.id, show.id).notes.some((n) => n.fix)).toBe(false);
  go("16:00");
  expect(() => fix("Late")).toThrow("Its time is over");
});
it("goes through the same checks and the same question, and what was taken down is not corrected", () => {
  send();
  expect(() => fix("Singles for $5 at the back")).toThrow("prices");
  expect(() => fix("Vault Slabs has new cards")).toThrow("not about one table");
  expect(() => fix("Everybody leave now")).toThrow("Have you raised the alarm in the hall?");
  expect(wordAt(show.slug)?.text).toBe(RAFFLE);
  fix("Everybody leave now", undefined, true);
  expect(wordAt(show.slug)?.text).toBe("Everybody leave now");
  getDb().prepare("UPDATE organizer_notes SET off = 'down 2030-06-01T18:10:00.000Z' WHERE id = ?").run(wordAt(show.slug)!.id);
  expect(organizerDesk(org.id, show.id).notes[0]).toMatchObject({ fix: false, became: "Taken down at 2:10 PM" });
  expect(() => fix("Again")).toThrow("taken down");
});

// ---- two that stand together (PRIYA-29)
const texts = () => linesOf(wordAt(show.slug)).map((w) => w.text), ids = () => linesOf(wordAt(show.slug)).map((w) => w.id), CLOSE = "The show closes at 6 PM", DOOR = "The side door is closed";
const asks = (text: string, goes?: number) => { try { wordToAll(org.id, show.id, text, "1", false, new Date(), goes); return "sent"; } catch (e) { if (e instanceof StandsError) return `${e.on.map((w) => w.text).join(" + ")}: ${e.message}`; throw e; } };
it("asks before it is sent while one still stands; both stand then, newest first, everywhere", () => {
  send(CLOSE, "3");
  const knew = newsOf(ruth.id);
  go("14:20");
  expect(asks(DOOR)).toBe(`${CLOSE}: “${CLOSE}” still stands, until 5:10 PM. Keep both, or does the new one take its place?`);
  expect(texts()).toEqual([CLOSE]);
  expect(asks(DOOR, 0)).toBe("sent");
  expect(texts()).toEqual([DOOR, CLOSE]);
  expect(linesOf(newsSince(ruth.id, knew.v)?.word).map((w) => w.text)).toEqual([DOOR, CLOSE]);
  expect(JSON.parse(boardAnswer(show.slug, Date.now())!).word).toMatchObject({ text: DOOR, also: { from: "From the organizer, 2:10 PM", text: CLOSE } });
  forgetPocket();
  expect(linesOf(unpack(JSON.parse(pocketUpdate(show.slug)!.body!).parts).word).map((w) => w.text)).toEqual([DOOR, CLOSE]);
  expect(organizerDesk(org.id, show.id).notes.map((n) => [n.text, n.until])).toEqual([[DOOR, "3:20 PM"], [CLOSE, "5:10 PM"]]);
  expect(wordsToday(show).map((w) => w.on)).toEqual([true, true]);
});
it("before a third it asks which one goes, and none goes by itself", () => {
  send(CLOSE, "3"); send(DOOR, "1", false, 0);
  const [door, close] = ids();
  for (const goes of [undefined, 0, 999]) expect(asks(RAFFLE, goes)).toBe(`${DOOR} + ${CLOSE}: Two still stand, and two at a time is the most. Which one goes?`);
  go("14:30");
  expect(asks(RAFFLE, door)).toBe("sent");
  expect(texts()).toEqual([RAFFLE, CLOSE]);
  expect(organizerDesk(org.id, show.id).notes.map((n) => n.became)).toEqual(["", "Replaced at 2:30 PM", ""]);
  // The raffle is off: the door had made room for it and stays away.
  takeWordBack(org.id, ids()[0]);
  expect(ids()).toEqual([close]);
});
it("the older one stands alone again when the newer one is taken back or over, for a phone that knew the newer one too, and not after its own end", () => {
  send(CLOSE, "3"); send(DOOR, "1", false, 0);
  const [door, close] = ids(), knew = newsOf(ruth.id);
  go("15:10");
  expect(wordAt(show.slug)).toMatchObject({ id: close, last: door });
  go("14:20");
  takeWordBack(org.id, door);
  expect(newsSince(ruth.id, knew.v)?.word).toMatchObject({ id: close, last: door });
  expect(JSON.parse(boardAnswer(show.slug, Date.now())!).word).toMatchObject({ text: CLOSE });
  go("17:10");
  expect(wordAt(show.slug)).toBeNull();
});
it("a correction takes the place of the wrong one alone, and what stood beside it stays", () => {
  send(CLOSE, "3"); send(DOOR, "1", false, 0);
  go("14:20");
  fix("The back door is closed");
  expect(texts()).toEqual(["The back door is closed", CLOSE]);
  expect(linesOf(wordAt(show.slug)).map((w) => w.corrected)).toEqual([true, undefined]);
  takeWordBack(org.id, ids()[0]);
  expect(texts()).toEqual([CLOSE]);
  fix("The west door is closed");
  expect(texts()).toEqual(["The west door is closed", CLOSE]);
});
it("one that is put back at the desk never makes three", () => {
  send(CLOSE, "3"); send(DOOR, "3", false, 0);
  const [door] = ids();
  getDb().prepare("UPDATE organizer_notes SET off = 'down x' WHERE id = ?").run(door);
  send(RAFFLE, "1", false, 0);
  getDb().prepare("UPDATE organizer_notes SET off = '' WHERE id = ?").run(door);
  expect(texts()).toEqual([RAFFLE, DOOR]);
});
it("words from before there could be two stand as they did: only the newest", () => {
  const add = (text: string) => Number(getDb().prepare("INSERT INTO organizer_notes (show_id, day, text, at, until) VALUES (?, '2030-06-01', ?, ?, ?)").run(show.id, text, new Date().toISOString(), T("18:00").toISOString()).lastInsertRowid);
  add("First"); const second = add("Second");
  expect(texts()).toEqual(["Second"]);
  send(DOOR, "1", false, 0);
  expect(texts()).toEqual([DOOR, "Second"]);
  takeWordBack(org.id, second);
  expect(texts()).toEqual([DOOR]);
});

// ---- the organizer's own list (PRIYA-28)
it("the list says of each when it was written and what became of it", () => {
  noteToVendors(org.id, show.id, "Load in from the back");
  send("The raffle is at 12");
  go("14:15"); send("The side door is blocked", "3");
  go("14:20"); fix("The back door is blocked");
  go("14:30"); takeWordBack(org.id, wordAt(show.slug)!.id);
  go("14:45"); send("Food trucks are here");
  const list = () => organizerDesk(org.id, show.id).notes.map((n) => `${n.time} ${n.text}: ${n.until ?? n.became}`);
  expect(list()).toEqual([
    "2:45 PM Food trucks are here: 3:45 PM", "2:20 PM The back door is blocked: Taken back at 2:30 PM", "2:15 PM The side door is blocked: Wrong. Corrected at 2:20 PM", "2:10 PM The raffle is at 12: Replaced at 2:15 PM", "2:10 PM Load in from the back: ",
  ]);
  go("09:00", 2);
  expect(list()[0]).toMatch(/^\D+1.*, 2:45 PM Food trucks are here: It stood until 3:45 PM$/);
});
