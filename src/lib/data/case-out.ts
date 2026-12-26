// When the cards that a vendor took out of a case had been put in, so that one that comes back is not new again (src/lib/fresh/rule.ts). One row
// per case. A card is known by its number while it is in My cards. One that was deleted is known by what was written on it: whoever deletes a
// card and types it again would otherwise be first on the big board as often as they like.
// To visitors it is the same card as well: put back, it has the number again that is in its address, on people's walks and in links they posted.
// What was about that number in other tables goes with the entry, so it waits in out_links. Holds wait there too, for "Undo" alone (./hold-back.ts).
// Questions to bring it do not: they ended, and whoever asked was told so.
import { getDb } from "@/lib/db";
import { highestGone } from "@/lib/db/numbers";
import { normalizeText } from "@/lib/db/text";
import type { Card, CardLocation } from "@/lib/types";
import { MARKED_GONE } from "./handed";
import { holdsOver, takeHolds } from "./hold-back";

/** When it had been put in, where it was, on which of the vendor's tables, its number in the case, and when the card was written down: another card can get the number of one that was deleted. */
type Was = [at: string, location?: CardLocation, table?: string, entry?: number, born?: string];
type Out = Map<number | string, Was>;
type Written = Pick<Card, "name" | "set_name" | "card_number" | "variant" | "grader" | "grade" | "condition">;
const WRITTEN = "c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade, c.condition";
const MOST_OUT = 2000;
const keyOf = (c: Written) => [c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade, c.condition].map(normalizeText).join("|");

function outOf(showVendorId: number): Out {
  const row = getDb().prepare("SELECT cards FROM case_out WHERE show_vendor_id = ?").get(showVendorId) as { cards: string } | undefined;
  return new Map(row ? (JSON.parse(row.cards) as [number | string, ...Was][]).map(([key, ...was]) => [key, was]) : []);
}
function note(rows: readonly { reg: number; key: number | string; added_at: string; location?: CardLocation; at_table?: string; id?: number; born?: string }[]): void {
  const by = new Map<number, Out>();
  for (const r of rows) {
    let out = by.get(r.reg);
    if (!out) by.set(r.reg, (out = outOf(r.reg)));
    const [had] = out.get(r.key) ?? [], at = had && had < r.added_at ? had : r.added_at;
    out.delete(r.key); // to the end: the longest gone make room
    out.set(r.key, r.id ? [at, r.location, r.at_table, r.id, r.born] : [at]);
  }
  const put = getDb().prepare("INSERT INTO case_out (show_vendor_id, cards, top) VALUES (?, ?, ?) ON CONFLICT (show_vendor_id) DO UPDATE SET cards = excluded.cards, top = MAX(top, excluded.top)");
  for (const [reg, out] of by) put.run(reg, JSON.stringify([...out].slice(-MOST_OUT).map(([key, was]) => [key, ...was])), rows.reduce((n, r) => Math.max(n, r.reg === reg ? r.id ?? 0 : 0), 0));
}

/** What is about an entry and goes with it: whose it is, which row, and what was in it. Then how it comes back. */
const LINKS: Record<string, [keep: string, back: string]> = {
  walk: ["SELECT x.show_card_id, x.user_id, 0, json_array(x.saved_at, x.done_at, x.for_show, x.hole) FROM walk_cards x",
    "INSERT OR IGNORE INTO walk_cards (user_id, show_card_id, saved_at, done_at, for_show, hole) SELECT o.user_id, o.show_card_id, json_extract(o.had, '$[0]'), json_extract(o.had, '$[1]'), json_extract(o.had, '$[2]'), json_extract(o.had, '$[3]') FROM out_links o"],
  thread: ["SELECT x.show_card_id, x.starter_id, x.id, '' FROM threads x", "UPDATE threads SET show_card_id = o.show_card_id FROM out_links o"],
  along: ["SELECT x.show_card_id, l.from_id, x.id, '' FROM along_cards x JOIN along_lists l ON l.id = x.list_id", "UPDATE along_cards SET show_card_id = o.show_card_id FROM out_links o"],
  // Only one that nobody has answered. An agreed one had a hold, and that has ended.
  trade: ["SELECT x.show_card_id, t.attendee_id, x.id, '' FROM trade_cards x JOIN trades t ON t.id = x.trade_id AND t.status = 'pending'", "UPDATE trade_cards SET show_card_id = o.show_card_id FROM out_links o"],
  hunt: ["SELECT x.show_card_id, x.by_id, x.group_id, json_array(x.says, x.at) FROM hunt_looks x",
    "INSERT OR IGNORE INTO hunt_looks (group_id, show_card_id, by_id, says, at) SELECT o.ref, o.show_card_id, o.user_id, json_extract(o.had, '$[0]'), json_extract(o.had, '$[1]') FROM out_links o"],
  call: ["SELECT x.show_card_id, v.user_id, 0, json_array(x.day, x.called_at) FROM last_calls x JOIN show_cards e ON e.id = x.show_card_id JOIN show_vendors v ON v.id = e.show_vendor_id",
    "INSERT OR IGNORE INTO last_calls (show_card_id, day, called_at) SELECT o.show_card_id, json_extract(o.had, '$[0]'), json_extract(o.had, '$[1]') FROM out_links o"],
  "no eyes": ["SELECT x.show_card_id, v.user_id, 0, '' FROM eyes_off_cards x JOIN show_cards e ON e.id = x.show_card_id JOIN show_vendors v ON v.id = e.show_vendor_id",
    "INSERT OR IGNORE INTO eyes_off_cards (show_card_id) SELECT o.show_card_id FROM out_links o"],
};
/** Which row it is, for those that stay and only forgot the entry. A number can belong to another conversation by now. */
const STAYED: Record<string, string> = {
  thread: " AND threads.id = o.ref AND threads.starter_id = o.user_id AND threads.show_card_id IS NULL", along: " AND along_cards.id = o.ref AND along_cards.show_card_id IS NULL",
  trade: " AND trade_cards.id = o.ref AND trade_cards.show_card_id IS NULL AND EXISTS (SELECT 1 FROM trades t WHERE t.id = trade_cards.trade_id AND t.status = 'pending' AND t.attendee_id = o.user_id)",
  hunt: " AND EXISTS (SELECT 1 FROM hunt_groups g WHERE g.id = o.ref)",
};
/** A number for a new entry. Never one that another card had, here or gone: it would open under the other one's address, and "sold" would be said of the wrong card on a walk. */
export const nextEntry = (): number =>
  (getDb().prepare(`SELECT MAX(COALESCE((SELECT MAX(id) FROM show_cards), 0), COALESCE((SELECT MAX(top) FROM case_out), 0), ${highestGone("show_cards")}) + 1 AS id`).get() as { id: number }).id;
/** These are about to go from their case, and may be back in a minute. */
export function noteTakenOut(showCardIds: readonly number[]): void {
  const db = getDb(), ids = JSON.stringify(showCardIds);
  note(db.prepare("SELECT sc.id, sc.show_vendor_id AS reg, sc.card_id AS key, sc.added_at, sc.location, sc.at_table, c.created_at AS born FROM json_each(?) j CROSS JOIN show_cards sc ON sc.id = j.value JOIN cards c ON c.id = sc.card_id").all(ids) as { id: number; reg: number; key: number; added_at: string; location: CardLocation; at_table: string; born: string }[]);
  for (const [what, [keep]] of Object.entries(LINKS)) db.prepare(`INSERT OR REPLACE INTO out_links (what, show_card_id, user_id, ref, had) SELECT '${what}', k.* FROM (${keep} WHERE x.show_card_id IN (SELECT value FROM json_each(?))) k`).run(ids);
}
/** They are in their case again under the number they had: what was about them is again, too. */
export function linksBack(showCardIds: readonly number[]): void {
  const db = getDb(), ids = JSON.stringify(showCardIds);
  if (!showCardIds.length || !db.prepare("SELECT 1 FROM out_links WHERE show_card_id IN (SELECT value FROM json_each(?)) LIMIT 1").get(ids)) return;
  holdsOver(takeHolds(showCardIds));
  for (const [what, [, back]] of Object.entries(LINKS)) db.prepare(`${back} WHERE o.what = '${what}' AND o.show_card_id IN (SELECT value FROM json_each(?))${STAYED[what] ?? ""}`).run(ids);
  db.prepare("DELETE FROM out_links WHERE show_card_id IN (SELECT value FROM json_each(?))").run(ids);
}
/** Whose case the card with this number is out of at the moment, at this show. Null: there never was one, it is gone for good, or it is somebody else's now. */
export function outOfCaseNow(showId: number, showCardId: number): { show_vendor_id: number } | null {
  return (getDb().prepare(
    `SELECT v.id AS show_vendor_id FROM show_vendors v CROSS JOIN case_out o ON o.show_vendor_id = v.id CROSS JOIN json_each(o.cards) j
       JOIN cards c ON c.id = json_extract(j.value, '$[0]') AND c.created_at = json_extract(j.value, '$[5]') AND c.owner_id = v.user_id
     WHERE v.show_id = ? AND v.removed_at = '' AND o.top >= ? AND json_extract(j.value, '$[4]') = ? AND NOT ${MARKED_GONE("c")}
       AND NOT EXISTS (SELECT 1 FROM show_cards sc WHERE sc.show_vendor_id = v.id AND sc.card_id = c.id)`,
  ).get(showId, showCardId, showCardId) as { show_vendor_id: number } | undefined) ?? null;
}
/** Where this card was in this case when it was taken out. */
export function whereWas(showVendorId: number, cardId: number): { location: CardLocation; table: string } {
  const [, location = "on_floor", table = ""] = outOf(showVendorId).get(cardId) ?? [""];
  return { location, table };
}
/** These cards are about to be deleted, with their places in cases. */
export function noteDeleted(cardIds: readonly number[]): void {
  const rows = getDb().prepare(`SELECT sc.show_vendor_id AS reg, sc.added_at AS added_at, ${WRITTEN} FROM json_each(?) j CROSS JOIN show_cards sc ON sc.card_id = j.value CROSS JOIN cards c ON c.id = sc.card_id`).all(JSON.stringify(cardIds)) as (Written & { reg: number; added_at: string })[];
  note(rows.map((r) => ({ reg: r.reg, added_at: r.added_at, key: keyOf(r) })));
}
/** When each of these cards had been put in this case before, for those that had, and the number it had there if that is still its own. */
export function wasIn(showVendorId: number, cardIds: readonly number[]): Map<number, { at: string; entry?: number }> {
  const db = getDb(), out = outOf(showVendorId), had = new Map<number, { at: string; entry?: number }>();
  const same = db.prepare("SELECT 1 FROM cards c WHERE c.id = ? AND c.created_at = ? AND NOT EXISTS (SELECT 1 FROM show_cards sc WHERE sc.id = ?)");
  for (const id of cardIds) { const [at, , , entry, born] = out.get(id) ?? []; if (at) had.set(id, entry && same.get(id, born, entry) ? { at, entry } : { at }); }
  if (had.size === cardIds.length || ![...out.keys()].some((k) => typeof k === "string")) return had;
  const cards = getDb().prepare(`SELECT c.id AS id, ${WRITTEN} FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value`).all(JSON.stringify(cardIds.filter((id) => !had.has(id)))) as (Written & { id: number })[];
  for (const c of cards) { const [at] = out.get(keyOf(c)) ?? []; if (at) had.set(c.id, { at }); }
  return had;
}
