// "Ring my phone", the half that runs after the answer: which phones said yes, what is due, and the sending. See ./ring.ts for who asks for it
// and ./ring-now.ts for what is said. The keys and addresses of phones are read here and nowhere else; no page and no log has them.
import { createHash, randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { offlineEnabled } from "@/lib/pocket/worker";
import { goodKeys, newKeys, pushAddress, send, vapid, type Browser, type Keys } from "@/lib/ring/push";
import { GAP_MS, LAST_TODAY, MOST_A_DAY, TRY_MS, type Ring } from "@/lib/ring/words";
import { ValidationError } from "./errors";
import { isDemoAccount } from "./leave-account";
import { lineByClock } from "./line";
import { howIsIt, type RingRow } from "./ring-now";
import { ring, ringClosing, ringState, sendAt, sendWith } from "./ring";
import { assertActive } from "./standing";
import { tx } from "./util";

interface Device extends Browser { session: string; user_id: number; mark: string; site: string; until: string; day: string; rung: number; fails: number; words: number }
interface Push { to: Device; what: string; until: number; high: boolean; topic: string }

const HOUR = 3600_000, DAY = 24 * HOUR;
/** Phones and computers of one person. The oldest goes. */
const MOST_DEVICES = 5;
/** The demo's accounts are everybody's: a phone that tried it must not ring for the next visitor all day. */
const DEMO_MS = HOUR;
/** Things looked at in one go, how many are sent at the same time, how many of those to one push service, and when the rest follows. */
const AT_ONCE = 10, SIDE_BY_SIDE = 5, TO_ONE = 3, REST_MS = 5000, AGAIN_MS = 2000;
/** The longest it waits before it looks again when the database takes nothing: the free plan stops writing until the next day. */
const MOST_REST_MS = 15 * 60_000;
/** The same words about another hold so soon after are the same news. Later than this, and sooner than GAP_MS, they wait. */
const TOGETHER_MS = 15_000;
/** This often in a row a push service wanted nothing for a phone: it is gone, whatever the service calls it. */
const MOST_FAILS = 8;
const iso = (t: number) => new Date(t).toISOString();
const all = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).all(...params) as T[];
const one = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const run = (sql: string, ...params: (string | number)[]) => getDb().prepare(sql).run(...params);

// ---------------------------------------------------------------- the site's own keys

const SECRET = "push";
/** Made the first time somebody wants to be rung. With another pair every phone would have to say yes again, so the first one stays. */
async function siteKeys(): Promise<Keys> {
  const read = () => one<{ value: string }>("SELECT value FROM app_secrets WHERE name = ?", SECRET)?.value;
  const have = read();
  if (have) return JSON.parse(have) as Keys;
  run("INSERT OR IGNORE INTO app_secrets (name, value) VALUES (?, ?)", SECRET, JSON.stringify(await newKeys()));
  return JSON.parse(read()!) as Keys;
}
/** For the browser, which only takes messages signed with the other half. */
export const ringKey = async (): Promise<string> => (await siteKeys()).pub;

// ---------------------------------------------------------------- phones

type Given = { endpoint?: unknown; p256dh?: unknown; auth?: unknown };
/** This browser wants to ring. Returns the word it keeps to know its own messages by, and when that ends (0: when they sign out). */
export function saveDevice(userId: number, session: string, given: Given, site: string, now = Date.now()): Promise<{ mark: string; until: number; words: boolean }> {
  assertActive(userId);
  return save(userId, session, given, site, now);
}
async function save(userId: number, session: string, given: Given, site: string, now: number): Promise<{ mark: string; until: number; words: boolean }> {
  if (!offlineEnabled()) throw new ValidationError("Phones can’t be rung just now");
  const endpoint = pushAddress(given.endpoint), keys = { p256dh: String(given.p256dh ?? "").slice(0, 200), auth: String(given.auth ?? "").slice(0, 100) };
  if (!endpoint || !(await goodKeys(keys))) throw new ValidationError("This browser’s way to be rung is not one ShowSwap knows");
  const mark = randomBytes(9).toString("base64url");
  const until = isDemoAccount(one<{ email: string }>("SELECT email FROM users WHERE id = ?", userId)!.email) ? now + DEMO_MS : 0;
  let words = false;
  tx(() => {
    // The same phone with a new address: what its owner ticked on it stays.
    const had = one<{ words: number | null; seen: number | null }>("SELECT MAX(words) AS words, MAX(word_seen) AS seen FROM push_devices WHERE user_id = ? AND (endpoint = ? OR session = ?)", userId, endpoint, session);
    words = had?.words === 1;
    // One browser belongs to whoever said yes on it last.
    run("DELETE FROM push_devices WHERE endpoint = ? OR session = ?", endpoint, session);
    run("INSERT INTO push_devices (session, user_id, endpoint, p256dh, auth, mark, site, until, created_at, words, word_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", session, userId, endpoint, keys.p256dh, keys.auth, mark, site, until ? iso(until) : "", iso(now), words ? 1 : 0, had?.seen ?? 0);
    run("DELETE FROM push_devices WHERE user_id = ? AND session NOT IN (SELECT session FROM push_devices WHERE user_id = ? ORDER BY created_at DESC LIMIT ?)", userId, userId, MOST_DEVICES);
    run("DELETE FROM rings WHERE user_id = ? AND due_at = '' AND rang_at < ?", userId, iso(now - DAY));
  });
  ringState().people.add(userId);
  // What they have already: a number they are waiting with, and cards that are kept for them.
  for (const l of all<{ id: number; due: string }>("SELECT l.show_vendor_id AS id, l.due_at AS due FROM line_places p JOIN table_lines l ON l.show_vendor_id = p.show_vendor_id WHERE p.user_id = ? AND p.state IN ('waiting','called') AND l.due_at <> ''", userId)) {
    ring(userId, `due:${l.id}`, "due", l.id, { at: Date.parse(l.due) });
  }
  for (const s of all<{ id: number }>("SELECT DISTINCT sv.show_id AS id FROM reservations r CROSS JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.requester_id = ? AND r.status = 'confirmed'", userId)) ringClosing(userId, s.id);
  return { mark, until, words };
}
export function dropDevice(session: string): void {
  run("DELETE FROM push_devices WHERE session = ?", session);
}
export const deviceOn = (session: string, now = Date.now()): boolean => offlineEnabled() && one("SELECT 1 FROM push_devices WHERE session = ? AND (until = '' OR until > ?)", session, iso(now)) !== undefined;
/** A browser signs in again: the same person goes on being rung on it, anybody else is not rung for the one before. */
export function newSession(userId: number, before: string | undefined, session: string): void {
  if (!before || before === session || !ringState().people.size) return;
  run("UPDATE push_devices SET session = ? WHERE session = ? AND user_id = ?", session, before, userId);
  dropDevice(before);
}
/** Once, on this phone alone, late enough to lock it first. */
export function tryRing(userId: number, session: string): void {
  const d = one<{ mark: string }>("SELECT mark FROM push_devices WHERE session = ? AND user_id = ?", session, userId);
  if (!d) throw new ValidationError("This phone does not ring yet. Turn it on first");
  ring(userId, "try", "try", 0, { hint: `${d.mark} ${Date.now()}`, at: Date.now() + TRY_MS });
}
/** Nobody asks about these any more, and the hour of a demo account is over. */
export function sweepRings(now = Date.now()): void {
  run("DELETE FROM rings WHERE due_at = '' AND rang_at < ?", iso(now - 2 * DAY));
  if (run("DELETE FROM push_devices WHERE until <> '' AND until <= ?", iso(now)).changes) ringState().people = new Set(all<{ id: number }>("SELECT DISTINCT user_id AS id FROM push_devices").map((r) => r.id));
}

// ---------------------------------------------------------------- what is due, and sending it

/** Everything that is due, looked at again in this moment and written down as said, so that no second run says it once more. */
function claim(now: number): { pushes: Push[]; more: boolean } {
  // The organizer's word goes to many at once: somebody's turn does not wait behind it.
  const rows = all<RingRow>("SELECT * FROM rings WHERE due_at <> '' AND due_at <= ? ORDER BY kind = 'word', due_at LIMIT ?", iso(now), AT_ONCE), pushes: Push[] = [], { told } = ringState();
  const done = (r: RingRow, due = "", ref = r.ref, rang = iso(now)) => run("UPDATE rings SET ref = ?, due_at = ?, rang_at = ? WHERE user_id = ? AND key = ?", ref, due, rang, r.user_id, r.key);
  const phones = new Map<number, Device[]>();
  const of = (id: number) => {
    if (!phones.has(id)) phones.set(id, all<Device>("SELECT d.* FROM push_devices d JOIN sessions s ON s.token = d.session WHERE d.user_id = ? AND s.expires_at > ? AND (d.until = '' OR d.until > ?)", id, iso(now), iso(now)));
    return phones.get(id)!;
  };
  for (const r of rows) {
    try {
      if (r.kind === "due") {
        run("DELETE FROM rings WHERE user_id = ? AND key = ?", r.user_id, r.key);
        // Writes a new one of these when there is more to come, and whom to ring. Also when this person signed out: somebody behind them may wait.
        lineByClock(r.about, new Date(now));
        // Never again at once, whatever the line says.
        run("UPDATE rings SET due_at = ? WHERE key = ? AND due_at <> '' AND due_at <= ?", iso(now + REST_MS), r.key, iso(now + REST_MS));
        continue;
      }
      if (!of(r.user_id).length) {
        run("DELETE FROM rings WHERE user_id = ? AND key = ?", r.user_id, r.key);
        // What is left of theirs has run out, and nothing brings it back.
        run("DELETE FROM push_devices WHERE user_id = ?", r.user_id);
        ringState().people.delete(r.user_id);
        continue;
      }
      const it = howIsIt(r, now);
      if (!it) { done(r); continue; }
      if ("later" in it) { done(r, iso(it.later), r.ref, r.rang_at); continue; }
      if (it.ref === r.ref) { done(r); continue; }
      if (it.quiet) { done(r, "", it.ref); continue; }
      // Several from one sender, or several people who ask: one ring, and one more later that has the rest of them in it.
      const again = Date.parse(r.rang_at) + GAP_MS;
      if ((r.kind === "msg" || r.kind === "ask") && r.ref && again > now) { done(r, iso(again), r.ref, r.rang_at); continue; }
      if (r.key.startsWith("hold:")) {
        const what = it.words.t + it.words.b, had = told.get(r.user_id), ago = had?.what === what ? now - had.at : Infinity;
        if (ago >= TOGETHER_MS && ago < GAP_MS) { done(r, iso(had!.at + GAP_MS), r.ref, r.rang_at); continue; }
        if (ago < TOGETHER_MS) { done(r, "", it.ref); continue; }
        if (told.size > 500) told.clear();
        told.set(r.user_id, { what, at: now });
      }
      done(r, "", it.ref);
      for (const d of of(r.user_id)) {
        if (r.kind === "word" && !d.words) continue;
        if (r.kind === "try" && !r.hint.startsWith(`${d.mark} `)) continue;
        // A day only ever moves on: a show where it is still yesterday, or a try, does not begin a new one.
        const counts = r.kind !== "line", day = it.day > d.day ? it.day : d.day, rung = d.day === day ? d.rung : 0;
        if (counts && rung >= MOST_A_DAY) continue;
        if (counts) { [d.day, d.rung] = [day, rung + 1]; run("UPDATE push_devices SET day = ?, rung = ? WHERE session = ?", d.day, d.rung, d.session); }
        const says: Ring = { m: d.mark, k: r.key, ...it.words, b: it.words.b + (counts && rung + 1 === MOST_A_DAY ? LAST_TODAY : ""), e: it.until };
        // The topic is the one thing the push service can read. It says that two messages belong together, and not what they are about.
        pushes.push({ to: d, what: JSON.stringify(says), until: it.until, high: it.high === true, topic: createHash("sha256").update(`${d.mark}|${r.key}`).digest("base64url").slice(0, 24) });
      }
    } catch (err) {
      // One that can't be worked out does not hold up the others, and is not tried for ever.
      console.error("ring", r.kind, err instanceof Error ? err.message : "");
      done(r);
    }
  }
  return { pushes, more: rows.length === AT_ONCE };
}

const signed = new Map<string, { until: number; header: string }>();
/** One signature for each push service is good for hours. */
async function signature(to: Device, now: number): Promise<string> {
  const keys = await siteKeys(), key = `${new URL(to.endpoint).origin} ${to.site} ${keys.pub}`, had = signed.get(key);
  if (had && had.until > now) return had.header;
  if (signed.size > 50) signed.clear();
  const header = await vapid(to.endpoint, keys, to.site, now);
  signed.set(key, { until: now + 6 * HOUR, header });
  return header;
}
/** By topic, what was asked for last: an older one that is still on its way out is not worth sending, and must not come after it. */
const newest = new Map<string, Push>();
async function deliver(p: Push): Promise<void> {
  const go = async () => {
    const left = Math.floor((p.until - Date.now()) / 1000);
    if (left < 1 || newest.get(p.topic) !== p) return "late" as const;
    return send(p.to, p.what, { ttl: left, urgency: p.high ? "high" : "normal", topic: p.topic }, await signature(p.to, Date.now()));
  };
  let got = await go();
  if (got === "again") {
    await new Promise((r) => setTimeout(r, AGAIN_MS));
    got = await go();
  }
  if (got === "late") return;
  // By its address as well: the same session may have a new one by now.
  if (got === "ok") { if (p.to.fails) run("UPDATE push_devices SET fails = 0 WHERE session = ? AND endpoint = ?", p.to.session, p.to.endpoint); }
  else if (got === "gone" || p.to.fails + 1 >= MOST_FAILS) run("DELETE FROM push_devices WHERE session = ? AND endpoint = ?", p.to.session, p.to.endpoint);
  else {
    run("UPDATE push_devices SET fails = fails + 1 WHERE session = ? AND endpoint = ?", p.to.session, p.to.endpoint);
    if (got === "no") console.error("ring: refused by", new URL(p.to.endpoint).hostname);
  }
}

// Each push service has places of its own, so one that does not answer holds up its own phones and nobody else's. Turns go first.
const waiting: { p: Push; to: string; done: () => void }[] = [], going = new Map<string, number>();
let busy = 0;
/** "fcm.googleapis.com" and "updates.push.services.mozilla.com" by their last two words: one service has many names. */
const service = (endpoint: string) => new URL(endpoint).hostname.split(".").slice(-2).join(".");
function post(p: Push): Promise<void> {
  newest.set(p.topic, p);
  return new Promise((done) => {
    const at = p.high ? waiting.findIndex((w) => !w.p.high) : -1;
    waiting.splice(at < 0 ? waiting.length : at, 0, { p, to: service(p.to.endpoint), done });
    next();
  });
}
function next(): void {
  for (let i = 0; i < waiting.length && busy < SIDE_BY_SIDE; ) {
    const w = waiting[i], n = going.get(w.to) ?? 0;
    if (n >= TO_ONE) { i++; continue; }
    waiting.splice(i, 1);
    going.set(w.to, n + 1); busy++;
    void deliver(w.p).catch((err: unknown) => { console.error("ring", err instanceof Error ? err.name : ""); }).then(() => {
      going.set(w.to, going.get(w.to)! - 1); busy--;
      if (newest.get(w.p.topic) === w.p) newest.delete(w.p.topic);
      w.done();
      next();
    });
  }
}

/** Everything that is due now. Called after an answer, by the clock (sendAt), and when the server starts. Two at once share the work. Never throws. */
export async function sendRings(): Promise<void> {
  if (!offlineEnabled()) return;
  let pushes: Push[] = [], rest = 0;
  try {
    const state = ringState();
    try {
      // Looked at and written down in one go, so nothing is said twice.
      const found = tx(() => claim(Date.now()));
      pushes = found.pushes;
      // More than fits in one go waits a little.
      if (found.more) rest = REST_MS;
      state.failed = 0;
    } catch (err) {
      console.error("ring", err instanceof Error ? err.message : "");
      rest = Math.min(MOST_REST_MS, REST_MS * 2 ** state.failed++);
    }
    const first = one<{ due_at: string }>("SELECT due_at FROM rings WHERE due_at <> '' ORDER BY due_at LIMIT 1");
    if (first) sendAt(Math.max(Date.parse(first.due_at), Date.now() + rest));
  } catch { /* The next one that is due starts it again. */ }
  await Promise.all(pushes.map(post));
}
sendWith(sendRings);
