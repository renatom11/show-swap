// The organizer's word to everybody at the show: one line at the top of the show's pages until the time they picked, two at most, and on any other page for
// whoever said "I'm going", has a number, an open hold or a table there. Written by ./organizer (wordToAll).
// Every page of every visitor asks for it, so it must cost nothing: today's words are read once, together, and kept until one is written.
// Only while a word stands is a signed-in person asked about, on pages that are not that show's own, and then once in five minutes.
// "Not there" is kept for some seconds only: somebody who has just signed up a table reads the word on My case at once.
import { clockAt } from "@/lib/clock";
import { getDb, kept } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { MOST_STANDING, TAKEN_DOWN, type Word } from "@/lib/word";
import { helpersAtShow } from "./helping";
import { closedTo } from "./standing";

type Row = { id: number; show_id: number; day: string; text: string; at: string; until: string; off: string; fixes: number; gone: number } & Pick<Show, "slug" | "name" | "organizer_id" | "timezone" | "starts_on" | "ends_on">;
const DAY_MS = 86_400_000, ASK_MS = 5 * 60_000, ASK_AGAIN_MS = 20_000;
const ms = (at: Clock) => (at instanceof Date ? at.getTime() : new Date(at).getTime());

/** Those of yesterday and today, newest first, also the ones that are over or taken back: a phone that knows a newer one than a page does is not given the old one again. The day is the only thing that is asked about, so the answer is kept. */
const rows = (now: number): Row[] => kept<Row>(
  `SELECT n.id, n.show_id, n.day, n.text, n.at, n.until, n.off, n.fixes, n.gone, s.slug, s.name, s.organizer_id, s.timezone, s.starts_on, s.ends_on
   FROM organizer_notes n CROSS JOIN shows s ON s.id = n.show_id WHERE n.until <> '' AND n.until > ? AND s.removed_at = '' AND s.called_off = '' ORDER BY +n.id DESC`,
  new Date(Math.floor(now / DAY_MS) * DAY_MS - DAY_MS).toISOString());
const timeOf = (r: Row) => clockAt(r.at, r.timezone);
/** At each show, newest first, and the newest one ever written there. One that was kept stands alone again when the newer one is taken back or its time is over. */
interface Stand { on: Row[]; last: number }
function standing(now: number): Stand[] {
  const shows = new Map<number, Stand>();
  for (const r of rows(now)) {
    const s = shows.get(r.show_id) ?? { on: [], last: r.id };
    shows.set(r.show_id, s);
    if (s.on.length < MOST_STANDING && !r.off && (r.gone === 0 || (r.gone < 0 && r.id === s.last)) && Date.parse(r.until) > now && Date.parse(r.at) <= now && showPhase(r, new Date(now)) === "live") s.on.push(r);
  }
  return [...shows.values()].filter((s) => s.on.length);
}
const plain = (r: Row): Word => ({ id: r.id, slug: r.slug, show: r.name, time: timeOf(r), text: r.text, until: Date.parse(r.until), ...(r.fixes && { corrected: true as const }) });
const asWord = ({ on: [r, also], last }: Stand): Word => ({ ...plain(r), ...(also && { also: plain(also) }), ...(last !== r.id && { last }) });

/** The newest one that stands at this show now, with the one that stands beside it. */
export function wordAt(slug: string, at: Clock = new Date()): Word | null {
  const r = standing(ms(at)).find((x) => x.on[0].slug === slug);
  return r ? asWord(r) : null;
}
/** The same for whoever writes the next one: what it would stand beside. */
export const standsAt = (showId: number, at: Clock): { id: number; text: string; time: string; until: number }[] =>
  (standing(ms(at)).find((x) => x.on[0].show_id === showId)?.on ?? []).map((r) => ({ id: r.id, text: r.text, time: timeOf(r), until: Date.parse(r.until) }));
/** Does any stand anywhere? Without one nobody has to be asked about. */
export const anyWord = (at: Clock = new Date()): boolean => standing(ms(at)).length > 0;

export interface Written { id: number; time: string; text: string; /** It still stands on the pages. */ on: boolean; corrected: boolean }
/** "What the organizer wrote today", newest first, on the help page. Without what was taken back, taken down or corrected: whoever reads it there would take it for true. */
export function wordsToday(show: Pick<Show, "id" | "timezone">, at: Clock = new Date()): Written[] {
  const now = ms(at), day = showToday(show.timezone, new Date(now)), on = new Set(standing(now).flatMap((s) => s.on.map((r) => r.id))), all = rows(now), wrong = new Set(all.map((r) => r.fixes));
  return all.filter((r) => r.show_id === show.id && r.day === day && !r.off && !wrong.has(r.id)).map((r) => ({ id: r.id, time: timeOf(r), text: r.text, on: on.has(r.id), corrected: r.fixes > 0 }));
}

/** Who a word follows to the other pages. The `?` is the show. A hold or a number that is over does not count, and who has turned the notes of this organizer off hears none here either. */
const THERE = {
  going: "SELECT user_id FROM show_plans WHERE show_id = ? AND plan = 'going'",
  table: "SELECT user_id FROM show_vendors WHERE show_id = ? AND removed_at = '' AND hush = 0",
  number: "SELECT p.user_id FROM show_vendors sv JOIN line_places p ON p.show_vendor_id = sv.id WHERE sv.show_id = ? AND p.state IN ('waiting','called')",
  hold: "SELECT r.requester_id AS user_id FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN reservations r ON r.show_card_id = sc.id WHERE sv.show_id = ? AND r.status IN ('pending','confirmed')",
};
/** Asked only when a word is written or taken back. */
export const peopleAt = (showId: number, day: string): number[] => [...new Set([...(getDb().prepare(Object.values(THERE).join(" UNION ")).all(showId, showId, showId, showId) as { user_id: number }[]).map((r) => r.user_id), ...helpersAtShow(showId, day)])];
/** The same for one person, by their own rows: a handful. */
const isThere = (userId: number, showId: number, day: string): boolean => getDb().prepare(
  `SELECT 1 FROM show_plans WHERE user_id = ? AND show_id = ? AND plan = 'going'
   UNION ALL SELECT 1 FROM show_vendors WHERE user_id = ? AND show_id = ? AND removed_at = '' AND hush = 0
   UNION ALL SELECT 1 FROM line_places p JOIN show_vendors sv ON sv.id = p.show_vendor_id WHERE p.user_id = ? AND p.state IN ('waiting','called') AND sv.show_id = ?
   UNION ALL SELECT 1 FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE r.requester_id = ? AND r.status IN ('pending','confirmed') AND sv.show_id = ?
   LIMIT 1`).get(userId, showId, userId, showId, userId, showId, userId, showId) !== undefined || helpersAtShow(showId, day, userId).length > 0;

const asked = ((globalThis as { __showswapWords?: Map<string, { at: number; db: object; is: boolean }> }).__showswapWords ??= new Map());
/** For any page that is not the show's own. Nobody else ever gets it there, and nobody from an organizer they have blocked. */
export function wordFor(userId: number, at: Clock = new Date()): Word | null {
  const now = ms(at), all = standing(now);
  if (!all.length) return null;
  const closed = closedTo(userId);
  for (const s of all) if (follows(userId, s.on[0], closed, now)) return asWord(s);
  return null;
}
function follows(userId: number, r: Row, closed: ReadonlySet<number>, now: number): boolean {
  if (r.organizer_id === userId || closed.has(r.organizer_id)) return false;
  const key = `${userId}:${r.show_id}`, had = asked.get(key), db = getDb();
  if (had && had.db === db && now >= had.at && now - had.at < (had.is ? ASK_MS : ASK_AGAIN_MS)) return had.is;
  if (asked.size > 20_000) asked.clear();
  const is = isThere(userId, r.show_id, r.day);
  asked.set(key, { at: now, db, is });
  return is;
}

/** Has this vendor turned the notes of the organizer of that show off? */
export const notesOff = (userId: number, slug: string): boolean => getDb().prepare("SELECT 1 FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.slug = ? AND sv.removed_at = '' AND sv.hush = 1").get(userId, slug) !== undefined;
/** One word of today with all its corrections: `id` is the first one's and stays, the rest is how it reads now. */
export interface Heard { id: number; showId: number; slug: string; show: string; /** ISO */ at: string; time: string; text: string; until: number; corrected: boolean; gone: "" | "back" | "down"; /** On the pages now. */ on: boolean }
/**
 * What was written today where this person is, newest first, also what is over or was taken back: for Alerts and for a phone that rings (./word-ring). The same people
 * as on the pages, without a vendor who has turned the notes off, whatever else brings them there. `had`: a word that this person's phone has rung for; it stays theirs when their number is over.
 */
export function heardToday(userId: number, at: Clock = new Date(), had: (id: number) => boolean = () => false): Heard[] {
  const now = ms(at), all = rows(now), first = all.filter((r) => !r.fixes && Date.parse(r.at) <= now && r.day === showToday(r.timezone, new Date(now)) && showPhase(r, new Date(now)) === "live");
  if (!first.length) return [];
  const closed = closedTo(userId), fixed = new Map(all.filter((r) => r.fixes && Date.parse(r.at) <= now).map((r) => [r.fixes, r])), on = new Set(standing(now).flatMap((s) => s.on.map((r) => r.id)));
  return first.filter((r) => (follows(userId, r, closed, now) || (had(r.id) && r.organizer_id !== userId && !closed.has(r.organizer_id))) && !notesOff(userId, r.slug)).map((r) => {
    let is = r;
    for (let next = fixed.get(is.id); next; next = fixed.get(is.id)) is = next;
    return { id: r.id, showId: r.show_id, slug: r.slug, show: r.name, at: is.at, time: timeOf(is), text: is.text, until: Date.parse(is.until), corrected: is !== r, gone: is.off.startsWith(TAKEN_DOWN) ? "down" as const : is.off ? "back" as const : "" as const, on: on.has(is.id) };
  }).sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id);
}
