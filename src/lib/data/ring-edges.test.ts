// Attack on "Ring my phone" (round N225): what rang too often, not at all, or for somebody it should not.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { opened, phone, type Phone } from "@/lib/ring/testkit";
import { GAP_MS, MESSAGE_WAIT_MS, MOST_A_DAY, type Ring } from "@/lib/ring/words";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, blockPerson, callNumber, confirmReservation, createSession, createShow, declineReservation, deleteAccount, getCase, getOrCreateThread, getRegistration, leaveShow, registerForShow, requestReservation, saveDevice, saveImport, sendMessage,
  sendRings, setNumbers, setShowHours, sweepRings, takeNumber, tryRing,
} from ".";
import { createUser } from "./accounts";
import { leavingLines } from "./line";
import type { RingHost } from "./ring";
// More in a row than ./messages lets a person write (MAX_UNANSWERED).
import { postMessage } from "./message-post";
import { freshDb, imported, makeUser } from "./testkit";

const host = globalThis as { __showswapRingHost?: RingHost };
const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const later = (ms: number) => { vi.setSystemTime(Date.now() + ms); };
const MIN = 60_000, SITE = "https://showswap.example";
let casey: User, dana: User, vendor: User, organizer: User, show: Show, at: number, cards: number[], n = 0, wakes: number[], soons: number[];
let got: { url: string; body: Uint8Array }[], answer: (url: string) => number;
const phones = new Map<string, Phone>();
async function on(u: User, where = "https://fcm.googleapis.com/fcm/send", token = createSession(u.id).token) {
  const p = phone(`${where}/${u.name}-${n++}`), { mark } = await saveDevice(u.id, token, p, SITE);
  phones.set(p.endpoint, p);
  return { ...p, token, mark };
}
async function rang(): Promise<(Ring & { to: string })[]> {
  for (let i = 0; i < 9; i++) { await sendRings(); if (!getDb().prepare("SELECT 1 FROM rings WHERE due_at <> '' AND due_at <= ?").get(new Date().toISOString())) break; }
  return got.splice(0).map((g) => ({ ...(JSON.parse(opened(g.body, phones.get(g.url)!)) as Ring), to: /\/([A-Z]\w+)-/.exec(g.url)![1] }));
}
const titles = async () => (await rang()).map((r) => `${r.to}: ${r.t}`);
const hold = (u: User, i: number) => { const id = requestReservation(u.id, cards[i]).id; confirmReservation(vendor.id, id); return id; };

beforeEach(() => {
  vi.stubEnv("SHOWSWAP_OFFLINE", "on");
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb();
  got = []; wakes = []; soons = []; answer = () => 201;
  host.__showswapRingHost = { soon: (ms) => { soons.push(ms); }, wake: (t) => { wakes.push(t); } };
  vi.stubGlobal("fetch", async (url: string, init: { body: Uint8Array }) => { const status = answer(url); if (status < 300) got.push({ url, body: init.body }); return new Response(null, { status }); });
  [organizer, casey, dana] = ["Org", "Casey", "Dana"].map((x) => makeUser(x));
  vendor = createUser({ email: "v@t.test", name: "Vault", password: "password12" });
  show = createShow(organizer.id, { name: "Big Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(organizer.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
  registerForShow(vendor.id, show.id, "A3");
  addCardsToCase(vendor.id, show.id, saveImport(vendor.id, "generic", ["Gengar", "Lugia", "Mew", "Ditto", "Abra", "Muk"].map((name) => imported({ name }))).cardIds);
  at = getRegistration(vendor.id, show.id)!.id;
  cards = getCase(at).map((e) => e.show_card_id);
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); delete host.__showswapRingHost; });

describe("rings when it should", () => {
  it("when the vendor of a line deletes the account", async () => {
    await on(casey); takeNumber(dana.id, at); takeNumber(casey.id, at); await rang();
    deleteAccount(vendor.id, "password12");
    expect(await titles()).toEqual(["Casey: No more waiting with number 2"]);
  });
  it("when the whole show is taken down", async () => {
    await on(casey); takeNumber(dana.id, at); takeNumber(casey.id, at); await rang();
    leavingLines(show.id); getDb().prepare("UPDATE shows SET removed_at = 'x' WHERE id = ?").run(show.id);
    expect(await rang()).toMatchObject([{ t: "No more waiting with number 2", u: "/alerts" }]);
  });
});

describe("does not ring", () => {
  it("for somebody who was blocked, or whose account is paused, before the phone rang", async () => {
    await on(vendor); const t = getOrCreateThread(casey.id, vendor.id, { showId: show.id }); sendMessage(casey.id, t.id, "Hi");
    blockPerson(vendor.id, casey.id); later(MESSAGE_WAIT_MS);
    expect(await titles()).toEqual([]);
    const t2 = getOrCreateThread(dana.id, vendor.id, { showId: show.id }); sendMessage(dana.id, t2.id, "Hi");
    getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', 'x')").run(dana.id); later(MESSAGE_WAIT_MS);
    expect(await titles()).toEqual([]);
  });
  it("five times for five holds that end together", async () => {
    await on(casey); const all = [0, 1, 2, 3, 4].map((i) => hold(casey, i));
    expect(await titles()).toEqual(["Casey: Your hold is confirmed"]);
    later(GAP_MS); expect(await rang()).toEqual([]);
    for (const id of all.slice(0, 2)) declineReservation(vendor.id, id);
    expect(await titles()).toEqual(["Casey: Your hold has ended"]);
    leaveShow(vendor.id, show.id);
    expect(await titles()).toEqual(["Casey: A card you asked for is gone"]);
    later(GAP_MS); expect(await rang()).toEqual([]);
  });
  it("again within three minutes for the same words, and does afterwards", async () => {
    await on(casey); hold(casey, 0); expect(await titles()).toHaveLength(1);
    later(20_000); hold(casey, 1); hold(casey, 2); expect(await titles()).toEqual([]);
    later(GAP_MS); expect(await titles()).toEqual(["Casey: Your hold is confirmed"]);
  });
  it("as often as a table likes to switch its numbers off and on", async () => {
    await on(casey); takeNumber(dana.id, at); takeNumber(casey.id, at); await rang();
    let heard = 0;
    for (let i = 0; i < 40; i++) { setNumbers(vendor.id, show.id, false); later(5000); heard += (await rang()).length; setNumbers(vendor.id, show.id, true); later(5000); heard += (await rang()).length; }
    // 40 times in seven minutes.
    expect(heard).toBeLessThanOrEqual(5);
    // A turn still does.
    callNumber(vendor.id, show.id, { n: 1, tap: "a", ageMs: 0 }); later(5000); callNumber(vendor.id, show.id, { n: 2, tap: "b", ageMs: 0 });
    expect((await titles()).at(-1)).toBe("Casey: Your turn: number 2");
  });
  it("and not more often when it is the first in line, or was called already", async () => {
    await on(casey); takeNumber(casey.id, at); later(2 * MIN);
    let heard = 0;
    for (let i = 0; i < 20; i++) { setNumbers(vendor.id, show.id, false); later(5000); heard += (await rang()).length; setNumbers(vendor.id, show.id, true); later(5000); heard += (await rang()).length; }
    callNumber(vendor.id, show.id, { n: 1, tap: "a", ageMs: 0 }); expect(await titles()).toEqual(["Casey: Your turn: number 1"]);
    for (let i = 0; i < 20; i++) { setNumbers(vendor.id, show.id, false); later(5000); heard += (await rang()).length; setNumbers(vendor.id, show.id, true); later(5000); heard += (await rang()).length; }
    expect(heard).toBeLessThanOrEqual(8);
  });
  it("more than thirty times a day because another clock says it is another day", async () => {
    const c = await on(casey); vi.setSystemTime(T("20:30")); // half past midnight in UTC, by which "Try it" went
    const t = getOrCreateThread(casey.id, vendor.id, { showId: show.id }); sendMessage(casey.id, t.id, "Hi");
    let heard = 0;
    for (let i = 0; i < 20; i++) {
      postMessage(vendor.id, t.id, `${i}`); tryRing(casey.id, c.token); later(MESSAGE_WAIT_MS + 10_000); heard += (await rang()).length; later(GAP_MS / 6);
      postMessage(vendor.id, t.id, `${i}b`); later(GAP_MS); heard += (await rang()).length;
    }
    expect(heard).toBe(MOST_A_DAY);
  });
});

describe("goes quiet", () => {
  it("for the demo's phones after their hour, without a row for each thing that happens", async () => {
    getDb().prepare("UPDATE users SET email = 'x@showswap.test' WHERE id = ?").run(casey.id);
    await on(casey); later(61 * MIN); sweepRings();
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM push_devices").get()).toEqual({ n: 0 });
    hold(casey, 0);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM rings WHERE due_at <> ''").get()).toEqual({ n: 0 });
  });
  it("when the database takes nothing more: it asks less and less often", async () => {
    await on(casey); takeNumber(casey.id, at);
    vi.spyOn(console, "error").mockImplementation(() => {});
    callNumber(vendor.id, show.id, { n: 1, tap: "a", ageMs: 0 });
    const db = getDb(), prepare = db.prepare.bind(db);
    db.prepare = ((sql: string) => { if (/^\s*(UPDATE|DELETE|INSERT)/.test(sql)) throw new Error("the day's rows are used up"); return prepare(sql); }) as typeof db.prepare;
    const began = Date.now(); let tries = 0;
    while (Date.now() - began < 6 * 60 * MIN && tries < 500) { wakes = []; soons = []; await sendRings(); tries++; const next = Math.min(...wakes, ...soons.map((s) => Date.now() + s)); if (next === Infinity) break; vi.setSystemTime(Math.max(Date.now() + 1, next)); }
    expect(tries).toBeLessThan(50);
    db.prepare = prepare as never;
    await sendRings();
  });
});

describe("a push service that does not answer", () => {
  it("does not hold up the phones of another one, or a turn that comes after", async () => {
    const people = Array.from({ length: 9 }, (_, i) => makeUser(`P${i}`));
    for (const p of people) await on(p);
    await on(dana, "https://web.push.apple.com");
    let stuck: (() => void)[] = [];
    const fine = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init: { body: Uint8Array }) => (url.includes("fcm") ? new Promise((_, no) => { stuck.push(() => no(new Error("timeout"))); }) : fine(url, init as never)));
    for (const p of [...people, dana]) requestReservation(p.id, cards[0]);
    for (const r of getDb().prepare("SELECT id FROM reservations ORDER BY id").all() as { id: number }[]) declineReservation(vendor.id, r.id);
    let over = false; const first = sendRings().then(() => { over = true; }); await new Promise((r) => setTimeout(r, 100));
    expect(got.map((g) => g.url).join()).toContain("Dana");
    got = [];
    // While those still hang, Dana is called.
    takeNumber(dana.id, at); callNumber(vendor.id, show.id, { n: 1, tap: "x", ageMs: 0 });
    void sendRings(); await new Promise((r) => setTimeout(r, 100));
    expect(await Promise.resolve(got.length)).toBe(1);
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void) => { f(); return 0; }) as never);
    while (!over) { const s = stuck; stuck = []; for (const f of s) f(); await Promise.resolve(); await new Promise((r) => setImmediate(r)); }
    await first;
  });
});
