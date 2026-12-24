// The one rule about a standing lot (./lots): its cards are not held, sold, traded or promised one by one. Everything that does one
// of those things asks here first. No imports from the rest of the data layer: nearly every file of it calls into this one.
import { getDb, kept } from "@/lib/db";
import { ValidationError } from "./errors";

/** SQL: show card `sc` belongs to a lot that is standing. */
export const IN_LOT = `EXISTS (SELECT 1 FROM lot_cards ilc JOIN lots il ON il.id = ilc.lot_id WHERE ilc.show_card_id = sc.id AND il.status = 'standing')`;

export interface LotTag { show_card_id: number; lot_id: number; name: string; size: number; booth: string; show_slug: string }

/** Which of these cards are in a standing lot. Public. */
export function lotTags(showCardIds: readonly number[]): Map<number, LotTag> {
  if (!showCardIds.length) return new Map();
  // All of them at once: they are few, and asking card by card reads a row for each card that is in none.
  const rows = kept<LotTag>(
      `SELECT lc.show_card_id AS show_card_id, l.id AS lot_id, l.name AS name, sv.booth AS booth, s.slug AS show_slug,
              (SELECT COUNT(*) FROM lot_cards o WHERE o.lot_id = l.id) AS size
       FROM lot_cards lc JOIN lots l ON l.id = lc.lot_id JOIN show_vendors sv ON sv.id = l.show_vendor_id JOIN shows s ON s.id = sv.show_id
       WHERE l.status = 'standing'`,
    );
  const asked = new Set(showCardIds);
  return new Map(rows.filter((r) => asked.has(r.show_card_id)).map((r) => [r.show_card_id, r]));
}
export const lotTag = (showCardId: number): LotTag | null => lotTags([showCardId]).get(showCardId) ?? null;

/** What follows the card's name when it cannot be had alone. */
export const lotReason = (t: Pick<LotTag, "name" | "size">) => `goes together with ${t.size - 1} other ${t.size === 2 ? "card" : "cards"} in the lot “${t.name}”`;

// The lot's own holds and sales go through the same functions as everybody's. All of this is synchronous, so a counter is enough.
let inside = 0;
/** Work the lot does itself: the guard and the settling stand aside until it is done. Settle the cards afterwards. */
export function asLot<T>(work: () => T): T {
  inside++;
  try {
    return work();
  } finally {
    inside--;
  }
}
export const lotAtWork = () => inside > 0;

/** Throws when one of these cards goes together with others. `vendor`: the words are for the person whose lot it is. */
export function assertLoose(showCardIds: readonly number[], vendor = false): void {
  if (inside) return;
  const [t] = lotTags(showCardIds).values();
  if (!t) return;
  const { name } = getDb().prepare("SELECT c.name AS name FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ?").get(t.show_card_id) as { name: string };
  throw new ValidationError(`${name} ${lotReason(t)}. ${vendor ? "Take it out of the lot first, or break the lot up" : "It is not held or sold on its own"}`);
}
