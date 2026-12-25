// Cards somebody typed for one show, one on a line, that are saved in My cards and not in the case yet: whoever was called away in between would
// think that visitors find them. Only what was typed for this very show since they joined it, so a collection at home is never counted, and a card
// that is personal, sold or was taken out of this case is not either. One row per table, gone with the answer.
import { getDb } from "@/lib/db";
import type { ShowVendor } from "@/lib/types";
import { wasIn } from "./case-out";
import { MARKED_GONE } from "./handed";
import { assertActive } from "./standing";
import { getRegistration } from "./vendors";

const noted = (showVendorId: number): number[] => {
  const row = getDb().prepare("SELECT cards FROM case_waiting WHERE show_vendor_id = ?").get(showVendorId) as { cards: string } | undefined;
  return row ? (JSON.parse(row.cards) as number[]) : [];
};
/** Of these cards the ones that a tap on "put them in my case" means: theirs, and not their personal collection. */
export function meantForCase(userId: number, cardIds: readonly number[]): number[] {
  return (getDb().prepare("SELECT c.id AS id FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value WHERE c.owner_id = ? AND c.intent <> 'pc' ORDER BY c.id").all(JSON.stringify(cardIds), userId) as { id: number }[]).map((c) => c.id);
}
/** Saved for this show, and not put in the case. */
export function noteWaiting(userId: number, showId: number, cardIds: readonly number[]): void {
  assertActive(userId);
  const reg = getRegistration(userId, showId);
  if (reg && cardIds.length) getDb().prepare("INSERT OR REPLACE INTO case_waiting (show_vendor_id, cards) VALUES (?, ?)").run(reg.id, JSON.stringify([...new Set([...noted(reg.id), ...cardIds])]));
}
/** Those that still wait. One look when there are none. */
export function waitingCards(reg: Pick<ShowVendor, "id">, userId: number): number[] {
  const ids = noted(reg.id);
  if (!ids.length) return [];
  const left = (getDb().prepare(
    `SELECT c.id AS id FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value WHERE c.owner_id = ? AND c.intent <> 'pc' AND c.quantity > 0 AND NOT ${MARKED_GONE("c")}
     AND NOT EXISTS (SELECT 1 FROM show_cards sc WHERE sc.show_vendor_id = ? AND sc.card_id = c.id)`,
  ).all(JSON.stringify(ids), userId, reg.id) as { id: number }[]).map((c) => c.id), out = wasIn(reg.id, left);
  return left.filter((id) => !out.has(id));
}
/** They were put in, or "They stay out". */
export function endWaiting(userId: number, showId: number): void {
  assertActive(userId);
  const reg = getRegistration(userId, showId);
  if (reg) getDb().prepare("DELETE FROM case_waiting WHERE show_vendor_id = ?").run(reg.id);
}
