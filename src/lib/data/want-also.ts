// "Counterspell", "Counterspell (MMQ)" and "Counterspell (MMQ) 69" stand on one list, and somebody buys two of a card that answers all three: every one of
// them goes down by two, and none below nothing. The purchase, or the sale to them, is for one of these wants (`want_id`); this is about the others.
// What was taken off each is kept with it, so that "Undo" gives back just that. Only wants for the same person: what is bought for Tom is not theirs.
import { getDb } from "@/lib/db";
import type { Want } from "@/lib/types";
import { withdrawSightingAsks } from "./sightings";
import { nowIso } from "./util";
import { caseMatcher } from "./want-match";

/** Which want, how many went off it, how it was before, how many a vendor's "Sold" had taken off already, and when it was written: its number can be given to a later one. */
export type AlsoOff = [want: number, off: number, was: "copy" | "want" | "paused" | "", sale: number, created: string];
export const readAlso = (json: string): AlsoOff[] => { try { const l: unknown = JSON.parse(json || "[]"); return Array.isArray(l) ? (l as AlsoOff[]) : []; } catch { return []; } };

/** The other wants of the same person that this card answers. */
export function alsoWanted(userId: number, main: Pick<Want, "id" | "note">, showCardId: number): Want[] {
  const db = getDb(), wants = (db.prepare("SELECT * FROM wants WHERE user_id = ? AND id <> ? AND paused < 2").all(userId, main.id) as Want[]).filter((w) => w.note.toLowerCase() === main.note.toLowerCase());
  if (!wants.length) return [];
  // A sold copy is a card of its own by then: what is printed on it stands on its line.
  const card = db.prepare(`SELECT l.id AS card_id, sv.user_id AS owner_id, l.grader, l.grade, l.year, l.category, l.card_number, sv.show_id FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN cards l ON l.id = COALESCE(NULLIF(c.copy_of, 0), c.id)
    JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ?`).get(showCardId) as { card_id: number; owner_id: number; grader: string; grade: string; show_id: number } | undefined;
  if (!card) return [];
  const find = caseMatcher([card]);
  return wants.filter((w) => (w.show_id === null || w.show_id === card.show_id) && find(w).length > 0);
}
/** `n` fewer to look for. One that needs no more is bought. Run it inside a transaction. */
export function lessOf(w: Want, n: number, sale = 0): AlsoOff | null {
  const off = Math.min(n, w.copies), was = off < 1 ? "" : off < w.copies ? "copy" : w.paused ? "paused" : "want";
  if (!was && !sale) return null;
  if (was === "copy") getDb().prepare("UPDATE wants SET copies = copies - ?, updated_at = ? WHERE id = ?").run(off, nowIso(), w.id);
  else if (was) {
    withdrawSightingAsks(w.user_id, { wantId: w.id });
    getDb().prepare("UPDATE wants SET paused = 2, updated_at = ? WHERE id = ?").run(nowIso(), w.id);
  }
  return [w.id, Math.max(0, off), was, sale, w.created_at];
}
/** `n` of them again, all of them when left out. Returns what is still off. */
export function moreOf(userId: number, all: readonly AlsoOff[], n = Infinity): AlsoOff[] {
  const db = getDb();
  return all.flatMap(([id, off, was, sale, created]): AlsoOff[] => {
    const back = Math.min(n, off), w = back > 0 ? (db.prepare("SELECT copies, paused FROM wants WHERE id = ? AND user_id = ? AND created_at = ?").get(id, userId, created) as Pick<Want, "copies" | "paused"> | undefined) : undefined;
    if (w && was) {
      // One that was done has the number it ended with. Taken up again by hand in the meantime: then it is as they left it.
      if (was !== "copy") { if (w.paused === 2) db.prepare("UPDATE wants SET copies = ?, paused = ?, updated_at = ? WHERE id = ?").run(back, was === "paused" ? 1 : 0, nowIso(), id); }
      else db.prepare("UPDATE wants SET copies = CASE paused WHEN 2 THEN ? ELSE copies + ? END, paused = CASE paused WHEN 2 THEN 0 ELSE paused END, updated_at = ? WHERE id = ?").run(back, back, nowIso(), id);
    }
    // Part of it came back: from now on there is one to look for, and the rest is added to that.
    return off - back > 0 ? [[id, off - back, "copy", sale, created]] : [];
  });
}
