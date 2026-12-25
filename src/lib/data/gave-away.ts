// The cards somebody gave in a finished trade are not theirs any more from that moment, whether or not the other side ever adds them to
// their own (./handover.ts). A card in a case of theirs is marked traded there. One in no case is a row of sales_kept that names no show,
// like one sold at home (./sold-home.ts), so everything that asks "is it still theirs?" knows. Nothing is deleted, and "I still have it" on
// the card's own page takes the mark away again.
import { getDb } from "@/lib/db";
import { takeCopy } from "./copies";
import { MARKED_GONE, isHandedOver } from "./handed";
import { settleLoops } from "./loop-settle";
import { settleMissing } from "./missing-settle";
import { openEntry } from "./sold-home";
import { applyShowCardStatus, goneFromOwnCases, nowIso } from "./util";

/**
 * `toId` got it. Returns the row that stands for the card that went, which the trade is about from now on: of several copies that one has a
 * row of its own (./copies.ts). Run it inside a transaction.
 */
export function gaveAway(cardId: number, toId: number): number {
  const db = getDb(), card = db.prepare("SELECT owner_id, quantity FROM cards WHERE id = ?").get(cardId) as { owner_id: number; quantity: number } | undefined;
  if (!card || card.quantity < 1 || isHandedOver(cardId)) return cardId;
  let went = cardId;
  if (card.quantity > 1) {
    const at = openEntry(card.owner_id, cardId);
    if (at) {
      const entry = applyShowCardStatus(at.show_card_id, "traded", { confirmedTo: "declined", elsewhere: true });
      return (db.prepare("SELECT card_id FROM show_cards WHERE id = ?").get(entry) as { card_id: number }).card_id;
    }
    went = takeCopy(cardId);
  } else {
    goneFromOwnCases(cardId, "traded", toId);
    if (db.prepare(`SELECT 1 FROM cards c WHERE c.id = ? AND ${MARKED_GONE("c")}`).get(cardId)) return cardId;
  }
  const now = nowIso();
  db.prepare("INSERT OR REPLACE INTO sales_kept (card_id, show_id, status, at, location, added_at) VALUES (?, NULL, 'traded', ?, 'off_site', ?)").run(went, now, now);
  if (went === cardId) settleMissing([cardId]);
  settleLoops([cardId]);
  return went;
}
