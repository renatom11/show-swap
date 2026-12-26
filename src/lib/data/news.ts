// What reaches somebody on whatever page they have open: a hold that was answered or has ended, a message, and how much is unread. It rides
// on the questions their phone asks anyway (?of=line, ?of=table and ?of=meet of src/app/shows/[slug]/live), and a phone that asks nothing asks
// only while its owner waits for somebody.
// Every phone asks all day, so an answer without news must cost nothing: each person has a number in memory that goes up when something is
// written for them, and only a phone that has another number is read anything. After a restart every number is new, and each phone gets one full answer.
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { showPhase, showToday } from "@/lib/format";
import { unreadCount } from "./messages";
import { unreadNotificationCount } from "./notifications";
import { getShow, getShowOnly } from "./shows";
import { closedTo } from "./standing";
import { CLAIM_DAYS, WRONG_DAYS } from "./still-out";
import type { Word } from "@/lib/word";
import { wordFor } from "./word";

/** A hold of theirs, as its alert tells it (./hold-news.ts). */
export interface HoldLine { id: number; key: string; text: string; href: string; /** Seen as soon as the page it leads to is open. */ apart?: true }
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
  /** The organizer's word to everybody, of a show they are at (./word). */
  word?: Word | null;
}
interface Seen { n: number; wrote?: { id: number; by: number; thread: number }; own?: { n: number; at: number; db: object; holds: HoldLine[]; waits: boolean; done?: HoldLine } }
const HOUR_MS = 3_600_000, DAY_MS = 24 * HOUR_MS, TALK_DAYS = 7, MOST = 5, MOST_PEOPLE = 20_000;
// Pages and addresses are bundles of their own, and this is one memory for both.
const memory = ((globalThis as { __showswapNews?: { boot: string; people: Map<number, Seen> } }).__showswapNews ??= { boot: "", people: new Map() });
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
/** Alerts lead somewhere else now. */
export function stirLinks(): void {
  for (const s of memory.people.values()) delete s.own;
}

/** The answers that wait: about a hold, and yes or no to a trade. And one question, which comes first: whether a trade that the vendor calls done took place. */
const ANSWER = "(substr(dedupe_key, 1, 4) = 'hold' OR substr(dedupe_key, 1, 6) = 'trade-')", ASKS = "substr(dedupe_key, 1, 11) = 'trade-done:'", APART = "substr(dedupe_key, 1, 10) = 'trade-not:'";
/** "You did not swap", or "you have my card": it can only be settled while people are still there. Before everything else, gone once it was opened or is settled, and until two days after the show; `wrong:…` ("this is not the card we agreed on") as long as that can be said. `of`: the trade (rowKey), or `loop:` and that. */
export const notKey = (of: string, showId: number | null, what: string): string => `trade-not:${of}:show:${showId}:${what}`;
const lateDays = (key: string): number => (!key.startsWith("trade-not:") ? 0 : key.includes(":wrong:") ? WRONG_DAYS : CLAIM_DAYS);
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

function own(userId: number, s: Seen, alerts: number, now: number): NonNullable<Seen["own"]> {
  const db = getDb();
  if (s.own && s.own.n === s.n && s.own.db === db && now - s.own.at < HOUR_MS) return s.own;
  const rows = !alerts ? [] : db.prepare(`SELECT id, text, href, created_at, dedupe_key FROM notifications WHERE user_id = ? AND read_at IS NULL AND ${ANSWER} ORDER BY ${APART} DESC, ${ASKS} DESC, id DESC LIMIT ?`)
    .all(userId, MOST) as { id: number; text: string; href: string; created_at: string; dedupe_key: string }[];
  const holds = rows.filter((r) => holdWaits(r, now)).map((r): HoldLine => ({ id: r.id, key: `${r.id}@${r.created_at}`, text: r.text, href: r.href, ...(r.dedupe_key.startsWith("trade-not:") && { apart: true as const }) }));
  const done = !alerts ? undefined : db.prepare("SELECT id, text, href, created_at FROM notifications WHERE user_id = ? AND read_at IS NULL AND substr(dedupe_key, 1, 15) = 'handover:trade:' ORDER BY id DESC LIMIT 1").get(userId) as { id: number; text: string; href: string; created_at: string } | undefined;
  const day = (ms: number) => showToday(null, new Date(now + ms));
  const { waits } = db.prepare(
    `SELECT EXISTS (SELECT 1 FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
                    WHERE r.requester_id = ? AND r.status IN ('pending','confirmed') AND s.ends_on >= ?)
         OR EXISTS (SELECT 1 FROM threads WHERE starter_id = ? AND updated_at > ?) OR EXISTS (SELECT 1 FROM threads WHERE vendor_id = ? AND updated_at > ?)
         OR EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id JOIN shows s ON s.id = l.show_id WHERE g.giver_id = ? AND l.status IN ('open','agreed') AND s.ends_on >= ?)
         OR EXISTS (SELECT 1 FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.starts_on <= ? AND s.ends_on >= ?) AS waits`,
  ).get(userId, day(-DAY_MS), userId, new Date(now - TALK_DAYS * DAY_MS).toISOString(), userId, new Date(now - TALK_DAYS * DAY_MS).toISOString(), userId, day(-DAY_MS), userId, day(0), day(0)) as { waits: number };
  s.own = { n: s.n, at: now, db, holds, waits: waits > 0, ...(done && { done: { id: done.id, key: `${done.id}@${done.created_at}`, text: `The trade is done. ${done.text}`, href: done.href } }) };
  return s.own;
}

export function newsOf(userId: number, now: number = Date.now()): News {
  const s = seen(userId), alerts = unreadNotificationCount(userId), unread = unreadCount(userId), { holds, waits, done } = own(userId, s, alerts, now);
  const by = unread && s.wrote && !closedTo(userId).has(s.wrote.by) ? (getDb().prepare("SELECT name, EXISTS (SELECT 1 FROM trade_messages WHERE message_id = ?) AS step FROM users WHERE id = ?").get(s.wrote.id, s.wrote.by) as { name: string; step: number } | undefined) : undefined;
  return { v: `${boot()}.${s.n}`, alerts, unread, holds, waits, wrote: by ? { id: s.wrote!.id, who: by.name, thread: s.wrote!.thread, ...(by.step && { step: true }) } : null, ...(done && { done }), word: wordFor(userId, new Date(now)) };
}
/** For a phone that says what it knows. Null: that is still so, and nothing was read. */
export const newsSince = (userId: number, known: string, now?: number): News | null => (known === `${boot()}.${seen(userId).n}` ? null : newsOf(userId, now));
