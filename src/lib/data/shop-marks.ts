// What a shop's own file says about a card and no visitor may read: its SKU, and the place it is kept in ("Case A", "Binder 2"). For the owner,
// and for whoever helps at the owner's table. The place also tells which of several tables a card is on (./which-table).
import { getDb } from "@/lib/db";
import { cardSearchText } from "@/lib/db/text";
import { lookIn } from "@/lib/search/look";
import { askedPlace, askedSku, isSku, placeIn, placeWays } from "@/lib/search/sku";
import { askedFor } from "@/lib/search/spoken";
import type { Card } from "@/lib/types";
import { ownNotes } from "./file-notes";
import { assertActive } from "./standing";

export interface ShopMark { sku: string; place: string }
export const MAX_MARK = 60;

/** Of these cards of the person's own, the ones whose file said something. Who helps at a table asks as its vendor (./helping). */
export function shopMarksOf(ownerId: number, cardIds: readonly number[]): Map<number, ShopMark> {
  // Most people's files have no such column: they pay for one look into an index.
  if (!cardIds.length || !hasShopMarks(ownerId)) return new Map();
  // One of several copies that was sold is known by the line it came from.
  const rows = getDb().prepare(
    "SELECT c.id, m.sku, m.place FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value CROSS JOIN shop_marks m ON m.card_id = COALESCE(c.copy_of, c.id) WHERE c.owner_id = ?",
  ).all(JSON.stringify(cardIds), ownerId) as (ShopMark & { id: number })[];
  return new Map(rows.map(({ id, sku, place }) => [id, { sku, place }]));
}
export const hasShopMarks = (ownerId: number): boolean => getDb().prepare("SELECT 1 FROM shop_marks WHERE owner_id = ? LIMIT 1").get(ownerId) !== undefined;
/** Their own cards with this SKU. [] for a search that is none. */
export function cardsBySku(ownerId: number, q: string | undefined): number[] {
  const asked = askedSku(q ?? "");
  if (!asked) return [];
  return (getDb().prepare("SELECT card_id AS id, sku FROM shop_marks WHERE owner_id = ? AND sku <> ''").all(ownerId) as { id: number; sku: string }[]).filter((r) => isSku(r.sku, asked)).map((r) => r.id);
}

/** Their own cards that lie there, for "bin 12" and "bins 10 to 13", and for "griffey bin 12" those of that name. [] for any other search. */
export function cardsByPlace(ownerId: number, q: string | undefined): number[] {
  const there = askedPlace(q ?? "");
  if (there) return lyingAt(ownerId, there);
  const named = placeIn(q ?? ""), here = named ? lyingAt(ownerId, named.there) : [];
  if (!here.length) return [];
  const notes = ownNotes(ownerId, here);
  return lookIn(getDb().prepare("SELECT * FROM cards WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(here)) as Card[], cardSearchText, askedFor(named!.rest), false, (c) => notes.get(c.id)).found.map((c) => c.id);
}
const lyingAt = (ownerId: number, there: (place: string) => boolean): number[] =>
  (getDb().prepare("SELECT card_id AS id, place FROM shop_marks WHERE owner_id = ? AND place <> ''").all(ownerId) as { id: number; place: string }[]).filter((r) => there(r.place)).map((r) => r.id);
/** The search names a bin or a box of theirs: nobody else is told what they looked for there. */
export function asksPlace(ownerId: number, q: string): boolean {
  const there = askedPlace(q) ?? placeIn(q)?.there;
  return Boolean(there && lyingAt(ownerId, there).length);
}
/** What this person can type to see what lies in one place, in the words of their file. [] when no file gave a place. */
export const waysToPlaces = (ownerId: number): string[] =>
  placeWays((getDb().prepare("SELECT place FROM shop_marks WHERE owner_id = ? AND place <> '' LIMIT 20").all(ownerId) as { place: string }[]).map((r) => r.place));

/** For an import: one statement for all of its cards. Says whether the card is kept in another place now. What a file leaves out stays as it was. */
export function markKeeper(userId: number): (cardId: number, mark: ShopMark) => boolean {
  assertActive(userId);
  const db = getDb();
  const had = db.prepare("SELECT sku, place FROM shop_marks WHERE card_id = ?");
  const put = db.prepare("INSERT INTO shop_marks (card_id, owner_id, sku, place) VALUES (?, ?, ?, ?) ON CONFLICT (card_id) DO UPDATE SET sku = excluded.sku, place = excluded.place");
  return (cardId, mark) => {
    const was = had.get(cardId) as ShopMark | undefined, sku = mark.sku || (was?.sku ?? ""), place = mark.place || (was?.place ?? "");
    if ((!sku && !place) || (was?.sku === sku && was.place === place)) return false;
    put.run(cardId, userId, sku, place);
    return was?.place !== place;
  };
}
