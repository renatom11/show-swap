// The notes in an imported file. Some are for buyers ("clean corners") and some are not ("at PSA, back jan"), and only the vendor knows
// which. So they are kept here, for the owner, until the vendor says that buyers can read them (then they are in cards.notes).
//
// Before this, a note from a file was public at once. Those stay as they are; their owner is told once, under My cards (notesFromFiles),
// and says whether they stay public.
import { getDb } from "@/lib/db";
import { noteText } from "@/lib/db/text";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";
import { HANDED } from "./handed";
import { assertActive } from "./standing";
import { nowIso, tx } from "./util";

/** The private notes of these cards of the person's own. */
export function fileNotesOf(userId: number, cardIds: readonly number[]): Map<number, string> {
  const rows = getDb()
    .prepare("SELECT n.card_id AS id, n.note FROM file_notes n JOIN cards c ON c.id = n.card_id WHERE n.card_id IN (SELECT value FROM json_each(?)) AND c.owner_id = ? AND n.note <> c.notes")
    .all(JSON.stringify(cardIds), userId) as { id: number; note: string }[];
  return new Map(rows.map((r) => [r.id, r.note]));
}

/**
 * Their own cards that this search finds only with what they wrote about them: "griffey rookies" is one that says "RC!!" in the note.
 * For the owner's own searches. Nothing that a visitor or a helper searches with may ask here: that a card is found would tell what the note says.
 */
export function cardsByNote(ownerId: number, q: string | undefined): number[] {
  const needles = searchNeedles(q);
  if (!needles?.length) return [];
  return (getDb().prepare("SELECT c.id, t.text, c.notes, n.note FROM cards c JOIN card_search t ON t.card_id = c.id LEFT JOIN file_notes n ON n.card_id = c.id WHERE c.owner_id = ? AND (c.notes <> '' OR n.note IS NOT NULL)")
    .all(ownerId) as { id: number; text: string; notes: string; note: string | null }[])
    .filter((c) => matchesNeedles(c.text + noteText(c.notes, c.note), needles) && !matchesNeedles(c.text, needles)).map((c) => c.id);
}

/** What they wrote about these cards of theirs, as text to search in (lookIn in src/lib/search/look.ts). */
export function ownNotes(ownerId: number, cardIds: readonly number[]): Map<number, string> {
  const rows = getDb().prepare("SELECT c.id, c.notes, n.note FROM json_each(?) j CROSS JOIN cards c ON c.id = j.value LEFT JOIN file_notes n ON n.card_id = c.id WHERE c.owner_id = ? AND (c.notes <> '' OR n.note IS NOT NULL)").all(JSON.stringify(cardIds), ownerId) as { id: number; notes: string; note: string | null }[];
  return new Map(rows.map((r) => [r.id, noteText(r.notes, r.note)]));
}

const PUBLIC = `c.owner_id = ? AND c.source <> 'manual' AND c.notes <> ''`;

/** Cards with a note from a file that buyers can read, for somebody who was not told yet. */
export function notesFromFiles(userId: number): { name: string; note: string }[] {
  if ((getDb().prepare("SELECT notes_seen AS n FROM users WHERE id = ?").get(userId) as { n: number } | undefined)?.n !== 0) return [];
  return getDb().prepare(`SELECT c.name, c.notes AS note FROM cards c WHERE ${PUBLIC} AND NOT ${HANDED("c")} ORDER BY c.name COLLATE NOCASE, c.id`).all(userId) as { name: string; note: string }[];
}

/** Their answer: the notes stay public, or only they see them from now on. Nobody is asked twice. */
export function settleNotes(userId: number, stay: boolean): void {
  assertActive(userId);
  if (!notesFromFiles(userId).length) return;
  const db = getDb();
  tx(() => {
    if (!stay) {
      db.prepare(`INSERT OR REPLACE INTO file_notes (card_id, note) SELECT c.id, c.notes FROM cards c WHERE ${PUBLIC}`).run(userId);
      db.prepare(`UPDATE cards AS c SET notes = '', updated_at = ? WHERE ${PUBLIC}`).run(nowIso(), userId);
    }
    db.prepare("UPDATE users SET notes_seen = 1 WHERE id = ?").run(userId);
  });
}

/** For an import, before it saves anything. Whoever has no such note by now decides on every one from here on, so there is nothing to tell. */
export function noteSeen(userId: number): void {
  assertActive(userId);
  getDb().prepare(`UPDATE users SET notes_seen = 1 WHERE id = ? AND notes_seen = 0 AND NOT EXISTS (SELECT 1 FROM cards c WHERE ${PUBLIC})`).run(userId, userId);
}

/** For an import: one statement for all of its cards. */
export function noteKeeper(userId: number): (cardId: number, note: string) => void {
  assertActive(userId);
  const put = getDb().prepare("INSERT INTO file_notes (card_id, note) VALUES (?, ?) ON CONFLICT (card_id) DO UPDATE SET note = excluded.note WHERE note <> excluded.note");
  return (cardId, note) => void put.run(cardId, note);
}
