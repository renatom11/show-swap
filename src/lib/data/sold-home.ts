// "Sold it" in My cards: a card that went between two shows, or out of a case without opening that case. Nothing about who has it or for how much.
// In a case that is still ahead or running it is the sale that My case marks, with everything that hangs on it. Without one it is a row of
// sales_kept that names no show, so an import, "Select all" and the next case leave the card out like any other that was sold.
import { getDb } from "@/lib/db";
import { showPhase } from "@/lib/format";
import type { Show } from "@/lib/types";
import { getMyCard } from "./cards";
import { setStatus } from "./case";
import { assertStill, takeCopy } from "./copies";
import { ValidationError } from "./errors";
import { MARKED_GONE, isHandedOver } from "./handed";
import { notSold } from "./kept-sales";
import { assertNotLent } from "./lent-settle";
import { settleLoops } from "./loop-settle";
import { settleMissing } from "./missing-settle";
import { completeReservation, getReservation } from "./reservations";
import { assertActive } from "./standing";
import { nowIso, tx } from "./util";

/** Each copy is a row of its own. */
export const MAX_SOLD = 100;

/** The case it is on show in now, the one of today first. */
export function openEntry(userId: number, cardId: number): { show_card_id: number; show: string } | null {
  const rows = getDb().prepare(
    `SELECT sc.id AS show_card_id, s.* FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN shows s ON s.id = sv.show_id
     WHERE sc.card_id = ? AND sv.user_id = ? AND sc.lent = 0 AND sc.status IN ('available','reserved') ORDER BY s.starts_on, sc.id`,
  ).all(cardId, userId) as (Show & { show_card_id: number })[];
  const open = rows.filter((r) => showPhase(r) !== "past"), at = open.find((r) => showPhase(r) === "live") ?? open[0];
  return at ? { show_card_id: at.show_card_id, show: at.name } : null;
}

/** Owner only. `saw`: how many the phone showed. `hold`: of the buyer who had it on hold and took it, else it was somebody else. */
export function sellMine(userId: number, cardId: number, n: number, saw: number, hold?: number): void {
  assertActive(userId);
  tx(() => {
    const db = getDb(), card = getMyCard(userId, cardId);
    assertNotLent(userId, [cardId]);
    if (isHandedOver(cardId) || card.quantity < 1 || (card.quantity === 1 && db.prepare(`SELECT 1 FROM cards c WHERE c.id = ? AND ${MARKED_GONE("c")}`).get(cardId))) throw new ValidationError("That is marked sold or traded already");
    assertStill(cardId, saw);
    if (!Number.isInteger(n) || n < 1 || n > card.quantity) throw new ValidationError(`You have ${card.quantity === 1 ? "one" : card.quantity} of these. Say how many you sold`);
    if (n > MAX_SOLD) throw new ValidationError(`At most ${MAX_SOLD} at a time`);
    const at = openEntry(userId, cardId);
    if (at) {
      if (hold && !db.prepare("SELECT 1 FROM reservations WHERE id = ? AND show_card_id = ? AND status = 'confirmed'").get(hold, at.show_card_id)) throw new ValidationError("That hold has ended. Tap again");
      // As many as were kept for them, and the rest went to others.
      const theirs = hold ? Math.min(n, getReservation(hold)!.copies) : 0;
      if (hold) completeReservation(userId, hold, "sold", true, theirs);
      for (let i = theirs; i < n; i++) setStatus(userId, at.show_card_id, "sold", undefined, true, undefined, false, true);
      return;
    }
    const now = nowIso(), put = db.prepare("INSERT OR REPLACE INTO sales_kept (card_id, show_id, status, at, location, added_at) VALUES (?, NULL, 'sold', ?, 'off_site', ?)");
    // The last one there is stays the card itself, marked. A moment apart, so that Undo finds them in turn.
    for (let left = card.quantity, i = 0; i < n; i++, left--) put.run(left > 1 ? takeCopy(cardId) : cardId, new Date(Date.parse(now) - n + 1 + i).toISOString(), now);
    if (n === card.quantity) settleMissing([cardId]);
    settleLoops([cardId]);
  });
}

/** The last sale of this card that was marked, or the last `n`, did not happen: wherever it was marked. */
export function unsell(userId: number, cardId: number, n = 1): void {
  assertActive(userId);
  tx(() => {
    getMyCard(userId, cardId);
    for (let i = 0; i < Math.min(n, MAX_SOLD); i++) {
      const last = getDb().prepare(
        `SELECT sc.id AS entry, sc.gone_at AS at, c.id AS id, c.quantity AS own FROM cards c JOIN show_cards sc ON sc.card_id = c.id WHERE c.owner_id = ? AND (c.id = ? AND c.quantity = 1 OR c.copy_of = ? AND c.quantity < 1) AND sc.status = 'sold' AND sc.gone_at <> ''
         UNION ALL SELECT NULL, k.at, c.id, c.quantity FROM cards c JOIN sales_kept k ON k.card_id = c.id WHERE c.owner_id = ? AND (c.id = ? AND c.quantity = 1 OR c.copy_of = ? AND c.quantity < 1) AND k.status = 'sold' ORDER BY at DESC, own DESC, id DESC LIMIT 1`,
      ).get(userId, cardId, cardId, userId, cardId, cardId) as { entry: number | null; id: number } | undefined;
      if (!last) { if (i) return; throw new ValidationError("That is not marked sold any more. Look at the card again"); }
      if (last.entry === null) notSold(userId, last.id); else setStatus(userId, last.entry, "available");
    }
  });
}
