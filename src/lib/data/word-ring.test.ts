// The organizer's word on a phone whose owner asked for it, and in Alerts (judge 12, B1): checks 1 to 3, and what must never be.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { opened, phone, type Phone } from "@/lib/ring/testkit";
import type { Ring } from "@/lib/ring/words";
import type { Show, User } from "@/lib/types";
import {
  blockPerson, claimDesk, correctWord, createSession, createShow, decide, hushOrganizer, listNotifications, newsOf, noteToVendors, organizerDesk, planShow, registerForShow, report, ringWords, saveDevice, sendRings,
  setNumbers, setShowHours, takeNumber, callNumber, getRegistration, leaveShow, takeWordBack, unreadNotificationCount, unreadWords, wordAlerts, wordAt, wordFor, wordToAll, wordsOn, wordsSeen,
} from ".";
import { freshDb, makeUser } from "./testkit";

const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`), go = (clock: string, day = 1) => { vi.setSystemTime(T(clock, day)); };
const LOST = "Lost child at the help desk: Tim, 6, red shirt.", DOOR = "The side door is closed. Use the main entrance.", SAYS = "The organizer of Motor City Card Show wrote something. Tap to read.";
let org: User, ada: User, ben: User, vault: User, show: Show, n = 0, got: { url: string; urgency: string; body: Uint8Array }[];
const phones = new Map<string, Phone>(), sessions = new Map<number, string>();
async function on(u: User, words = true, token = createSession(u.id).token) {
  const p = phone(`https://fcm.googleapis.com/fcm/send/${u.name}-${n++}`), r = await saveDevice(u.id, token, p, "https://showswap.example");
  phones.set(p.endpoint, p); sessions.set(u.id, token);
  if (words) ringWords(u.id, token, true);
  return { token, ...r };
}
async function rang(): Promise<string[]> {
  for (let i = 0; i < 6; i++) await sendRings();
  return got.splice(0).map((g) => { const r = JSON.parse(opened(g.body, phones.get(g.url)!)) as Ring; return `${/send\/(\w+)-/.exec(g.url)![1]} ${g.urgency} ${r.t}: ${r.b} ${r.u}`; });
}
const ring = (who: string) => `${who} normal ShowSwap: ${SAYS} /alerts`;
const send = (text = DOOR, how = "day", goes: number | undefined = 0) => { wordToAll(org.id, show.id, text, how, false, new Date(), goes); return wordAt(show.slug)!.id; };
beforeEach(() => {
  vi.stubEnv("SHOWSWAP_OFFLINE", "on");
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb(); got = [];
  (globalThis as { __showswapWords?: Map<string, unknown> }).__showswapWords?.clear();
  (globalThis as { __showswapRingHost?: object }).__showswapRingHost = { soon: () => {}, wake: () => {} };
  vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string>; body: Uint8Array }) => { got.push({ url, urgency: init.headers.urgency, body: init.body }); return new Response(null, { status: 201 }); });
  [org, ada, ben, vault] = ["Org", "Ada", "Ben", "Vault"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Motor City Card Show", city: "Detroit", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(org.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
  registerForShow(vault.id, show.id, "B12");
  for (const u of [ada, ben]) planShow(u.id, show.id, "going");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); delete (globalThis as { __showswapRingHost?: object }).__showswapRingHost; });

it("1. without the tick a phone that rings for everything else stays silent: a line in Alerts, no dot, no row", async () => {
  const { words, token } = await on(ben, false);
  expect([words, wordsOn(token)]).toEqual([false, false]);
  const before = newsOf(ben.id).alerts;
  send();
  expect(await rang()).toEqual([]);
  expect(getDb().prepare("SELECT COUNT(*) AS n FROM rings").get()).toEqual({ n: 0 });
  for (const u of [ben, ada]) {
    expect([newsOf(u.id).alerts - before, unreadWords(u.id), unreadNotificationCount(u.id), listNotifications(u.id).length]).toEqual([0, 0, 0, 0]);
    expect(wordAlerts(u.id)).toEqual([{ id: expect.any(Number), at: T("13:00").toISOString(), text: `Motor City Card Show, 1:00 PM: ${DOOR}`, href: `/shows/${show.slug}/help#written`, unread: false }]);
    expect(wordFor(u.id)?.text).toBe(DOOR);
  }
});
it("2. with it one ring for each new word, also while two stand, without a word of the organizer’s on the locked screen, and a dot until Alerts was open", async () => {
  await on(ada); await on(ben, false);
  send(LOST);
  expect(await rang()).toEqual([ring("Ada")]);
  go("13:05");
  const second = send(DOOR);
  expect(await rang()).toEqual([ring("Ada")]);
  expect(await rang()).toEqual([]);
  expect([unreadWords(ada.id), newsOf(ada.id).alerts, newsOf(ben.id).alerts]).toEqual([2, 2, 0]);
  wordsSeen(ada.id, second);
  expect([unreadWords(ada.id), newsOf(ada.id).alerts]).toEqual([0, 0]);
  expect(wordAlerts(ada.id).map((w) => [w.text.split(": ")[1].slice(0, 8), w.unread])).toEqual([["The side", false], ["Lost chi", false]]);
});
it("2. “Correct it” changes Alerts and rings nobody again; “Take it back” rings nobody, says “taken back” and not once more what it was; nor does the older one that stands alone again", async () => {
  await on(ada);
  send(LOST);
  go("13:05");
  const second = send(DOOR);
  await rang();
  wordsSeen(ada.id, second);
  go("13:10");
  correctWord(org.id, second, "The back door is closed.");
  expect([await rang(), unreadWords(ada.id)]).toEqual([[], 0]);
  expect(wordAlerts(ada.id).map((w) => w.text)).toEqual(["Motor City Card Show, 1:10 PM, corrected: The back door is closed.", `Motor City Card Show, 1:00 PM: ${LOST}`]);
  takeWordBack(org.id, wordAt(show.slug)!.id);
  expect([await rang(), wordAt(show.slug)?.text]).toEqual([[], LOST]);
  expect(wordAlerts(ada.id)[0]).toMatchObject({ text: "Motor City Card Show: what the organizer wrote at 1:10 PM was taken back.", href: "", unread: false });
  takeWordBack(org.id, wordAt(show.slug)!.id);
  expect([await rang(), wordFor(ada.id), JSON.stringify(wordAlerts(ada.id)).includes("Tim")]).toEqual([[], null, false]);
});
it("corrected before it went out it rings once; taken back or taken down before, not at all", async () => {
  await on(ada);
  correctWord(org.id, send(), "The back door is closed.");
  expect(await rang()).toEqual([ring("Ada")]);
  go("13:05");
  takeWordBack(org.id, send("The raffle is at 3."));
  expect([await rang(), unreadWords(ada.id)]).toEqual([[], 1]);
  go("13:10");
  const bad = send("The raffle is at 4.");
  report(ben.id, "show_word", bad, "not true");
  const desk = makeUser("Desk"), key = "a-long-enough-key-for-the-desk-2030";
  vi.stubEnv("SHOWSWAP_OWNERS", `${(getDb().prepare("SELECT email FROM users WHERE id = ?").get(desk.id) as { email: string }).email}=${key}`);
  claimDesk(desk.id, key);
  decide(desk.id, "show_word", bad, "removed");
  expect(await rang()).toEqual([]);
  expect(wordAlerts(ada.id)[0].text).toMatch(/was taken down\.$/);
});
it("3. a vendor who has turned the organizer’s notes off gets none of it, also when they are going as a visitor", async () => {
  await on(vault);
  send();
  expect([await rang(), wordAlerts(vault.id).length, unreadWords(vault.id)]).toEqual([[ring("Vault")], 1, 1]);
  hushOrganizer(vault.id, getRegistration(vault.id, show.id)!.id, true);
  planShow(vault.id, show.id, "going");
  go("13:05"); send("The raffle is at 3.");
  expect([await rang(), wordAlerts(vault.id), unreadWords(vault.id), newsOf(vault.id).alerts]).toEqual([[], [], 0, 0]);
});
it("nor does whoever is not there, has blocked the organizer, or wrote it; and a note to the vendors is not this", async () => {
  const sam = makeUser("Sam");
  for (const u of [ada, sam, org]) await on(u);
  blockPerson(ada.id, org.id);
  send(); noteToVendors(org.id, show.id, "Load out from the back.");
  expect([await rang(), ...[ada, sam, org].map((u) => wordAlerts(u.id).length)]).toEqual([[], 0, 0, 0]);
});
it("not at night, not outside the show’s days, and the next day the line is gone", async () => {
  await on(ada);
  go("23:00"); send();
  expect(await rang()).toEqual([]);
  go("07:30", 2);
  expect([await rang(), wordAlerts(ada.id), unreadWords(ada.id)]).toEqual([[], [], 0]);
  go("12:00", 3);
  expect(() => send("Thank you all.")).toThrow();
});
it("only the phone that was ticked rings, the tick goes with “Turn it off”, and a new address of the same phone keeps it", async () => {
  const first = await on(ada), other = await on(ada, false);
  send();
  expect(await rang()).toHaveLength(1);
  expect((await on(ada, false, first.token)).words).toBe(true);
  expect([wordsOn(first.token), wordsOn(other.token)]).toEqual([true, false]);
  ringWords(ada.id, first.token, false);
  go("13:05"); send("The raffle is at 3.");
  expect([await rang(), unreadWords(ada.id)]).toEqual([[], 0]);
  expect(() => ringWords(ben.id, first.token, true)).toThrow("does not ring yet");
  expect(wordsOn(first.token)).toBe(false);
});
it("what stood before they ticked it neither rings nor has a dot; what rang stays in Alerts when their number is over", async () => {
  const cleo = makeUser("Cleo"), table = getRegistration(vault.id, show.id)!.id;
  setNumbers(vault.id, show.id, true); takeNumber(cleo.id, table);
  send();
  await on(cleo);
  expect([await rang(), unreadWords(cleo.id)]).toEqual([[], 0]);
  go("13:05"); send("The raffle is at 3.");
  expect(await rang()).toEqual([ring("Cleo")]);
  getDb().prepare("UPDATE line_places SET state = 'done' WHERE user_id = ?").run(cleo.id);
  go("13:15");
  expect([wordFor(cleo.id), wordAlerts(cleo.id).length]).toEqual([null, 1]);
});
it("somebody’s turn goes out before a word that many are rung for", async () => {
  const many = Array.from({ length: 12 }, (_, i) => makeUser(`V${i}`)), table = getRegistration(vault.id, show.id)!.id;
  for (const u of many) { planShow(u.id, show.id, "going"); await on(u); }
  setNumbers(vault.id, show.id, true); takeNumber(ben.id, table); await on(ben, false);
  send();
  vi.setSystemTime(Date.now() + 5000);
  callNumber(vault.id, show.id, { n: 1, tap: "t1", ageMs: 0 });
  await sendRings();
  expect(got.length).toBeLessThan(13);
  expect((await rang())[0]).toMatch(/^Ben high Your turn: number 1/);
});
it("the organizer reads nothing about it: the same desk and the same answer, whoever has ticked it", async () => {
  const desk = () => JSON.stringify(organizerDesk(org.id, show.id)), told = () => wordToAll(org.id, show.id, DOOR, "1", false, new Date(), 0);
  const none = [told(), desk()];
  getDb().prepare("DELETE FROM organizer_notes").run(); getDb().prepare("DELETE FROM sqlite_sequence WHERE name = 'organizer_notes'").run();
  await on(ada); await on(vault);
  expect([told(), desk()]).toEqual(none);
  leaveShow(vault.id, show.id);
  expect(desk()).not.toMatch(/phone|ring/i);
});
