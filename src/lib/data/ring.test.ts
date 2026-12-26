import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { opened, phone, type Phone } from "@/lib/ring/testkit";
import { GAP_MS, MESSAGE_WAIT_MS, MOST_A_DAY, type Ring } from "@/lib/ring/words";
import type { Show, User } from "@/lib/types";
import {
  listNotifications, updateRegistration, acceptTrade, addCardsToCase, answerLine, callNumber, cancelReservation, completeReservation, confirmReservation, createSession, createShow, createCard, declineReservation, deleteAccount, deleteSession, deviceOn, dropDevice, getCase, giveNumber, getMyOpenReservation, getOrCreateThread, getRegistration, getThread,
  leaveShow, myLine, newSession, proposeTrade, registerForShow, removeFromCase, requestReservation, ringKey, saveDevice, saveImport, sendMessage, sendRings, setNumbers, setShowHours, setStatus, takeNumber, tapAway, tryRing, sweepRings,
} from ".";
import { demoLineAt } from "./line";
import type { RingHost } from "./ring";
// More in a row than ./messages lets a person write (MAX_UNANSWERED).
import { answerMeeting, getHunt, joinHunt, setHuntMeeting, startHunt } from "./hunt";
import { saveShowMap } from ".";
import { postMessage } from "./message-post";
import { freshDb, imported, makeUser } from "./testkit";
import { tx } from "./util";

const host = globalThis as { __showswapRingHost?: RingHost };
const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const go = (clock: string, day = 1) => { vi.setSystemTime(T(clock, day)); };
const later = (ms: number) => { vi.setSystemTime(Date.now() + ms); };
const MIN = 60_000, SITE = "https://showswap.example";

let casey: User, dana: User, vendor: User, organizer: User, show: Show, at: number, cards: Record<string, number>, n = 0;
/** The push services. */
let got: { url: string; ttl: number; urgency: string; topic: string; auth: string; body: Uint8Array }[], answer: (url: string) => number, wakes: number[], soons: number[];
const phones = new Map<string, Phone>();

async function on(u: User, token = createSession(u.id).token) {
  const p = phone(`https://fcm.googleapis.com/fcm/send/${u.name}-${n++}`), { mark } = await saveDevice(u.id, token, p, SITE);
  phones.set(p.endpoint, p);
  return { ...p, token, mark };
}
/** As the host does it: again at once for as long as something is due now. */
async function drain() {
  for (let i = 0; i < 6; i++) { await sendRings(); if (!getDb().prepare("SELECT 1 FROM rings WHERE due_at <> '' AND due_at <= ?").get(new Date().toISOString())) return; }
  throw new Error("it goes round and round");
}
/** What rang since the last time somebody asked, as the phone has it. */
async function rang(): Promise<(Ring & { to: string; ttl: number; urgency: string })[]> {
  await drain();
  return got.splice(0).map((g) => ({ ...(JSON.parse(opened(g.body, phones.get(g.url)!)) as Ring), to: /send\/(\w+)-/.exec(g.url)![1], ttl: g.ttl, urgency: g.urgency }));
}
const titles = async () => (await rang()).map((r) => `${r.to}: ${r.t}`);
const take = (u: User) => takeNumber(u.id, at);
const free = (num: number) => { later(3000); callNumber(vendor.id, show.id, { n: num, tap: `t${n++}`, ageMs: 0 }); };
const place = (u: User) => myLine(u.id, show).numbers[0];
const ask = (u: User, card: string) => requestReservation(u.id, cards[card]).id;
const rows = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

beforeEach(() => {
  vi.stubEnv("SHOWSWAP_OFFLINE", "on");
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb();
  got = []; wakes = []; soons = []; answer = () => 201;
  host.__showswapRingHost = { soon: (ms) => { soons.push(ms); }, wake: (t) => { wakes.push(t); } };
  vi.stubGlobal("fetch", async (url: string, init: { headers: Record<string, string>; body: Uint8Array }) => {
    const status = answer(url);
    if (status < 300) got.push({ url, ttl: Number(init.headers.ttl), urgency: init.headers.urgency, topic: init.headers.topic, auth: init.headers.authorization, body: init.body });
    return new Response(null, { status });
  });
  [organizer, casey, dana, vendor] = ["Org", "Casey", "Dana", "Vault"].map((x) => makeUser(x));
  show = createShow(organizer.id, { name: "Big Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(organizer.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
  registerForShow(vendor.id, show.id, "A3");
  addCardsToCase(vendor.id, show.id, saveImport(vendor.id, "generic", ["Gengar", "Lugia", "Mew", "Ditto"].map((name) => imported({ name }))).cardIds);
  at = getRegistration(vendor.id, show.id)!.id;
  cards = Object.fromEntries(getCase(at).map((e) => [e.name, e.show_card_id]));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); delete host.__showswapRingHost; });

describe("a table that has moved (ADA-5)", () => {
  const move = (booth: string) => updateRegistration(vendor.id, at, { booth });
  it("rings for a card that is kept there and for a number, not for a question or a walk, and never says whose table", async () => {
    for (const u of [casey, dana, organizer]) await on(u);
    confirmReservation(vendor.id, ask(casey, "Gengar"));
    ask(organizer, "Mew");
    await rang();
    move("F18");
    expect(await rang()).toEqual([expect.objectContaining({ to: "Casey", t: "The table you are going to has moved", b: "Booth F18. Open to see where it was." })]);
    later(10 * MIN);
    move("F19");
    expect(await titles()).toEqual(["Casey: The table you are going to has moved"]);
  });
  it("rings nobody before the doors open, and not for a number that was put back at once", async () => {
    await on(casey);
    confirmReservation(vendor.id, ask(casey, "Gengar"));
    await rang();
    move("F18"); move("A3");
    expect(await rang()).toEqual([]);
    vi.setSystemTime(T("08:30"));
    move("F18");
    expect([await rang(), listNotifications(casey.id).filter((n) => n.kind === "moved").length]).toEqual([[], 1]);
  });
});

describe("your turn", () => {
  it("rings at once, urgently, for as long as the place is kept, and says number, booth and time", async () => {
    await on(casey); take(casey); free(1);
    expect(soons).toContain(0);
    const [r, ...rest] = await rang();
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ to: "Casey", t: "Your turn: number 1", b: "Booth A3. Your place is kept until 1:05 PM.", u: `/shows/${show.slug}/vendors/${at}#number`, urgency: "high", ttl: 300, k: `line:${place(casey).id}` });
    expect(r.e).toBe(place(casey).until_ms);
    expect(await rang()).toEqual([]);
  });
  it("does not ring late: not for a place that is gone, given up, or already answered", async () => {
    await on(casey); await on(dana); take(casey); take(dana);
    free(1); later(6 * MIN);
    expect((await rang()).filter((r) => r.to === "Casey")).toEqual([]);
    free(2); answerLine(dana.id, place(dana).id, "coming");
    expect(await rang()).toEqual([]);
  });
  it("says who is next, once, and not to somebody who is first and has just read that on the screen", async () => {
    await on(casey); await on(dana); take(casey); take(dana);
    expect(await rang()).toEqual([]);
    later(2 * MIN); free(1);
    expect((await titles()).sort()).toEqual(["Casey: Your turn: number 1", "Dana: You are next: number 2"]);
    take(makeUser("Eli")); later(2 * MIN);
    expect(await rang()).toEqual([]);
    free(2);
    expect(await titles()).toEqual(["Dana: Your turn: number 2"]);
  });
  it("does not say who is next while nobody is at the table, and does as soon as somebody is", async () => {
    await on(dana); take(casey); take(dana); later(2 * MIN); await sendRings();
    tapAway(vendor.id, show.id, { op: "away", minutes: 20, tap: "a1", ageMs: 0 });
    answerLine(casey.id, place(casey).id, "leave");
    expect(await rang()).toEqual([]);
    later(5 * MIN); expect(await rang()).toEqual([]);
    tapAway(vendor.id, show.id, { op: "back", tap: "a2", ageMs: 0 });
    expect(await titles()).toEqual(["Dana: You are next: number 2"]);
    later(5 * MIN); expect(await rang()).toEqual([]);
  });
  it("and at the time they said, when nobody tapped anything", async () => {
    await on(dana); take(casey); take(dana); later(2 * MIN); await sendRings();
    tapAway(vendor.id, show.id, { op: "away", minutes: 20, tap: "a1", ageMs: 0 });
    answerLine(casey.id, place(casey).id, "leave");
    expect(await rang()).toEqual([]);
    expect(wakes.at(-1)).toBeGreaterThanOrEqual(Date.now() + 19 * MIN);
    vi.setSystemTime(wakes.at(-1)!);
    expect(await titles()).toEqual(["Dana: You are next: number 2"]);
  });
  it("rings again for the same number when it is called again, and replaces the ring before", async () => {
    await on(casey); take(casey); free(1);
    const [a] = await rang();
    later(6 * MIN); answerLine(casey.id, place(casey).id, "again"); await sendRings(); got = []; free(1);
    const [b] = await rang();
    expect([b.t, b.k]).toEqual(["Your turn: number 1", a.k]);
  });
  it("says that the table gives no more numbers, and that they are back when that was a mistake", async () => {
    await on(casey); take(makeUser("Eli")); take(casey);
    setNumbers(vendor.id, show.id, false);
    expect(await titles()).toEqual(["Casey: No more waiting with number 2"]);
    setNumbers(vendor.id, show.id, true);
    expect(await titles()).toEqual(["Casey: You still have number 2"]);
  });
  it("says it too when the table leaves the show, although its rows are gone by then", async () => {
    await on(casey); take(makeUser("Eli")); take(casey); await sendRings();
    leaveShow(vendor.id, show.id);
    const [r] = await rang();
    expect(r).toMatchObject({ t: "No more waiting with number 2", b: "Booth A3. The numbers there have ended. Open ShowSwap to see why.", u: `/shows/${show.slug}` });
  });
  it("tells the vendor about the first number of the day, and not about each", async () => {
    await on(vendor); take(casey);
    expect(await rang()).toMatchObject([{ to: "Vault", t: "Somebody took a number at your table", u: `/my-shows/${show.slug}#line`, urgency: "normal" }]);
    take(dana);
    expect(await rang()).toEqual([]);
  });
});

describe("the clock", () => {
  it("moves the demo's line on for a phone in a pocket, a few times and then no more", async () => {
    demoLineAt(at, ["P1", "P2", "P3"].map((x) => makeUser(x).id));
    getDb().prepare("UPDATE show_hours SET demo = 1").run();
    take(casey); await on(casey); // the phone says yes after it has the number
    const heard: string[] = [], began = Date.now();
    let turns = 0;
    await drain();
    while (wakes.length && turns < 40) { const next = wakes.at(-1)!; wakes = []; turns++; vi.setSystemTime(Math.max(Date.now(), next)); await drain(); heard.push(...got.splice(0).map((g) => `${Math.round((Date.now() - began) / 1000)} s: ${(JSON.parse(opened(g.body, phones.get(g.url)!)) as Ring).t}`)); }
    expect(heard).toEqual(["90 s: You are next: number 7", "120 s: Your turn: number 7"]);
    expect(turns).toBeLessThan(8);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM rings WHERE due_at <> ''").get()).toEqual({ n: 0 });
  });
  it("writes nothing down and sets no clock for a line in which nobody's phone rings", async () => {
    take(casey); take(dana); free(1);
    expect([rows("rings"), wakes, soons]).toEqual([0, [], []]);
  });
  it("goes on for the next person when the one it was set for has signed out", async () => {
    const c = await on(casey); take(casey); take(dana); await on(dana); await sendRings();
    deleteSession(c.token);
    expect(wakes.at(-1)).toBe(T("13:30").getTime());
    go("13:30");
    expect(await titles()).toEqual(["Dana: No more waiting with number 2"]);
    expect(getDb().prepare("SELECT DISTINCT state FROM line_places").all()).toEqual([{ state: "quiet" }]);
  });
  it("is set to the first of all that wait, never to a time that has passed", async () => {
    await on(casey); take(casey); confirmReservation(vendor.id, ask(casey, "Lugia")); await sendRings();
    // The line looks again in half an hour; the doors of the last day are tomorrow.
    expect(wakes.at(-1)).toBe(T("13:30").getTime());
    for (const w of wakes) expect(w).toBeGreaterThan(Date.now());
  });
});

describe("holds", () => {
  it("rings the vendor, several together, and not for one that was taken back or answered", async () => {
    await on(vendor); ask(casey, "Gengar");
    expect(await rang()).toMatchObject([{ t: "Somebody asks you to hold a card", u: "/reservations?tab=requests", k: `ask:${show.id}` }]);
    ask(dana, "Lugia"); ask(dana, "Mew");
    expect(await rang()).toEqual([]);
    expect(wakes.at(-1)).toBe(Date.now() + GAP_MS);
    later(GAP_MS);
    expect(await titles()).toEqual(["Vault: 3 requests to hold a card"]);
    later(GAP_MS); cancelReservation(casey.id, ask(casey, "Ditto"));
    expect(await rang()).toEqual([]);
  });
  it("says yes, no, that it has ended, or that the card is gone", async () => {
    await on(casey);
    const a = ask(casey, "Gengar"), b = ask(casey, "Lugia"); ask(casey, "Mew"); const d = ask(casey, "Ditto");
    confirmReservation(vendor.id, a);
    expect(await rang()).toMatchObject([{ t: "Your hold is confirmed", b: "Booth A3. The card is kept for you.", u: "/reservations", urgency: "normal" }]);
    declineReservation(vendor.id, b);
    expect(await titles()).toEqual(["Casey: The table can’t hold that card"]);
    declineReservation(vendor.id, a);
    expect(await rang()).toMatchObject([{ t: "Your hold has ended", urgency: "high" }]);
    setStatus(vendor.id, cards.Mew, "sold");
    expect(await titles()).toEqual(["Casey: A card you asked for is gone"]);
    confirmReservation(vendor.id, d); await rang(); setStatus(vendor.id, cards.Ditto, "available");
    expect(await titles()).toEqual(["Casey: Your hold has ended"]);
  });
  it("says it when the card is taken out of the case and the hold goes with it", async () => {
    await on(casey); ask(casey, "Gengar"); await sendRings();
    removeFromCase(vendor.id, cards.Gengar);
    expect(await rang()).toMatchObject([{ t: "A card you asked for is gone", b: "Booth A3. It is not there any more. Open to see which one." }]);
  });
  it("does not ring whoever just bought it, or whoever did it", async () => {
    await on(casey); const a = ask(casey, "Gengar"); confirmReservation(vendor.id, a); await rang();
    completeReservation(vendor.id, a, "sold");
    const b = ask(casey, "Lugia"); confirmReservation(vendor.id, b); await rang(); setStatus(vendor.id, cards.Lugia, "sold");
    cancelReservation(casey.id, ask(casey, "Mew"));
    expect(await rang()).toEqual([]);
  });
  it("only says what is true when it is sent", async () => {
    await on(casey); await on(vendor); const a = ask(casey, "Gengar"); confirmReservation(vendor.id, a); declineReservation(vendor.id, a);
    expect(await titles()).toEqual(["Casey: Your hold has ended"]);
  });
  it("mentions a card that is still kept 45 minutes before the doors close for good, and not on the day before", async () => {
    await on(casey); confirmReservation(vendor.id, ask(casey, "Gengar")); await rang();
    go("16:15"); expect(await rang()).toEqual([]);
    expect(wakes.at(-1)).toBe(T("16:15", 2).getTime());
    go("16:15", 2);
    const [r] = await rang();
    expect(r).toMatchObject({ t: "The doors close at 5 PM", b: "Booth A3. A card is still kept for you there.", ttl: 45 * 60 });
    expect(await rang()).toEqual([]);
  });
  it("knows a hold from before the phone said yes, and says nothing when it is over by then", async () => {
    const a = ask(casey, "Gengar"); confirmReservation(vendor.id, a); await on(casey); await sendRings();
    expect(wakes.at(-1)).toBe(T("16:15", 2).getTime());
    declineReservation(vendor.id, a); await rang(); go("16:15", 2);
    expect(await rang()).toEqual([]);
  });
});

describe("messages", () => {
  const write = (from: User, card = "Gengar") => { const t = getOrCreateThread(from.id, vendor.id, { showId: show.id, showCardId: cards[card] }); sendMessage(from.id, t.id, "I would give 900 for it"); return t.id; };
  it("ring once for one sender, after a moment, and not when they were read by then", async () => {
    await on(vendor);
    const t = write(casey);
    expect(await rang()).toEqual([]);
    later(MESSAGE_WAIT_MS);
    const [r] = await rang();
    expect(r).toMatchObject({ t: "New message about a card", b: "Open ShowSwap to read it.", u: `/inbox/${t}` });
    expect(JSON.stringify(r)).not.toMatch(/900|Casey|Gengar/);
    write(casey); write(casey, "Lugia"); later(MESSAGE_WAIT_MS);
    expect(await rang()).toEqual([]);
    later(GAP_MS);
    expect(await rang()).toHaveLength(1);
    later(GAP_MS); const seen = write(dana); getThread(vendor.id, seen); later(MESSAGE_WAIT_MS);
    expect(await rang()).toEqual([]);
  });
  it("are one ring for a trade that is agreed, not two", async () => {
    await on(casey);
    getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(vendor.id);
    const mine = createCard(casey.id, { name: "Eevee", intent: "sale_or_trade" }).id;
    acceptTrade(vendor.id, proposeTrade(casey.id, { attendeeCards: [mine], vendorCards: [cards.Lugia] }).id);
    expect(getMyOpenReservation(casey.id, cards.Lugia)?.status).toBe("confirmed");
    later(MESSAGE_WAIT_MS);
    expect(await titles()).toEqual(["Casey: New message about a card"]);
  });
  it("wait for the morning at night, and are looked at again then", async () => {
    await on(vendor); go("23:30"); const t = write(casey); write(dana); later(MESSAGE_WAIT_MS);
    expect(await rang()).toEqual([]);
    expect(wakes.at(-1)).toBeGreaterThan(T("06:59", 2).getTime());
    getThread(vendor.id, t); go("07:01", 2);
    expect(await rang()).toHaveLength(1);
  });
  it("ring from the day before the show to its last day, by the show's own clock", async () => {
    await on(vendor);
    const heard: number[] = [];
    for (const d of ["2030-05-30T12:00:00-04:00", "2030-05-31T12:00:00-04:00", "2030-06-02T21:59:00-04:00", "2030-06-03T12:00:00-04:00"]) {
      vi.setSystemTime(new Date(d)); write(casey); later(MESSAGE_WAIT_MS); heard.push((await rang()).length);
    }
    expect(heard).toEqual([0, 1, 1, 0]);
  });
  it("stop after so many in a day, say so, and never stop a turn", async () => {
    await on(casey); const t = getOrCreateThread(casey.id, vendor.id, { showId: show.id }); sendMessage(casey.id, t.id, "Hi");
    const heard: Ring[] = [];
    for (let i = 0; i < MOST_A_DAY + 4; i++) { postMessage(vendor.id, t.id, `${i}`); later(GAP_MS + MESSAGE_WAIT_MS); heard.push(...await rang()); }
    expect(heard).toHaveLength(MOST_A_DAY);
    expect(heard.filter((r) => r.b.includes("No more of these today"))).toEqual([heard.at(-1)]);
    take(casey); free(1);
    expect(await titles()).toEqual(["Casey: Your turn: number 1"]);
    go("10:00", 2); postMessage(vendor.id, t.id, "Morning"); later(MESSAGE_WAIT_MS);
    expect(await rang()).toHaveLength(1);
  });
});

describe("friends who hunt together", () => {
  it("rings the others when somebody sets, changes or calls off where they meet, not whoever did, and says no name and no place", async () => {
    const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
    saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "food", x: 10, y: 12, w: 3, h: 1 }] }));
    startHunt(casey.id, show.id, { name: "Casey", wants: [] });
    joinHunt(dana.id, show.id, getHunt(casey.id, show.id)!.code!, { name: "Dana", wants: [] });
    await on(casey); await on(dana); await rang();
    const meet = (u: User, minute: number | null) => setHuntMeeting(u.id, show.id, minute === null ? null : { where: "food", minute });
    meet(casey, 15 * 60);
    const [r, ...rest] = await rang();
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ to: "Dana", t: "Your group meets at 3:00 PM", u: `/shows/${show.slug}/together` });
    expect(r.t + r.b + r.l).not.toMatch(/Casey|food/);
    later(GAP_MS); meet(dana, 16 * 60);
    expect(await titles()).toEqual(["Casey: Your group meets at 4:00 PM"]);
    later(GAP_MS); meet(casey, null);
    expect(await titles()).toEqual(["Dana: Your group does not meet after all"]);
    // "Come to B12 now" rings like every other. An answer rings nobody.
    later(GAP_MS); setHuntMeeting(casey.id, show.id, { where: "booth", booth: "B12", in: 0 });
    const [now, ...none] = await rang();
    expect([none, now.to, now.t]).toEqual([[], "Dana", expect.stringMatching(/^Your group meets at /)]);
    expect(now.t + now.b + now.l).not.toMatch(/Casey|B12/);
    later(GAP_MS); answerMeeting(dana.id, show.id, getHunt(dana.id, show.id)!.meeting!.key, "way");
    later(GAP_MS); answerMeeting(dana.id, show.id, getHunt(dana.id, show.id)!.meeting!.key, "later");
    later(GAP_MS);
    expect(await rang()).toEqual([]);
  });
});

describe("whose phone it is", () => {
  it("ends with signing out, on that device alone", async () => {
    const a = await on(casey), b = await on(casey);
    expect([deviceOn(a.token), deviceOn(b.token)]).toEqual([true, true]);
    deleteSession(a.token);
    expect(rows("push_devices")).toBe(1);
    take(casey); free(1); await sendRings();
    expect(got.map((g) => g.url)).toEqual([b.endpoint]);
  });
  it("is the next person's when they say yes on it, and the first one's alerts never get there", async () => {
    const a = await on(casey), token = createSession(dana.id).token;
    const { mark } = await saveDevice(dana.id, token, a, SITE);
    expect(mark).not.toBe(a.mark);
    take(casey); free(1); await sendRings();
    expect([got, rows("push_devices"), deviceOn(a.token)]).toEqual([[], 1, false]);
  });
  it("goes on for the same person who signs in again, and stops when somebody else does", async () => {
    const a = await on(casey), again = createSession(casey.id).token, other = createSession(dana.id).token;
    newSession(casey.id, a.token, again);
    expect([deviceOn(a.token), deviceOn(again)]).toEqual([false, true]);
    newSession(dana.id, again, other);
    expect(rows("push_devices")).toBe(0);
  });
  it("does not ring for a session that has run out", async () => {
    await on(casey); take(casey);
    getDb().prepare("UPDATE sessions SET expires_at = '2030-06-01T00:00:00.000Z'").run();
    free(1); await sendRings();
    expect(got).toEqual([]);
  });
  it("keeps five for one person, the newest, and one hour of a demo account", async () => {
    for (let i = 0; i < 7; i++) { await on(casey); later(1000); }
    expect(rows("push_devices")).toBe(5);
    getDb().prepare("UPDATE users SET email = 'x@showswap.test' WHERE id = ?").run(dana.id);
    const d = await on(dana);
    later(59 * MIN); expect(deviceOn(d.token)).toBe(true);
    later(2 * MIN); expect(deviceOn(d.token)).toBe(false);
    take(dana); free(1); await sendRings();
    expect(got.filter((g) => g.url === d.endpoint)).toEqual([]);
  });
  it("goes with the account, and so does what it was to ring for", async () => {
    getDb().prepare("DELETE FROM rings").run();
    const u = makeUser("Gone"); await on(u); take(u); await sendRings();
    expect([rows("push_devices"), rows("rings") > 0]).toEqual([1, true]);
    getDb().prepare("DELETE FROM users WHERE id = ?").run(u.id);
    expect([rows("push_devices"), rows("rings")]).toEqual([0, 0]);
    expect(deleteAccount).toBeTypeOf("function"); // ./leave-account.test.ts checks that both tables are on its list
  });
  it("can be tried and turned off, on this phone and no other", async () => {
    const a = await on(casey); await on(casey);
    tryRing(casey.id, a.token); later(10_000);
    const [r, ...rest] = await rang();
    expect([r.t, r.m, rest]).toEqual(["This is how ShowSwap rings", a.mark, []]);
    dropDevice(a.token);
    expect(() => tryRing(casey.id, a.token)).toThrow("Turn it on first");
    expect(() => tryRing(dana.id, a.token)).toThrow();
  });
});

describe("safe", () => {
  it("does not take an address that is not a push service, or keys no browser makes", async () => {
    const token = createSession(casey.id).token, p = phone("https://fcm.googleapis.com/fcm/send/x");
    for (const bad of [{ ...p, endpoint: "https://evil.example/x" }, { ...p, endpoint: "http://169.254.169.254/" }, { ...p, endpoint: undefined }, { ...p, p256dh: "x" }, { ...p, auth: 5 }]) await expect(saveDevice(casey.id, token, bad, SITE)).rejects.toThrow("not one ShowSwap knows");
    expect(rows("push_devices")).toBe(0);
  });
  it("sends nothing when the change it was about did not happen", async () => {
    await on(casey); await on(vendor); take(casey);
    await sendRings(); got = [];
    expect(() => tx(() => { ask(casey, "Gengar"); setNumbers(vendor.id, show.id, false); throw new Error("no"); })).toThrow("no");
    expect(await rang()).toEqual([]);
  });
  it("never breaks what it is about, and takes no time from it", async () => {
    await on(casey); take(casey);
    vi.spyOn(console, "error").mockImplementation(() => {});
    getDb().exec("DROP TABLE rings");
    free(1);
    expect(place(casey).state).toBe("called");
    expect(got).toEqual([]);
    await sendRings();
  });
  it("forgets a phone its push service does not know any more, and one that never works, and not one with a bad minute", async () => {
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void) => { f(); return 0; }) as never);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = await on(casey); take(casey); free(1);
    answer = () => 410; await sendRings();
    expect(rows("push_devices")).toBe(0);
    const b = await on(dana);
    const t = getOrCreateThread(dana.id, vendor.id, { showId: show.id }); sendMessage(dana.id, t.id, "Hi");
    const again = async (status: number) => { answer = () => status; postMessage(vendor.id, t.id, "x"); later(GAP_MS + MESSAGE_WAIT_MS); await sendRings(); };
    for (let i = 0; i < 5; i++) await again(503);
    expect(getDb().prepare("SELECT fails FROM push_devices").get()).toEqual({ fails: 5 });
    await again(201);
    expect(getDb().prepare("SELECT fails FROM push_devices").get()).toEqual({ fails: 0 });
    for (let i = 0; i < 8; i++) await again(403);
    expect(rows("push_devices")).toBe(0);
    const said = JSON.stringify(errors.mock.calls);
    expect(said).toContain("fcm.googleapis.com");
    for (const secret of [a.endpoint, b.endpoint, b.auth, b.p256dh, b.mark]) expect(said).not.toContain(secret);
  });
  it("tries a second time when the service is busy", async () => {
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void) => { f(); return 0; }) as never);
    await on(casey); take(casey); free(1);
    let tries = 0; answer = () => (++tries === 1 ? 503 : 201);
    expect(await titles()).toEqual(["Casey: Your turn: number 1"]);
  });
  it("makes one pair of keys and only ever hands out the public half", async () => {
    const [a, b] = await Promise.all([ringKey(), ringKey()]), kept = JSON.parse((getDb().prepare("SELECT value FROM app_secrets WHERE name = 'push'").get() as { value: string }).value) as { pub: string; d: string };
    expect([a, b, await ringKey()]).toEqual([kept.pub, kept.pub, kept.pub]);
    await on(casey); take(casey); free(1); await sendRings();
    expect(got[0].auth).toContain(`k=${kept.pub}`);
    expect(JSON.stringify(got[0])).not.toContain(kept.d);
    expect(JSON.parse(Buffer.from(got[0].auth.split(".")[1], "base64url").toString())).toMatchObject({ aud: "https://fcm.googleapis.com", sub: SITE });
  });
  it("tells the push service that two belong together, and not what they are about", async () => {
    await on(casey); await on(dana); take(casey); take(dana); free(1); await sendRings();
    for (const g of got) expect(g.topic).toMatch(/^[\w-]{24}$/);
    expect(new Set(got.map((g) => g.topic)).size).toBe(got.length);
  });
  it("is off with the service worker", async () => {
    await on(casey); vi.stubEnv("SHOWSWAP_OFFLINE", "off"); take(casey); free(1);
    expect([await rang(), rows("rings")]).toEqual([[], 0]);
    await expect(saveDevice(casey.id, createSession(casey.id).token, phone("https://fcm.googleapis.com/a"), SITE)).rejects.toThrow("just now");
  });
  it("sends many a few at a time, and all of them", async () => {
    const people = Array.from({ length: 14 }, (_, i) => makeUser(`P${i}`));
    let now = 0, most = 0;
    for (const p of people) { await on(p); confirmReservation(vendor.id, requestReservation(p.id, cards.Gengar).id); declineReservation(vendor.id, getMyOpenReservation(p.id, cards.Gengar)!.id); }
    vi.stubGlobal("fetch", async (url: string) => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 1)); now--; got.push({ url } as never); return new Response(null, { status: 201 }); });
    for (let i = 0; i < 5; i++) { await sendRings(); later(5000); }
    expect(new Set(got.map((g) => g.url)).size).toBe(14);
    expect(got).toHaveLength(14);
    expect(most).toBeLessThanOrEqual(5);
  });
  it("leaves nothing behind", async () => {
    await on(casey); take(casey); free(1); await sendRings();
    later(3 * 24 * 60 * MIN); await sendRings(); sweepRings(Date.now() + 3 * 24 * 60 * MIN);
    expect(rows("rings")).toBe(0);
  });
});

it("costs people without such a phone nothing", () => {
  // The row counts of a tap are the same with and without this feature: not one more statement is prepared.
  const db = getDb(), prepare = db.prepare.bind(db), seen: string[] = [];
  db.prepare = ((sql: string) => { seen.push(sql); return prepare(sql); }) as typeof db.prepare;
  take(casey); free(1); confirmReservation(vendor.id, ask(casey, "Gengar")); setStatus(vendor.id, cards.Gengar, "sold");
  const t = getOrCreateThread(casey.id, vendor.id, { showId: show.id }); sendMessage(casey.id, t.id, "Hi");
  expect(seen.filter((s) => /push_devices|\brings\b/.test(s))).toHaveLength(1); // who has one, once for the whole server
});

it("rings on Cloudflare when an alarm wakes the server before any page was asked for", () => {
  // OpenNext fills process.env with the first page. Seen in workerd: without this an alarm after a restart sent nothing, and set no other.
  const code = readFileSync("cf-worker.ts", "utf8"), start = code.slice(code.indexOf("constructor("), code.indexOf("fetch(request"));
  expect(start).toMatch(/Object\.assign\(process\.env, \{ NODE_ENV: "production" \}.*SHOWSWAP_OFFLINE/);
  expect(start.indexOf("process.env")).toBeLessThan(start.indexOf("this.ringPhones()"));
});

it("somebody without a phone rings nobody, and whoever stands behind them is next only once they were called", async () => {
  await on(casey); take(dana); giveNumber(vendor.id, show.id, "f"); take(casey); await rang();
  later(2 * MIN); free(1); expect(await titles()).toEqual([]);
  later(2 * MIN); free(2); expect((await titles()).map((t) => t.split(":")[0])).toEqual(["Casey"]);
});
