// "Back in ten". A vendor who works alone says they are leaving the table for a while. Before they go they hear who is on the way;
// while they are gone their booth says when they are back, walks go round it (./walk), and whoever had a time with them can say
// whether they wait; afterwards they hear what they missed.
// - An absence ends by itself when its time is up, when the doors close, and when the vendor does something at the table (./away-end).
//   That is worked out when it is read, so nothing has to run for it. sweepBreaks only writes it down and tells people.
// - Vendors see numbers. A name only of people they have an agreement with: a confirmed hold, a loop or a lot that meets at their table.
import { LAST_ONES, aboutTime, backWords, emptyWords, forecast, goneWords, hasReturn, joinNames, MAX_AWAY, MAX_AWAYS_DAY, MAX_AWAY_DAY, MAX_STAND_IN, NOT_TODAY, OVERDUE_MIN, AWAY_CHOICES, isAwayChoice, isNotToday, type AwayTap, type Due, type Forecast } from "@/lib/away";
import { asideDue, asideWho } from "@/lib/aside-words";
import { clockText } from "@/lib/clock";
import { getDb, kept } from "@/lib/db";
import { isNoBooth } from "@/lib/floormap";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { shortTime, spanText } from "@/lib/hours";
import { parseEta, type TimeWindow } from "@/lib/route";
import type { Show, ShowVendor } from "@/lib/types";
import { asidesIn } from "./aside";
import { DONE, backAtTable, endRow, tellWaiting, type BreakRow } from "./away-end";
import { holdsIn } from "./case-desk";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { doorsNow, opensOn } from "./hours";
import { lastAnswered, setNumbers, waitsAt } from "./line";
import { notify } from "./notifications";
import { getShow } from "./shows";
import { assertActive } from "./standing";
import { tx } from "./util";
import { getRegistration } from "./vendors";
import { minuteAt } from "./walk";

export { backAtTable };

type Dated = Pick<Show, "id" | "starts_on" | "ends_on" | "timezone">;
const MIN = 60_000;
/** The demo: people are always about this many minutes away. */
const DEMO_DUE = 10;
/** A tap that took longer than this to arrive says nothing about now. */
const MAX_LATE_MS = 2 * 60 * MIN;
const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const iso = (t: number) => new Date(t).toISOString();

/** A booth nobody is at right now, as everybody sees it. */
export interface BoothBreak {
  id: number;
  show_vendor_id: number;
  /** "2:15", or NOT_TODAY. backWords() in src/lib/away.ts says it. */
  about: string;
  /** Minutes after midnight where the show is. */
  minute: number;
  /** The same as an instant in ms, so that a page left open can stop saying it. */
  until: number;
  stand_in: string;
}

/**
 * The demo show: one vendor is away for 28 minutes of every half hour, worked out from the clock like its doors (./hours). Once
 * somebody signed in as that vendor says they are back, it stays that way for the day.
 */
function real(row: BreakRow, show: Dated, at: number): BreakRow {
  if (!row.demo) return row;
  const day = showToday(show.timezone, iso(at));
  if (row.ended_at && row.day === day) return row;
  const start = Math.floor(at / (30 * MIN)) * 30 * MIN;
  return { ...row, day, started_at: iso(start), back_at: iso(start + 28 * MIN), ended_at: null, ended_by: "" };
}
const running = (row: BreakRow, at: number) => row.ended_at === null && at >= Date.parse(row.started_at) && at < Date.parse(row.back_at);

/** Who is away from their table right now, by show_vendor_id. None once the doors are closed. */
export function breaksAt(show: Dated, at: Clock = new Date()): Map<number, BoothBreak> {
  const out = new Map<number, BoothBreak>();
  if (showPhase(show, at) !== "live") return out;
  const rows = kept<BreakRow>(
    "SELECT b.* FROM show_vendors sv JOIN booth_breaks b ON b.show_vendor_id = sv.id WHERE sv.show_id = ? AND sv.removed_at = '' AND (b.ended_at IS NULL OR b.demo = 1) ORDER BY b.demo DESC, b.id", show.id);
  if (!rows.length || doorsNow(show, at)?.state === "closed") return out;
  const now = Number.isNaN(ms(at)) ? Date.now() : ms(at);
  const day = showToday(show.timezone, at);
  // "Gone for today" is about that day. In the morning the table is like every other one before the doors open.
  for (const row of rows.map((r) => real(r, show, now))) if (running(row, now) && (row.by_organizer !== DONE || row.day === day)) out.set(row.show_vendor_id, asBreak(row, show));
  return out;
}
/** The tables nobody is at today, for ShowSearch.absent. */
export const absentAt = (away: ReadonlyMap<number, BoothBreak>): Set<number> => new Set([...away].flatMap(([id, b]) => (isNotToday(b) ? [id] : [])));
export function breakAt(show: Dated, showVendorId: number, at: Clock = new Date()): BoothBreak | null {
  return breaksAt(show, at).get(showVendorId) ?? null;
}
/** The same for cards of several shows, for a search across all of them. */
export function breaksFor(entries: readonly { show_id: number; starts_on: string; ends_on: string; timezone: string }[], at: Clock = new Date()): Map<number, BoothBreak> {
  const shows = new Map(entries.map((e) => [e.show_id, { id: e.show_id, starts_on: e.starts_on, ends_on: e.ends_on, timezone: e.timezone }]));
  return new Map([...shows.values()].flatMap((s) => [...breaksAt(s, at)]));
}
/** Holds with what is said at their table when nobody is there for the rest of the day, instead of the way to it. */
export function noneToday<T extends Parameters<typeof breaksFor>[0][number] & { show_vendor_id: number; status: string; location: string }>(holds: readonly T[], at: Clock = new Date()): (T & { empty?: string })[] {
  const away = breaksFor(holds.filter((h) => h.status === "pending" || h.status === "confirmed"), at);
  return holds.map((h) => { const b = h.location === "off_site" ? undefined : away.get(h.show_vendor_id); return b && isNotToday(b) ? { ...h, empty: emptyWords(b.about) } : h; });
}
/** When a table is there again after this day: the doors of the next one. `minutes`: from the midnight that ends this day. Null: there is no next one. */
function nextDay(show: Dated, day: string): { words: string; minutes: number } | null {
  const next = new Date(Date.parse(day) + 24 * 60 * MIN).toISOString().slice(0, 10);
  if (next > show.ends_on) return null;
  const opens = opensOn(show, next), weekday = new Date(`${next}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  return { words: opens === null ? weekday : `${weekday}, ${shortTime(opens)}`, minutes: opens ?? 0 };
}
/** Data-layer use (./line): when a table is there again after today, or "" on the last day. */
export const backOn = (show: Dated, at: Clock): string => nextDay(show, showToday(show.timezone, at))?.words ?? "";
function asBreak(row: BreakRow, show: Dated): BoothBreak {
  const until = Date.parse(row.back_at);
  if (row.by_organizer === DONE) return { id: row.id, show_vendor_id: row.show_vendor_id, about: goneWords(nextDay(show, row.day)?.words ?? ""), minute: 24 * 60, until, stand_in: "" };
  // Seconds count as a whole minute: nobody is told a time at which the table is still empty.
  const minute = minuteAt(show, iso(until - 1)) + 1;
  return { id: row.id, show_vendor_id: row.show_vendor_id, about: row.by_organizer ? NOT_TODAY : aboutTime(minute), minute, until, stand_in: row.stand_in };
}

// ---------------------------------------------------------------- who is expected

interface Expected {
  user_id: number; name: string; what: string;
  /** When, and for a longer stretch ("between 2 and 4", "after 2") from when to when. */
  minute: number; from: number; to: number;
  /** Reservations of theirs it is about. Empty for a meeting of several people. */
  holds: number[];
  /** Their own words. */
  said: string;
}
/** "Around 2" is a moment, "between 2 and 4" and "after 2" are not. */
function moment(w: TimeWindow): Pick<Expected, "minute" | "from" | "to"> {
  if (w.from === null) return { minute: w.to!, from: w.to!, to: w.to! };
  if (w.to === null) return { minute: w.from, from: w.from, to: 24 * 60 };
  const minute = Math.round((w.from + w.to) / 2);
  return w.to - w.from <= 30 ? { minute, from: minute, to: minute } : { minute, from: w.from, to: w.to };
}

/** Everybody with a confirmed time at this table today. */
function expectedAt(reg: Pick<ShowVendor, "id" | "user_id">, show: Show, day: string): Expected[] {
  const db = getDb();
  const timed = holdsIn(reg.id).filter((r) => r.status === "confirmed" && r.eta !== "");
  // A lot and a three-way trade have a time of their own, below.
  const apart = new Set(timed.length === 0 ? [] : (db.prepare(
    `SELECT r.value AS id FROM json_each(?) r WHERE EXISTS (SELECT 1 FROM lot_holds h WHERE h.reservation_id = r.value)
       OR EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.reservation_id = r.value AND l.status = 'agreed')`,
  ).all(JSON.stringify(timed.map((r) => r.id))) as { id: number }[]).map((r) => r.id));
  const holds = timed.filter((r) => !apart.has(r.id));
  const out: Expected[] = [];
  for (const h of holds) {
    const eta = parseEta(h.eta, { writtenOn: showToday(show.timezone, h.updated_at), writtenAt: minuteAt(show, h.updated_at), starts_on: show.starts_on, ends_on: show.ends_on });
    if (!eta.window || eta.day !== day) continue;
    const time = moment(eta.window);
    const same = out.find((e) => e.user_id === h.requester_id && Math.abs(e.minute - time.minute) < 15);
    if (same) { same.holds.push(h.id); same.what = same.holds.length === 2 ? `${same.what} and the ${h.name}` : `the ${h.name} and more`; }
    else out.push({ user_id: h.requester_id, name: h.requester_name, ...time, what: `the ${h.name}`, holds: [h.id], said: h.eta });
  }
  type Meeting = Pick<Expected, "user_id" | "name" | "minute" | "what">;
  const meets = [
    ...(db.prepare(
      `SELECT g.giver_id AS user_id, u.name AS name, l.meet_minute AS minute, 'your three-way trade' AS what FROM loops l JOIN loop_legs g ON g.loop_id = l.id JOIN users u ON u.id = g.giver_id
       WHERE l.host_vendor_id = ? AND l.status = 'agreed' AND l.meet_day = ? AND l.meet_minute IS NOT NULL ORDER BY l.id, g.pos`,
    ).all(reg.id, day) as Meeting[]),
    ...(db.prepare(
      `SELECT p.user_id AS user_id, u.name AS name, s.meet_minute AS minute, 'the lot “' || l.name || '”' AS what FROM lots l JOIN lot_splits s ON s.lot_id = l.id
       JOIN lot_split_people p ON p.split_id = s.id JOIN users u ON u.id = p.user_id
       WHERE l.show_vendor_id = ? AND s.status = 'held' AND s.meet_day = ? AND s.meet_minute IS NOT NULL ORDER BY s.id, u.name`,
    ).all(reg.id, day) as Meeting[]),
  ];
  for (const m of meets) if (m.user_id !== reg.user_id) out.push({ ...m, from: m.minute, to: m.minute, holds: [], said: "" });
  return out;
}
const during = (e: Expected, row: Pick<BreakRow, "started_at" | "back_at">, show: Dated) =>
  e.to >= minuteAt(show, row.started_at) - 5 && e.from <= minuteAt(show, iso(Date.parse(row.back_at) - 1));

/** Whoever a card is put aside for, with the time they said (./aside.ts). Nobody can write to them, so they are only ever known at the table itself. */
const asidesAt = (reg: Pick<ShowVendor, "id" | "user_id">, show: Show, at: Clock, reader = reg.user_id) => [...asidesIn(reg.id, show, reader, at)].flatMap(([card, notes]) => notes.map((note) => ({ card, note })));
/** For whoever helps there: "Green hoodie, 9:25 PM", in the next hour, and for each absence who would stand at an empty table. */
export function asidesDue(reg: Pick<ShowVendor, "id" | "user_id">, show: Show, reader: number, at: Clock): { soon: string[]; during: (minutes: number) => string } {
  const now = minuteAt(show, at), dues = asidesAt(reg, show, at, reader).filter(({ note }) => note.minute > now - 10 && note.minute <= now + MAX_AWAY).map(({ note }) => note).sort((a, b) => a.minute - b.minute);
  const said = (l: typeof dues) => [...new Set(l.map(asideDue))];
  return { soon: said(dues), during: (minutes) => { const l = said(dues.filter((n) => n.minute <= now + minutes)); return `${l[0] ?? ""}${l.length > 1 ? ` + ${l.length - 1}` : ""}`; } };
}

/** Everybody ShowSwap knows of who is on the way to this table. */
function duesAt(reg: ShowVendor, show: Show, day: string, at: number): Due[] {
  const named = expectedAt(reg, show, day), asides = asidesAt(reg, show, iso(at)).filter(({ note }) => note.minute > 0), cards = new Map(asides.length ? (getDb().prepare("SELECT sc.id, c.name FROM json_each(?) j JOIN show_cards sc ON sc.id = j.value JOIN cards c ON c.id = sc.card_id").all(JSON.stringify(asides.map((a) => a.card))) as { id: number; name: string }[]).map((c) => [c.id, c.name]) : []);
  const known = new Set(named.map((n) => n.user_id));
  const walkers = getDb()
    .prepare("SELECT user_id AS id, due_at FROM walk_dues WHERE show_vendor_id = ? AND ((due_at > ? AND due_at < ? AND left_at > ?) OR left_at = 'demo') AND user_id <> ?")
    // Somebody who has not touched their walk for an hour has stopped walking it.
    .all(reg.id, iso(at - 5 * MIN), iso(at + 90 * MIN), iso(at - 60 * MIN), reg.user_id) as { id: number; due_at: string }[];
  return [
    ...named.map((n): Due => ({ minute: n.minute, name: n.name, what: n.what })),
    ...asides.map(({ card, note }): Due => ({ minute: note.minute, name: asideWho(note), key: `aside ${asideDue(note)} ${note.word ? "" : card}`, what: `the ${cards.get(card) ?? "card"}` })),
    ...walkers.filter((w) => !known.has(w.id)).map((w): Due => ({ minute: w.due_at ? minuteAt(show, w.due_at) : minuteAt(show, iso(at)) + DEMO_DUE })),
  ];
}

// ---------------------------------------------------------------- the vendor's side

/** What the vendor's own page shows. */
export interface MyAway {
  state: "here" | "away" | /** Done for today. `about` is what visitors read. */ "gone" | /** The time ran out a moment ago and nobody said they are back. */ "overdue";
  /** state "here": when to go. Null when there is no going any more today; `closed` says why. */
  forecast: Forecast | null;
  closed: string;
  /** state "away" and "overdue". */
  about: string;
  until: number;
  stand_in: string;
  /** Minutes that can still be added. */
  more: number[];
  /** What the people with a time during it have said: "Casey waits for you". */
  answers: string[];
  /** What visitors would read after "Done for today", without the line at the table: the page knows that better (TableLine). `due`: "Green hoodie, 9:25 PM", who still comes back for a card that is put aside. */
  done: { says: string; due: string[] };
  /** state "here": they said "I'm back" today. Whether visitors can take a number again is asked of the line on the page (TableLine). */
  back?: true;
  /** "While you were away", until it has been read. Null: nothing to read. */
  missed: string[] | null;
}

interface Day { show: Show; reg: ShowVendor; now: number; minute: number; day: string; /** Minutes until the doors close, or the day is over. */ left: number; open: boolean; rows: BreakRow[] }

function dayOf(userId: number, showId: number, at: Clock): Day {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  const reg = getRegistration(userId, showId);
  if (!reg) throw new NotAllowedError("You are not a vendor at this show");
  const doors = doorsNow(show, at);
  const now = ms(at);
  const minute = minuteAt(show, at);
  const day = showToday(show.timezone, at);
  const rows = (getDb().prepare("SELECT * FROM booth_breaks WHERE show_vendor_id = ? AND (day = ? OR ended_at IS NULL OR demo = 1) ORDER BY demo DESC, id").all(reg.id, day) as BreakRow[]).map((r) => real(r, show, now));
  return { show, reg, now, minute, day, left: Math.min(doors?.left ?? 24 * 60, 24 * 60 - 1 - minute), open: doors?.state === "open", rows: rows.filter((r) => r.day === day) };
}
/** The breaks they took themselves. */
const ownBreaks = (d: Day) => d.rows.filter((r) => !r.demo && !r.by_organizer);
/** Minutes away today, up to now, without the absence `not`. */
function used(d: Day, not?: number): number {
  return ownBreaks(d).filter((r) => r.id !== not).reduce((n, r) => n + Math.max(0, Math.min(Date.parse(r.ended_at ?? r.back_at), Date.parse(r.back_at), d.now) - Date.parse(r.started_at)) / MIN, 0);
}
const latest = (d: Day) => d.rows.at(-1);
/** Ran out, and nobody has said they are back. */
const overdue = (row: BreakRow, now: number) =>
  (row.ended_at === null || row.ended_by === "time") && now >= Date.parse(row.back_at) && now < Date.parse(row.back_at) + OVERDUE_MIN * MIN;
/** Minutes that can be added to this absence at `from`, when the time counts on from there. */
const room = (d: Day, row: BreakRow, from: number) => {
  const soFar = (from - Date.parse(row.started_at)) / MIN;
  return Math.floor(Math.min(MAX_AWAY - soFar, MAX_AWAY_DAY - used(d, row.id) - soFar, d.left - (from - d.now) / MIN));
};

export function myAway(userId: number, showId: number, at: Clock = new Date()): MyAway | null {
  const show = getShow(showId);
  if (!show || showPhase(show, at) !== "live" || !getRegistration(userId, showId)) return null;
  const d = dayOf(userId, showId, at);
  const out: MyAway = { state: "here", forecast: null, closed: "", about: "", until: 0, stand_in: "", more: [], answers: [], missed: null, done: { says: goneWords(nextDay(show, d.day)?.words ?? ""), due: [...new Set(asidesAt(d.reg, show, at).map(({ note }) => asideDue(note)).filter(Boolean))] } };
  const row = latest(d);
  if (!d.open) return null;
  if (row?.by_organizer === DONE && running(row, d.now)) return { ...out, state: "gone", about: asBreak(row, show).about, until: Date.parse(row.back_at) };
  // "Not here today", said by the organizer: My case has its own words for that (./organizer.ts).
  if (row?.by_organizer && running(row, d.now)) return null;
  if (row && (running(row, d.now) || overdue(row, d.now))) {
    const b = asBreak(row, show);
    const isOver = !running(row, d.now);
    const from = isOver ? d.now : b.until;
    return { ...out, state: isOver ? "overdue" : "away", about: b.about, until: b.until, stand_in: row.stand_in, more: [5, 10, 20].filter((m) => m <= room(d, row, from)), answers: answersTo(d, row) };
  }
  if (row?.ended_by === "tap" && !row.demo) out.back = true;
  const end = row ? row.ended_at ?? row.back_at : "";
  if (row && !row.read_at && d.now - Date.parse(end) < 60 * MIN) out.missed = missedDuring(d, row, end);
  // They may have been there all the time.
  if (row?.by_organizer && (row.by_organizer === DONE || !out.missed?.length)) out.missed = null;
  const spare = Math.floor(MAX_AWAY_DAY - used(d));
  if (ownBreaks(d).length >= MAX_AWAYS_DAY || spare < AWAY_CHOICES[0]) {
    out.closed = "You have been away a lot today, so your booth stays open on ShowSwap until tomorrow. Put a note on the table if you have to go.";
  } else if (d.left < AWAY_CHOICES[0]) out.closed = "The doors are about to close.";
  else out.forecast = forecast(duesAt(d.reg, show, d.day, d.now), d.minute, Math.min(spare, d.left));
  return out;
}

export interface TapResult { ok: true; /** Something the vendor should know about it. */ note?: string }

/**
 * Vendor only. One tap from one of their phones, applied as of when it was tapped: a phone in a dead zone sends it later. Safe to send twice.
 * Of two phones the later tap counts, and an old one that arrives after it changes nothing.
 */
export function tapAway(userId: number, showId: number, tap: AwayTap, at: Clock = new Date()): TapResult {
  assertActive(userId);
  return tx(() => {
    const d = dayOf(userId, showId, at);
    const { show, reg, now, day } = d;
    const db = getDb();
    const when = now - Math.min(Math.max(0, tap.ageMs || 0), MAX_LATE_MS);
    const name = tap.tap.slice(0, 60);
    let row = latest(d);
    if (row && name && row.last_tap === name) return { ok: true };
    if (row?.by_organizer === DONE && running(row, now) && tap.op !== "read" && tap.op !== "back") {
      return tap.op === "done" ? { ok: true } : { ok: true, note: "You are done for today. Tap “I’m back” first." };
    }
    if (tap.op === "stay") {
      lastAnswered(d.reg.id);
      return { ok: true };
    }
    if (tap.op === "done") return goHome(d, tap, at, name);
    if (row?.by_organizer && running(row, now) && tap.op !== "read" && tap.op !== "back") {
      // Whoever steps away from the table is at the table.
      if (when < Date.parse(row.started_at)) return { ok: true, note: "The organizer said after that tap that you are not here today, so it changed nothing." };
      const said = { ended_at: iso(when), ended_by: "tap" as const };
      endRow(row, said.ended_by, said.ended_at);
      row = Object.assign(row, said);
    }
    const on = row && running(row, now);
    const over = row && overdue(row, now);

    if (tap.op === "read") {
      if (row && !on) db.prepare("UPDATE booth_breaks SET read_at = ? WHERE id = ?").run(iso(now), row.id);
      return { ok: true };
    }
    if (tap.op === "back") {
      if (!row || (!on && !over) || when < Date.parse(row.started_at)) return { ok: true };
      write(row);
      if (row.ended_at === null) endRow(row, "tap", iso(Math.min(when, Date.parse(row.back_at))));
      if (row.by_organizer === DONE) for (const id of holdersAt(reg.id).keys()) db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?").run(id, `away:${row.id}:gone`);
      // It ended by itself; now it has been said as well, and nobody is asked again.
      db.prepare("UPDATE booth_breaks SET ended_by = 'tap', last_tap = ? WHERE id = ?").run(name, row.id);
      return { ok: true };
    }
    if (tap.op === "who") {
      if (!row || !on) throw new ValidationError("You are not away any more");
      const who = String(tap.name ?? "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();
      if (who.length > MAX_STAND_IN) throw new ValidationError(`Keep the name under ${MAX_STAND_IN} characters`);
      if (/https?:|www\.|@|\d{5}/i.test(who)) throw new ValidationError("Just a name, please: who is at your table?");
      write(row);
      db.prepare("UPDATE booth_breaks SET stand_in = ?, last_tap = ? WHERE id = ?").run(who, name, row.id);
      return { ok: true };
    }

    if (tap.op === "more") {
      if (![5, 10, 20].includes(tap.minutes)) throw new ValidationError("Choose how much longer");
      if (!row || (!on && !over)) throw new ValidationError("You are marked as back at your table. Tap “Stepping away” to leave again");
      const from = Math.max(Date.parse(row.back_at), when);
      if (tap.minutes > room(d, row, from)) throw new ValidationError(`That is longer than one break can be. Up to ${MAX_AWAY} minutes at a time, ${spanText(MAX_AWAY_DAY)} in a day, and not past closing`);
      write(row);
      db.prepare("UPDATE booth_breaks SET back_at = ?, ended_at = NULL, ended_by = '', last_tap = ? WHERE id = ?").run(iso(from + tap.minutes * MIN), name, row.id);
      tellExpected(d, row.id);
      return { ok: true };
    }

    if (!isAwayChoice(tap.minutes)) throw new ValidationError("Choose how long you will be away");
    if (showPhase(show, at) !== "live" || !d.open) throw new ValidationError("You can step away while the doors are open");
    if (row && on) throw new ValidationError(`You are already marked as away, ${backWords(asBreak(row, show).about).replace(/^./, (c) => c.toLowerCase())}. Add time if you need longer`);
    if (row?.ended_at && when < Date.parse(row.ended_at)) return { ok: true, note: "You have been back at your table since you tapped that, so nothing was changed." };
    const back = when + tap.minutes * MIN;
    if (back <= now) return { ok: true, note: "That tap arrived after your break was over, so nobody saw it." };
    if ((back - now) / MIN > d.left) throw new ValidationError(`The doors close in ${spanText(d.left)}. Choose a shorter break`);
    const spare = Math.floor(MAX_AWAY_DAY - used(d));
    if (ownBreaks(d).length >= MAX_AWAYS_DAY || spare < tap.minutes) {
      throw new ValidationError(spare >= AWAY_CHOICES[0] && ownBreaks(d).length < MAX_AWAYS_DAY ? `You have ${spare} minutes of breaks left today` : "You have been away a lot today. Your booth stays open on ShowSwap until tomorrow");
    }
    // One left open from before: its time has run out, only nobody has written that down.
    for (const r of db.prepare("SELECT * FROM booth_breaks WHERE show_vendor_id = ? AND ended_at IS NULL AND demo = 0").all(reg.id) as BreakRow[]) endRow(r, "time", r.back_at, r.day !== day);
    db.prepare("UPDATE booth_breaks SET ended_at = ?, ended_by = 'time', day = ? WHERE show_vendor_id = ? AND ended_at IS NULL").run(iso(now), day, reg.id);
    const { lastInsertRowid } = db.prepare("INSERT INTO booth_breaks (show_vendor_id, day, started_at, back_at, last_tap) VALUES (?, ?, ?, ?, ?)").run(reg.id, day, iso(when), iso(back), name);
    tellExpected(d, Number(lastInsertRowid));
    return { ok: true };
  });
}
/** Everybody who has asked for a card here or has one on hold, and which. */
function holdersAt(table: number): Map<number, string> {
  const out = new Map<number, string>();
  for (const h of holdsIn(table)) if (h.status === "pending" || h.status === "confirmed") out.set(h.requester_id, out.has(h.requester_id) ? "the cards you asked for" : `the ${h.name}`);
  return out;
}
/**
 * "Done for today". The table stays on the show with its cards, holds and number; nobody is sent there until the doors open on the next day.
 * It takes nothing from the breaks of the day. Whoever waits in the line is not left standing: the vendor says first what becomes of them.
 */
function goHome(d: Day, tap: Extract<AwayTap, { op: "done" }>, at: Clock, name: string): TapResult {
  const { show, reg, now, day } = d, db = getDb(), age = Math.max(0, tap.ageMs || 0), when = iso(now - Math.min(age, MAX_LATE_MS));
  // Kept on a phone without signal overnight, it was about yesterday.
  if (showToday(show.timezone, iso(now - age)) !== day) return { ok: true, note: "That tap was from yesterday, so it changed nothing today." };
  if (showPhase(show, at) !== "live" || doorsNow(show, at)?.state === "before") throw new ValidationError("You can say this once the doors are open");
  const last = latest(d);
  if (last?.ended_at && when < last.ended_at && !last.demo) return { ok: true, note: "You have been back at your table since you tapped that, so nothing was changed." };
  if (d.rows.filter((r) => r.by_organizer === DONE).length >= MAX_AWAYS_DAY) throw new ValidationError("You have changed this a lot today. Put a note on the table instead");
  const { waiting, called } = waitsAt(reg.id, show, at);
  if (waiting + called) {
    if (tap.line === "last") {
      setNumbers(reg.user_id, show.id, "last", at, age);
      return { ok: true, note: LAST_ONES };
    }
    if (tap.line !== "off") throw new ValidationError(waiting + called === 1 ? "Somebody has a number at your table. Say first what happens with it" : `${waiting + called} people have a number at your table. Say first what happens with them`);
    setNumbers(reg.user_id, show.id, false, at, age, "home");
  } else lastAnswered(reg.id);
  for (const r of db.prepare("SELECT * FROM booth_breaks WHERE show_vendor_id = ? AND ended_at IS NULL AND demo = 0").all(reg.id) as BreakRow[]) endRow(r, "time", r.back_at < when ? r.back_at : when, true);
  db.prepare("UPDATE booth_breaks SET ended_at = ?, ended_by = 'time', day = ? WHERE show_vendor_id = ? AND ended_at IS NULL").run(when, day, reg.id);
  const next = nextDay(show, day), back = iso(now + (24 * 60 - d.minute + (next?.minutes ?? 0)) * MIN - (now % MIN));
  const id = Number(db.prepare("INSERT INTO booth_breaks (show_vendor_id, day, started_at, back_at, last_tap, by_organizer) VALUES (?, ?, ?, ?, ?, ?)").run(reg.id, day, when, back, name, DONE).lastInsertRowid);
  const vendor = (db.prepare("SELECT name FROM users WHERE id = ?").get(reg.user_id) as { name: string }).name, who = `${vendor}${isNoBooth(reg.booth) ? "" : ` (booth ${reg.booth})`}`;
  const gone = next ? `is gone for today. Back ${next.words}` : "has gone home", holds = holdersAt(reg.id);
  const meets = new Map(expectedAt(reg, show, day).flatMap((e) => (!e.holds.length && e.minute >= d.minute ? [[e.user_id, ` You wanted to meet there at ${clockText(e.minute)}: write to them.`] as const] : [])));
  for (const user of new Set([...holds.keys(), ...meets.keys()])) {
    notify(user, {
      kind: "away", dedupeKey: `away:${id}:gone`, href: `/shows/${show.slug}/vendors/${reg.id}#away`,
      text: `${who} ${gone}.${holds.has(user) ? ` Nothing changes about ${holds.get(user)}: what is on hold stays on hold.${next ? "" : " Write to them about it."}` : ""}${meets.get(user) ?? ""}`,
    });
  }
  return { ok: true };
}

/** The demo's absence gets its times written down the moment somebody touches it. */
function write(row: BreakRow): void {
  if (row.demo) getDb().prepare("UPDATE booth_breaks SET day = ?, started_at = ?, back_at = ?, ended_at = NULL WHERE id = ?").run(row.day, row.started_at, row.back_at, row.id);
}

/** People with a confirmed time while the vendor is gone hear it, and again when the time moves. */
function tellExpected(d: Day, breakId: number): void {
  const row = getDb().prepare("SELECT * FROM booth_breaks WHERE id = ?").get(breakId) as BreakRow;
  const vendor = (getDb().prepare("SELECT name FROM users WHERE id = ?").get(d.reg.user_id) as { name: string }).name;
  const { about } = asBreak(row, d.show);
  for (const e of expectedAt(d.reg, d.show, d.day)) {
    if (!during(e, row, d.show)) continue;
    notify(e.user_id, {
      kind: "away", dedupeKey: `away:${breakId}:due:${about}:${e.holds[0] ?? e.what}`, href: `/shows/${d.show.slug}/vendors/${d.reg.id}#away`,
      text: `${vendor} has stepped away from ${isNoBooth(d.reg.booth) ? "the table" : `booth ${d.reg.booth}`} and is back about ${about}. ${e.holds.length ? `You said “${e.said}” for ${e.what}. It stays held: say whether you wait or come later.` : `You meet there at ${clockText(e.minute)} for ${e.what === "your three-way trade" ? "the three-way trade" : e.what}.`}`,
    });
  }
}

interface PersonRow { user_id: number; name: string; came_at: string | null; came_for: string; answer: "" | "wait" | "later"; eta: string | null; /** The cards of this table they asked for, as a JSON list of names. */ asked_for: string; known: boolean }
function peopleOf(d: Day, row: BreakRow): PersonRow[] {
  const expected = new Set(expectedAt(d.reg, d.show, d.day).map((e) => e.user_id));
  const rows = getDb()
    .prepare(
      `SELECT p.*, u.name AS name, (SELECT r.eta FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id WHERE sc.show_vendor_id = ? AND r.requester_id = p.user_id
         AND r.status IN ('pending','confirmed') ORDER BY r.status, r.updated_at DESC LIMIT 1) AS eta,
         (SELECT json_group_array(c.name) FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN cards c ON c.id = sc.card_id
          WHERE sc.show_vendor_id = ? AND r.requester_id = p.user_id AND r.status IN ('pending','confirmed')) AS asked_for
       FROM booth_break_people p JOIN users u ON u.id = p.user_id WHERE p.break_id = ? ORDER BY p.came_at, p.user_id`,
    )
    .all(row.show_vendor_id, row.show_vendor_id, row.id) as Omit<PersonRow, "known">[];
  // Someone the vendor knows already: they hold a card for them, have been asked to, or meet them here.
  return rows.map((p) => ({ ...p, known: p.eta !== null || expected.has(p.user_id) }));
}
function answersTo(d: Day, row: BreakRow): string[] {
  return peopleOf(d, row).filter((p) => p.answer).map((p) => (p.answer === "wait" ? `${p.name} waits for you.` : `${p.name} comes later: “${p.eta}”.`));
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Only what ShowSwap saw. People without an agreement with this vendor are a number. */
function missedDuring(d: Day, row: BreakRow, end: string): string[] {
  const people = peopleOf(d, row);
  const out: string[] = [];
  const cards = (list: PersonRow[]) => {
    const n = new Map<string, number>();
    for (const p of list) for (const c of new Set(JSON.parse(p.came_for) as string[])) n.set(c, (n.get(c) ?? 0) + 1);
    const top = [...n].sort((a, b) => b[1] - a[1]).map(([c]) => `the ${c}`);
    return top.length ? ` for ${joinNames(top.length > 3 ? [...top.slice(0, 2), "other cards"] : top)}` : "";
  };
  const came = people.filter((p) => p.came_at);
  // With a name, only what they asked this vendor for: what else is on somebody's want list, vendors never hear with who.
  const toldOf = (p: PersonRow): PersonRow => {
    const theirs = new Set(JSON.parse(p.asked_for) as string[]);
    return { ...p, came_for: JSON.stringify((JSON.parse(p.came_for) as string[]).filter((c) => theirs.has(c))) };
  };
  for (const p of came.filter((c) => c.known)) out.push(`${p.name} came by${cards([toldOf(p)])}.`);
  const others = came.filter((c) => !c.known);
  if (others.length) out.push(`${plural(others.length, out.length ? "other person" : "person", out.length ? "other people" : "people")} came by${cards(others)}.`);
  const asked = getDb()
    .prepare(
      `SELECT u.name AS person, c.name AS card FROM show_cards sc JOIN reservations r ON r.show_card_id = sc.id JOIN users u ON u.id = r.requester_id JOIN cards c ON c.id = sc.card_id
       WHERE sc.show_vendor_id = ? AND r.status = 'pending' AND r.created_at >= ? AND r.created_at <= ? ORDER BY r.id`,
    )
    .all(row.show_vendor_id, row.started_at, end) as { person: string; card: string }[];
  if (asked.length === 1) out.push(`${asked[0].person} asked you to hold the ${asked[0].card}.`);
  else if (asked.length) out.push(`${asked.length} people asked you to hold cards: ${joinNames(asked.length > 3 ? [...asked.slice(0, 2).map((a) => `the ${a.card}`), "more"] : asked.map((a) => `the ${a.card}`))}.`);
  out.push(...answersTo(d, row));
  return out;
}

// ---------------------------------------------------------------- everybody else

export interface VisitorAway extends BoothBreak {
  /** They asked to hear when the vendor is back. */
  reminded: boolean;
  /** They have a confirmed time during it. */
  mine: MyTime | null;
}
export interface MyTime {
  /** "You said “around 2” for the Gengar." */
  text: string;
  answer: "" | "wait" | "later";
  /** "2:45": the time offered for coming later. Null for a meeting of several people, and when the day has no room for it. */
  later: string | null;
}

/** What one visitor sees at an empty table. Null when the vendor is there. */
export function awayFor(userId: number | null, showId: number, showVendorId: number, at: Clock = new Date()): VisitorAway | null {
  const show = getShow(showId);
  const b = show && breakAt(show, showVendorId, at);
  if (!show || !b) return null;
  if (userId === null) return { ...b, reminded: false, mine: null };
  const p = getDb().prepare("SELECT remind_at, answer FROM booth_break_people WHERE break_id = ? AND user_id = ?").get(b.id, userId) as { remind_at: string | null; answer: MyTime["answer"] } | undefined;
  const { row, reg } = load(b.id);
  const e = expectedAt(reg, show, showToday(show.timezone, at)).find((x) => x.user_id === userId && during(x, real(row, show, ms(at)), show));
  const answer = p?.answer ?? "";
  const later = e?.holds.length ? laterTime(show, b, at) : null;
  const mine = e ? { text: e.holds.length ? `You said “${e.said}” for ${e.what}. It stays held for you.` : `You meet here at ${clockText(e.minute)} for ${e.what === "your three-way trade" ? "the three-way trade" : e.what}.`, answer, later: later === null ? null : clockText(later) }
    // Their answer moved the time out of the absence.
    : answer === "later" ? { text: "You said you come later. They can see that.", answer, later: null } : null;
  return { ...b, reminded: Boolean(p?.remind_at), mine };
}
function load(breakId: number): { row: BreakRow; reg: ShowVendor } {
  const row = getDb().prepare("SELECT * FROM booth_breaks WHERE id = ?").get(breakId) as BreakRow;
  return { row, reg: getDb().prepare("SELECT * FROM show_vendors WHERE id = ?").get(row.show_vendor_id) as ShowVendor };
}
/** Half an hour after they are back, and with time left to talk before the doors close. */
function laterTime(show: Show, b: BoothBreak, at: Clock): number | null {
  const minute = Math.ceil((b.minute + 30) / 15) * 15;
  const doors = doorsNow(show, at);
  return minute + 15 <= (doors?.closes ?? 22 * 60) ? minute : null;
}
/** Data-layer use (./walk): has this person asked to hear when the vendor is back? */
export function reminded(userId: number, breakId: number): boolean {
  return getDb().prepare("SELECT 1 FROM booth_break_people WHERE break_id = ? AND user_id = ? AND remind_at IS NOT NULL").get(breakId, userId) !== undefined;
}
const NOT_AWAY = "They are back at their table already";

/** "Tell me when they are back." */
export function remindWhenBack(userId: number, showId: number, showVendorId: number, on: boolean, at: Clock = new Date()): void {
  assertActive(userId);
  const show = getShow(showId);
  const b = show && breakAt(show, showVendorId, at);
  if (!b) throw new ValidationError(NOT_AWAY);
  if (on && !hasReturn(b.about)) throw new ValidationError("The show is over for them. Write to them instead");
  if (load(b.id).reg.user_id === userId) throw new NotAllowedError("This is your own table");
  getDb()
    .prepare("INSERT INTO booth_break_people (break_id, user_id, remind_at) VALUES (?, ?, ?) ON CONFLICT (break_id, user_id) DO UPDATE SET remind_at = excluded.remind_at")
    .run(b.id, userId, on ? iso(b.until) : null);
}

/** Somebody the vendor expected says whether they wait. Coming later writes the new time on their reservation, where the vendor and the walk read it. */
export function answerAway(userId: number, showId: number, showVendorId: number, answer: "wait" | "later", at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const show = getShow(showId);
    const b = show && breakAt(show, showVendorId, at);
    if (!show || !b) throw new ValidationError(NOT_AWAY);
    const { row, reg } = load(b.id);
    const day = showToday(show.timezone, at);
    const e = expectedAt(reg, show, day).find((x) => x.user_id === userId && during(x, real(row, show, ms(at)), show));
    if (!e) throw new NotFoundError("You have no time with them while they are away");
    const db = getDb();
    if (answer === "later") {
      const later = e.holds.length ? laterTime(show, b, at) : null;
      if (later === null) throw new ValidationError("There is not enough of the day left for that. Message them instead");
      // With the day, so that it means the same tomorrow.
      const weekday = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
      const eta = `${weekday} after ${clockText(later)}`;
      for (const id of e.holds) db.prepare("UPDATE reservations SET eta = ?, updated_at = ? WHERE id = ? AND requester_id = ? AND status = 'confirmed'").run(eta, iso(ms(at)), id, userId);
    }
    db.prepare("INSERT INTO booth_break_people (break_id, user_id, answer) VALUES (?, ?, ?) ON CONFLICT (break_id, user_id) DO UPDATE SET answer = excluded.answer").run(b.id, userId, answer);
  });
}

/** Data-layer use (./walk): this person says they are standing at the table. `cards`: what they came for. */
export function noteCame(userId: number, breakId: number, cards: readonly string[], at: Clock): void {
  const { reg } = load(breakId);
  if (reg.user_id === userId) return;
  getDb()
    .prepare("INSERT INTO booth_break_people (break_id, user_id, came_at, came_for) VALUES (?, ?, ?, ?) ON CONFLICT (break_id, user_id) DO UPDATE SET came_at = COALESCE(came_at, excluded.came_at), came_for = excluded.came_for")
    .run(breakId, userId, iso(ms(at)), JSON.stringify(cards.slice(0, 5)));
}

/** Absences whose time is up: written down, and whoever asked is told. Run after a page of the show has gone out. */
export function sweepBreaks(showId: number, at: Clock = new Date()): void {
  const rows = kept<BreakRow>("SELECT b.* FROM show_vendors sv JOIN booth_breaks b ON b.show_vendor_id = sv.id WHERE sv.show_id = ? AND b.ended_at IS NULL", showId)
    .filter((b) => b.demo || b.back_at <= iso(ms(at)));
  if (!rows.length) return;
  const show = getShow(showId)!;
  const doors = doorsNow(show, at);
  const hush = !doors || doors.state === "closed";
  tx(() => {
    for (const row of rows) {
      if (row.demo) tellWaiting(row, false, iso(ms(at)));
      else endRow(row, "time", row.back_at, hush || (row.day !== doors.day && (row.by_organizer !== DONE || doors.state === "before" || doors.opens === null)));
    }
  });
}
