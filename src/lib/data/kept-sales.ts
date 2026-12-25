// That a card was sold outlives its place in a case. The entry that says so goes when its vendor leaves the show, takes the card out, or
// deletes the show: then a row of sales_kept says it (MARKED_GONE in ./handed.ts), and everything that asks "is it still theirs?" reads both.
// Whoever joins the show again has the sold cards back in the case as they were, so a sale can be undone there. Without the case it is
// undone in My cards: notSold.
import { CARD_BOOTH, tablesOf } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { nextEntry } from "./case-out";
import { copyBack } from "./copies";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { isSoldCopy, saleUndone } from "./handed";
import { settleLoops } from "./loop-settle";
import { assertActive } from "./standing";
import { nowIso, tx } from "./util";

/** These entries are about to be deleted. Not a card of somebody else's: the record of that is theirs together (./lent.ts). */
export function keepSales(showCardIds: readonly number[]): void {
  getDb().prepare(
    // Marked in several cases at once it is one sale, in the case where it was tapped.
    `INSERT INTO sales_kept (card_id, show_id, status, at, marked, by_id, booth, location, added_at, held)
     SELECT sc.card_id, sv.show_id, sc.status, CASE WHEN sc.gone_at <> '' THEN sc.gone_at ELSE sc.updated_at END, sc.gone_at <> '' OR NOT EXISTS (SELECT 1 FROM show_cards o WHERE o.card_id = sc.card_id AND o.gone_at <> ''), sc.gone_by, ${CARD_BOOTH}, sc.location, sc.added_at, sc.held
     FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     WHERE sc.id IN (SELECT value FROM json_each(?)) AND sc.status IN ('sold','traded') AND sc.lent = 0
     ON CONFLICT (card_id) DO UPDATE SET show_id = excluded.show_id, status = excluded.status, at = excluded.at, marked = excluded.marked, by_id = excluded.by_id,
       booth = excluded.booth, location = excluded.location, added_at = excluded.added_at, held = excluded.held WHERE excluded.marked > sales_kept.marked`,
  ).run(JSON.stringify(showCardIds));
}

/** The vendor is back at a show they had left: what was sold there is in the case again, marked as it was, and on its table when they have that one again. */
export function backInCase(userId: number, showVendorId: number, showId: number, booth: string): void {
  const db = getDb();
  const rows = db.prepare("SELECT k.card_id AS id FROM sales_kept k JOIN cards c ON c.id = k.card_id WHERE k.show_id = ? AND c.owner_id = ? AND c.quantity <= 1").all(showId, userId) as { id: number }[];
  if (!rows.length) return;
  const ids = JSON.stringify(rows.map((r) => r.id));
  db.prepare(
    `INSERT OR IGNORE INTO show_cards (id, show_vendor_id, card_id, location, status, updated_at, added_at, moved_at, at_table, held, gone_at, gone_by)
     SELECT ? + ROW_NUMBER() OVER (), ?, card_id, location, status, at, added_at, '', iif(booth IN (SELECT value FROM json_each(?)), booth, ''), held, CASE WHEN marked THEN at ELSE '' END, by_id FROM sales_kept WHERE card_id IN (SELECT value FROM json_each(?))`,
  ).run(nextEntry() - 1, showVendorId, JSON.stringify(tablesOf(booth)), ids);
  db.prepare("DELETE FROM sales_kept WHERE card_id IN (SELECT value FROM json_each(?))").run(ids);
}

/** Of these cards, those whose sale no case shows any more: it is undone here. Of a line with several copies, the last one that went. */
export function outOfCase(userId: number, cardId: number): number | null {
  const row = getDb().prepare(
    `SELECT c.id AS id FROM cards c JOIN sales_kept k ON k.card_id = c.id WHERE c.owner_id = ? AND (c.id = ? OR c.copy_of = ? AND c.quantity < 1) AND c.quantity <= 1
       AND NOT EXISTS (SELECT 1 FROM show_cards g WHERE g.card_id = c.id AND g.status IN ('sold','traded')) ORDER BY k.at DESC, c.id DESC LIMIT 1`,
  ).get(userId, cardId, cardId) as { id: number } | undefined;
  return row?.id ?? null;
}

/** Owner only: it was not sold after all, and the case it went from is not there any more. The card counts again. */
export function notSold(userId: number, cardId: number): void {
  assertActive(userId);
  tx(() => {
    const db = getDb(), own = db.prepare("SELECT owner_id FROM cards WHERE id = ?").get(cardId) as { owner_id: number } | undefined;
    if (!own) throw new NotFoundError("Card not found");
    if (own.owner_id !== userId) throw new NotAllowedError("That card belongs to someone else");
    const id = outOfCase(userId, cardId);
    if (id === null) throw new ValidationError("That is not marked sold any more. Look at the card again");
    const card = db.prepare("SELECT id, quantity, copy_of FROM cards WHERE id = ?").get(id) as { id: number; quantity: number; copy_of: number | null };
    saleUndone(0, id, true);
    const line = isSoldCopy(card) ? card.copy_of! : null;
    if (line !== null) copyBack(null, id, line);
    // Also when the copy is a line of its own from now on.
    db.prepare("DELETE FROM sales_kept WHERE card_id = ?").run(id);
    db.prepare("DELETE FROM took_in WHERE card_id = ?").run(id);
    db.prepare("UPDATE cards SET mine_at = ?, quantity = MAX(quantity, gone_qty), gone_qty = 0 WHERE id = ?").run(nowIso(), id);
    settleLoops([line ?? id]);
  });
}
