// "Put it aside" for somebody who stands at the table and has no account: a word for whom, and when they are back.
//
// WHO READS IT: the vendor and whoever helps at that table, on that day. No visitor, no organizer, no list that is downloaded. Visitors read what
// they always read, "The vendor is holding it for someone right now". So nothing but this file reads aside_words, and only
// ./helping.ts, and the case, Holds and packing list of the vendor ask it.
//
// WHEN IT GOES: with the card, when that is sold or let go (the trigger aside_over in the schema, whatever changed the card), and when the doors
// close that day. It is not kept anywhere, also not in what a helper did. Whether the card stays aside is another thing: that never ends by itself.
import { clockText } from "@/lib/clock";
import { MAX_ASIDE_WORD, isAsideBack, type AsideNote } from "@/lib/aside-words";
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { blamesSome } from "@/lib/look-alike";
import { plainText } from "@/lib/plain-text";
import type { CaseEntry, Show } from "@/lib/types";
import { calledBy } from "./along";
import { getCase, setAside, setStatus } from "./case";
import { holdsIn } from "./case-desk";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { doorsNow } from "./hours";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { tx } from "./util";
import { minuteAt } from "./walk";
import { shownSql } from "./part";

interface Row { id: number; show_card_id: number; word: string; back: string; by_id: number; at: string }
interface Line { status: string; held: number; several: number; confirmed: number; reg: number; show_id: number; owner: number }
const msOf = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const iso = (ms: number) => new Date(ms).toISOString();

/** How many of it are aside by hand: one card that nobody with a hold has, or what is held of several. */
const asideOf = (l: Pick<Line, "status" | "held" | "several" | "confirmed">) => (l.status === "sold" || l.status === "traded" ? 0 : l.several ? l.held : Number(l.status === "reserved" && !l.confirmed));
function lineOf(owner: number, showCardId: number): Line {
  const l = getDb().prepare(
    `SELECT sc.status, sc.held, sc.lent = 0 AND ${shownSql()} > 1 AS several, EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed') OR sc.away AS confirmed, sv.id AS reg, sv.show_id, sv.user_id AS owner
     FROM show_cards sc JOIN cards c ON c.id = sc.card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ?`).get(showCardId) as Line | undefined;
  if (!l || l.owner !== owner) throw new NotFoundError("That card is not in your case any more");
  return l;
}
/** Until when it is kept: the doors close, or the day ends. */
function dayEnds(show: Show, at: Clock): number {
  const doors = doorsNow(show, at);
  return doors?.closes_at && doors.state !== "closed" ? doors.closes_at : (Math.floor(msOf(at) / 60_000) + 1440 - minuteAt(show, at)) * 60_000;
}
/** Which of the times there are still today. */
export function backTimes(show: Show, at: Clock = new Date()): string[] {
  const left = (dayEnds(show, at) - msOf(at)) / 60_000, doors = doorsNow(show, at);
  return [...["30", "60", "120"].filter((m) => Number(m) < left), ...(doors?.closes_at && doors.state !== "closed" ? ["close"] : [])];
}
function cleanWord(word: string): string {
  const w = plainText(word).replace(/\s+/g, " ").trim();
  if (w.length > MAX_ASIDE_WORD) throw new ValidationError(`Keep it to ${MAX_ASIDE_WORD} letters, like “red cap”`);
  if (/\d(?:\D{0,2}\d){6,}/.test(w)) throw new ValidationError("No phone number here. A word like “red cap” is enough");
  // It stands for a person, so each part is read as said of one: "loud idiot".
  if (blamesSome(w) || w.split(" ").some((_, i, all) => blamesSome(`He is ${all.slice(i).join(" ")}`))) throw new ValidationError("That speaks badly of them. Write a word you could say out loud to them, like “red cap”");
  return w;
}
function openDay(l: Line, at: Clock): Show {
  const show = getShow(l.show_id);
  if (!show || showPhase(show, at) !== "live") throw new ValidationError("You can write that on the days of the show");
  return show;
}
/** "at 3:00 PM" as a minute of the day, so that it reads the same all day. */
function backOn(show: Show, back: string, at: Clock): string {
  if (!isAsideBack(back)) throw new ValidationError("Choose when they are back");
  if (!back || back === "close") return back;
  if (!backTimes(show, at).includes(back)) throw new ValidationError("The show closes before that. Choose another time");
  return String(minuteAt(show, at) + Number(back));
}
function write(l: Line, showCardId: number, say: { word: string; back: string }, by: number, tap: string, at: Clock, /** The time it had. */ had?: string): void {
  const show = openDay(l, at);
  getDb().prepare("DELETE FROM aside_words WHERE until <= ?").run(iso(msOf(at)));
  getDb().prepare("INSERT INTO aside_words (show_card_id, word, back, by_id, at, until, tap) VALUES (?, ?, ?, ?, ?, ?, ?)").run(showCardId, cleanWord(say.word), had ?? backOn(show, say.back, at), by, iso(msOf(at)), iso(dayEnds(show, at)), tap);
}

/** For whom it is, said after the card was put aside. `id`: other words for one that has some; both empty takes them away. The card stays as it is. */
export function sayAside(owner: number, showCardId: number, say: { word: string; back: string; id?: number }, at: Clock = new Date()): void {
  assertActive(owner);
  tx(() => {
    let kept: string | undefined;
    const l = lineOf(owner, showCardId), empty = !say.word.trim() && !say.back, db = getDb();
    if (!asideOf(l)) throw new ValidationError("That card is not aside any more. Look at it again");
    if (say.id) {
      const had = db.prepare("DELETE FROM aside_words WHERE id = ? AND show_card_id = ? RETURNING back").get(say.id, showCardId) as { back: string } | undefined;
      if (!had) throw new ValidationError("Somebody else changed that in the meantime. Look at it again");
      if (say.back === "keep") kept = had.back;
    }
    if (empty) return;
    if (asideNow(showCardId) >= asideOf(l)) throw new ValidationError("It says already for whom that is");
    write(l, showCardId, say, owner, "", at, kept);
  });
}
const asideNow = (showCardId: number) => (getDb().prepare("SELECT COUNT(*) AS n FROM aside_words WHERE show_card_id = ?").get(showCardId) as { n: number }).n;

/** A helper puts it aside, with the same words. The same tap again changes nothing. */
export function putAsideFor(owner: number, showCardId: number, say: { word: string; back: string }, by: number, tap: string, at: Clock = new Date()): void {
  assertActive(owner);
  tx(() => {
    if (tap && getDb().prepare("SELECT 1 FROM aside_words WHERE show_card_id = ? AND tap = ?").get(showCardId, tap)) return;
    const l = lineOf(owner, showCardId);
    if (l.status !== "available") throw new ValidationError(l.status === "reserved" ? "It is on hold already" : `It is marked ${l.status} already`);
    setStatus(owner, showCardId, "reserved", undefined, true);
    write(l, showCardId, say, by, tap, at);
  });
}
/** "Let it go": back on sale, with its word gone. `id` 0: one that has no word. */
export function letAsideGo(owner: number, showCardId: number, id = 0): void {
  assertActive(owner);
  tx(() => {
    const l = lineOf(owner, showCardId), n = asideOf(l);
    if (!n) return;
    // Another phone was first.
    if (!endWord(showCardId, id)) return;
    if (l.several) setAside(owner, showCardId, n - 1);
    else setStatus(owner, showCardId, "available", undefined, true);
  });
}
/** The one it was for has it, or is not coming. False: that word is gone already. */
export function endWord(showCardId: number, id: number): boolean {
  return !id || getDb().prepare("DELETE FROM aside_words WHERE id = ? AND show_card_id = ?").run(id, showCardId).changes > 0;
}

/** Vendor only: whoever it was aside for took it. Returns the entry of what went. */
export function sellAside(owner: number, showCardId: number, id: number, as: "sold" | "traded", saw?: number): number {
  assertActive(owner);
  return tx(() => {
    const { several } = lineOf(owner, showCardId);
    assertAside(showCardId, id);
    endWord(showCardId, id);
    return setStatus(owner, showCardId, as, undefined, false, saw, several > 0).id;
  });
}

/** By card of this case, oldest first. `reader`: the vendor, or somebody who helps there now; who that is, is the caller's to know. */
export function asidesIn(reg: number, show: Show, reader: number, at: Clock = new Date()): Map<number, AsideNote[]> {
  const out = new Map<number, AsideNote[]>();
  if (showPhase(show, at) !== "live") return out;
  const rows = getDb().prepare(
    `SELECT w.* FROM aside_words w JOIN show_cards sc ON sc.id = w.show_card_id JOIN cards c ON c.id = sc.card_id
     WHERE sc.show_vendor_id = ? AND w.until > ? AND (sc.held > 0 AND sc.lent = 0 AND ${shownSql()} > 1 OR sc.status = 'reserved' AND NOT sc.away AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'confirmed')) ORDER BY w.id`,
  ).all(reg, iso(msOf(at))) as Row[], now = minuteAt(show, at), day = showToday(show.timezone, at);
  for (const r of rows) {
    if (showToday(show.timezone, r.at) !== day) continue;
    const till = Number(r.back) || 0;
    const note = { id: r.id, word: r.word, back: r.back === "close" ? "before closing" : till ? `at ${clockText(till)}` : "", minute: till, due: till > 0 && now >= till, who: r.by_id === reader ? "You" : calledBy(r.by_id), time: clockText(minuteAt(show, r.at)) };
    out.set(r.show_card_id, [...(out.get(r.show_card_id) ?? []), note]);
  }
  return out;
}
/** Moves when a word comes, changes or goes. No word in it. */
export function asideNews(reg: number): string {
  const r = getDb().prepare("SELECT COUNT(*) AS n, COALESCE(MAX(w.id), 0) AS last, COALESCE(SUM(w.id), 0) AS sum FROM aside_words w JOIN show_cards sc ON sc.id = w.show_card_id WHERE sc.show_vendor_id = ?").get(reg) as { n: number; last: number; sum: number };
  return r.n ? `a${r.n}.${r.last}.${r.sum}` : "";
}

export interface AsideCard { entry: CaseEntry; show: Pick<Show, "id" | "name" | "slug">; notes: AsideNote[]; /** Aside, and nobody said for whom. */ rest: number }
/** For the vendor's page of holds: everything that is aside by hand at their tables, at shows that are not over. */
export function asideCards(userId: number, at: Clock = new Date()): AsideCard[] {
  const regs = getDb().prepare("SELECT id, show_id FROM show_vendors WHERE user_id = ? AND removed_at = ''").all(userId) as { id: number; show_id: number }[];
  return regs.flatMap(({ id, show_id }) => {
    const show = getShow(show_id);
    if (!show || showPhase(show, at) === "past") return [];
    const aside = getCase(id).filter((e) => (e.held ?? 0) > 0 || e.status === "reserved");
    if (!aside.length) return [];
    const kept = new Set(holdsIn(id).filter((r) => r.status === "confirmed").map((r) => r.show_card_id)), notes = asidesIn(id, show, userId, at);
    return aside.flatMap((entry): AsideCard[] => {
      const n = asideOf({ status: entry.status, held: entry.held ?? 0, several: Number(!entry.lent && entry.quantity > 1), confirmed: Number(kept.has(entry.show_card_id) || entry.away === 1) }), said = notes.get(entry.show_card_id) ?? [];
      return n ? [{ entry, show: { id: show.id, name: show.name, slug: show.slug }, notes: said, rest: Math.max(0, n - said.length) }] : [];
    });
  });
}
/** The doors have closed: the words go, also those that wait for "Undo" (./hold-back.ts). */
export function sweepAside(at: Clock = new Date()): void {
  getDb().prepare("DELETE FROM aside_words WHERE until <= ?").run(iso(msOf(at)));
  getDb().prepare("DELETE FROM out_links WHERE what = 'word' AND json_extract(had, '$.until') <= ?").run(iso(msOf(at)));
}
export const assertAside = (showCardId: number, id: number): void => {
  if (!getDb().prepare("SELECT 1 FROM aside_words WHERE id = ? AND show_card_id = ?").get(id, showCardId)) throw new NotAllowedError("That one is not aside any more. Look at the card again");
};
