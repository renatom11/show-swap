// When the cards that a vendor took out of a case had been put in, so that one that comes back is not new again (src/lib/fresh/rule.ts). One row
// per case. A card is known by its number while it is in My cards. One that was deleted is known by what was written on it: whoever deletes a
// card and types it again would otherwise be first on the big board as often as they like.
import { getDb } from "@/lib/db";
import { normalizeText } from "@/lib/db/text";
import type { Card, CardLocation } from "@/lib/types";

/** When it had been put in and, for a card that is put back where it was, where that was: [location, one of the vendor's tables]. */
type Was = [at: string, location?: CardLocation, table?: string];
type Out = Map<number | string, Was>;
type Written = Pick<Card, "name" | "set_name" | "card_number" | "variant" | "grader" | "grade" | "condition">;
const WRITTEN = "c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade, c.condition";
const MOST_OUT = 2000;
const keyOf = (c: Written) => [c.name, c.set_name, c.card_number, c.variant, c.grader, c.grade, c.condition].map(normalizeText).join("|");

function outOf(showVendorId: number): Out {
  const row = getDb().prepare("SELECT cards FROM case_out WHERE show_vendor_id = ?").get(showVendorId) as { cards: string } | undefined;
  return new Map(row ? (JSON.parse(row.cards) as [number | string, ...Was][]).map(([key, ...was]) => [key, was]) : []);
}
function note(rows: readonly { reg: number; key: number | string; added_at: string; location?: CardLocation; at_table?: string }[]): void {
  const by = new Map<number, Out>();
  for (const r of rows) {
    let out = by.get(r.reg);
    if (!out) by.set(r.reg, (out = outOf(r.reg)));
    const [had] = out.get(r.key) ?? [], at = had && had < r.added_at ? had : r.added_at;
    out.delete(r.key); // to the end: the longest gone make room
    out.set(r.key, r.at_table ? [at, r.location, r.at_table] : r.location && r.location !== "on_floor" ? [at, r.location] : [at]);
  }
  const put = getDb().prepare("INSERT INTO case_out (show_vendor_id, cards) VALUES (?, ?) ON CONFLICT (show_vendor_id) DO UPDATE SET cards = excluded.cards");
  for (const [reg, out] of by) put.run(reg, JSON.stringify([...out].slice(-MOST_OUT).map(([key, was]) => [key, ...was])));
}
/** These are about to go from their case, and may be back in a minute. */
export function noteTakenOut(showCardIds: readonly number[]): void {
  note(getDb().prepare("SELECT show_vendor_id AS reg, card_id AS key, added_at, location, at_table FROM show_cards WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(showCardIds)) as { reg: number; key: number; added_at: string; location: CardLocation; at_table: string }[]);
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
/** When each of these cards had been put in this case before, for those that had. */
export function wasIn(showVendorId: number, cardIds: readonly number[]): Map<number, string> {
  const out = outOf(showVendorId), had = new Map<number, string>();
  for (const id of cardIds) { const [at] = out.get(id) ?? []; if (at) had.set(id, at); }
  if (had.size === cardIds.length || ![...out.keys()].some((k) => typeof k === "string")) return had;
  const cards = getDb().prepare(`SELECT c.id AS id, ${WRITTEN} FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value`).all(JSON.stringify(cardIds.filter((id) => !had.has(id)))) as (Written & { id: number })[];
  for (const c of cards) { const [at] = out.get(keyOf(c)) ?? []; if (at) had.set(c.id, at); }
  return had;
}
