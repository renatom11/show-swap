// Where a card in My cards came from at this show. Whoever bought a card at a table an hour ago is not sent back there to sell or trade it, by
// none of the pages that name a table or a person for somebody's own cards: Sell my cards, Trade up, trades of three, the list at the table, two
// binders, trade night. Only for this show: at a later one that table may well be the right one.
// Private like the purchase itself (./bought): it only ever takes a table out of a list, and a page may tell the buyer why. Nobody else hears of it.
import { getDb } from "@/lib/db";

export interface CameFrom {
  /** Accounts it came from: whose table it was at and, for a card lent to that table, whose it was. */
  users: Set<number>;
  /** "booth D21", or the vendor's name without a booth. "" when nobody wrote it down. */
  at: string;
  /** "Bought" was tapped, or it came with a handover, a trade among them. */
  how: "bought" | "got";
}
const NONE: ReadonlyMap<number, CameFrom> = new Map();

/** Of the cards of these people: card id -> where it came from at this show. A card that came from nowhere here is not in it. */
export function cameFrom(owners: readonly number[], showId: number): ReadonlyMap<number, CameFrom> {
  if (!owners.length) return NONE;
  const who = JSON.stringify([...new Set(owners)]), db = getDb();
  const rows = db.prepare(
    `SELECT b.card_id AS card, sv.user_id AS u, NULL AS v, b.booth AS booth, b.vendor AS name, 'bought' AS how FROM json_each(?) j CROSS JOIN bought b ON b.user_id = j.value AND b.show_id = ? LEFT JOIN show_vendors sv ON sv.id = b.show_vendor_id
     WHERE b.card_id IS NOT NULL
     UNION ALL SELECT h.new_card_id, h.from_id, h.desk_id, h.booth, h.from_name, 'got' FROM json_each(?) j CROSS JOIN handovers h ON h.to_id = j.value AND h.show_id = ? WHERE h.status = 'done' AND h.new_card_id IS NOT NULL`,
  ).all(who, showId, who, showId) as { card: number; u: number | null; v: number | null; booth: string; name: string; how: CameFrom["how"] }[];
  const out = new Map<number, CameFrom>();
  for (const r of rows) {
    const had = out.get(r.card) ?? { users: new Set<number>(), at: r.booth ? `booth ${r.booth}` : r.name, how: r.how };
    for (const id of [r.u, r.v]) if (id !== null) had.users.add(id);
    out.set(r.card, had);
  }
  return out;
}
/** "You bought it at booth D21". */
export const cameWords = (c: CameFrom): string => `You ${c.how} it${c.at ? ` at ${c.at}` : " here"}`;
