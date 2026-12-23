// The server side of the copy of a show that a phone keeps (format and reasons in src/lib/pocket/format.ts).
//
// Every phone in the hall asks for this every few minutes and one thread answers them all, so the finished parts stay in memory:
// for FRESH_MS nothing is read at all, after that a few aggregates say whether anything changed, and only what did is
// built again. Nothing is stored, so there is nothing to keep in step with writes elsewhere.
import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { CARD_PARTS, MINE_VERSION, VALUE_PARTS, bucketOf, joinUpdate, makeToken, packCards, packHall, packLive, packValues, partsToSend, type PocketMine, type PocketRow, type PocketValue, type PocketVendor } from "@/lib/pocket/format";
import { getQuotes, headlineQuote } from "@/lib/pricing";
import type { Show } from "@/lib/types";
import { showLots } from "./lots";
import { getShowMap } from "./maps";
import { getShowBySlug, listShows } from "./shows";
import { getWalk } from "./walk";

/** A show is worth keeping from this many days before it opens: people look at home, on Wi-Fi. */
export const POCKET_DAYS_AHEAD = 7;
/** How long an answer is given again without looking at the database. */
export const POCKET_FRESH_MS = 60_000;
const HOUR_MS = 3600_000;
/** Shows kept in memory at once. */
const MAX_BUILT = 6;

/** Live, or starting within a week. */
export function isPocketable(show: Pick<Show, "starts_on" | "ends_on" | "timezone">, at: Clock = new Date()): boolean {
  const phase = showPhase(show, at);
  if (phase !== "upcoming") return phase === "live";
  return (Date.parse(show.starts_on) - Date.parse(showToday(show.timezone, at))) / (24 * HOUR_MS) <= POCKET_DAYS_AHEAD;
}

interface Built {
  show: Show;
  checkedAt: number;
  cardStamp: string;
  liveStamp: string;
  valueStamp: string;
  /** Card ids per bucket, in the order of the parts. */
  order: number[][];
  json: Record<string, string>;
  hashes: Record<string, string>;
  token: string;
}
const built = new Map<string, Built>();
/** For tests, which change the database under it. */
export function forgetPocket(): void {
  built.clear();
}

function put(b: Pick<Built, "json" | "hashes">, name: string, value: unknown): void {
  const json = JSON.stringify(value);
  if (b.json[name] === json) return;
  b.json[name] = json;
  b.hashes[name] = createHash("sha1").update(json).digest("base64url");
}

const FROM = "FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id WHERE sv.show_id = ? AND sv.removed_at = ''";
type Row = PocketRow & { card_id: number };

function build(show: Show, old: Built | undefined, now: number): Built {
  const db = getDb();
  // Which cards there are and what is printed on them; where they are; what they go for. Quotes also run out with time.
  const s = db
    .prepare(`SELECT COUNT(*) AS n, TOTAL(sc.id) AS ids, MAX(c.updated_at) AS printed, MAX(sc.updated_at) AS moved ${FROM}`)
    .get(show.id) as { n: number; ids: number; printed: string | null; moved: string | null };
  const p = db
    .prepare("SELECT COUNT(*) AS n, MAX(p.fetched_at) AS at FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN card_prices p ON p.card_id = sc.card_id WHERE sv.show_id = ? AND sv.removed_at = ''")
    .get(show.id) as { n: number; at: string | null };
  const cardStamp = `${s.n}|${s.ids}|${s.printed}`;
  const liveStamp = `${cardStamp}|${s.moved}`;
  const valueStamp = `${cardStamp}|${p.n}|${p.at}|${Math.floor(now / HOUR_MS)}`;

  const b: Built = {
    show, checkedAt: now, cardStamp, liveStamp, valueStamp,
    order: old?.order ?? [], json: { ...old?.json }, hashes: { ...old?.hashes }, token: "",
  };
  const vendors = db
    .prepare("SELECT sv.id AS id, u.name AS name, sv.booth AS booth FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at = '' ORDER BY sv.id")
    .all(show.id) as PocketVendor[];
  put(b, "hall", packHall(show, vendors, getShowMap(show.id), showLots(show.id).map((l) => l.cards.flatMap((c) => c.show_card_id ?? []))));

  if (old?.liveStamp !== liveStamp) {
    const all = old?.cardStamp !== cardStamp;
    const printed = "c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.condition, c.grader, c.grade, c.cert_number,";
    const rows = db
      .prepare(`SELECT ${all ? printed : ""} sc.id AS show_card_id, sc.show_vendor_id, sc.card_id, sc.location, sc.status, c.intent ${FROM} ORDER BY sc.show_vendor_id, sc.id`)
      .all(show.id) as Row[];
    const buckets = CARD_PARTS.map((): Row[] => []);
    for (const r of rows) buckets[bucketOf(r.show_vendor_id)].push(r);
    if (all) CARD_PARTS.forEach((name, i) => put(b, name, packCards(buckets[i])));
    b.order = buckets.map((rs) => rs.map((r) => r.card_id));
    put(b, "live", buckets.map(packLive));
  }
  if (old?.valueStamp !== valueStamp) {
    const quotes = getQuotes(b.order.flat());
    const value = (id: number): PocketValue | null => {
      const q = headlineQuote(quotes[id] ?? []);
      return q && { cents: q.cents, source: q.source, day: q.fetched_at.slice(0, 10) };
    };
    VALUE_PARTS.forEach((name, i) => put(b, name, packValues(b.order[i].map(value))));
  }
  b.token = makeToken(b.hashes);
  return b;
}

export interface PocketAnswer {
  /** JSON text of a PocketUpdate, or null when the phone already has everything. */
  body: string | null;
  token: string;
  /** Seconds since the database was last looked at. */
  age: number;
}
/**
 * What a phone that has `have` (a token, or nothing) needs to have this show. Public: it holds only what the show's own pages show
 * to anybody. Null when there is no such show, or it is over or too far off to be kept.
 */
export function pocketUpdate(slug: string, have?: string | null, at: number = Date.now()): PocketAnswer | null {
  let b = built.get(slug);
  if (!b || at - b.checkedAt >= POCKET_FRESH_MS || at < b.checkedAt) {
    const show = getShowBySlug(slug);
    if (!show || !isPocketable(show, new Date(at))) {
      built.delete(slug);
      return null;
    }
    b = build(show, b?.show.id === show.id ? b : undefined, at);
    built.delete(slug);
    built.set(slug, b);
    if (built.size > MAX_BUILT) built.delete(built.keys().next().value!);
  }
  const send = partsToSend(b.token, have);
  return { body: send.length ? joinUpdate(b.token, send, b.json) : null, token: b.token, age: Math.round((at - b.checkedAt) / 1000) };
}

/** One person's own walk and holds, to be kept on their phone. Only ever for the acting user. */
export function pocketMine(userId: number, slug: string, at: Clock = new Date()): PocketMine | null {
  const show = getShowBySlug(slug);
  if (!show || !isPocketable(show, at)) return null;
  const walk = getWalk(userId, show.id, at);
  const holds = getDb()
    .prepare(
      `SELECT r.show_card_id, r.status = 'confirmed' AS confirmed, r.eta FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id
       JOIN show_vendors sv ON sv.id = sc.show_vendor_id
       WHERE r.requester_id = ? AND sv.show_id = ? AND sv.removed_at = '' AND r.status IN ('pending','confirmed') ORDER BY r.id`,
    )
    .all(userId, show.id) as { show_card_id: number; confirmed: number; eta: string }[];
  return {
    v: MINE_VERSION, owner: userId, start: walk.start, more: walk.more,
    stops: walk.stops.map((s) => ({
      number: s.number, show_vendor_id: s.show_vendor_id, vendor_name: s.vendor_name, booth: s.booth, directions: s.directions,
      path: s.path.map((c): [number, number] => [c.x, c.y]),
      items: s.items.map((i) => ({ show_card_id: i.cards[0]?.show_card_id ?? null, title: i.title, ask: i.ask, eta: i.eta })),
    })),
    bring: walk.bring.map(({ name, vendor_name, booth }) => ({ name, vendor_name, booth })),
    holds: holds.map((h) => ({ ...h, confirmed: Boolean(h.confirmed) })),
  };
}

/** Where the installed app opens: the show that is on, when it is clear which one, otherwise the list of shows. */
export function todayPath(userId: number | null, at: Clock = new Date()): string {
  const live = listShows({ upcoming: true, today: at }).filter((s) => showPhase(s, at) === "live");
  if (live.length > 1 && userId !== null) {
    const mine = getDb().prepare(
      `SELECT 1 FROM show_vendors sv WHERE sv.show_id = ? AND (sv.user_id = ?
         OR EXISTS (SELECT 1 FROM show_cards sc JOIN reservations r ON r.show_card_id = sc.id WHERE sc.show_vendor_id = sv.id AND r.requester_id = ? AND r.status IN ('pending','confirmed'))
         OR EXISTS (SELECT 1 FROM show_cards sc JOIN walk_cards w ON w.show_card_id = sc.id WHERE sc.show_vendor_id = sv.id AND w.user_id = ?)) LIMIT 1`,
    );
    const theirs = live.filter((s) => mine.get(s.id, userId, userId, userId));
    if (theirs.length === 1) return `/shows/${theirs[0].slug}`;
  }
  return live.length === 1 ? `/shows/${live[0].slug}` : "/shows";
}
