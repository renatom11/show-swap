// "Bring over my last case": the same table at the next show. The cards of the vendor's latest earlier case that are still theirs, each where
// it was. It only reads the old case, and putting them in goes the way every card goes into a case. Pure offer: nothing is remembered.
// A case at a show that shares a date with this one is not over yet: its cards are there. Only when there is no other, cards can be picked from it.
import { getDb } from "@/lib/db";
import type { CardLocation } from "@/lib/types";
import { HANDED, MARKED_GONE } from "./handed";

export interface LastCase { name: string; cards: { card_id: number; location: CardLocation }[]; /** Not to be brought over: they are at this show on the same day. */ pick?: number }

/** The last case before this show with something in it that is not sold or traded. Null: there is none, or this case has all of it. */
export function lastCase(userId: number, showId: number): LastCase | null {
  const db = getDb();
  const OPEN = "EXISTS (SELECT 1 FROM show_cards sc WHERE sc.show_vendor_id = sv.id AND sc.lent = 0 AND sc.status IN ('available','reserved'))";
  let before = db.prepare(
    `SELECT sv.id AS id, s.name AS name FROM show_vendors sv JOIN shows s ON s.id = sv.show_id JOIN shows here ON here.id = ?
     WHERE sv.user_id = ? AND s.id <> here.id AND s.starts_on < here.starts_on AND (s.ends_on < here.starts_on OR s.called_off <> '') AND ${OPEN}
     ORDER BY s.starts_on DESC, s.id DESC LIMIT 1`,
  ).get(showId, userId) as { id: number; name: string } | undefined, pick: number | undefined;
  if (!before) {
    const near = db.prepare(
      `SELECT sv.id AS id, s.name AS name, s.id AS show FROM show_vendors sv JOIN shows s ON s.id = sv.show_id JOIN shows here ON here.id = ?
       WHERE sv.user_id = ? AND s.id <> here.id AND s.starts_on <= here.ends_on AND s.ends_on >= here.starts_on AND s.called_off = '' AND s.removed_at = '' AND ${OPEN} ORDER BY s.starts_on DESC, s.id DESC LIMIT 1`,
    ).get(showId, userId) as { id: number; name: string; show: number } | undefined;
    if (!near) return null;
    before = near; pick = near.show;
  }
  // Packed up on the last day it says "home", and where it lay in the case is in the tick. A card that stayed home then is one for home.
  // Not a card that was sold or traded anywhere since, that somebody else has, or that is missing.
  const cards = db.prepare(
    `SELECT sc.card_id AS card_id, CASE WHEN sc.location = 'off_site' AND m.back_day <> '' AND m.prev_location <> '' THEN m.prev_location ELSE sc.location END AS location
     FROM show_cards sc JOIN cards c ON c.id = sc.card_id LEFT JOIN pack_marks m ON m.show_card_id = sc.id
     WHERE sc.show_vendor_id = ? AND sc.lent = 0 AND sc.status IN ('available','reserved') AND c.owner_id = ? AND c.quantity > 0 AND NOT ${HANDED("c")}
       AND NOT (c.quantity = 1 AND ${MARKED_GONE("c")})
       AND NOT EXISTS (SELECT 1 FROM show_cards x JOIN show_vendors v ON v.id = x.show_vendor_id WHERE x.card_id = c.id AND v.show_id = ?)
       AND NOT EXISTS (SELECT 1 FROM missing_slabs ms WHERE ms.card_id = c.id AND ms.owner_id = c.owner_id AND ms.status IN ('open','paused','expired'))
     ORDER BY sc.id`,
  ).all(before.id, userId, showId) as LastCase["cards"];
  return cards.length ? { name: before.name, cards, ...(pick !== undefined && { pick }) } : null;
}
