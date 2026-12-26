// What reaches somebody on whatever page they have open: a hold that was answered or has ended, a message, and how much is unread. It rides
// on the questions their phone asks anyway (?of=line, ?of=table and ?of=meet of src/app/shows/[slug]/live), and a phone that asks nothing asks
// only while its owner waits for somebody.
// Every phone asks all day, so an answer without news must cost nothing: each person has a number in memory that goes up when something is
// written for them, and only a phone that has another number is read anything. After a restart every number is new, and each phone gets one full answer.
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { showPhase, showToday } from "@/lib/format";
import { myLineNow } from "./line";
import { helpersAt, tablesHelped } from "./helping";
import { lotTags } from "./lot-guard";
import { unreadCount } from "./messages";
import { unreadNotificationCount } from "./notifications";
import { getShow, getShowOnly } from "./shows";
import { closedTo } from "./standing";
import { CLAIM_DAYS, WRONG_DAYS } from "./still-out";
import type { Word } from "@/lib/word";
import { wordFor } from "./word";
import { unreadWords } from "./word-ring";

/** A hold of theirs, as its alert tells it (./hold-news.ts). */
export interface HoldLine { id: number; key: string; text: string; href: string; /** Seen as soon as the page it leads to is open. */ apart?: true }
/** Somebody asks a table they stand behind to hold a card, and nobody has answered. `help`: the show, where they only help. */
export interface HoldAsk { id: number; who: string; card: string; help?: string }
/** The first number at a table where nobody waited. `whose`: of the vendor they help, or "" at their own. */
export interface FirstNumber { id: number; n: number; whose: string; href: string }
/** `last`: the newest number of the day. */
export interface WaitsHere { waiting: number; next: number; last: number; href: string }
export interface News {
  v: string;
  alerts: number;
  unread: number;
  holds: HoldLine[];
  /** They wait for somebody, so their phone asks. */
  waits: boolean;
  /** Who wrote last. `step`: they did something with a trade, and typed nothing. */
  wrote: { id: number; who: string; thread: number; step?: true } | null;
  /** The other side has said too that the cards were swapped. Only heard: it is among the alerts. */
  done?: HoldLine;
  /** Behind a table: the newest requests that wait for their answer. */
  asks?: HoldAsk[];
  number?: FirstNumber;
  /** Their own table, while somebody waits there. Not news by itself: for the one sentence after a pause (components/line/news.ts). */
  line?: WaitsHere;
  /** The organizer's word to everybody, of a show they are at (./word). */
  word?: Word | null;
}
interface Seen { n: number; wrote?: { id: number; by: number; thread: number }; own?: { n: number; at: number; db: object; holds: HoldLine[]; waits: boolean; done?: HoldLine; asks: HoldAsk[] }; number?: { id: number; table: number; n: number } }
const HOUR_MS = 3_600_000, DAY_MS = 24 * HOUR_MS, TALK_DAYS = 7, MOST = 5, MOST_PEOPLE = 20_000;
// Pages and addresses are bundles of their own, and this is one memory for both.
const memory = ((globalThis as { __showswapNews?: { boot: string; people: Map<number, Seen>; lines: Map<number, number> } }).__showswapNews ??= { boot: "", people: new Map(), lines: new Map() });
/** Made at the first question: Cloudflare gives no random numbers while a program is being read in. */
const boot = (): string => (memory.boot ||= randomBytes(4).toString("hex"));
function seen(userId: number): Seen {
  let s = memory.people.get(userId);
  if (!s) {
    if (memory.people.size >= MOST_PEOPLE) { memory.people.clear(); memory.boot = ""; }
    memory.people.set(userId, (s = { n: 0 }));
  }
  return s;
}

/** Something was written for this person, or they have read it. */
export function stir(userId: number, wrote?: Seen["wrote"]): void {
  const s = seen(userId);
  s.n++;
  if (wrote) s.wrote = wrote;
}
/**
 * Something happened at a table that whoever stands behind it hears on any page: the vendor, and who helps there today. `number`: the first of a
 * line. The next ones say nothing here, or a busy table would talk all day; My case has them all.
 */
export function stirTable(table: number, number?: { id: number; n: number }): void {
  const t = getDb().prepare("SELECT user_id, show_id FROM show_vendors WHERE id = ?").get(table) as { user_id: number; show_id: number } | undefined, show = t && getShow(t.show_id);
  if (!t || !show) return;
  for (const id of [t.user_id, ...helpersAt(table, show)]) {
    if (number) seen(id).number = { ...number, table };
    stir(id);
  }
  if (number) memory.lines.set(table, number.id);
}
/** The line moved on: once that first number does not wait any more, nobody goes on reading that it does. */
export function lineMoved(table: number): void {
  const id = memory.lines.get(table);
  if (id === undefined || getDb().prepare("SELECT 1 FROM line_places WHERE id = ? AND state = 'waiting'").get(id)) return;
  memory.lines.delete(table);
  stirTable(table);
}
/** Alerts lead somewhere else now. */
export function stirLinks(): void {
  for (const s of memory.people.values()) delete s.own;
}

/** The answers that wait: about a hold, and yes or no to a trade. And one question, which comes first: whether a trade that the vendor calls done took place. */
const ANSWER = "(substr(dedupe_key, 1, 4) = 'hold' OR substr(dedupe_key, 1, 6) = 'trade-')", ASKS = "substr(dedupe_key, 1, 11) = 'trade-done:'", APART = "substr(dedupe_key, 1, 10) = 'trade-not:'";
/** "You did not swap", or "you have my card": it can only be settled while people are still there. Before everything else, gone once it was opened or is settled, and until two days after the show; `wrong:…` ("this is not the card we agreed on") and `gave:…` ("I gave it back") as long as that can be said. `of`: the trade (rowKey), or `loop:` and that. */
export const notKey = (of: string, showId: number | null, what: string): string => `trade-not:${of}:show:${showId}:${what}`;
const lateDays = (key: string): number => (!key.startsWith("trade-not:") ? 0 : /:(?:wrong|gave):/.test(key) ? WRONG_DAYS : CLAIM_DAYS);
/** It is settled, or somebody has taken it back: nobody has to hurry any more. It stays under Alerts, as read. */
export function notApart(people: readonly number[], of: string): void {
  const start = `trade-not:${of}:`;
  for (const id of people) if (getDb().prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND substr(dedupe_key, 1, ?) = ?").run(new Date().toISOString(), id, start.length, start).changes) stir(id);
}
/** The same for "What now?" at one show, the newest first. */
export function apartAt(userId: number, showId: number): { of: string; text: string; href: string }[] {
  const rows = getDb().prepare(`SELECT text, href, dedupe_key AS k FROM notifications WHERE user_id = ? AND read_at IS NULL AND ${APART} AND instr(dedupe_key, ?) > 0 ORDER BY id DESC`).all(userId, `:show:${showId}:`) as { text: string; href: string; k: string }[];
  return rows.map(({ k, ...r }) => ({ ...r, of: k.slice("trade-not:".length, k.indexOf(":show:")) }));
}
/** An unread alert about a hold they asked for, or a trade they offered, waits until they press OK or open the card: to have had it on the screen is not enough. Not once the show is over. */
export function holdWaits(n: { href: string; dedupe_key: string | null }, now: number = Date.now()): boolean {
  if (!/^(?:hold|trade-(?:no|ok|done|not):)/.test(n.dedupe_key ?? "")) return false;
  const id = Number(/:show:(\d+):/.exec(n.dedupe_key!)?.[1] ?? 0), show = id ? getShow(id) : getShowOnly(/^\/shows\/([^/?#]+)/.exec(n.href)?.[1] ?? "");
  return show !== null && showPhase(show, new Date(now - lateDays(n.dedupe_key!) * DAY_MS)) !== "past";
}

const MOST_ASKS = 8;
/** What a helper may not answer, they do not hear of (keptBack in ./helping.ts). */
function asksOf(userId: number, helped: readonly number[], now: number): HoldAsk[] {
  const day = (ms: number) => showToday(null, new Date(now + ms));
  const rows = getDb().prepare(
    `SELECT r.id, r.requester_id AS by, u.name AS who, c.name AS card, sc.id AS sc, s.slug, sv.user_id = ? AS mine, c.intent = 'pc' OR sc.location = 'off_site' AS kept
     FROM show_vendors sv JOIN shows s ON s.id = sv.show_id JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN reservations r ON r.show_card_id = sc.id AND r.status = 'pending' JOIN cards c ON c.id = sc.card_id JOIN users u ON u.id = r.requester_id
     WHERE sv.id IN (SELECT id FROM show_vendors WHERE user_id = ? UNION SELECT value FROM json_each(?)) AND sv.removed_at = '' AND s.ends_on >= ? ORDER BY r.id DESC LIMIT 40`,
  ).all(userId, userId, JSON.stringify(helped), day(-DAY_MS)) as { id: number; by: number; who: string; card: string; sc: number; slug: string; mine: number; kept: number }[];
  if (!rows.length) return [];
  const apart = closedTo(userId), others = rows.filter((r) => !r.mine), lots = others.length ? lotTags(others.map((r) => r.sc)) : null;
  return rows.filter((r) => r.by !== userId && !apart.has(r.by) && (r.mine || !r.kept && !lots!.has(r.sc))).slice(0, MOST_ASKS).map((r) => ({ id: r.id, who: r.who, card: r.card, ...(!r.mine && { help: r.slug }) }));
}
/** Only while that number still waits: whoever left or was called is no news. */
function firstOf(userId: number, s: Seen): FirstNumber | undefined {
  if (!s.number) return undefined;
  const t = getDb().prepare("SELECT s.slug, sv.user_id AS owner, u.name FROM line_places p JOIN show_vendors sv ON sv.id = p.show_vendor_id JOIN shows s ON s.id = sv.show_id JOIN users u ON u.id = sv.user_id WHERE p.id = ? AND p.state = 'waiting' AND p.show_vendor_id = ?")
    .get(s.number.id, s.number.table) as { slug: string; owner: number; name: string } | undefined;
  if (!t) { delete s.number; return undefined; }
  return { id: s.number.id, n: s.number.n, ...(t.owner === userId ? { whose: "", href: `/my-shows/${t.slug}#line` } : { whose: t.name, href: `/shows/${t.slug}/help?table=1#line` }) };
}

function own(userId: number, s: Seen, alerts: number, now: number): NonNullable<Seen["own"]> {
  const db = getDb();
  if (s.own && s.own.n === s.n && s.own.db === db && now - s.own.at < HOUR_MS) return s.own;
  const rows = !alerts ? [] : db.prepare(`SELECT id, text, href, created_at, dedupe_key FROM notifications WHERE user_id = ? AND read_at IS NULL AND ${ANSWER} ORDER BY ${APART} DESC, ${ASKS} DESC, id DESC LIMIT ?`)
    .all(userId, MOST) as { id: number; text: string; href: string; created_at: string; dedupe_key: string }[];
  const holds = rows.filter((r) => holdWaits(r, now)).map((r): HoldLine => ({ id: r.id, key: `${r.id}@${r.created_at}`, text: r.text, href: r.href, ...(r.dedupe_key.startsWith("trade-not:") && { apart: true as const }) }));
  const done = !alerts ? undefined : db.prepare("SELECT id, text, href, created_at FROM notifications WHERE user_id = ? AND read_at IS NULL AND substr(dedupe_key, 1, 15) = 'handover:trade:' ORDER BY id DESC LIMIT 1").get(userId) as { id: number; text: string; href: string; created_at: string } | undefined;
  const day = (ms: number) => showToday(null, new Date(now + ms));
  const helped = tablesHelped(userId, new Date(now));
  const { waits } = db.prepare(
    `SELECT EXISTS (SELECT 1 FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
                    WHERE r.requester_id = ? AND r.status IN ('pending','confirmed') AND s.ends_on >= ?)
         OR EXISTS (SELECT 1 FROM threads WHERE starter_id = ? AND updated_at > ?) OR EXISTS (SELECT 1 FROM threads WHERE vendor_id = ? AND updated_at > ?)
         OR EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN shows s ON s.id = l.show_id WHERE g.giver_id = ? AND l.status IN ('open','agreed') AND s.ends_on >= ?)
         OR EXISTS (SELECT 1 FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.starts_on <= ? AND s.ends_on >= ?) AS waits`,
  ).get(userId, day(-DAY_MS), userId, new Date(now - TALK_DAYS * DAY_MS).toISOString(), userId, new Date(now - TALK_DAYS * DAY_MS).toISOString(), userId, day(-DAY_MS), userId, day(0), day(0)) as { waits: number };
  s.own = { n: s.n, at: now, db, holds, asks: asksOf(userId, helped, now), waits: waits > 0 || helped.length > 0, ...(done && { done: { id: done.id, key: `${done.id}@${done.created_at}`, text: `The trade is done. ${done.text}`, href: done.href } }) };
  return s.own;
}

export function newsOf(userId: number, now: number = Date.now()): News {
  // First, because looking at a line can move it on.
  const line = myLineNow(userId, new Date(now));
  const s = seen(userId), alerts = unreadNotificationCount(userId), unread = unreadCount(userId), { holds, waits, done, asks } = own(userId, s, alerts, now);
  const by = unread && s.wrote && !closedTo(userId).has(s.wrote.by) ? (getDb().prepare("SELECT name, EXISTS (SELECT 1 FROM trade_messages WHERE message_id = ?) AS step FROM users WHERE id = ?").get(s.wrote.id, s.wrote.by) as { name: string; step: number } | undefined) : undefined;
  const number = firstOf(userId, s);
  return { v: `${boot()}.${s.n}`, ...(asks.length && { asks }), ...(number && { number }), ...(line && { line }), alerts: alerts + unreadWords(userId, new Date(now)), unread, holds, waits, wrote: by ? { id: s.wrote!.id, who: by.name, thread: s.wrote!.thread, ...(by.step && { step: true }) } : null, ...(done && { done }), word: wordFor(userId, new Date(now)) };
}
/** For a phone that says what it knows. Null: that is still so, and nothing was read. */
export const newsSince = (userId: number, known: string, now?: number): News | null => (known === `${boot()}.${seen(userId).n}` ? null : newsOf(userId, now));
