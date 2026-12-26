// The organizer's word to everybody (./word), for whoever asked their phone to ring for it: off for everybody until they tick it on that phone, in Alerts or on
// the help page. It is not an alarm. A new word rings once, a corrected one does not, and the locked screen has none of the organizer's words.
// And the word as a line in Alerts, for all whom it follows: made when Alerts is read, so it always says what became of the word and is gone the next day.
import { getDb } from "@/lib/db";
import { offlineEnabled } from "@/lib/pocket/worker";
import type { Clock } from "@/lib/format";
import { ValidationError } from "./errors";
import { stir } from "./news";
import { isRinger, ring } from "./ring";
import { heardToday, peopleAt, type Heard } from "./word";

const keyOf = (id: number) => `word:${id}`;
/** This phone, and no other of theirs. What was written before does not ring any more, and is not new in Alerts. */
export function ringWords(userId: number, session: string, on: boolean): void {
  if (!getDb().prepare("UPDATE push_devices SET words = ?, word_seen = MAX(word_seen, (SELECT COALESCE(MAX(id), 0) FROM organizer_notes)) WHERE session = ? AND user_id = ?").run(on ? 1 : 0, session, userId).changes && on) throw new ValidationError("This phone does not ring yet. Turn it on first");
  stir(userId);
}
export const wordsOn = (session: string): boolean => offlineEnabled() && getDb().prepare("SELECT 1 FROM push_devices WHERE session = ? AND words = 1").get(session) !== undefined;

/** A new one was written: whoever is there and has ticked it. Nobody is told how many that are. */
export function ringWord(showId: number, day: string, noteId: number): void {
  const ticked = new Set((getDb().prepare("SELECT DISTINCT user_id AS id FROM push_devices WHERE words = 1").all() as { id: number }[]).map((r) => r.id));
  if (ticked.size) for (const id of peopleAt(showId, day)) if (ticked.has(id)) ring(id, keyOf(noteId), "word", noteId);
}
/** For ./ring-now: the word as it is now, or null when it is not on the pages any more or not for them. */
export const wordToRing = (userId: number, noteId: number, now: number): Heard | null => heardToday(userId, new Date(now)).find((w) => w.id === noteId && w.on) ?? null;

/** Only a phone that rings has rows there. */
const rung = (userId: number) => (id: number): boolean => isRinger(userId) && getDb().prepare("SELECT 1 FROM rings WHERE user_id = ? AND key = ? AND ref <> ''").get(userId, keyOf(id)) !== undefined;
const seen = (userId: number): number | null => (isRinger(userId) ? (getDb().prepare("SELECT MAX(word_seen) AS n FROM push_devices WHERE user_id = ? AND words = 1").get(userId) as { n: number | null }).n : null);
const isNew = (w: Heard, seen: number | null) => seen !== null && w.id > seen && !w.gone;

export interface WordAlert { id: number; at: string; text: string; href: string; unread: boolean }
export function wordAlerts(userId: number, at: Clock = new Date()): WordAlert[] {
  const words = heardToday(userId, at, rung(userId)), upTo = words.length ? seen(userId) : null;
  return words.map((w) => ({
    id: w.id, at: w.at, unread: isNew(w, upTo), href: w.gone ? "" : `/shows/${w.slug}/help#written`,
    // Not once more what was wrong, or was not for everybody.
    text: w.gone ? `${w.show}: what the organizer wrote at ${w.time} was ${w.gone === "down" ? "taken down" : "taken back"}.` : `${w.show}, ${w.time}${w.corrected ? ", corrected" : ""}: ${w.text}`,
  }));
}
/** For the bell. Whoever has not ticked it has no dot for it, and costs nothing. */
export function unreadWords(userId: number, at: Clock = new Date()): number {
  const upTo = seen(userId);
  return upTo === null ? 0 : heardToday(userId, at, rung(userId)).filter((w) => isNew(w, upTo)).length;
}
/** They have had Alerts open, up to this one. */
export function wordsSeen(userId: number, upTo: number): boolean {
  if (!isRinger(userId) || !getDb().prepare("UPDATE push_devices SET word_seen = ? WHERE user_id = ? AND words = 1 AND word_seen < ?").run(upTo, userId, upTo).changes) return false;
  stir(userId);
  return true;
}
