// What the rest of the data layer has to know about handed-over cards: which rows only stand for a card that somebody else has
// now. Kept apart from handover.ts so util.ts, cards.ts and case.ts can use it without a cycle.
import { getDb } from "@/lib/db";
import { ValidationError } from "./errors";
import { nowIso } from "@/lib/format";
import { assertHome } from "./given-back";

const HAS_IT = (alias: string) => `EXISTS (SELECT 1 FROM handovers ho WHERE ho.card_id = ${alias}.id AND ho.status = 'done' AND ho.whole = 1)`;
/** SQL: this card row is a record only. The card itself went to somebody else's collection, or it is a copy that was sold (./copies.ts). */
export const HANDED = (alias: string) => `(${HAS_IT(alias)} OR ${alias}.copy_of IS NOT NULL AND ${alias}.quantity < 1)`;

/** SQL: the last or only copy of this card was sold or traded, in this entry of a case. */
export const WENT = (card: string, entry: string) => `(${card}.quantity <= 1 AND ${entry}.status IN ('sold','traded'))`;

/** SQL: this card was marked sold or traded, in a case or in one that is not there any more (./kept-sales.ts). Of several copies that is the last. */
export const MARKED_GONE = (card: string) => `(EXISTS (SELECT 1 FROM show_cards g WHERE g.card_id = ${card}.id AND g.status IN ('sold','traded')) OR EXISTS (SELECT 1 FROM sales_kept k WHERE k.card_id = ${card}.id))`;

/** SQL: some of this row is left. Only for rows that are not HANDED: STILL_HERE asks both. */
export const SOME_LEFT = (card: string) => `(${card}.quantity > 0 AND NOT (${card}.quantity <= 1 AND ${MARKED_GONE(card)}))`;
/** SQL: "still here", the one rule: not 0 copies, not sold or traded (at a show, with a lot, between shows), and nobody else has it. What stands in a lot is here until the lot goes. */
export const STILL_HERE = (card: string) => `(${SOME_LEFT(card)} AND NOT ${HANDED(card)})`;

/** The same of a card that was read: the line it came from stands for it (./copies.ts). */
export const isSoldCopy = (c: { copy_of?: number | null; quantity: number }): boolean => Boolean(c.copy_of) && c.quantity < 1;

export function isHandedOver(cardId: number): boolean {
  return getDb().prepare(`SELECT 1 FROM cards c WHERE c.id = ? AND ${HAS_IT("c")}`).get(cardId) !== undefined;
}
export function handedOverIds(cardIds: readonly number[]): Set<number> {
  if (!cardIds.length) return new Set();
  const rows = getDb().prepare(`SELECT c.id AS id FROM cards c WHERE c.id IN (SELECT value FROM json_each(?)) AND ${HAS_IT("c")}`).all(JSON.stringify(cardIds)) as { id: number }[];
  return new Set(rows.map((r) => r.id));
}

export const HANDED_MESSAGE = "This card was handed over and is in the buyer’s collection now. If that was a mistake, open “Hand it over” on the card and take it back";

/** A card that was marked gone is being put back. Refuses when it is in somebody else's collection, or went in a trade that is not settled; ends a code nobody used. */
export function saleUndone(showCardId: number, cardId: number, single: boolean): void {
  assertHome(cardId);
  if (single && isHandedOver(cardId)) throw new ValidationError(HANDED_MESSAGE);
  getDb()
    .prepare(`UPDATE handovers SET status = 'off', done_at = ? WHERE status IN ('open','held') AND ${single ? "card_id" : "show_card_id"} = ?`)
    .run(nowIso(), single ? cardId : showCardId);
}

export interface LeftOut { handover_id: number; title: string; show_name: string; done_at: string; /** Copies the file still counts. */ copies: number }

/**
 * An import by somebody who handed cards over. Their other app does not know about it, so its file still counts the card.
 * Returns how many copies the file really stands for, and what to tell them when that is fewer. Once the file has caught up
 * (it counts no more than they should have left), it is trusted again from then on.
 */
export function stillTheirs(userId: number, source: string, key: string, inFile: number): { copies: number; left: LeftOut | null } {
  const db = getDb();
  const gone = db
    .prepare("SELECT id, title, show_name, done_at, had FROM handovers WHERE from_id = ? AND from_source = ? AND from_key = ? AND from_key <> '' AND status = 'done' AND filed = 0 ORDER BY id DESC")
    .all(userId, source, key) as { id: number; title: string; show_name: string; done_at: string; had: number }[];
  if (!gone.length) return { copies: inFile, left: null };
  const had = Math.max(...gone.map((g) => g.had));
  const should = Math.max(0, had - gone.length);
  if (should > 0 && inFile <= should) {
    db.prepare("UPDATE handovers SET filed = 1 WHERE from_id = ? AND from_source = ? AND from_key = ? AND status = 'done'").run(userId, source, key);
    return { copies: inFile, left: null };
  }
  const copies = inFile <= had ? Math.min(inFile, should) : inFile - gone.length;
  const { id, title, show_name, done_at } = gone[0];
  return { copies, left: { handover_id: id, title, show_name, done_at, copies: inFile - copies } };
}

/** The keys stillTheirs has something to say about. */
export function handedKeys(userId: number, source: string): Set<string> {
  const rows = getDb()
    .prepare("SELECT DISTINCT from_key AS k FROM handovers WHERE from_id = ? AND from_source = ? AND from_key <> '' AND status = 'done' AND filed = 0")
    .all(userId, source) as { k: string }[];
  return new Set(rows.map((r) => r.k));
}

/** For the import's preview: keys whose every copy in the file was handed over. Writes nothing. */
export function handedOverKeys(userId: number, source: string, cards: readonly { dedupe_key: string; quantity: number }[]): Set<string> {
  const gone = new Map(
    (getDb()
      .prepare("SELECT from_key AS k, MAX(had) AS had, COUNT(*) AS n, MAX((SELECT COUNT(*) FROM cards k WHERE k.copy_of = handovers.card_id AND k.copy_filed = 0)) AS sold FROM handovers WHERE from_id = ? AND from_source = ? AND from_key <> '' AND status = 'done' AND filed = 0 GROUP BY from_key")
      .all(userId, source) as { k: string; had: number; n: number; sold: number }[]).map((g) => [g.k, g]),
  );
  return new Set(cards.filter((c) => { const g = gone.get(c.dedupe_key); return g !== undefined && g.had <= g.n && c.quantity - g.sold <= g.had; }).map((c) => c.dedupe_key));
}
