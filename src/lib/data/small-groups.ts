// How many people it takes before anybody is told that people want something, and whose wish counts. Everything a vendor or an organizer
// reads about what a crowd is after goes through here: want lists, sets, "bring it", saved cards and searches.
//
// With a minimum alone, a vendor who suspects that one regular wants a card could make two accounts that want it too and see the number
// appear. So an account counts for other people's figures only once it has some history: it is a few days old, or a different vendor has
// dealt with it. Accounts made at the table, on seeing something, are worth nothing for as long as the show lasts. Somebody on their
// first day loses nothing: their walk, their matches and their alerts never ask this, and they count as soon as any other vendor has held
// a card for them or stamped their passport. Searches carry no account (./asks), so for those only the minimum holds.
import { getDb, keptWork } from "@/lib/db";

/** Fewer different people than this are never mentioned, not even as "somebody". */
export const FEWEST_PEOPLE = 3;
/** Longer than a show, so that accounts made after the doors opened do not add up to anybody while it is on. */
export const SETTLED_DAYS = 3;

/** Those of these people whose wishes may be counted in something `readerId` reads. */
export function counted(readerId: number, people: Iterable<number>): Set<number> {
  const ids = [...new Set(people)];
  if (ids.length < FEWEST_PEOPLE) return new Set();
  // By the full hour, so that the same question a moment later has the same answer.
  const settled = Math.ceil(Date.now() / 3600_000) * 3600_000 - SETTLED_DAYS * 24 * 3600_000;
  const known = JSON.stringify(ids), since = new Date(settled).toISOString();
  const rows = keptWork(`counted ${readerId} ${since} ${known}`, ["users", "stamps", "reservations", "show_cards", "show_vendors"], () => getDb().prepare(
      `SELECT u.id AS id FROM json_each(?) j JOIN users u ON u.id = j.value
       WHERE u.id <> ? AND (u.created_at <= ?
         OR EXISTS (SELECT 1 FROM stamps s WHERE s.user_id = u.id AND s.vendor_id <> ?)
         OR EXISTS (SELECT 1 FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
                    WHERE r.requester_id = u.id AND r.status IN ('confirmed','completed') AND sv.user_id <> ?))`,
    // A card that is put in, held or sold does not say who has dealt with whom: the hold does.
    ).all(known, readerId, since, readerId, readerId) as { id: number }[], { patch: (had) => had });
  return new Set(rows.map((r) => r.id));
}
/** Is this enough people to say something about? */
export const enough = (people: number) => people >= FEWEST_PEOPLE;
