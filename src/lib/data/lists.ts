import { getDb } from "@/lib/db";
import type { Card, CardList } from "@/lib/types";
import { assertOwnsCards } from "./cards";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { HANDED } from "./handed";
import { chunks, cleanIds, placeholders, tx } from "./util";

export type ListWithCount = CardList & { card_count: number };

function cleanName(name: string): string {
  const n = (name ?? "").trim();
  if (!n) throw new ValidationError("List name is required");
  return n.slice(0, 80);
}

function ownList(userId: number, listId: number): CardList {
  const list = getDb().prepare("SELECT * FROM lists WHERE id = ?").get(listId) as CardList | undefined;
  if (!list) throw new NotFoundError("List not found");
  if (list.owner_id !== userId) throw new NotAllowedError("That list belongs to someone else");
  return list;
}

/** Optionally seed the new list with cards (which must be yours). */
export function createList(userId: number, name: string, cardIds: readonly number[] = []): CardList {
  const clean = cleanName(name);
  return tx(() => {
    const id = Number(getDb().prepare("INSERT INTO lists (owner_id, name) VALUES (?, ?)").run(userId, clean).lastInsertRowid);
    if (cardIds.length) addCardsToList(userId, id, cardIds);
    return getDb().prepare("SELECT * FROM lists WHERE id = ?").get(id) as CardList;
  });
}

export function renameList(userId: number, listId: number, name: string): CardList {
  ownList(userId, listId);
  getDb().prepare("UPDATE lists SET name = ? WHERE id = ?").run(cleanName(name), listId);
  return ownList(userId, listId);
}

/** Deletes the list only; the cards stay in the inventory and in any show case. */
export function deleteList(userId: number, listId: number): void {
  ownList(userId, listId);
  getDb().prepare("DELETE FROM lists WHERE id = ?").run(listId);
}

/** Returns how many cards were newly added (cards already in the list are skipped). */
export function addCardsToList(userId: number, listId: number, cardIds: readonly number[]): number {
  ownList(userId, listId);
  const ids = assertOwnsCards(userId, cardIds);
  const stmt = getDb().prepare("INSERT OR IGNORE INTO list_cards (list_id, card_id) VALUES (?, ?)");
  return tx(() => ids.reduce((n, id) => n + stmt.run(listId, id).changes, 0));
}

/** Returns how many cards were removed. */
export function removeCardsFromList(userId: number, listId: number, cardIds: readonly number[]): number {
  ownList(userId, listId);
  const ids = cleanIds(cardIds);
  if (!ids.length) return 0;
  const db = getDb();
  return tx(() =>
    chunks(ids).reduce(
      (n, part) =>
        n + db.prepare(`DELETE FROM list_cards WHERE list_id = ? AND card_id IN (${placeholders(part.length)})`).run(listId, ...part).changes,
      0,
    ),
  );
}

/** The user's lists with card counts, name order. */
export function listLists(userId: number): ListWithCount[] {
  return getDb()
    .prepare(
      `SELECT l.*, (SELECT COUNT(*) FROM list_cards lc WHERE lc.list_id = l.id AND NOT EXISTS (SELECT 1 FROM handovers ho WHERE ho.card_id = lc.card_id AND ho.status = 'done' AND ho.whole = 1)) AS card_count
       FROM lists l WHERE l.owner_id = ? ORDER BY l.name COLLATE NOCASE, l.id`,
    )
    .all(userId) as ListWithCount[];
}

/** Owner only. */
export function getList(userId: number, listId: number): { list: ListWithCount; cards: Card[] } {
  const list = ownList(userId, listId);
  const cards = getDb()
    .prepare(
      `SELECT c.* FROM list_cards lc JOIN cards c ON c.id = lc.card_id
       WHERE lc.list_id = ? AND NOT ${HANDED("c")} ORDER BY c.name COLLATE NOCASE, c.set_name COLLATE NOCASE, c.id`,
    )
    .all(listId) as Card[];
  return { list: { ...list, card_count: cards.length }, cards };
}
