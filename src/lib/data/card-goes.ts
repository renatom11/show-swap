// A card is sold off a list and its row goes (./selling.ts), and "Undo" brings it back as it was, with what hung on it. Every table that names a
// card is in one of these lists: ./selling.test.ts reads them out of the schema, so a new one cannot be forgotten.
import { getDb } from "@/lib/db";
import { cardIndexer, placeholders } from "./util";

type Row = Record<string, string | number | null>;
/** What came off with the row. */
export interface Along { row: Row; /** By table: what went with it. */ rows?: Record<string, Row[]>; /** By table: what named it and stayed. */ links?: Record<string, (string | number)[]> }

/** A record that has to stay as it is, or other people's: a case it stood in, a trade, a stamp, a passport, copies of it that were sold. Such a card is counted down to none and keeps its row. */
export const STAYS = [
  "show_cards.card_id", "trade_cards.card_id", "stamps.card_id", "loop_offers.card_id", "loop_legs.card_id", "handovers.card_id", "passport_pages.card_id", "passport_visitors.card_id", "card_stories.card_id", "missing_slabs.card_id",
  "trade_night_cards.card_id", "sales_kept.card_id", "took_in.card_id", "took_in.came_id", "sighting_asks.card_id", "loop_passes.get_card_id", "cards.copy_of",
  // The same list pasted again would bring a sold card back as a new one.
  "list_lines.card_id",
];
/** The owner's own: goes with the card, and comes back with it if what else the row names (column, table, its owner) is still there. */
export const GOES: Record<string, { by: string; needs?: [column: string, table: string, owner?: string][] }> = {
  list_cards: { by: "card_id", needs: [["list_id", "lists", "owner_id"]] }, card_prices: { by: "card_id" }, card_price_checks: { by: "card_id" }, file_notes: { by: "card_id" }, shop_marks: { by: "card_id" },
  loop_passes: { by: "give_card_id", needs: [["show_id", "shows"], ["get_card_id", "cards"]] },
};
/** Stays and names the card no longer, until it is back. `key`: the row, `who`: whose card that is. */
export const LINKS: Record<string, { by: string; key: string; who: string }> = {
  bought: { by: "card_id", key: "tap", who: "user_id" }, handovers: { by: "new_card_id", key: "id", who: "to_id" }, lent_cards: { by: "card_id", key: "id", who: "owner_id" },
};
/** Written anew with the card, or over: a list held out to one table keeps nothing of what was on it (./handshake.ts). */
export const ANEW = ["card_search.card_id", "card_slots.card_id", "handshake_cards.card_id"];

const KEEPS = `SELECT 1 FROM cards c WHERE c.id = ? AND (${STAYS.map((x) => { const [table, column] = x.split("."); return `EXISTS (SELECT 1 FROM ${table} x WHERE x.${column} = c.id)`; }).join(" OR ")})`;
export const keepsRow = (cardId: number): boolean => getDb().prepare(KEEPS).get(cardId) !== undefined;

/** Read before the row is deleted. */
export function goesAlong(card: Row & { id: number }): Along {
  const db = getDb(), out: Required<Along> = { row: { ...card }, rows: {}, links: {} };
  for (const [t, { by }] of Object.entries(GOES)) { const rows = db.prepare(`SELECT * FROM ${t} WHERE ${by} = ?`).all(card.id) as Row[]; if (rows.length) out.rows[t] = rows; }
  for (const [t, { by, key, who }] of Object.entries(LINKS)) { const keys = db.prepare(`SELECT ${key} AS k FROM ${t} WHERE ${who} = ? AND ${by} = ?`).all(card.owner_id, card.id) as { k: string | number }[]; if (keys.length) out.links[t] = keys.map((r) => r.k); }
  return out;
}

/** The card again, with `quantity` as its row says. Returns its number: another one when a card that was added since has taken the old. */
export function comesBack(userId: number, { row, rows = {}, links = {} }: Along): number {
  const db = getDb(), there = (table: string, id: unknown, owner?: string) => db.prepare(`SELECT 1 FROM ${table} WHERE id = ?${owner ? ` AND ${owner} = ?` : ""}`).get(...[id as number, ...(owner ? [userId] : [])]) !== undefined;
  const insert = (table: string, r: Row) => {
    const cols = Object.keys(r).filter((k) => /^[a-z_]+$/.test(k));
    return Number(db.prepare(`INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders(cols.length)})`).run(...cols.map((k) => r[k])).lastInsertRowid);
  };
  const { id: old, ...rest } = row;
  // One that was a copy once, and its line was deleted since: then it is a line of its own.
  if (rest.copy_of && !there("cards", rest.copy_of, "owner_id")) rest.copy_of = null;
  const id = insert("cards", { ...(there("cards", old) ? {} : { id: old }), ...rest, owner_id: userId });
  cardIndexer()(id);
  for (const [t, { by, needs = [] }] of Object.entries(GOES)) for (const r of rows[t] ?? []) if (needs.every(([column, table, owner]) => there(table, r[column], owner))) insert(t, { ...r, [by]: id });
  // Not one that names another card by now: they added the purchase again.
  for (const [t, { by, key, who }] of Object.entries(LINKS)) for (const k of links[t] ?? []) db.prepare(`UPDATE ${t} SET ${by} = ? WHERE ${key} = ? AND ${who} = ? AND ${by} IS NULL`).run(id, k, userId);
  return id;
}
