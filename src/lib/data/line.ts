// "Take a number". A visitor takes one at a busy table and goes on looking; whoever is behind the table says "I'm free", and the next one
// is called. The phones only see numbers: no name ever leaves this file, not even toward the vendor.
// - One row for each table with a line (table_lines). A table without one costs a page nothing.
// - What ends by the clock (a call nobody came for, a line nobody calls, closing time) is written down by settle() whenever anybody looks at
//   the line, and each row says when that is due. Nothing runs by itself, with one exception: while somebody waits whose phone rings
//   (./ring.ts), the server looks at that time.
// - Two people pressing at once: every change is one transaction, and a call names the number it is meant for.
import { NOT_TODAY, isNotToday } from "@/lib/away";
import { clockText } from "@/lib/clock";
import { getDb, kept } from "@/lib/db";
import { isNoBooth, boothIndex, matchBooths } from "@/lib/floormap";
import { cardTitle, showPhase, showToday, type Clock } from "@/lib/format";
import {
  BACK_MIN, COMING_MIN, IN_USE_MIN, KEEP_MIN, LAST_MINUTES, LATE_FREE_MIN, MANY_MISSED, MAX_AT_TABLE, MAX_A_DAY, MAX_OPEN, MAX_WAITING, STILL_FREE_MIN, UNDO_MIN, aboutWait, keepMinutes, quietAfter, waitingWords,
  type LineHere, type MyLine, type MyNumber, type TableLine, type Told,
} from "@/lib/line/words";
import { SAID } from "@/lib/ring/words";
import { waysFrom } from "@/lib/route/say";
import { stepsFrom } from "@/lib/route/steps";
import type { Show, ShowVendor } from "@/lib/types";
import { backOn, breakAt, tapAway } from "./away";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { helpsAt } from "./helping";
import { isDemoAccount } from "./leave-account";
import { doorsNow } from "./hours";
import { getShowMap } from "./maps";
import { lineMoved, stirTable, type WaitsHere } from "./news";
import { boothWas } from "./moved";
import { notify } from "./notifications";
import { getCaseEntry } from "./case";
import { anyRinger, isRinger, ring } from "./ring";
import { getShow } from "./shows";
import { assertActive, closedTo } from "./standing";
import { tx } from "./util";
import { minuteAt } from "./walk";

type End = "off" | "quiet" | "closed" | "gone";
interface LineRow {
  show_vendor_id: number; day: string; v: number; last: number; waiting: number; called: number; calls: number; gap: number; since: string; free_at: string; due_at: string; missed: string;
  /** "lapsed": "last", and then nobody called them for a long time. For the vendor it is "quiet", for whoever comes it stays "last". */
  off: "" | "vendor" | "last" | "quiet" | "lapsed"; off_at: string; last_tap: string; demo: string; by_hand: number; feet: string;
}
/**
 * A number given at the table to somebody without a phone. It stands in the row of the table and nowhere else: there is nobody it belongs to, so
 * no other part of the site can take it for a person. `t`: the tap it was given with. `at`, `keep`: once it is called.
 */
interface Foot { n: number; t: string; at?: string; keep?: string }
interface Place {
  id: number; show_vendor_id: number; user_id: number; day: string; number: number; pos: number; state: "waiting" | "called" | "served" | "passed" | "left" | End;
  taken_at: string; called_at: string; keep_until: string; coming: number; again: number; show_card_id: number | null; unheard: number; ended_at: string;
}
/** So many times the limits of a day for the demo's shared accounts. */
const DEMO_TIMES = 10;
type Reg = Pick<ShowVendor, "id" | "user_id" | "booth">;

const MIN = 60_000, DAY = 24 * 60 * MIN;
const all = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).all(...params) as T[];
const one = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const run = (sql: string, ...params: (string | number | null)[]) => getDb().prepare(sql).run(...params);
const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const iso = (t: number) => new Date(t).toISOString();
const since = (t: string, now: number) => (t ? Math.floor((now - Date.parse(t)) / MIN) : 0);
const nameOf = (userId: number) => one<{ name: string }>("SELECT name FROM users WHERE id = ?", userId)?.name ?? "This table";
const placesIn = (table: number, state: "waiting" | "called") => all<Place>("SELECT * FROM line_places WHERE show_vendor_id = ? AND state = ? ORDER BY pos", table, state);
const footOf = (row: Pick<LineRow, "feet">): Foot[] => (row.feet ? (JSON.parse(row.feet) as Foot[]) : []);
/** Those who stand in the line now. When it was all called off, they stay written down for a while, for the vendor's "Give numbers again". */
const afoot = (row: LineRow): Foot[] => (sentOff(row) ? [] : footOf(row));
const sentOff = (row: LineRow) => row.off === "vendor" || row.off === "quiet" || row.off === "lapsed";
const setFeet = (row: LineRow, feet: Foot[]): LineRow => ({ ...row, feet: JSON.stringify(feet) });
const regOf = (table: number) => one<Reg & { show_id: number; removed_at: string }>("SELECT id, user_id, booth, show_id, removed_at FROM show_vendors WHERE id = ?", table);
const where = (booth: string) => (isNoBooth(booth) ? "" : ` (booth ${booth})`);

// ---------------------------------------------------------------- the row, and what ends by the clock

/** The demo's line moves on this often while a visitor waits in it. */
const DEMO_STEP_MS = 30_000, DEMO_REST_MIN = 10;

const fresh = (table: number, day: string, old?: LineRow): LineRow => ({
  show_vendor_id: table, day, v: (old?.v ?? 0) + 1, last: 0, waiting: 0, called: 0, calls: 0, gap: 0, since: "", free_at: "", due_at: "", missed: "", off: "", off_at: "", last_tap: "", demo: old?.demo ?? "", by_hand: 0, feet: "",
});
/**
 * The tables that have a row, read once. Even looking for a row that is not there counts as one read, and every page of a case would do it.
 * On globalThis, like the database: pages and routes have copies of this file. A table that is in it and has no row any more costs one read.
 */
const g = globalThis as { __showswapLines?: { db: unknown; tables: Set<number> } };
function withLine(): Set<number> {
  const db = getDb();
  if (g.__showswapLines?.db !== db) g.__showswapLines = { db, tables: new Set(all<{ id: number }>("SELECT show_vendor_id AS id FROM table_lines").map((r) => r.id)) };
  return g.__showswapLines!.tables;
}
const rowOf = (table: number) => (withLine().has(table) ? one<LineRow>("SELECT * FROM table_lines WHERE show_vendor_id = ?", table) : undefined);
/** The line of a table today, settled, or null where there is none. */
function lineRow(table: number, show: Show, at: Clock): LineRow | null {
  const row = rowOf(table);
  if (!row || showPhase(show, at) !== "live") return null;
  const day = showToday(show.timezone, at), now = ms(at);
  if (row.demo && (row.day !== day || row.off === "quiet" || row.off === "lapsed" || (!row.waiting && !row.called && !row.off && since(row.since, now) >= DEMO_REST_MIN))) return tx(() => demoAgain(row, day, now));
  if (row.day !== day) return null;
  // Only its own three people wait: it looks as if the last call had been a minute ago, and nothing is written.
  if (row.demo && !row.by_hand && !row.due_at) return { ...row, since: iso(now), free_at: iso(now - MIN) };
  return row.due_at && row.due_at <= iso(now) ? tx(() => settle(row, show, at)) : row;
}

/** Counts again, works out what is due next, and writes the row down with one update. */
function save(row: LineRow, show: Show, at: Clock): LineRow {
  const open = all<{ state: string; n: number; keep: string }>("SELECT state, COUNT(*) AS n, MIN(keep_until) AS keep FROM line_places WHERE show_vendor_id = ? AND state IN ('waiting','called') GROUP BY state", row.show_vendor_id);
  const feet = afoot(row), kept = [...open.filter((o) => o.state === "called").map((o) => o.keep), ...feet.flatMap((f) => f.keep ?? [])].sort()[0], closes = doorsNow(show, at)?.closes_at;
  const count = (state: string) => (open.find((o) => o.state === state)?.n ?? 0) + feet.filter((f) => (state === "called") === Boolean(f.at)).length, waiting = count("waiting"), called = count("called");
  const due = [kept && Date.parse(kept), waiting && row.since && Date.parse(row.since) + (demoWaits(row) ? DEMO_STEP_MS : quietAfter(row.calls).end * MIN), (waiting || called) && closes].filter((d): d is number => typeof d === "number" && d > 0);
  const next: LineRow = { ...row, v: row.v + 1, waiting, called, due_at: due.length ? iso(Math.min(...due)) : "" };
  const keys = Object.keys(next) as (keyof LineRow)[], rest = keys.filter((k) => k !== "show_vendor_id");
  run(`INSERT INTO table_lines (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")}) ON CONFLICT (show_vendor_id) DO UPDATE SET ${rest.map((k) => `${k} = excluded.${k}`).join(", ")}`, ...keys.map((k) => next[k]));
  withLine().add(row.show_vendor_id);
  ringNext(next);
  lineMoved(row.show_vendor_id);
  return next;
}
/** For the phones that ring: whoever is first now, and when this line moves on by the clock. */
function ringNext(row: LineRow): void {
  if (!row.waiting && !row.called || !anyRinger()) return;
  const open = all<Pick<Place, "id" | "user_id" | "state" | "pos">>("SELECT id, user_id, state, pos FROM line_places WHERE show_vendor_id = ? AND state IN ('waiting','called') ORDER BY state, pos", row.show_vendor_id), first = open.find((p) => p.state === "waiting");
  if (first && !footBefore(row, first.pos)) ring(first.user_id, `line:${first.id}`, "line", first.id);
  const who = row.due_at && open.find((p) => isRinger(p.user_id));
  if (who) ring(who.user_id, `due:${row.show_vendor_id}`, "due", row.show_vendor_id, { at: Date.parse(row.due_at) });
}
/** That time has come (./ring-send.ts). */
export function lineByClock(table: number, at: Clock): void {
  const reg = regOf(table), show = reg && getShow(reg.show_id), row = show && rowOf(table);
  if (!row) return;
  if (row.due_at > iso(ms(at))) ringNext(row);
  else lineRow(table, show, at);
}

/** The break at a table now, or when the last one ended. Somebody who waits is not made to pay for it. */
function absence(table: number, show: Show, at: Clock): { until: number; ended: number; today?: boolean } {
  const b = breakAt(show, table, at);
  if (b) return { until: b.until, ended: 0, today: isNotToday(b) };
  const last = one<{ t: string }>("SELECT COALESCE(ended_at, back_at) AS t FROM booth_breaks WHERE show_vendor_id = ? AND day = ? AND demo = 0 ORDER BY id DESC LIMIT 1", table, showToday(show.timezone, at));
  return { until: 0, ended: last ? Date.parse(last.t) : 0 };
}

function settle(was: LineRow, show: Show, at: Clock): LineRow {
  const now = ms(at), table = was.show_vendor_id;
  let row = was;
  if (doorsNow(show, at)?.state === "closed") return end(row, show, "closed", at);
  const gone = absence(table, show, at);
  if (demoWaits(row) && !gone.today) row = demoSteps(row, show, now);
  for (const p of placesIn(table, "called")) {
    const keep = Math.max(Date.parse(p.keep_until), gone.until ? gone.until + COMING_MIN * MIN : gone.ended > Date.parse(p.called_at) ? gone.ended + COMING_MIN * MIN : 0);
    if (keep > now) { if (iso(keep) !== p.keep_until) run("UPDATE line_places SET keep_until = ? WHERE id = ?", iso(keep), p.id); continue; }
    run("UPDATE line_places SET state = 'passed', unheard = 0, ended_at = ? WHERE id = ?", iso(keep), p.id);
    if (p.called_at >= row.free_at) row = { ...row, missed: `${p.number}:passed` };
    // The same alert says how it went: nobody is rung twice for one call.
    tell(p, show, `It was number ${p.number}’s turn at {vendor} at ${timeOf(show, p.called_at)}. Been there? Then all is well.${p.again ? "" : " Missed it? You can get back near the front, once."}`, "called");
  }
  for (const f of footOf(row)) {
    if (!f.at) continue;
    const keep = Math.max(Date.parse(f.keep!), gone.until ? gone.until + COMING_MIN * MIN : gone.ended > Date.parse(f.at) ? gone.ended + COMING_MIN * MIN : 0);
    row = setFeet(row, footOf(row).flatMap((x) => (x.n !== f.n ? x : keep > now ? { ...x, keep: iso(keep) } : [])));
    if (keep <= now && f.at >= row.free_at) row = { ...row, missed: `${f.n}:passed` };
  }
  if (gone.ended > Date.parse(row.since || iso(0))) row = { ...row, since: iso(gone.ended) };
  // They said when they are back: the time until then does not count.
  if (gone.until) row = { ...row, since: iso(now) };
  else if (row.waiting && !demoWaits(row) && since(row.since, now) >= quietAfter(row.calls).end) return end({ ...row, off: row.off === "last" ? "lapsed" : "quiet", off_at: iso(now) }, show, "quiet", at);
  return save(row, show, at);
}

/**
 * The organizer says that nobody is at this table today (./organizer.ts). Whoever was just called has nobody to go to: they are first
 * again, and the line stands still like in any break. Returns everybody who waits.
 */
export function lineAtNobody(table: number, show: Show, at: Clock): number[] {
  const row = lineRow(table, show, at);
  if (!row || !row.waiting && !row.called) return [];
  if (row.called) {
    // The next call of theirs is news again.
    for (const p of placesIn(table, "called")) run("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?", p.user_id, `line:${p.id}@${p.taken_at}:called${p.again}`);
    run("UPDATE line_places SET state = 'waiting', coming = 0, called_at = '', keep_until = '' WHERE show_vendor_id = ? AND state = 'called'", table);
    save(setFeet({ ...row, missed: "" }, footOf(row).map(({ n, t }) => ({ n, t }))), show, at);
  }
  return placesIn(table, "waiting").map((p) => p.user_id);
}

/** A tap that waited for a signal overnight was about yesterday's line. */
const ofToday = (show: Show, at: Clock, ageMs: number) => showToday(show.timezone, at) === showToday(show.timezone, new Date(ms(at) - Math.max(0, ageMs || 0)));

/** The vendor went home ("Done for today"). In the table it is `off`, like "No numbers today". */
const HOME = "{vendor} is done for today, so the numbers there have ended";
const WHY: Record<End, string> = {
  off: "{vendor} gives no more numbers today. You can still walk up to the table",
  quiet: "Nobody was called at {vendor} for a long time, so the numbers there have ended. Walk over and look: it may be quiet by now",
  closed: "The doors are closed, so the numbers for today at {vendor} have ended",
  gone: "{vendor} is not at this show any more, so the numbers there have ended",
};
/** Everybody who still waits hears that it is over, and why. */
function end(row: LineRow, show: Show, why: End, at: Clock, words = WHY[why]): LineRow {
  const open = [...placesIn(row.show_vendor_id, "waiting"), ...placesIn(row.show_vendor_id, "called")];
  for (const p of open) finish(p, why, at);
  for (const p of open) if (why !== "closed") tell(p, show, `${words}.`, "over", why === "gone" ? `/shows/${show.slug}` : undefined);
  // Nobody can tell the others but the vendor, who reads which numbers those are.
  return save(sentOff(row) || !row.feet ? row : setFeet(row, []), show, at);
}
const finish = (p: Place, state: Place["state"], at: Clock) => run("UPDATE line_places SET state = ?, unheard = 0, ended_at = ? WHERE id = ?", state, iso(ms(at)), p.id);
const said = (words: string, reg: Reg) => words.replace("{vendor}", () => `${nameOf(reg.user_id)}${where(reg.booth)}`);
function tell(p: Place, show: Show, words: string, about: "called" | "over", href?: string): void {
  const reg = regOf(p.show_vendor_id);
  if (reg) notify(p.user_id, { kind: "line", dedupeKey: `line:${p.id}@${p.taken_at}:${about}${about === "called" ? p.again : ""}`, href: href ?? `/shows/${show.slug}/vendors/${reg.id}#number`, text: said(words, reg) });
  // The row of this place goes with the table, so what the phone says is written now.
  if (reg && href) ring(p.user_id, `line:${p.id}`, "said", p.id, { hint: JSON.stringify({ show: show.id, line: true, ...SAID.lineOver(p.number, reg.booth), u: href }) });
  else if (reg) ring(p.user_id, `line:${p.id}`, "line", p.id);
}
const timeOf = (show: Show, at: string) => clockText(minuteAt(show, at));

// ---------------------------------------------------------------- the demo's line: three people who are always there

const demoIds = (row: LineRow) => (row.demo ? (JSON.parse(row.demo) as number[]) : []);
/** A visitor waits in it and nobody at the table has touched it: then the clock calls. */
const demoWaits = (row: LineRow) => row.demo !== "" && !row.by_hand && all<{ id: number }>("SELECT user_id AS id FROM line_places WHERE show_vendor_id = ? AND state = 'waiting'", row.show_vendor_id).some((p) => !demoIds(row).includes(p.id));
/** The demo's seed (src/lib/demo/seed.ts). Once. */
export function demoLineAt(table: number, people: readonly number[]): void {
  run("INSERT OR IGNORE INTO table_lines (show_vendor_id, day, demo) VALUES (?, '', ?)", table, JSON.stringify(people));
  withLine().add(table);
}
function demoAgain(old: LineRow, day: string, now: number): LineRow {
  const ids = demoIds(old), last = old.day === day ? old.last : 3, row = { ...fresh(old.show_vendor_id, day, old), last: last + ids.length, waiting: ids.length, calls: 3, gap: 60, since: iso(now), free_at: iso(now - MIN) };
  run("DELETE FROM line_places WHERE show_vendor_id = ? AND (day <> ? OR user_id IN (SELECT value FROM json_each(?)))", old.show_vendor_id, day, old.demo);
  ids.forEach((id, i) => run("INSERT INTO line_places (show_vendor_id, user_id, day, number, pos, state, taken_at) VALUES (?, ?, ?, ?, ?, 'waiting', ?)", old.show_vendor_id, id, day, last + 1 + i, last + 1 + i, iso(now - (12 - 3 * i) * MIN)));
  const keys = Object.keys(row).filter((k) => k !== "show_vendor_id") as (keyof LineRow)[];
  run(`UPDATE table_lines SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE show_vendor_id = ?`, ...keys.map((k) => row[k]), old.show_vendor_id);
  return row;
}
function demoSteps(was: LineRow, show: Show, now: number): LineRow {
  let row = was;
  for (let t = Date.parse(row.since) + DEMO_STEP_MS; t <= now && demoWaits(row); t += DEMO_STEP_MS) row = callFirst(row, show, t, now);
  return row;
}

// ---------------------------------------------------------------- the visitor

/** Said to everybody a table does not give numbers to, whatever the reason: nobody learns that somebody blocked them. */
const noNumbers = (vendor: string) => `${vendor} gives no numbers today. You can still walk up to the table`;
interface At { show: Show; reg: Reg; row: LineRow | null }
function tableAt(table: number, at: Clock): At {
  const reg = regOf(table), show = reg && getShow(reg.show_id);
  if (!reg || !show || reg.removed_at) throw new NotFoundError("That table is not at this show any more");
  return { show, reg, row: lineRow(table, show, at) };
}
const openHere = (userId: number, table: number, day: string) => one<Place>("SELECT * FROM line_places WHERE user_id = ? AND show_vendor_id = ? AND day = ? AND state IN ('waiting','called')", userId, table, day);

/** "No new numbers": whoever has one is still called, and nobody new is taken after that either, until they give numbers again. */
const lastOnes = (row: LineRow) => row.off === "last" || row.off === "lapsed", stillCalled = (row: LineRow) => row.waiting + row.called > 0;
/** Why a table gives no number now, or "". Without what it takes a look at the person to know. */
function whyNot({ show, reg, row }: At, at: Clock, empty = () => breakAt(show, reg.id, at) !== null): string {
  const doors = doorsNow(show, at);
  if (!doors) return "Numbers are for while the show is on";
  if (doors.state === "before") return "The doors are not open yet";
  if (doors.state === "closed" || (doors.left ?? DAY) < LAST_MINUTES) return "The doors are about to close, so there are no new numbers. Walk up to the table now";
  if (row && lastOnes(row)) return `${nameOf(reg.user_id)} gives no numbers today any more. They ${stillCalled(row) ? "only call the last ones now" : "take nobody new"}`;
  if (row?.off) return noNumbers(nameOf(reg.user_id));
  if ((row?.waiting ?? 0) >= MAX_WAITING) return `${MAX_WAITING} people are waiting there already. Come by later`;
  return empty() ? "Nobody is at that table just now. Its page can remind you when they are back" : "";
}

/** One number at one table. Asked for again, on a second phone or by a second tap, it is the same one. */
export function takeNumber(userId: number, table: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const t = tableAt(table, at), { show, reg } = t, day = showToday(show.timezone, at), now = ms(at);
    if (reg.user_id === userId) throw new NotAllowedError("This is your own table");
    if (openHere(userId, table, day)) return;
    const why = whyNot(t, at);
    if (why) throw new ValidationError(why);
    if (closedTo(userId).has(reg.user_id)) throw new ValidationError(noNumbers(nameOf(reg.user_id)));
    if (helpsAt(userId, show, at).includes(table)) throw new NotAllowedError("You help at this table");
    settleOthers(userId, at);
    // The demo's accounts are everybody's: what one visitor took must not be the end of it for the next.
    const times = isDemoAccount(one<{ email: string }>("SELECT email FROM users WHERE id = ?", userId)!.email) ? DEMO_TIMES : 1;
    const mine = all<Place>("SELECT * FROM line_places WHERE user_id = ? AND day = ?", userId, day), open = mine.filter((p) => p.state === "waiting" || p.state === "called").length;
    if (mine.filter((p) => p.show_vendor_id === table).length >= MAX_AT_TABLE * times) throw new ValidationError(`You had ${MAX_AT_TABLE} numbers here today. Walk up to the table instead`);
    if (mine.length >= MAX_A_DAY * times) throw new ValidationError(`You had ${MAX_A_DAY} numbers today, and there are no more. You can still walk up to any table`);
    if (mine.filter((p) => p.state === "passed" && !p.coming).length >= MANY_MISSED * times && open) throw new ValidationError("You missed a few calls today, so it is one number at a time. Give the other one up first");
    if (open >= MAX_OPEN) throw new ValidationError(`You have ${MAX_OPEN} numbers already. Give one up to take this one`);
    const row = t.row ?? newDay(table, day), n = row.last + 1, first = !one("SELECT 1 FROM line_places WHERE show_vendor_id = ? AND day = ? LIMIT 1", table, day);
    const place = run("INSERT INTO line_places (show_vendor_id, user_id, day, number, pos, state, taken_at) VALUES (?, ?, ?, ?, ?, 'waiting', ?)", table, userId, day, n, n, iso(now));
    // The clock of a line begins with the first who waits in it, not with the last call an hour ago.
    save({ ...row, last: n, since: row.waiting && row.since ? row.since : iso(now), missed: row.waiting ? row.missed : "" }, show, at);
    if (first) notify(reg.user_id, { kind: "line", dedupeKey: `line:${table}:${day}@${iso(now)}`, href: `/my-shows/${show.slug}#line`, text: "Somebody took a number at your table, because it is busy. When you are free, tap “I’m free” on My case and say the number out loud." });
    if (!row.waiting && !row.called) stirTable(table, { id: Number(place.lastInsertRowid), n });
    if (first) ring(reg.user_id, `table:${table}`, "table", table);
  });
}
/** Somebody stands at the table and has no phone, or no account: a number is said to them. The same line and the same counting. Returns it. */
export function giveNumber(userId: number, showId: number, tap: string, at: Clock = new Date()): number {
  assertActive(userId);
  return tx(() => {
    const t = ownTable(userId, showId, at), { show, reg } = t, now = ms(at), day = showToday(show.timezone, at), name = tap.slice(0, 60);
    const had = t.row && name && footOf(t.row).find((f) => f.t === name);
    if (had) return had.n;
    const why = whyNot(t, at, () => false);
    // What a visitor is told to do instead is not for the table.
    if (why) throw new ValidationError(why.split(". ")[0]);
    assertThere(t, at);
    const row = t.row ?? newDay(reg.id, day), n = row.last + 1;
    save(setFeet({ ...row, last: n, by_hand: 1, since: row.waiting && row.since ? row.since : iso(now), missed: row.waiting ? row.missed : "" }, [...footOf(row), { n, t: name }]), show, at);
    return n;
  });
}
/** Whoever has said that they are done for today gives no numbers until they are back. */
function assertThere({ show, reg }: At, at: Clock): void {
  const b = breakAt(show, reg.id, at);
  if (b && b.about !== NOT_TODAY && isNotToday(b)) throw new ValidationError("You are done for today. Tap “I’m back” first");
}
/** Data-layer use (./away): how many people are in the line now. */
export function waitsAt(table: number, show: Show, at: Clock): { waiting: number; called: number } {
  const row = lineRow(table, show, at);
  return { waiting: row?.waiting ?? 0, called: row?.called ?? 0 };
}
/** Given by mistake, or they went away: the last one given at the table, as long as it was not called. */
export function takeBackNumber(userId: number, showId: number, n: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const { show, row } = ownTable(userId, showId, at), feet = row ? afoot(row) : [], last = feet.filter((f) => !f.at).at(-1);
    if (row && last?.n === n) save(setFeet({ ...row, last: row.last === n ? n - 1 : row.last }, feet.filter((f) => f !== last)), show, at);
  });
}
/** So many who were given a number at the table and are not called yet come before this place. */
const footBefore = (row: LineRow, pos: number) => afoot(row).filter((f) => !f.at && f.n < pos).length;

/** Their numbers at other tables, as far as the clock has ended them and nobody has looked since: those are not held against a new one. */
function settleOthers(userId: number, at: Clock): void {
  for (const o of all<{ id: number; show: number }>("SELECT DISTINCT l.show_vendor_id AS id, sv.show_id AS show FROM line_places p JOIN table_lines l ON l.show_vendor_id = p.show_vendor_id JOIN show_vendors sv ON sv.id = l.show_vendor_id WHERE p.user_id = ? AND p.state IN ('waiting','called') AND l.due_at <> '' AND l.due_at <= ?", userId, iso(ms(at)))) {
    const show = getShow(o.show);
    if (show) lineRow(o.id, show, at);
  }
}
/** What is left of an earlier day is over, whatever it was. */
function newDay(table: number, day: string): LineRow {
  const old = rowOf(table);
  if (old && old.day !== day) run("UPDATE line_places SET state = 'closed', unheard = 0 WHERE show_vendor_id = ? AND state IN ('waiting','called') AND day <> ?", table, day);
  return fresh(table, day, old);
}

/** For somebody who has a number already: a full line, or one that takes nobody new, is no reason. */
const hadOne = (row: LineRow): LineRow => ({ ...row, waiting: 0, off: row.off === "last" ? "" : row.off });

/** On my way, go ahead without me, I have been there, let me back in, I did not mean to give it up. Each of them twice is the same as once. */
export function answerLine(userId: number, placeId: number, say: Told, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const seen = one<Place>("SELECT * FROM line_places WHERE id = ? AND user_id = ?", placeId, userId);
    if (!seen) throw new NotFoundError("That number is not there any more");
    const t = tableAt(seen.show_vendor_id, at), { show, row } = t, now = ms(at);
    // Settling may have moved it.
    const p = one<Place>("SELECT * FROM line_places WHERE id = ?", placeId)!, open = p.state === "waiting" || p.state === "called";
    if (!row || p.day !== row.day) throw new ValidationError("That number was for another day");
    if (say === "coming") {
      if (p.state === "passed") throw new ValidationError(p.again ? "Your place was kept for as long as it could be. Walk up to the table" : "Your place could not be kept that long. Get back near the front with one tap");
      if (p.state !== "called" || p.coming) return;
      run("UPDATE line_places SET coming = 1, keep_until = MAX(keep_until, ?) WHERE id = ?", iso(now + COMING_MIN * MIN), p.id);
      save(row, show, at);
    } else if (say === "again") {
      if (open) return;
      if (p.state !== "passed" || p.again || since(p.ended_at, now) > BACK_MIN) throw new ValidationError("That number can’t be had back any more. Take a new one");
      const why = whyNot({ ...t, row: hadOne(row) }, at);
      if (why) throw new ValidationError(why);
      if (closedTo(userId).has(t.reg.user_id)) throw new ValidationError(noNumbers(nameOf(t.reg.user_id)));
      if (openHere(userId, p.show_vendor_id, p.day)) throw new ValidationError("You have a new number here already");
      // Behind whoever is next, and behind others who came back before.
      const line = [...placesIn(p.show_vendor_id, "waiting"), ...afoot(row).filter((f) => !f.at).map((f) => ({ pos: f.n, again: 0 }))].sort((a, b) => a.pos - b.pos);
      let i = Math.min(1, line.length);
      while (i < line.length && line[i].again) i++;
      const pos = !line.length ? p.pos : i === line.length ? line[i - 1].pos + 0.5 : (line[i - 1].pos + line[i].pos) / 2;
      run("UPDATE line_places SET state = 'waiting', again = 1, coming = 0, called_at = '', keep_until = '', ended_at = '', pos = ? WHERE id = ?", pos, p.id);
      save({ ...row, since: row.waiting && row.since ? row.since : iso(now), missed: "" }, show, at);
    } else if (say === "back") {
      if (open) return;
      // Given up when it was called, somebody else may have been called for it: they are next, and that once.
      const called = p.called_at !== "";
      if (p.state !== "left" || called && p.again || now - Date.parse(p.ended_at) > UNDO_MIN * MIN) throw new ValidationError("That number can’t be had back any more. Take a new one");
      const why = whyNot({ ...t, row: hadOne(row) }, at, () => false);
      if (why) throw new ValidationError(why);
      if (closedTo(userId).has(t.reg.user_id)) throw new ValidationError(noNumbers(nameOf(t.reg.user_id)));
      if (openHere(userId, p.show_vendor_id, p.day)) throw new ValidationError("You have a new number here already");
      if (one<{ n: number }>("SELECT COUNT(*) AS n FROM line_places WHERE user_id = ? AND day = ? AND state IN ('waiting','called')", userId, p.day)!.n >= MAX_OPEN) throw new ValidationError(`You have ${MAX_OPEN} numbers already. Give one up to have this one back`);
      run("UPDATE line_places SET state = 'waiting', again = ?, coming = 0, called_at = '', keep_until = '', ended_at = '' WHERE id = ?", called ? 1 : p.again, p.id);
      save({ ...row, since: row.since || iso(now), missed: row.missed === `${p.number}:left` ? "" : row.missed }, show, at);
    } else {
      // Also for one that was passed over: they were there and nobody tapped anything.
      if (!open && !(say === "done" && p.state === "passed")) return;
      finish(p, say === "done" ? "served" : "left", at);
      const latest = p.state === "called" && p.called_at >= row.free_at, next = { ...row, missed: latest ? (say === "leave" ? `${p.number}:left` : "") : row.missed };
      // The vendor said a moment ago that they are free, and nobody comes: the next one can.
      const free = say === "leave" && latest && row.waiting > 0 && now - Date.parse(row.free_at) < STILL_FREE_MIN * MIN;
      save(free ? { ...callFirst(next, show, now), calls: next.calls, gap: next.gap, missed: `${p.number}:left` } : next, show, at);
    }
  });
}

/** What they came for, only if they want to say it. The vendor sees the card with the number and nothing else. 0: never mind. */
export function sayLineCard(userId: number, placeId: number, showCardId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const p = one<Place>("SELECT * FROM line_places WHERE id = ? AND user_id = ? AND state IN ('waiting','called')", placeId, userId);
    if (!p) throw new NotFoundError("That number is not there any more");
    if (showCardId && !cardHere(showCardId, p.show_vendor_id)) throw new NotFoundError("That card is not in the case any more");
    const { row, show } = tableAt(p.show_vendor_id, at);
    if (!row || (p.show_card_id ?? 0) === showCardId) return;
    run("UPDATE line_places SET show_card_id = ? WHERE id = ?", showCardId || null, p.id);
    save(row, show, at);
  });
}
/**
 * "I can't hear you call". Whoever stands at the table reads it with the number when it is called, and nobody else ever does. It moves nobody
 * ahead and keeps no place longer. When the number is over in any way it is gone from here (finish): their phone knows it for the day, and says it
 * again (components/line/unheardDay.ts).
 */
export function sayUnheard(userId: number, placeId: number, on: boolean, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const p = one<Place>("SELECT * FROM line_places WHERE id = ? AND user_id = ? AND state IN ('waiting','called')", placeId, userId);
    if (!p) throw new NotFoundError("That number is not there any more");
    const { row, show } = tableAt(p.show_vendor_id, at);
    if (!row || (p.unheard === 1) === on || !openHere(userId, p.show_vendor_id, row.day)) return;
    run("UPDATE line_places SET unheard = ? WHERE id = ?", on ? 1 : 0, p.id);
    save(row, show, at);
  });
}
/** The name of a card in this case that somebody can come for. A card that is gone is nobody's reason to call them. */
function cardHere(showCardId: number | null, table: number): string {
  const e = showCardId ? getCaseEntry(showCardId) : null;
  return e && e.show_vendor_id === table && e.intent !== "pc" && e.location !== "off_site" && e.status !== "sold" && e.status !== "traded" ? cardTitle(e) : "";
}

type Mine = Place & Pick<LineRow, "feet" | "off"> & { booth: string; v: number; due_at: string; since: string; calls: number; gap: number };
const OVER = ["off", "quiet", "gone", "closed"];
/** Every number of one person at a show today. `known`: the version the phone has. Then it costs a few rows and says so. */
export function myLine(userId: number, show: Show, known = "", at: Clock = new Date()): MyLine {
  const now = ms(at), day = showToday(show.timezone, at);
  const read = () => all<Mine>("SELECT p.*, l.v, l.due_at, l.since, l.calls, l.gap, l.feet, l.off, sv.booth FROM line_places p JOIN table_lines l ON l.show_vendor_id = p.show_vendor_id JOIN show_vendors sv ON sv.id = p.show_vendor_id WHERE p.user_id = ? AND p.day = ? AND sv.show_id = ? ORDER BY p.id", userId, day, show.id)
    .filter((p) => p.state === "waiting" || p.state === "called" || ((p.state === "passed" || OVER.includes(p.state)) && since(p.ended_at, now) < BACK_MIN));
  let rows = showPhase(show, at) === "live" ? read() : [];
  if (rows.some((p) => p.due_at && p.due_at <= iso(now))) {
    for (const table of new Set(rows.map((p) => p.show_vendor_id))) lineRow(table, show, at);
    rows = read();
  }
  // A number taken again at the same table says all there is to say about it.
  rows = rows.filter((p) => !rows.some((o) => o.id > p.id && o.show_vendor_id === p.show_vendor_id));
  const v = rows.map((p) => `${p.id}.${p.state}.${p.v}.${p.booth}.${p.state === "waiting" ? `${since(p.since, now) >= quietAfter(p.calls).tell ? "q" : ""}${breakAt(show, p.show_vendor_id, at)?.about ?? ""}` : ""}`).join("-");
  if (v && v === known) return { v, same: true, numbers: [] };
  return { v, numbers: rows.flatMap((p) => numberOf(p, show, at) ?? []) };
}
function numberOf(p: Mine, show: Show, at: Clock): MyNumber | null {
  const reg = regOf(p.show_vendor_id), now = ms(at);
  if (!reg) return null;
  const booth = isNoBooth(reg.booth) ? "" : reg.booth, waits = p.state === "waiting", quiet = waits ? since(p.since, now) : 0, was = boothWas(reg.id, booth, at);
  const before = waits ? one<{ n: number }>("SELECT COUNT(*) AS n FROM line_places WHERE show_vendor_id = ? AND state = 'waiting' AND pos < ?", reg.id, p.pos)!.n + footBefore(p as unknown as LineRow, p.pos) : 0;
  const map = p.state === "called" && booth ? getShowMap(show.id) : null, spot = map && matchBooths(booth, boothIndex(map.booths.map((b) => b.label)))[0];
  const from = map && spot ? standsNow(p.user_id, show, at) : "", way = map && from && from !== spot ? waysFrom(map, from, [booth])[0] : null;
  const over = OVER.includes(p.state);
  return {
    id: p.id, table: reg.id, number: p.number, state: over ? "over" : (p.state as "waiting"), before, vendor: nameOf(reg.user_id), booth, ...(was && { was }), href: `/shows/${show.slug}/vendors/${reg.id}`,
    until: p.state === "called" ? timeOf(show, p.keep_until) : "", until_ms: p.state === "called" ? Date.parse(p.keep_until) : 0, coming: p.coming === 1, back: p.state === "passed" && !p.again,
    about: waits && p.calls >= 3 && p.gap && quiet < quietAfter(p.calls).tell ? aboutWait(p.gap * (before + 1)) : 0, quiet: quiet >= quietAfter(p.calls).tell ? quiet : 0, untried: p.calls === 0,
    away: waits ? breakAt(show, reg.id, at)?.about ?? "" : "", card: p.show_card_id ?? 0, ...(p.unheard === 1 && { unheard: true as const }), way: way?.steps ?? [], map: spot ? `/shows/${show.slug}/map?booth=${encodeURIComponent(spot)}` : "",
    why: over ? said(`${p.state === "off" && breakAt(show, reg.id, at)?.about.startsWith("Gone ") ? HOME : WHY[p.state as End]}.`, reg) : "",
  };
}
/**
 * For the walk: the table where somebody is next or called, with the way there from `from` (a booth, or "" for the entrance). Null for whoever has
 * no such number. `there`: they stand at it.
 */
export function turnAhead(userId: number, show: Show, from: string, at: Clock = new Date()): { n: MyNumber; steps: string[]; spot: string; there: boolean } | null {
  if (!withLine().size) return null;
  const next = myLine(userId, show, "", at).numbers.filter((n) => n.state === "called" || (n.state === "waiting" && !n.before && !n.away));
  const n = next.find((x) => x.state === "called") ?? next[0];
  if (!n) return null;
  const map = n.booth ? getShowMap(show.id) : null, spots = map ? matchBooths(n.booth, boothIndex(map.booths.map((b) => b.label))) : [], there = spots.includes(from);
  return { n, steps: map && spots.length && !there ? waysFrom(map, from, [n.booth])[0]?.steps ?? [] : [], spot: spots[0] ?? "", there };
}
/** The booth they said they are at, if that was lately. */
function standsNow(userId: number, show: Show, at: Clock): string {
  const w = one<{ here: string; day: string; updated_at: string }>("SELECT here, day, updated_at FROM walks WHERE user_id = ? AND show_id = ?", userId, show.id);
  return w && w.here && w.day === showToday(show.timezone, at) && since(w.updated_at, ms(at)) < 30 ? w.here : "";
}

/** What the page of a table says. For most tables this reads nothing at all. `empty`: whether anybody is at the table, for a page that knows. */
export function lineAt(userId: number | null, show: Show, reg: Reg, at: Clock = new Date(), empty?: boolean): LineHere {
  const none: LineHere = { can: false, used: false, word: "", mine: null };
  if (userId === reg.user_id || showPhase(show, at) !== "live") return none;
  const row = lineRow(reg.id, show, at), now = ms(at);
  const mine = row && userId ? myLine(userId, show, "", at).numbers.find((n) => n.table === reg.id) ?? null : null;
  // Somebody the vendor has blocked reads what everybody reads at a table that has stopped, never less.
  const blocked = userId !== null && closedTo(userId).has(reg.user_id), doors = doorsNow(show, at);
  const over = row !== null && (row.off !== "" || (row.last > 0 && (blocked || (doors?.left ?? DAY) < LAST_MINUTES))) && doors?.state !== "closed" && doors?.state !== "before" && !(empty ?? breakAt(show, reg.id, at) !== null);
  const ended = over && { ended: true, ...(lastOnes(row) && { last: backOn(show, at), ...(!stillCalled(row) && { served: true as const }) }) };
  if (blocked) return { ...none, mine, ...ended };
  // The button is in sight by what the table does, never by who takes numbers.
  const used = row !== null && !row.off && row.calls > 0 && since(row.free_at, now) < IN_USE_MIN;
  return { can: whyNot({ show, reg, row }, at, empty === undefined ? undefined : () => empty) === "", used, word: row && !row.off ? waitingWords(row.waiting) : "", mine, ...ended };
}
/** The same for a stop of the walk, which knows the table only by its number. */
export function lineAtStop(userId: number, show: Show, table: number, empty: boolean, at: Clock = new Date()): LineHere | null {
  const [reg] = kept<Reg>("SELECT id, user_id, booth FROM show_vendors WHERE id = ? AND removed_at = ''", table);
  return reg ? lineAt(userId, show, reg, at, empty) : null;
}

// ---------------------------------------------------------------- behind the table

/** Calls whoever is first. `t`: when. The numbers of the demo's own people are had and done with. */
function callFirst(row: LineRow, show: Show, t: number, now = t): LineRow {
  const [p] = placesIn(row.show_vendor_id, "waiting"), reg = regOf(row.show_vendor_id), foot = afoot(row).find((f) => !f.at);
  if (!p && !foot || !reg) return row;
  const gap = row.free_at ? Math.round((t - Date.parse(row.free_at)) / 1000) : 0;
  const next = { ...row, calls: row.calls + 1, since: iso(t), free_at: iso(t), missed: "", gap: row.waiting && gap >= 20 && gap < 30 * 60 ? Math.round(row.gap ? row.gap * 0.6 + gap * 0.4 : gap) : row.gap };
  if (!p || foot && foot.n < p.pos) return setFeet(next, footOf(row).map((f) => (f.n === foot!.n ? { ...f, at: iso(t), keep: iso(Math.max(t, now) + KEEP_MIN * MIN) } : f)));
  if (demoIds(row).includes(p.user_id) && !row.by_hand) { finish(p, "served", iso(t)); return next; }
  const map = isNoBooth(reg.booth) ? null : getShowMap(show.id), from = map ? standsNow(p.user_id, show, iso(t)) : "";
  const steps = map && from ? stepsFrom(map, [from])(matchBooths(reg.booth, boothIndex(map.booths.map((b) => b.label)))) : null;
  // Called by the clock while nobody looked: their time begins now.
  const keep = iso(Math.max(t, now) + (from ? keepMinutes(steps) : KEEP_MIN) * MIN);
  run("UPDATE line_places SET state = 'called', called_at = ?, keep_until = ?, coming = 0 WHERE id = ?", iso(t), keep, p.id);
  tell(p, show, `It is your turn at {vendor}. Show number ${p.number}. Your place is kept until ${timeOf(show, keep)}.`, "called");
  return next;
}

/** Two taps this close together were one free moment. */
const DOUBLE_TAP_MS = 2_000;
export interface LineTap { /** The number on the screen when it was tapped. */ n: number; tap: string; /** How long ago it was tapped. */ ageMs: number }
/** The table of this vendor at this show. ./helping calls this for a helper, after its own check. */
function ownTable(userId: number, showId: number, at: Clock): At {
  const reg = one<{ id: number }>("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?", showId, userId);
  if (!reg) throw new NotAllowedError("You are not a vendor at this show");
  return tableAt(reg.id, at);
}
/**
 * "I’m free": calls the number that stood on the screen. Two phones, two taps or a tap that arrives late can never call two people for one
 * free moment: once this number has been called, or anybody was called after the tap, nothing happens.
 */
export function callNumber(userId: number, showId: number, { n, tap, ageMs }: LineTap, at: Clock = new Date(), helper = false): void {
  assertActive(userId);
  tx(() => {
    const { show, reg, row } = ownTable(userId, showId, at), now = ms(at), age = Math.max(0, ageMs || 0), name = tap.slice(0, 60), tapped = iso(now - age);
    if (!row || (name && row.last_tap === name)) return;
    const foot = afoot(row).find((f) => f.n === n), meant = foot ? { called_at: foot.at } : one<Place>("SELECT * FROM line_places WHERE show_vendor_id = ? AND day = ? AND number = ?", reg.id, row.day, n);
    // Called already, on the other phone or by this very tap.
    if (!meant || meant.called_at) return;
    if (row.free_at && Date.parse(tapped) < Date.parse(row.free_at) + DOUBLE_TAP_MS) return;
    if (age > LATE_FREE_MIN * MIN) throw new ValidationError(`There was no signal for ${Math.round(age / MIN)} minutes after you tapped “I’m free”, so nobody was called. Free now? Tap it again`);
    if (!row.waiting) return;
    const away = breakAt(show, reg.id, at);
    if (away && (!helper || isNotToday(away))) tapAway(userId, showId, { op: "back", tap: `line:${name}`, ageMs: 0 }, at);
    save({ ...callFirst({ ...row, by_hand: 1 }, show, now), last_tap: name }, show, at);
  });
}
/** "Number 7 is here." Nobody has to: it only spares them a message that their call has run out. */
export function numberCame(userId: number, showId: number, n: number, at: Clock = new Date(), ageMs = 0): void {
  assertActive(userId);
  tx(() => {
    const { show, row } = ownTable(userId, showId, at), p = row && placesIn(row.show_vendor_id, "called").find((x) => x.number === n), foot = row && afoot(row).find((f) => f.at && f.n === n);
    if (!row || !p && !foot || !ofToday(show, at, ageMs)) return;
    if (p) finish(p, "served", at);
    save(foot ? setFeet(row, footOf(row).filter((f) => f.n !== n)) : row, show, at);
  });
}
/** "No numbers today", and back. The vendor’s alone: a helper calls, but does not decide this. "last": nobody new, and whoever has one is still called. */
export function setNumbers(userId: number, showId: number, on: boolean | "last", at: Clock = new Date(), ageMs = 0, home?: "home"): void {
  assertActive(userId);
  tx(() => {
    const { show, reg, row: had } = ownTable(userId, showId, at), now = ms(at), day = showToday(show.timezone, at);
    if (showPhase(show, at) !== "live") throw new ValidationError("Numbers are for while the show is on");
    if (!ofToday(show, at, ageMs)) return;
    const row = had ?? newDay(reg.id, day);
    // Served while the tap was on its way, the last one was still the last one.
    if (on === "last" && row.last) {
      if (!row.off) save({ ...row, off: "last", off_at: iso(now) }, show, at);
      return;
    }
    if (on !== true) {
      if (row.off !== "vendor") end({ ...row, off: "vendor", off_at: iso(now), missed: "" }, show, "off", at, home && HOME);
      return;
    }
    if (!row.off) return;
    assertThere({ show, reg, row }, at);
    // Tapped by mistake: everybody has the place they had.
    const undo = row.off === "vendor" && since(row.off_at, now) < UNDO_MIN;
    if (undo) {
      for (const p of all<Place>("SELECT * FROM line_places WHERE show_vendor_id = ? AND state = 'off' AND day = ? AND ended_at >= ?", reg.id, day, row.off_at)) {
        if (openHere(p.user_id, reg.id, day) || closedTo(p.user_id).has(userId)) continue;
        // They heard that it was over, and may have walked off: time to turn round.
        if (p.called_at) run("UPDATE line_places SET state = 'called', ended_at = '', keep_until = MAX(keep_until, ?) WHERE id = ?", iso(now + COMING_MIN * MIN), p.id);
        else run("UPDATE line_places SET state = 'waiting', ended_at = '' WHERE id = ?", p.id);
        tell(p, show, `{vendor} gives numbers again. You still have number ${p.number}.`, "over");
      }
    }
    const back = { ...row, off: "", off_at: "", since: row.off === "last" && row.since ? row.since : iso(now) } as const, turn = iso(now + COMING_MIN * MIN);
    save(row.off === "last" || !row.feet ? back : setFeet(back, undo ? footOf(row).map((f) => (f.keep && f.keep < turn ? { ...f, keep: turn } : f)) : []), show, at);
  });
}

/** Data-layer use (./away): they have answered "Done for today?" after the last one, or did not wait for the question. It comes once. */
export function lastAnswered(table: number): void {
  run("UPDATE table_lines SET off_at = '' WHERE show_vendor_id = ? AND off = 'last'", table);
}

/** The line in front of a table, for whoever stands behind it. Null when there is nothing to say, which costs nothing to find out. */
export function tableLine(table: number, show: Show, at: Clock = new Date()): TableLine | null {
  const row = lineRow(table, show, at), now = ms(at);
  // Once a number was given to somebody at the table, the next one can be as well, also while nobody waits.
  const open = row !== null && row.feet !== "" && doorsNow(show, at)?.state === "open";
  if (!row || (!row.waiting && !row.called && !row.off && !row.missed && !open)) return null;
  const next = row.waiting ? one<Place>("SELECT * FROM line_places WHERE show_vendor_id = ? AND state = 'waiting' ORDER BY pos LIMIT 1", table) : undefined, quiet = row.waiting ? since(row.since, now) : 0;
  const feet = footOf(row), foot = feet.find((f) => !f.at), before = next && !(foot && foot.n < next.pos) ? next : undefined;
  const [n, how] = row.missed.split(":"), recent = n !== "" && since(row.free_at, now) < (row.waiting ? 20 : 8);
  if (!row.waiting && !row.called && !row.off && !recent && !open) return null;
  return {
    waiting: row.waiting, next: before?.number ?? (row.waiting && foot ? foot.n : 0), card: before ? cardHere(before.show_card_id, table) : "", feet: feet.map((f) => f.n),
    called: row.called ? [...placesIn(table, "called").map((p) => ({ pos: p.pos, n: p.number, until: timeOf(show, p.keep_until), coming: p.coming === 1, card: cardHere(p.show_card_id, table), ...(p.unheard === 1 && { unheard: true as const }) })), ...feet.flatMap((f) => (f.keep ? { pos: f.n, n: f.n, until: timeOf(show, f.keep), coming: false, card: "" } : []))].sort((a, b) => a.pos - b.pos).map((c) => ({ n: c.n, until: c.until, coming: c.coming, card: c.card, ...("unheard" in c && { unheard: true as const }) })) : [],
    missed: recent ? { n: Number(n), left: how === "left" } : null, quiet: quiet >= quietAfter(row.calls).tell && !breakAt(show, table, at) ? quiet : 0, off: row.off === "lapsed" ? "quiet" : row.off, undo: row.off === "vendor" && since(row.off_at, now) < UNDO_MIN,
    last: row.last,
    ...(row.off === "last" && row.off_at && !stillCalled(row) && { asks: true as const }),
  };
}
/** The same by whose table it is, for the answer their phone polls. */
export function myTableLine(userId: number, show: Show, at: Clock = new Date()): TableLine | null {
  const [reg] = withLine().size ? kept<{ id: number }>("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ? AND removed_at = ''", show.id, userId) : [];
  return reg ? tableLine(reg.id, show, at) : null;
}
/** The same on any page. Costs nothing for whoever has no line. */
export function myLineNow(userId: number, at: Clock): WaitsHere | null {
  if (!withLine().size) return null;
  for (const r of kept<{ id: number; show_id: number }>("SELECT id, show_id FROM show_vendors WHERE user_id = ? AND removed_at = ''", userId)) {
    const show = withLine().has(r.id) ? getShow(r.show_id) : null, line = show && tableLine(r.id, show, at);
    if (line?.waiting) return { waiting: line.waiting, next: line.next, last: line.last ?? 0, href: `/my-shows/${show!.slug}#line` };
  }
  return null;
}

// ---------------------------------------------------------------- what ends it from outside

/** A table leaves the show or is taken down: whoever waits hears it. Before the row goes. */
export function leavingLine(table: number, why: "gone" | "off" = "gone", at: Clock = new Date()): void {
  const reg = regOf(table), show = reg && getShow(reg.show_id), row = rowOf(table);
  if (show && row) tx(() => end(row, show, why, at));
}
export function leavingLines(showId: number, at: Clock = new Date()): void {
  for (const t of all<{ id: number }>("SELECT l.show_vendor_id AS id FROM show_vendors sv CROSS JOIN table_lines l ON l.show_vendor_id = sv.id WHERE sv.show_id = ? AND l.waiting + l.called > 0", showId)) leavingLine(t.id, "gone", at);
}
/** Two people who are apart now, or somebody whose account is paused or `goes` for good (./ending). The other side reads what everybody reads. */
export function partLine(userId: number, withId?: number, goes = false, at: Clock = new Date()): void {
  type Open = Place & { owner: number; show_id: number };
  const rows = all<Open>("SELECT p.*, sv.user_id AS owner, sv.show_id FROM line_places p JOIN show_vendors sv ON sv.id = p.show_vendor_id WHERE p.user_id = ? AND p.state IN ('waiting','called')", userId).filter((p) => !withId || p.owner === withId);
  if (withId) rows.push(...all<Open>("SELECT p.*, sv.user_id AS owner, sv.show_id FROM line_places p JOIN show_vendors sv ON sv.id = p.show_vendor_id WHERE p.user_id = ? AND p.state IN ('waiting','called')", withId).filter((p) => p.owner === userId));
  else for (const t of all<{ id: number }>("SELECT l.show_vendor_id AS id FROM show_vendors sv CROSS JOIN table_lines l ON l.show_vendor_id = sv.id WHERE sv.user_id = ? AND l.waiting + l.called > 0", userId)) leavingLine(t.id, goes ? "gone" : "off", at);
  for (const p of rows) tx(() => {
    const show = getShow(p.show_id), row = rowOf(p.show_vendor_id);
    finish(p, p.user_id === userId ? "left" : "off", at);
    if (show && p.user_id !== userId) tell(p, show, `${WHY.off}.`, "over");
    if (show && row) save(row, show, at);
  });
}
/** Two days after the show nobody knows any more who waited where. */
export function sweepLines(at: Clock = new Date()): void {
  const day = new Date(ms(at) - 2 * DAY).toISOString().slice(0, 10);
  // A number that nobody looked at any more after closing. By then its day is over everywhere.
  run("UPDATE line_places SET unheard = 0 WHERE unheard = 1 AND day < ?", new Date(ms(at) - DAY / 2).toISOString().slice(0, 10));
  run("DELETE FROM line_places WHERE show_vendor_id IN (SELECT l.show_vendor_id FROM table_lines l JOIN show_vendors sv ON sv.id = l.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE s.ends_on < ?)", day);
  run("DELETE FROM table_lines WHERE demo = '' AND show_vendor_id IN (SELECT l.show_vendor_id FROM table_lines l JOIN show_vendors sv ON sv.id = l.show_vendor_id JOIN shows s ON s.id = sv.show_id WHERE s.ends_on < ?)", day);
}
