import { getDb } from "@/lib/db";
import type { CardLocation, CardSource, Intent, ShowCardStatus } from "@/lib/types";
import { backAtTable } from "./away-end";
import { copyBack, putOneAside, sellCopy } from "./copies";
import { settleBring } from "./bring";
import { settleEyes } from "./eyes-settle";
import { ValidationError } from "./errors";
import { lentAllows, lentMoved } from "./lent-settle";
import { saleUndone } from "./handed";
import { forgetHold, holdsBack, tellGone } from "./hold-news";
import { backOnWant } from "./hold-want";
import { rememberLetGo, settleMissing } from "./missing-settle";
import { settleLoops } from "./loop-settle";
import { anyRinger, ringHold } from "./ring";
import { isOneOf, shownWith, touchShown } from "./shown";

export const INTENTS: readonly Intent[] = ["for_sale", "for_trade", "sale_or_trade", "pc"];
export const SOURCES: readonly CardSource[] = ["manual", "collectr", "alt", "cardladder", "rarecandy", "generic"];
export const LOCATIONS: readonly CardLocation[] = ["on_floor", "behind_case", "off_site"];
export const SHOW_CARD_STATUSES: readonly ShowCardStatus[] = ["available", "reserved", "sold", "traded"];

export { nowIso, todayIso } from "@/lib/format";
import { nowIso, showToday, type Clock } from "@/lib/format";
import { cardSearchText, normalizeText, type SearchableCard } from "@/lib/db/text";
import { slotWriter } from "@/lib/db/setup";
import "@/lib/search/all";
import { searchNeedles, tokenize } from "@/lib/search/match";
import { shownOf } from "./part";
import { heldAway, leftHere } from "./same-day";

export { normalizeText, tokenize };
/** The same card, whatever its grade. */
export const sameCardKey = (c: { name: string; set_name: string; card_number: string; variant: string }) =>
  [c.name, c.set_name, c.card_number, c.variant].map(normalizeText).join("|");

/** Yesterday in UTC, as YYYY-MM-DD: a show that ended before it is over in every time zone. Every later one may still be on. */
export const dayAgo = (now: number = Date.now()): string => new Date(now - 86_400_000).toISOString().slice(0, 10);

/**
 * SQL for "today" where show `s` is held: the same rule as showPhase(show, at). The dates are worked out here, one per
 * time zone in use, and handed over as one JSON object.
 */
export function showTodaySql(at: Clock = new Date()): { sql: string; params: string[] } {
  const zones = getDb().prepare("SELECT DISTINCT timezone FROM shows").all() as { timezone: string }[];
  const today = Object.fromEntries(zones.map((z) => [z.timezone, showToday(z.timezone, at)]));
  return { sql: "(SELECT value FROM json_each(?) WHERE key = s.timezone)", params: [JSON.stringify(today)] };
}

/** show_vendors.removed_at of a table its organizer took off the show (./organizer). 'organizer-left:…': and the vendor has left since. */
export const offByOrganizer = (removed_at: string | undefined): boolean => Boolean(removed_at?.startsWith("organizer"));
export const LEFT_MARK = "organizer-left:";

export function tx<T>(fn: () => T): T {
  return getDb().transaction(fn)();
}

export function assertOneOf<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw new ValidationError(`Invalid ${label}`);
  }
  return value as T;
}

/** Unique positive integer ids from arbitrary input. */
export function cleanIds(ids: readonly number[]): number[] {
  return [...new Set(ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

export function placeholders(n: number): string {
  return Array.from({ length: n }, () => "?").join(",");
}

/** Cloudflare allows 100 bound values per statement; id lists are bound in slices that leave room for a few others. */
export const ID_CHUNK = 90;
export function chunks<T>(items: readonly T[], size = ID_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Store the text a card is searched by. Call it after every write to a card's own fields. */
export function indexCard(cardId: number): void {
  cardIndexer()(cardId);
}
/** The same for many cards: preparing a statement for each of 5,000 took most of an import's time. */
export function cardIndexer(): (cardId: number, card?: SearchableCard) => void {
  const db = getDb();
  const read = db.prepare("SELECT * FROM cards WHERE id = ?");
  const put = db.prepare("INSERT OR REPLACE INTO card_search (card_id, text) VALUES (?, ?)");
  const slot = slotWriter(db);
  return (cardId, card) => {
    const c = card ?? (read.get(cardId) as SearchableCard);
    put.run(cardId, cardSearchText(c));
    touchShown(cardId);
    slot(cardId, c);
  };
}

/**
 * WHERE fragments requiring every token to match the card's search text. The rules are searchNeedles in
 * src/lib/search/match.ts, shared with the search that works without signal.
 */
export function tokenClauses(q: string | null | undefined, alias = "c"): { sql: string[]; params: string[] } {
  const needles = searchNeedles(q);
  if (!needles?.length) return { sql: needles ? ["0"] : [], params: [] };
  // instr, not LIKE: Cloudflare refuses LIKE patterns over 50 bytes.
  const all = (n: number) => Array.from({ length: n }, () => "instr(t.text, ?) > 0").join(" AND ");
  const each = needles.map((n) => (typeof n === "string" ? all(1) : `(${n.map((way) => `(${all(way.length)})`).join(" OR ")})`)).join(" AND ");
  return {
    sql: [`EXISTS (SELECT 1 FROM card_search t WHERE t.card_id = ${alias}.id AND ${each})`],
    params: needles.flat(2),
  };
}

/** The same for cards in a case (src/lib/data/shown.ts), without reading the text of every card: only for queries that join show_cards. */
export function shownClauses(q: string | null | undefined, alias = "c"): { sql: string[]; params: string[] } {
  const needles = searchNeedles(q);
  if (!needles?.length) return { sql: needles ? ["0"] : [], params: [] };
  const { sql, params } = isOneOf(alias, shownWith([q!]));
  return { sql: [sql], params };
}

/**
 * SQL for the rows of `table` (as x) that belong to cards at a show (sv.show_id), with sc and sv joined. SQLite would go through every case
 * of the show, 4,000 cards, for a table with a few dozen rows; a table that is still small is gone through instead.
 */
export function atShow(table: "walk_cards" | "reservations" | "bring_requests" | "card_looks"): string {
  const { n } = getDb().prepare(`SELECT MAX(rowid) AS n FROM ${table}`).get() as { n: number | null };
  const join = (n ?? 0) < SMALL_TABLE ? "CROSS JOIN" : "JOIN";
  return `${table} x ${join} show_cards sc ON sc.id = x.show_card_id ${join} show_vendors sv ON sv.id = sc.show_vendor_id`;
}
const SMALL_TABLE = 1000;

export function clampLimit(limit: number | undefined, dflt: number, max = 500): number {
  if (limit === undefined || !Number.isFinite(limit)) return dflt;
  return Math.max(1, Math.min(max, Math.floor(limit)));
}
export function clampOffset(offset: number | undefined): number {
  if (offset === undefined || !Number.isFinite(offset)) return 0;
  return Math.max(0, Math.floor(offset));
}

/**
 * A sold or traded card can no longer be held. Pending requests on it are declined. A confirmed hold becomes
 * `completed` when `confirmedTo` is "completed" or `declined` otherwise. Completed here has no outcome: nobody said that the
 * holder is the buyer, and a no-show must not be offered a card that went to a walk-in. completeReservation says who bought it.
 * `exceptReservationId` is left untouched.
 */
export function closeOpenReservations(
  showCardIds: readonly number[],
  opts: { exceptReservationId?: number; confirmedTo?: "completed" | "declined"; /** Why: whoever asked hears it. */ gone?: "sold" | "traded" } = {},
): void {
  const db = getDb();
  const now = nowIso();
  for (const ids of chunks(showCardIds)) {
    ringEnding(ids, opts.exceptReservationId, opts.confirmedTo === "completed");
    if (opts.gone) tellGone(ids, opts.gone, opts.exceptReservationId);
    db.prepare(
      `UPDATE reservations SET was = status, kept = CASE status WHEN 'confirmed' THEN MAX(kept, copies) ELSE kept END, status = CASE status WHEN 'confirmed' THEN ? ELSE 'declined' END, updated_at = ?
       WHERE status IN ('pending','confirmed') AND id != ? AND show_card_id IN (${placeholders(ids.length)})`,
    ).run(opts.confirmedTo ?? "declined", now, opts.exceptReservationId ?? 0, ...ids);
  }
}

/** Whoever has a phone that rings and an open hold on these: it is about to end. `pendingOnly`: whoever had it on hold is probably the buyer. */
function ringEnding(showCardIds: readonly number[], except = 0, pendingOnly = false): void {
  if (!anyRinger()) return;
  const rows = getDb().prepare(`SELECT id, requester_id, status FROM reservations WHERE status IN ('pending','confirmed') AND id != ? AND show_card_id IN (${placeholders(showCardIds.length)})`)
    .all(except, ...showCardIds) as { id: number; requester_id: number; status: string }[];
  for (const r of rows) if (r.status === "confirmed" ? !pendingOnly : true) ringHold(r.requester_id, r.id, r.status === "confirmed");
}

const MIS_TAP_MS = 15 * 60_000;
/** When a sale was, for a tap that waited for a signal. A phone whose clock is wrong does not say. */
const tappedAt = (at: string | undefined, now: string): string => {
  const ms = at ? Date.parse(at) : NaN, late = Date.parse(now) - ms;
  return late >= 0 && late < 7 * 86_400_000 ? new Date(ms).toISOString() : now;
};
/**
 * Set one show card's status and keep everything that depends on it consistent. Run it inside a transaction.
 *  - sold / traded: pending requests are declined and the confirmed hold becomes `confirmedTo` (default "completed",
 *    without an outcome). A card with quantity 1 is one physical card, so its entries in the
 *    vendor's other cases (other shows) get the same status and every open reservation there is declined.
 *  - reserved: of several copies one more is put aside, and the rest stay on sale.
 *  - available: a confirmed hold is declined (the vendor released it), so the requester is not told it is still held.
 *    Pending requests stay pending.
 *  - whoever loses a hold or a question by any of this hears it, but not who has the card (./hold-news.ts).
 *  - back from sold / traded (a mis-tap): for a quantity-1 card the other cases' sold / traded entries go back to available.
 *    Whoever was the buyer of that single copy no longer is. With several copies "available" means the rest are on show,
 *    so an earlier buyer stays one. Refused once the card was handed over (./handover.ts): it is in somebody else's collection.
 *  - one of several copies sold or traded, or back from it: that copy has a row of its own (./copies.ts), and the line stays on show.
 * Returns the entry this is about now: of several copies, the one that went.
 */
export function applyShowCardStatus(
  showCardId: number,
  status: ShowCardStatus,
  opts: { exceptReservationId?: number; confirmedTo?: "completed" | "declined"; /** When it was tapped, for a tap that was late. */ at?: string; /** Not at this vendor's own table. */ elsewhere?: boolean; /** Several copies: it is one that was put aside by hand. */ aside?: boolean; /** "Undo" of a sale: whoever had it on hold has it again. */ holdsToo?: boolean } = {},
): number {
  const db = getDb();
  const now = nowIso();
  const cur = db
    .prepare("SELECT sc.status AS status, sc.updated_at AS since, sc.card_id AS card_id, sc.lent AS lent, sc.away AS away, sc.part AS part, c.quantity AS quantity, c.copy_of AS copy_of FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ?")
    .get(showCardId) as { status: ShowCardStatus; since: string; card_id: number; lent: number; away: number; part: number; quantity: number; copy_of: number | null } | undefined;
  if (!cur) return showCardId;
  const isGone = (s: ShowCardStatus) => s === "sold" || s === "traded";
  // The one copy that is left is promised at another show on the same day (./same-day.ts).
  if (cur.away && status === "available" && cur.status === "reserved" && leftHere(showCardId) < 1) throw new ValidationError(`You are holding it ${heldAway(showCardId) ?? "at another show"}. Let go of it there first`);
  lentAllows({ id: showCardId, ...cur }, status, cur.status);
  if (cur.quantity > 1 && !cur.lent) {
    if (isGone(status) && !isGone(cur.status)) {
      if (!opts.elsewhere) backAtTable(showCardId, opts.at);
      const went = sellCopy(showCardId, { id: cur.card_id, quantity: cur.quantity }, status as "sold" | "traded", { hold: opts.exceptReservationId, ended: opts.confirmedTo ?? "completed", aside: opts.aside, at: tappedAt(opts.at, now) });
      settleLoops([cur.card_id]);
      return went;
    }
    // It is on sale already. The holds on some of its copies stand.
    if (status === "available" && status === cur.status) return showCardId;
    if (status === "reserved" && !isGone(cur.status)) {
      putOneAside(showCardId, { id: cur.card_id, quantity: shownOf(cur.quantity, cur.part) });
      settleLoops([cur.card_id]);
      return showCardId;
    }
    db.prepare("UPDATE show_cards SET held = ? WHERE id = ?").run(status === "reserved" ? shownOf(cur.quantity, cur.part) : 0, showCardId);
  }
  if (cur.copy_of !== null && cur.quantity < 1 && !isGone(status)) {
    saleUndone(showCardId, cur.card_id, true);
    const theirs = db.prepare("SELECT id FROM reservations WHERE show_card_id = ? AND was = 'confirmed'").get(showCardId) as { id: number } | undefined, line = copyBack(showCardId, cur.card_id, cur.copy_of);
    if (line !== null) {
      // Those at the vendor's other shows lost theirs with it too.
      if (opts.holdsToo) holdsBack([line, ...(db.prepare("SELECT id FROM show_cards WHERE card_id = ? AND id <> ?").all(cur.copy_of, line) as { id: number }[]).map((r) => r.id)], theirs?.id);
      settleLoops([cur.copy_of]);
      return line;
    }
    cur.quantity = 1;
  }
  if (isGone(cur.status) && !isGone(status)) {
    saleUndone(showCardId, cur.card_id, cur.quantity <= 1);
    // A mis-tap is noticed at once. "Not sold after all" hours later does not make a card one that can be called missing (./missing.ts).
    if (Date.parse(now) - Date.parse(cur.since) > MIS_TAP_MS) rememberLetGo([showCardId]);
  }
  // Not traded after all: the card that came for it is one like any other (./took-in.ts).
  if (cur.status === "traded" && status !== "traded") db.prepare("DELETE FROM took_in WHERE card_id = ?").run(cur.card_id);
  const wasGone = isGone(cur.status);
  db.prepare(`UPDATE show_cards SET status = ?, updated_at = ?${wasGone && isGone(status) ? "" : ", gone_at = ?, gone_by = NULL"} WHERE id = ?`).run(status, now, ...(wasGone && isGone(status) ? [] : [isGone(status) ? tappedAt(opts.at, now) : ""]), showCardId);
  if (cur.lent) lentMoved(cur.lent, status);
  if (isGone(status)) {
    if (!opts.elsewhere) backAtTable(showCardId, opts.at);
    closeOpenReservations([showCardId], { exceptReservationId: opts.exceptReservationId, confirmedTo: opts.confirmedTo ?? "completed", gone: status as "sold" | "traded" });
    if (cur.quantity <= 1) {
      const others = (
        db.prepare("SELECT id FROM show_cards WHERE card_id = ? AND id != ? AND status != ?").all(cur.card_id, showCardId, status) as { id: number }[]
      ).map((r) => r.id);
      if (others.length) {
        // One by one: then what is kept of their cases is brought up to date instead of read again (../db/kept.ts).
        const put = db.prepare("UPDATE show_cards SET status = ?, updated_at = ? WHERE id = ?");
        for (const id of others) put.run(status, now, id);
        closeOpenReservations(others, { confirmedTo: "declined", gone: status as "sold" | "traded" });
      }
      settleBring(others);
      settleEyes(others);
    }
    settleBring([showCardId]);
    settleEyes([showCardId]);
    settleLoops([cur.card_id]);
    if (cur.quantity <= 1) settleMissing([cur.card_id]);
    return showCardId;
  }
  if (status === "available" && !isGone(cur.status)) {
    tellGone([showCardId], "released");
    if (anyRinger()) for (const r of db.prepare("SELECT id, requester_id FROM reservations WHERE show_card_id = ? AND status = 'confirmed'").all(showCardId) as { id: number; requester_id: number }[]) ringHold(r.requester_id, r.id, true);
    db.prepare("UPDATE reservations SET status = 'declined', updated_at = ? WHERE show_card_id = ? AND status = 'confirmed'").run(now, showCardId);
  }
  if (isGone(cur.status) && cur.quantity <= 1) {
    db.prepare("DELETE FROM sales_kept WHERE card_id = ?").run(cur.card_id);
    db.prepare("UPDATE show_cards SET status = 'available', updated_at = ?, gone_at = '', gone_by = NULL WHERE card_id = ? AND id != ? AND status IN ('sold','traded')")
      .run(now, cur.card_id, showCardId);
    for (const r of db.prepare("SELECT r.id FROM show_cards sc JOIN reservations r ON r.show_card_id = sc.id WHERE sc.card_id = ? AND (r.want_took > 0 OR r.want_also <> '')").all(cur.card_id) as { id: number }[]) backOnWant(r.id);
    db.prepare("UPDATE reservations SET outcome = 'available' WHERE outcome IN ('sold','traded') AND show_card_id IN (SELECT id FROM show_cards WHERE card_id = ?)").run(cur.card_id);
    db.prepare("UPDATE cards SET mine_at = ?, quantity = MAX(quantity, gone_qty), gone_qty = 0 WHERE id = ?").run(now, cur.card_id);
  }
  if (isGone(cur.status)) {
    const back = db.prepare("SELECT id FROM show_cards WHERE card_id = ?").all(cur.card_id) as { id: number }[];
    if (opts.holdsToo && status === "available") holdsBack(cur.quantity <= 1 ? back.map((r) => r.id) : [showCardId]);
    settleBring(cur.quantity <= 1 ? back.map((r) => r.id) : [showCardId]);
  }
  settleLoops([cur.card_id]);
  return showCardId;
}

/**
 * A card its owner gave away in a deal at somebody else's table: it leaves the owner's own cases too, and whoever has it on
 * hold there hears it. `toId` is who got it: a hold of theirs is closed, not declined. Several copies stay on show.
 * Run it inside a transaction.
 */
export function goneFromOwnCases(cardId: number, status: "sold" | "traded", toId: number): void {
  const db = getDb();
  const open = (
    db
      .prepare("SELECT sc.id AS id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.card_id = ? AND c.quantity <= 1 AND sc.status IN ('available','reserved') ORDER BY sc.id")
      .all(cardId) as { id: number }[]
  ).map((r) => r.id);
  if (!open.length) return;
  const close = db.prepare("UPDATE reservations SET status = 'completed', updated_at = ? WHERE show_card_id = ? AND requester_id = ? AND status = 'confirmed'");
  for (const id of open) {
    const r = db.prepare("SELECT r.id, r.asked_with, r.created_at, r.requester_id, sv.show_id FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.show_card_id = ? AND r.requester_id = ? AND r.status = 'confirmed'").get(id, toId) as Parameters<typeof forgetHold>[0] | undefined;
    if (r) forgetHold(r);
    close.run(nowIso(), id, toId);
  }
  applyShowCardStatus(open[0], status, { confirmedTo: "declined", elsewhere: true });
}
