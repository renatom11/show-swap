// The cards somebody gave in a finished trade are not theirs any more once they have said that it took place, whether or not the other side ever
// adds them to their own (./handover.ts). Until then only the vendor says so: the cards stay in My cards, promised (promisedBy in ./trades.ts). A card in a case of theirs is marked traded there. One in no case is a row of sales_kept that names no show,
// like one sold at home (./sold-home.ts), so everything that asks "is it still theirs?" knows. Nothing is deleted, and "I still have it" on
// the card's own page takes the mark away again.
import { getDb } from "@/lib/db";
import { takeCopy } from "./copies";
import { MARKED_GONE, isHandedOver } from "./handed";
import { forgetKey } from "./hold-news";
import { settleLoops } from "./loop-settle";
import { settleMissing } from "./missing-settle";
import { notify, rowKey } from "./notifications";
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

/** The question to whoever traded with the vendor (./trades.ts), in the line on every page (./news.ts) until they answer. */
export const askKey = (t: { id: number; created_at: string; show_id: number | null }): string => `trade-done:${rowKey(t)}:show:${t.show_id}:`;
/** The key of the alert below. */
export const cameKey = (t: { id: number; created_at: string }): string => `handover:trade:${rowKey(t)}`;
/**
 * Whoever traded with the vendor says that it took place: with "Yes, they did", or by taking the vendor's card. From now on what they gave is
 * not theirs, and the vendor can add it to their own cards, and hears so unless it was their own answer. Run it inside a transaction.
 */
export function saidYes(t: { id: number; attendee_id: number; vendor_id: number; thread_id: number; show_id: number | null; created_at: string }, tell = true): void {
  const db = getDb(), gave = db.prepare("SELECT id, name, card_id FROM trade_cards WHERE trade_id = ? AND side = 'attendee' AND card_id IS NOT NULL ORDER BY id").all(t.id) as { id: number; name: string; card_id: number }[];
  db.prepare("UPDATE trades SET says = 'yes' WHERE id = ?").run(t.id);
  for (const r of gave) db.prepare("UPDATE trade_cards SET card_id = ? WHERE id = ?").run(gaveAway(r.card_id, t.vendor_id), r.id);
  forgetKey(t.attendee_id, askKey(t));
  if (!gave.length || !tell) return;
  const { name } = db.prepare("SELECT name FROM users WHERE id = ?").get(t.attendee_id) as { name: string };
  notify(t.vendor_id, {
    kind: "handover", dedupeKey: cameKey(t), href: `/inbox/${t.thread_id}#trade-${t.id}`,
    text: `${name} says too that the cards of your trade changed hands. ${gave[0].name}${gave.length > 1 ? ` and ${gave.length - 1} more` : ""} can go into My cards now.`,
  });
}
/** Somebody has taken a card: a yes to each trade that brought it to them and that only the vendor has called done. */
export function tookFromTrade(toId: number, cardId: number, deal: string): void {
  const open = getDb().prepare(
    `SELECT DISTINCT t.* FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id
     WHERE tc.card_id = ? AND tc.side = 'vendor' AND t.attendee_id = ? AND t.status = 'completed' AND t.says = '' AND ? IN ('', 't:' || tc.id)`,
  ).all(cardId, toId, deal) as Parameters<typeof saidYes>[0][];
  for (const t of open) saidYes(t);
}
