// Who has been told that a card is gone from a show: by the end of their hold, by "now 2 cards for you there, it was 6", or on their want list.
// When it is there again and they want it, they hear of it again (alertWants), and then this is forgotten. Private, and nobody's page reads it.
import { getDb } from "@/lib/db";
import { nowIso, sameCardKey } from "./util";

export function toldGone(userId: number, showId: number, cards: Iterable<string>): void {
  const put = getDb().prepare("INSERT OR IGNORE INTO told_gone (user_id, show_id, card, at) VALUES (?, ?, ?, ?)");
  for (const card of cards) put.run(userId, showId, card, nowIso());
}
/** They know that it is there. */
export function knowsItIsThere(userId: number, showId: number, card: string): void {
  getDb().prepare("DELETE FROM told_gone WHERE user_id = ? AND show_id = ? AND card = ?").run(userId, showId, card);
}
/** "user:card" of everybody who believes that something is gone from this show. */
export const goneFor = (showId: number): Set<string> =>
  new Set((getDb().prepare("SELECT user_id, card FROM told_gone WHERE show_id = ?").all(showId) as { user_id: number; card: string }[]).map((r) => `${r.user_id}:${r.card}`));
/** The card of an entry in a case, and its show. */
export function cardOfEntry(entry: number): { show_id: number; card: string } | null {
  const c = getDb().prepare("SELECT sv.show_id, c.name, c.set_name, c.card_number, c.variant FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id WHERE sc.id = ?")
    .get(entry) as { show_id: number; name: string; set_name: string; card_number: string; variant: string } | undefined;
  return c ? { show_id: c.show_id, card: sameCardKey(c) } : null;
}
