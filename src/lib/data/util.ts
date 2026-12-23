import { getDb } from "@/lib/db";
import type { CardLocation, CardSource, Intent, ShowCardStatus } from "@/lib/types";
import { settleBring } from "./bring";
import { ValidationError } from "./errors";
import { settleLoops } from "./loop-settle";

export const INTENTS: readonly Intent[] = ["for_sale", "for_trade", "sale_or_trade", "pc"];
export const SOURCES: readonly CardSource[] = ["manual", "collectr", "alt", "cardladder", "rarecandy", "generic"];
export const LOCATIONS: readonly CardLocation[] = ["on_floor", "behind_case", "off_site"];
export const SHOW_CARD_STATUSES: readonly ShowCardStatus[] = ["available", "reserved", "sold", "traded"];

export { nowIso, todayIso } from "@/lib/format";
import { nowIso, showToday, type Clock } from "@/lib/format";
import { cardSearchText, normalizeText, type SearchableCard } from "@/lib/db/text";
import { storeSlot } from "@/lib/db/setup";

export { normalizeText };

/**
 * SQL for "today" where show `s` is held: the same rule as showPhase(show, at). The dates are worked out here, one per
 * time zone in use, and handed over as one JSON object.
 */
export function showTodaySql(at: Clock = new Date()): { sql: string; params: string[] } {
  const zones = getDb().prepare("SELECT DISTINCT timezone FROM shows").all() as { timezone: string }[];
  const today = Object.fromEntries(zones.map((z) => [z.timezone, showToday(z.timezone, at)]));
  return { sql: "(SELECT value FROM json_each(?) WHERE key = s.timezone)", params: [JSON.stringify(today)] };
}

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

/**
 * Split a free text query into search tokens in the shared normal form
 * ("Charizard #4/102 PSA-9" -> charizard, 4, 102, psa, 9; "Dončić" -> doncic; "Farfetch’d" -> farfetchd).
 */
export function tokenize(q: string | null | undefined): string[] {
  if (!q) return [];
  const tokens = normalizeText(q).split(" ").filter(Boolean);
  return [...new Set(tokens)].slice(0, 10);
}

/** Store the text a card is searched by. Call it after every write to a card's own fields. */
export function indexCard(cardId: number, card?: SearchableCard): void {
  const db = getDb();
  const c = card ?? (db.prepare("SELECT * FROM cards WHERE id = ?").get(cardId) as SearchableCard);
  db.prepare("INSERT OR REPLACE INTO card_search (card_id, text) VALUES (?, ?)").run(cardId, cardSearchText(c));
  storeSlot(db, cardId, c);
}

/**
 * WHERE fragments requiring every token to match the card's search text (see cardSearchText).
 * Words match by prefix ("char" finds Charizard); pure numbers must match a whole word
 * so "9" finds grade 9 but not 1999 or #95. A query made only of punctuation matches nothing.
 */
export function tokenClauses(q: string | null | undefined, alias = "c"): { sql: string[]; params: string[] } {
  const tokens = tokenize(q);
  if (!tokens.length) return { sql: (q ?? "").trim() ? ["0"] : [], params: [] };
  // instr, not LIKE: Cloudflare refuses LIKE patterns over 50 bytes.
  const each = tokens.map(() => "instr(t.text, ?) > 0").join(" AND ");
  return {
    sql: [`EXISTS (SELECT 1 FROM card_search t WHERE t.card_id = ${alias}.id AND ${each})`],
    params: tokens.map((t) => (/^\d+(\.\d+)?$/.test(t) ? ` ${t} ` : ` ${t}`)),
  };
}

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
 * `completed` when `confirmedTo` is "completed" (the holder is most likely the buyer) or `declined` otherwise.
 * `exceptReservationId` is left untouched.
 */
export function closeOpenReservations(
  showCardIds: readonly number[],
  opts: { exceptReservationId?: number; confirmedTo?: "completed" | "declined" } = {},
): void {
  const db = getDb();
  const now = nowIso();
  for (const ids of chunks(showCardIds)) {
    db.prepare(
      `UPDATE reservations SET status = CASE status WHEN 'confirmed' THEN ? ELSE 'declined' END, updated_at = ?
       WHERE status IN ('pending','confirmed') AND id != ? AND show_card_id IN (${placeholders(ids.length)})`,
    ).run(opts.confirmedTo ?? "declined", now, opts.exceptReservationId ?? 0, ...ids);
  }
}

/**
 * Set one show card's status and keep everything that depends on it consistent. Run it inside a transaction.
 *  - sold / traded: pending requests are declined and the confirmed hold becomes `confirmedTo` (default "completed":
 *    the holder is most likely the buyer). A card with quantity 1 is one physical card, so its entries in the
 *    vendor's other cases (other shows) get the same status and every open reservation there is declined.
 *  - available: a confirmed hold is declined (the vendor released it), so the requester is not told it is still held.
 *    Pending requests stay pending.
 *  - back from sold / traded (a mis-tap): for a quantity-1 card the other cases' sold / traded entries go back to available.
 */
export function applyShowCardStatus(
  showCardId: number,
  status: ShowCardStatus,
  opts: { exceptReservationId?: number; confirmedTo?: "completed" | "declined" } = {},
): void {
  const db = getDb();
  const now = nowIso();
  const cur = db
    .prepare("SELECT sc.status AS status, sc.card_id AS card_id, c.quantity AS quantity FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ?")
    .get(showCardId) as { status: ShowCardStatus; card_id: number; quantity: number } | undefined;
  if (!cur) return;
  const isGone = (s: ShowCardStatus) => s === "sold" || s === "traded";
  db.prepare("UPDATE show_cards SET status = ?, updated_at = ? WHERE id = ?").run(status, now, showCardId);
  if (isGone(status)) {
    closeOpenReservations([showCardId], { exceptReservationId: opts.exceptReservationId, confirmedTo: opts.confirmedTo ?? "completed" });
    if (cur.quantity <= 1) {
      const others = (
        db.prepare("SELECT id FROM show_cards WHERE card_id = ? AND id != ? AND status != ?").all(cur.card_id, showCardId, status) as { id: number }[]
      ).map((r) => r.id);
      if (others.length) {
        db.prepare("UPDATE show_cards SET status = ?, updated_at = ? WHERE card_id = ? AND id != ?").run(status, now, cur.card_id, showCardId);
        closeOpenReservations(others, { confirmedTo: "declined" });
      }
      settleBring(others);
    }
    settleBring([showCardId]);
    settleLoops([cur.card_id]);
    return;
  }
  if (status === "available") {
    db.prepare("UPDATE reservations SET status = 'declined', updated_at = ? WHERE show_card_id = ? AND status = 'confirmed'").run(now, showCardId);
  }
  if (isGone(cur.status) && cur.quantity <= 1) {
    db.prepare("UPDATE show_cards SET status = 'available', updated_at = ? WHERE card_id = ? AND id != ? AND status IN ('sold','traded')")
      .run(now, cur.card_id, showCardId);
  }
  if (isGone(cur.status)) {
    const back = db.prepare("SELECT id FROM show_cards WHERE card_id = ?").all(cur.card_id) as { id: number }[];
    settleBring(cur.quantity <= 1 ? back.map((r) => r.id) : [showCardId]);
  }
  settleLoops([cur.card_id]);
}
