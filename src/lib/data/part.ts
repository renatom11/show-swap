// How many copies of a card stand in one of its owner's cases. All of them, unless the vendor said how many go to which of two shows on the
// same day (show_cards.part, ./same-day.ts): then that many, and never more than there are.
import { getDb } from "@/lib/db";

/** SQL for a row of show_cards and its card. */
export const shownSql = (sc = "sc", c = "c") => `(CASE WHEN ${sc}.part > 0 THEN MIN(${sc}.part, ${c}.quantity) ELSE ${c}.quantity END)`;
export const shownOf = (quantity: number, part: number | undefined): number => (part ? Math.min(part, quantity) : quantity);
export const partOf = (entryId: number): number => (getDb().prepare("SELECT part FROM show_cards WHERE id = ?").get(entryId) as { part: number } | undefined)?.part ?? 0;
/** One more of it was bought at this table, or that is taken back: it is this case's, where the copies are divided between two shows. */
export function partGrows(regId: number, cardId: number, n: number): void {
  getDb().prepare("UPDATE show_cards SET part = MAX(1, part + ?) WHERE show_vendor_id = ? AND card_id = ? AND part > 0").run(n, regId, cardId);
}
