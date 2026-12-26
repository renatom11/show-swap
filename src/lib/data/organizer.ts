// What the organizer of a show can do about its tables, and nothing more: put a wrong booth number right, say that nobody is at a table today,
// take a table off the show and let it back, and send a short word to every vendor. Only at a show that is theirs (shows.organizer_id).
// - The vendor always reads what was changed and when, and has the last word: one tap puts it back, or they type another. After that the organizer reads that the
//   two do not agree, and cannot change it again that day. That is settled at the table.
// - Cards, holds, messages and names of people who wait stay with the vendor. Nothing here deletes anything.
// - Visitors never read who said it: a table says "Not at the table today" (an absence in ./away), and its numbers and holds stand still.
// Nothing here rings anybody's phone: these are alerts on the site.
import { getDb } from "@/lib/db";
import { NOT_TODAY, isNotToday } from "@/lib/away";
import { clockText } from "@/lib/clock";
import { boothIndex, isNoBooth, matchBooths } from "@/lib/floormap";
import { dayText, showPhase, showToday, type Clock } from "@/lib/format";
import { plainText } from "@/lib/plain-text";
import { ALARM_FIRST, FIX_MINUTES, MAX_CORRECTIONS, MAX_WORD, MAX_WORDS, MOST_STANDING, TAKEN_DOWN, WORD_FOR, isAlarm } from "@/lib/word";
import { noCards } from "@/lib/tables/none";
import type { Show } from "@/lib/types";
import { breaksAt } from "./away";
import { endRow, type BreakRow } from "./away-end";
import { holdsIn } from "./case-desk";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { doorsNow } from "./hours";
import { lineAtNobody } from "./line";
import { getShowMap } from "./maps";
import { notify } from "./notifications";
import { stir } from "./news";
import { assertForAll } from "./own-line";
import { paperFollows } from "./paper-list";
import { sameBooth } from "@/lib/paper-list";
import { boothHolder, boothHolders } from "./quick";
import { hideTable, type ReportKind, type Shown } from "./reports";
import { openCases } from "./sheets";
import { getShow, sameNamed } from "./shows";
import { assertActive, assertOwnAccount, closedTo } from "./standing";
import { leavingTables } from "./leaving";
import { closeName, openName, stopsAt } from "./stops";
import { LEFT_MARK, offByOrganizer, tx } from "./util";
import { minuteAt } from "./walk";
import { tableMoved, toldWords } from "./moved";
import { peopleAt, standsAt } from "./word";
import { ringWord } from "./word-ring";
import { moveTables, settleTables } from "./which-table";

/** The same table, on one day. More than that is a quarrel, not a correction. */
export const MAX_FIXES = 3;
export const MAX_NOTE = 200;
/** Notes to all vendors in one day. */
export const MAX_NOTES = 2;
const MAX_BOOTH = 20;
const iso = (at: Clock) => (at instanceof Date ? at.toISOString() : new Date(at).toISOString());
const one = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).get(...params) as T | undefined;
const all = <T>(sql: string, ...params: (string | number)[]) => getDb().prepare(sql).all(...params) as T[];
const clock = (show: Show, at: string) => clockText(minuteAt(show, at));
const byNumber = new Intl.Collator("en", { numeric: true }).compare;
const named = (booth: string) => (isNoBooth(booth) ? "no number" : booth);

interface Reg { id: number; show_id: number; user_id: number; booth: string; removed_at: string; name: string }
interface Fix { show_vendor_id: number; was: string; now: string; day: string; at: string; times: number; said: "" | "ok" | "back" }
const regOf = (id: number) => one<Reg>("SELECT sv.id, sv.show_id, sv.user_id, sv.booth, sv.removed_at, u.name FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.id = ?", id);
const fixOf = (id: number) => one<Fix>("SELECT * FROM booth_fixes WHERE show_vendor_id = ?", id);
/** One tap never leads to a booth that the show's map does not have. The vendor can still type it. */
function mayPutBack(showId: number, was: string): boolean {
  const map = isNoBooth(was) ? null : getShowMap(showId);
  return !map || matchBooths(was, boothIndex(map.booths.map((b) => b.label))).length > 0;
}
/** What the organizer last said about this table today: not here. */
const goneOf = (id: number, day: string) => one<BreakRow>("SELECT * FROM booth_breaks WHERE show_vendor_id = ? AND day = ? AND by_organizer > 0 ORDER BY id DESC LIMIT 1", id, day);

/** The one door for everything an organizer does: it is their show, it is there, and it is not over. */
function assertRuns(userId: number, showId: number, at: Clock): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer of this show can do that");
  if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
  return show;
}
function tableOf(userId: number, showVendorId: number, at: Clock): { show: Show; reg: Reg; day: string } {
  const reg = regOf(showVendorId);
  // A table at somebody else's show is not theirs to touch, whatever its number.
  const show = assertRuns(userId, reg?.show_id ?? 0, at);
  if (!reg || reg.removed_at) throw new NotFoundError("That table is not at this show any more");
  if (reg.user_id === userId) throw new ValidationError("This is your own table. Change it on My case");
  return { show, reg, day: showToday(show.timezone, at) };
}
const tellVendor = (reg: Reg, show: Show, key: string, text: string) =>
  notify(reg.user_id, { kind: "organizer", dedupeKey: `organizer:${reg.id}:${key}`, href: `/my-shows/${show.slug}#organizer`, text });
const tellOrganizer = (reg: Reg, show: Show, key: string, text: string) =>
  notify(show.organizer_id, { kind: "organizer", dedupeKey: `organizer:${reg.id}:${key}`, href: `/shows/${show.slug}/edit/tables`, text });

// ---------------------------------------------------------------- the booth number

/** Somebody else has that number. `swap`: the two can change places in one tap (swapBooths), and where each of them is then. */
export class TakenError extends ValidationError {
  constructor(message: string, readonly swap?: { id: number; booth: string; note: string }) { super(message); }
}
/**
 * Do the two still not agree about the number? Not when the vendor has the one the organizer gave them, has none at all, or when that one is somebody
 * else's by now: nobody can want them there any more.
 */
const disagree = (fix: Fix, reg: { show_id: number; user_id: number; booth: string }): boolean =>
  fix.now !== "" && !isNoBooth(reg.booth) && !sameBooth(fix.now, reg.booth) && fix.now !== reg.booth && !boothHolder(reg.show_id, fix.now, reg.user_id);
/** Who had a quarrel about this number today, or three changes, is not moved again. Returns today's row. */
function assertMayMove(reg: Reg, day: string): Fix | undefined {
  const had = fixOf(reg.id), today = had?.day === day ? had : undefined;
  if (today && disagree(today, reg)) throw new ValidationError(`${reg.name} says ${named(reg.booth)}, and you had changed it to ${today.now} today. Settle this one at the table, then tap “${reg.booth} is right” or have them change it on My case`);
  if (today?.said === "back" && today.now === reg.booth) throw new ValidationError(`You and ${reg.name} have settled on ${reg.booth} today. If it is another one after all, they can change it on My case`);
  if (today && today.times >= MAX_FIXES) throw new ValidationError(`You have changed the number of ${reg.name} ${MAX_FIXES} times today. Settle this one at the table`);
  return today;
}
const noteFix = (reg: Reg, was: string, now: string, day: string, at: Clock, times: number, said: Fix["said"]) =>
  getDb().prepare("INSERT OR REPLACE INTO booth_fixes (show_vendor_id, was, now, day, at, times, said) VALUES (?, ?, ?, ?, ?, ?, ?)").run(reg.id, was, now, day, iso(at), times, said);

/** Organizer only: 47 is really 17. Returns what became of it: "same" when the table has that number already, which also settles a quarrel about it. `list`: what paperFollows has to say, or "". `seen`: the number that stood on their screen, so that a vendor who has just put it right is not overwritten. */
export function fixBooth(userId: number, showVendorId: number, booth: string, seen: string, at: Clock = new Date()): { same: boolean; list: string; /** toldWords: how many who are on their way. */ told?: string } {
  assertActive(userId);
  return tx(() => {
    const { show, reg, day } = tableOf(userId, showVendorId, at);
    const next = plainText(String(booth ?? "")).replace(/\s+/g, " ").trim();
    if (isNoBooth(next)) throw new ValidationError("Type the booth number");
    if (next.length > MAX_BOOTH) throw new ValidationError(`Keep the number under ${MAX_BOOTH} characters`);
    if (reg.booth.trim() !== seen.trim()) throw new ValidationError(`${reg.name} has changed it meanwhile. It is ${named(reg.booth)} now`);
    if (next === reg.booth.trim()) {
      const had = fixOf(reg.id);
      // They agree now, and the vendor had the last word: "back", so agreeing first is no way to move them once more today.
      if (had?.now && had.now !== next) noteFix(reg, had.was, next, day, at, had.day === day ? had.times : 0, "back");
      return { same: true, list: had?.now && had.now !== next ? paperFollows(show, new Map([[reg.id, next]])) : "" };
    }
    const today = assertMayMove(reg, day), taken = boothHolders(show.id, next, reg.user_id), [holder] = taken;
    if (taken.length > 1) throw new TakenError(`Booth ${next} is taken by ${taken.map((t) => `${t.name} (${t.booth})`).join(" and ")}. Swap with one of them at a time`);
    if (holder) {
      if (isNoBooth(reg.booth)) throw new TakenError(`Booth ${holder.booth} is taken by ${holder.name}, and ${reg.name} has no number to swap. Put that one right first`);
      throw new TakenError(`Booth ${holder.booth} is taken by ${holder.name}. Swap the two?`, { id: holder.show_vendor_id, booth: holder.booth, note: `${reg.name} goes to ${holder.booth}, and ${holder.name} to ${reg.booth}. Both are told.` });
    }
    const list = paperFollows(show, new Map([[reg.id, next]]));
    getDb().prepare("UPDATE show_vendors SET booth = ? WHERE id = ?").run(next, reg.id);
    settleTables(reg.id);
    noteFix(reg, reg.booth, next, day, at, (today?.times ?? 0) + 1, "");
    tellVendor(reg, show, `booth:${iso(at)}`, `The organizer of ${show.name} changed your booth number from ${named(reg.booth)} to ${next} at ${clock(show, iso(at))}. Not right? ${mayPutBack(show.id, reg.booth) ? "Put it back with one tap" : "Type the right one"} on My case.`);
    return { same: false, list, told: toldWords(tableMoved(show, reg, reg.booth, next, userId, at)) };
  });
}

/**
 * Organizer only: these two change places, each with every number of the other, or nothing happens at all. `seen`: the numbers on their screen. One
 * message each. Nobody puts a swap back alone, because somebody else is at the old number now: they write to the organizer. Returns how many who are on their way are told, and what paperFollows has to say.
 */
export function swapBooths(userId: number, oneId: number, otherId: number, seen: readonly [string, string], at: Clock = new Date()): string {
  assertActive(userId);
  return tx(() => {
    const { show, reg: a, day } = tableOf(userId, oneId, at), b = regOf(otherId);
    if (!b || b.show_id !== show.id || b.removed_at || b.id === a.id) throw new NotFoundError("That table is not at this show any more");
    [a, b].forEach((r, i) => { if (r.booth.trim() !== seen[i].trim()) throw new ValidationError(`${r.name} has changed it meanwhile. It is ${named(r.booth)} now`); });
    if (isNoBooth(a.booth) || isNoBooth(b.booth)) throw new ValidationError("One of the two has no number to swap");
    for (const r of [a, b]) {
      const third = boothHolders(show.id, r.booth, r.user_id).find((h) => h.show_vendor_id !== a.id && h.show_vendor_id !== b.id);
      if (third) throw new ValidationError(`Booth ${third.booth} is ${third.name}’s too. Put that one right first`);
    }
    const today = [a, b].map((r) => (r.user_id === userId ? undefined : assertMayMove(r, day)));
    const list = paperFollows(show, new Map([[a.id, b.booth], [b.id, a.booth]]));
    const put = getDb().prepare("UPDATE show_vendors SET booth = ? WHERE id = ?");
    put.run(b.booth, a.id); put.run(a.booth, b.id);
    const told = new Set<number>();
    [[a, b], [b, a]].forEach(([me, them], i) => {
      const cards = moveTables(me.id, me.booth), when = iso(at);
      for (const id of tableMoved(show, me, me.booth, them.booth, userId, at)) told.add(id);
      if (me.user_id === userId) return;
      noteFix(me, me.booth, them.booth, day, at, (today[i]?.times ?? 0) + 1, "ok");
      notify(me.user_id, {
        kind: "organizer", dedupeKey: `organizer:${me.id}:booth:${when}`, href: `/my-shows/${show.slug}`,
        text: `Your booth at ${show.name} is ${them.booth} now. The organizer swapped you with ${them.name} at ${clock(show, when)}; you were at ${me.booth}.${cards === "along" ? " Your cards went along, table for table." : cards === "ask" ? " Say on My case which table your cards are on." : ""} A sign you have printed shows the old number, and its code still works. Not right? Write to the organizer.`,
      });
    });
    return [toldWords(told), list].filter(Boolean).join(" ");
  });
}

/** Vendor only: "It is 47", or "17 is right". */
export function answerFix(userId: number, showVendorId: number, right: boolean, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const reg = regOf(showVendorId), fix = reg && fixOf(reg.id), show = reg && getShow(reg.show_id);
    if (!reg || reg.user_id !== userId) throw new NotAllowedError("That table belongs to another vendor");
    if (!show || !fix || fix.said || reg.booth !== fix.now) return;
    const said = (words: Fix["said"]) => getDb().prepare("UPDATE booth_fixes SET said = ? WHERE show_vendor_id = ?").run(words, reg.id);
    if (right) return void said("ok");
    const holder = boothHolder(show.id, fix.was, userId);
    if (holder) throw new ValidationError(`${holder.name} says they are at booth ${holder.booth} now. Talk to the organizer`);
    getDb().prepare("UPDATE show_vendors SET booth = ? WHERE id = ?").run(fix.was, reg.id);
    settleTables(reg.id);
    tableMoved(show, reg, reg.booth, fix.was, userId, at);
    said("back");
    tellOrganizer(reg, show, `booth:${fix.at}`, `${reg.name} put their booth number back to ${named(fix.was)} at ${clock(show, iso(at))}. You had changed it to ${fix.now}. Settle it at the table.`);
  });
}

// ---------------------------------------------------------------- nobody at the table

/** Organizer only: nobody is at this table today. It ends as soon as the vendor says they are here, or does anything at the table. */
export function markNotHere(userId: number, showVendorId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const { show, reg, day } = tableOf(userId, showVendorId, at);
    if (showPhase(show, at) !== "live" || doorsNow(show, at)?.state === "closed") throw new ValidationError("You can say this on the day of the show, until the doors close");
    const now = breaksAt(show, at).get(reg.id), had = goneOf(reg.id, day);
    if (now?.about === NOT_TODAY) return;
    if (now) throw new ValidationError(isNotToday(now) ? `${reg.name} says: ${now.about}` : `${reg.name} has stepped away and says they are back about ${now.about}`);
    if (had && had.by_organizer === 1) throw new ValidationError(`${reg.name} said at ${clock(show, had.ended_at ?? iso(at))} that they are here. Settle this one at the table`);
    if (one<{ n: number }>("SELECT COUNT(*) AS n FROM booth_breaks WHERE show_vendor_id = ? AND day = ? AND by_organizer > 0", reg.id, day)!.n >= MAX_FIXES) throw new ValidationError("You have changed this a few times today. Settle this one at the table");
    // A break whose time has run out, only nobody has written that down.
    for (const r of all<BreakRow>("SELECT * FROM booth_breaks WHERE show_vendor_id = ? AND ended_at IS NULL", reg.id)) endRow(r, "time", r.demo ? iso(at) : r.back_at, true);
    // Until midnight where the show is. Whatever day comes after that, they are expected as before.
    const left = 24 * 60 - minuteAt(show, at);
    const { lastInsertRowid } = getDb().prepare("INSERT INTO booth_breaks (show_vendor_id, day, started_at, back_at, by_organizer) VALUES (?, ?, ?, ?, 1)").run(reg.id, day, iso(at), iso(new Date(Date.parse(iso(at)) + left * 60_000)));
    const waiting = new Set(lineAtNobody(reg.id, show, at)), holds = new Map<number, string>();
    for (const h of holdsIn(reg.id)) holds.set(h.requester_id, holds.has(h.requester_id) ? "the cards you asked for" : `the ${h.name}`);
    for (const id of new Set([...holds.keys(), ...waiting])) {
      const kept = holds.get(id);
      notify(id, {
        kind: "away", dedupeKey: `away:${lastInsertRowid}:today:${id}`, href: `/shows/${show.slug}/vendors/${reg.id}#away`,
        text: `${reg.name}${isNoBooth(reg.booth) ? "" : ` (booth ${reg.booth})`} is not at the table today. ${kept ? `Nothing changes about ${kept}: what is on hold stays on hold.` : ""}${waiting.has(id) ? `${kept ? " " : ""}You keep your number, in case they come.` : ""} Their page can remind you when they are there.`,
      });
    }
    tellVendor(reg, show, `here:${lastInsertRowid}`, `The organizer of ${show.name} said at ${clock(show, iso(at))} that nobody is at your table today, and visitors read “Not at the table today”. Are you here? One tap on My case ends that. Your cards and holds stay as they are.`);
  });
}

/** The one that is running, or undefined. */
function notHere(reg: Reg, show: Show, at: Clock): BreakRow | undefined {
  const b = breaksAt(show, at).get(reg.id);
  return b?.about === NOT_TODAY ? one<BreakRow>("SELECT * FROM booth_breaks WHERE id = ?", b.id) : undefined;
}
/** Vendor only: "We are here." */
export function sayHere(userId: number, showVendorId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const reg = regOf(showVendorId), show = reg && getShow(reg.show_id);
    if (!reg || reg.user_id !== userId) throw new NotAllowedError("That table belongs to another vendor");
    const row = show && notHere(reg, show, at);
    if (!show || !row) return;
    endRow(row, "tap", iso(at));
    tellOrganizer(reg, show, `here:${row.id}`, `${reg.name} says they are at the table (${named(reg.booth)}). You had said that nobody is there today.`);
  });
}
/** Organizer only: they came after all, or it was the wrong table. */
export function takeBackNotHere(userId: number, showVendorId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const { show, reg } = tableOf(userId, showVendorId, at), row = notHere(reg, show, at);
    if (!row) return;
    getDb().prepare("UPDATE booth_breaks SET by_organizer = 2 WHERE id = ?").run(row.id);
    endRow(row, "tap", iso(at));
    tellVendor(reg, show, `here:${row.id}`, `The organizer of ${show.name} took it back at ${clock(show, iso(at))}: visitors see you at your table again.`);
  });
}

// ---------------------------------------------------------------- off the show, and back

/**
 * Organizer only: this table is not on any page of the show any more. Nothing is deleted: cards, holds, messages and notes stay with the vendor,
 * who reads who did it. They cannot join again by themselves, and until they are let back or freeTable, nobody else has a table there with that name or number. Whoever has a hold there is told that much and no reason.
 */
export function takeOff(userId: number, showVendorId: number, at: Clock = new Date()): void {
  assertActive(userId);
  assertOwnAccount(userId);
  tx(() => {
    const { show, reg } = tableOf(userId, showVendorId, at), when = iso(at);
    const holds = new Set(holdsIn(reg.id).filter((h) => h.status === "pending" || h.status === "confirmed").map((h) => h.requester_id));
    hideTable(reg.id, `organizer:${when}`);
    closeName(reg, when);
    const boss = one<{ name: string }>("SELECT name FROM users WHERE id = ?", userId)!.name;
    tellVendor(reg, show, `off:${when}`, `${boss}, the organizer of ${show.name}, took your table off this show. Visitors do not see it any more. Your cards, holds, messages and notes are all still there. Only the organizer can let your table back: you can write to them from My case.`);
    for (const id of holds) notify(id, { kind: "hold", dedupeKey: `off:${reg.id}:${when}:${id}`, href: "/reservations", text: `${reg.name}’s table is not on the pages of ${show.name} any more. Your hold there is between you and them: write to them before you go for it.` });
  });
}
/** Organizer only: as it was. Whoever left the show meanwhile has nothing there: they can join again like anybody else. */
export function letBack(userId: number, showVendorId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const reg = regOf(showVendorId), show = assertRuns(userId, reg?.show_id ?? 0, at), when = iso(at);
    if (!reg || !offByOrganizer(reg.removed_at)) return;
    openName(reg.id);
    const back = `The organizer of ${show.name} let your table back.`;
    if (reg.removed_at.startsWith(LEFT_MARK)) {
      leavingTables([reg.id]);
      getDb().prepare("DELETE FROM show_vendors WHERE id = ?").run(reg.id);
      return void tellVendor(reg, show, `back:${when}`, `${back} You had left the show meanwhile. You can join again whenever you like.`);
    }
    // Somebody else may stand there by now.
    const holder = boothHolder(show.id, reg.booth, reg.user_id);
    getDb().prepare("UPDATE show_vendors SET removed_at = '', booth = ? WHERE id = ?").run(holder ? "" : reg.booth, reg.id);
    if (holder) {
      settleTables(reg.id);
      // Nobody disagrees about it: `now` is empty, and the organizer reads who has that number (LOST).
      const day = showToday(show.timezone, at), had = fixOf(reg.id);
      noteFix(reg, reg.booth, "", day, at, had?.day === day ? had.times : 0, "ok");
    }
    tellVendor(reg, show, `back:${when}`, `${back} Visitors see it again, with every card.${holder ? ` Booth ${reg.booth} is ${holder.name}’s now, so your table has no number: write the new one on My case.` : ""}`);
  });
}
/** Organizer only: somebody else may have that name and number now. The table itself stays off. `stopId`: OffTable.stop. */
export function freeTable(userId: number, showId: number, stopId: number, at: Clock = new Date()): void {
  assertActive(userId);
  assertRuns(userId, showId, at);
  getDb().prepare("DELETE FROM table_stops WHERE id = ? AND show_id = ?").run(stopId, showId);
}
export interface OffTable {
  /** 0: that account is not here any more, and only its name and number are still closed. */
  id: number; user_id: number; name: string; booth: string; day: string;
  /** Its name and number are closed to others: a row of table_stops, or 0 once they are free. */
  stop: number;
}
/** For the organizer's page about tables. */
export function tablesOff(userId: number, showId: number): OffTable[] {
  const show = getShow(showId);
  if (!show || show.organizer_id !== userId) throw new NotAllowedError("Only the organizer of this show can see this");
  const stops = stopsAt(showId), rows = all<OffTable & { removed_at: string }>("SELECT sv.id, sv.user_id, u.name, sv.booth, sv.removed_at FROM show_vendors sv JOIN users u ON u.id = sv.user_id WHERE sv.show_id = ? AND sv.removed_at LIKE 'organizer%' ORDER BY sv.removed_at DESC", showId);
  return [
    ...rows.map(({ removed_at, ...t }) => ({ ...t, day: removed_at.slice(removed_at.indexOf(":") + 1, removed_at.indexOf(":") + 11), stop: stops.find((s) => s.show_vendor_id === t.id)?.id ?? 0 })),
    ...stops.filter((s) => !rows.some((r) => r.id === s.show_vendor_id)).map((s) => ({ id: 0, user_id: 0, name: s.name || "An account that was deleted", booth: s.booth, day: s.at.slice(0, 10), stop: s.id })),
  ];
}

// ---------------------------------------------------------------- a word to the vendors, or to everybody

function shortWords(text: string, most: number, whom = ""): string {
  const words = plainText(String(text ?? "")).replace(/\s+/g, " ").trim();
  if (!words) throw new ValidationError("Write a few words first");
  if (words.length > most) throw new ValidationError(`Keep it under ${most} characters${whom}`);
  if (/https?:|www\.|\w\.(com|net|org|io|co|me|ly|gg|app|shop|link)\b/i.test(words)) throw new ValidationError("No links, please. Say where to find it on ShowSwap");
  return words;
}
const sentOn = (show: Show, day: string, all: boolean) => one<{ n: number }>(`SELECT COUNT(*) AS n FROM organizer_notes WHERE show_id = ? AND day = ? AND fixes = 0 AND until ${all ? "<>" : "="} ''`, show.id, day)!.n;
/** Why this show has no word to everybody now, or "". It is for the hall as it is today, and never for a copy of somebody else's show. */
export function noWord(show: Show, at: Clock = new Date()): string {
  if (show.called_off) return "Your show is called off. Its pages say so";
  if (showPhase(show, at) !== "live") return "You can write to everybody on the days of your show";
  return sameNamed(show) ? "Another organizer has a show by this name, so you cannot write to everybody here" : "";
}
const endOf = (show: Show, until: number) => clock(show, new Date(until).toISOString()).replace("12:00 AM", "midnight");
/** It speaks of fire, a weapon or leaving now. Not a no: the same again with `sure` sends it. */
export class AlarmError extends ValidationError {
  constructor() { super(ALARM_FIRST); this.name = "AlarmError"; }
}
/** Before it is sent: one still stands, and the organizer says whether both do, or two stand, and one of them has to go. */
export class StandsError extends ValidationError {
  constructor(readonly on: { id: number; text: string; time: string; until: string }[]) {
    super(on.length < MOST_STANDING ? `“${on[0].text}” still stands, until ${on[0].until}. Keep both, or does the new one take its place?` : "Two still stand, and two at a time is the most. Which one goes?");
    this.name = "StandsError";
  }
}
/** What may stand there. The same for a new one and for a correction. */
function forAll(show: Show, text: string): string {
  const words = shortWords(text, MAX_WORD, " for everybody");
  assertForAll(show, words);
  return words;
}
/** Midnight at the hall. On the two nights when the clocks change it can be an hour off, so the day is asked again. */
function endOfDay(show: Show, at: Clock): number {
  const now = Date.parse(iso(at)), day = showToday(show.timezone, at);
  let end = now - now % 60_000 + (1440 - minuteAt(show, at)) * 60_000;
  while (showToday(show.timezone, new Date(end - 60_000)) !== day) end -= 3_600_000;
  return end;
}
/**
 * Organizer only: one line for everybody at the show, on its pages until the time they picked (./word). It rings only where somebody has ticked that (./word-ring), and the organizer never reads how many. Whose phone asks
 * something anyway gets it with the answer. `goes`: what they said about the ones that still stand: 0 keeps them, or the one that goes. Unasked it throws StandsError. Returns until when, in words.
 */
export function wordToAll(userId: number, showId: number, text: string, how: string, sure = false, at: Clock = new Date(), goes?: number): string {
  assertActive(userId);
  return tx(() => {
    const show = assertRuns(userId, showId, at), day = showToday(show.timezone, at), now = Date.parse(iso(at)), no = noWord(show, at);
    if (no) throw new ValidationError(no);
    if (!WORD_FOR.some(([k]) => k === how)) throw new ValidationError("Pick how long it stands");
    const words = forAll(show, text);
    if (sentOn(show, day, true) >= MAX_WORDS) throw new ValidationError(`${MAX_WORDS} a day to everybody is the most, and you have sent them`);
    if (!sure && isAlarm(words)) throw new AlarmError();
    const on = standsAt(show.id, at), stay = on.filter((w) => w.id !== goes);
    if (stay.length && ((goes !== 0 && stay.length === on.length) || stay.length >= MOST_STANDING)) throw new StandsError(on.map((w) => ({ ...w, until: endOf(show, w.until) })));
    const end = endOfDay(show, at);
    const until = how === "day" ? end : Math.min(end, now + Number(how) * 3_600_000);
    const { lastInsertRowid } = getDb().prepare("INSERT INTO organizer_notes (show_id, day, text, at, until, gone) VALUES (?, ?, ?, ?, ?, 0)").run(show.id, day, words, iso(at), new Date(until).toISOString());
    for (const w of on) gives(w.id, stay.includes(w) ? 0 : Number(lastInsertRowid));
    for (const id of peopleAt(show.id, day)) stir(id);
    ringWord(show.id, day, Number(lastInsertRowid));
    return endOf(show, until);
  });
}
/** `to`: the word that took its place, or 0: it was kept. */
const gives = (id: number, to: number) => getDb().prepare("UPDATE organizer_notes SET gone = ? WHERE id = ?").run(to, id);
/** Organizer only: off every page. One that was kept beside it stands alone again. It still counts as one of the day. */
export function takeWordBack(userId: number, noteId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const show = assertRuns(userId, one<{ show_id: number }>("SELECT show_id FROM organizer_notes WHERE id = ? AND until <> ''", noteId)?.show_id ?? 0, at), day = showToday(show.timezone, at);
    if (getDb().prepare("UPDATE organizer_notes SET off = ? WHERE id = ? AND off = ''").run(iso(at), noteId).changes) for (const id of peopleAt(show.id, day)) stir(id);
  });
}
interface NoteRow { id: number; show_id: number; day: string; text: string; at: string; until: string; off: string; fixes: number; gone: number }
/** Of the newest word to everybody: does it stand, or was it taken back a moment ago? Only then can it be corrected. Never one that was taken down. */
const canFix = (n: NoteRow, now: number): boolean => (n.off ? !n.off.startsWith(TAKEN_DOWN) && now - Date.parse(n.off) < FIX_MINUTES * 60_000 : Date.parse(n.until) > now);
/**
 * Organizer only: a new text in the place of the word that stands, or that was taken back a moment ago. It is none of the four of the day, has three of its
 * own, and goes through the same checks. What stood beside the wrong one stands beside it. A new word for every phone: whoever put the wrong one away with "OK" reads this one, marked "corrected". It
 * stands as long as the other would have, and an hour at least. Returns until when, in words.
 */
export function correctWord(userId: number, noteId: number, text: string, sure = false, at: Clock = new Date()): string {
  assertActive(userId);
  return tx(() => {
    const was = one<NoteRow>("SELECT * FROM organizer_notes WHERE id = ? AND until <> ''", noteId), show = assertRuns(userId, was?.show_id ?? 0, at);
    const day = showToday(show.timezone, at), now = Date.parse(iso(at)), no = noWord(show, at);
    if (no) throw new ValidationError(no);
    if (one<{ id: number }>("SELECT MAX(id) AS id FROM organizer_notes WHERE show_id = ? AND until <> ''", show.id)!.id !== noteId) throw new ValidationError("There is a newer one. Load this page again and correct that");
    if (was!.day !== day || !canFix(was!, now)) throw new ValidationError(was!.off.startsWith(TAKEN_DOWN) ? "This one was taken down, so it cannot be corrected" : `Its time is over. You can correct one while it stands, and for ${FIX_MINUTES} minutes after you took it back`);
    const words = forAll(show, text);
    if (words === was!.text) throw new ValidationError("These are the same words. Change what was wrong");
    if (one<{ n: number }>("SELECT COUNT(*) AS n FROM organizer_notes WHERE show_id = ? AND day = ? AND fixes > 0", show.id, day)!.n >= MAX_CORRECTIONS) throw new ValidationError(`${MAX_CORRECTIONS} corrections a day is the most. You can still take it back`);
    if (!sure && isAlarm(words)) throw new AlarmError();
    const until = Math.min(endOfDay(show, at), Math.max(Date.parse(was!.until), now + 3_600_000));
    const { lastInsertRowid } = getDb().prepare("INSERT INTO organizer_notes (show_id, day, text, at, until, fixes, gone) VALUES (?, ?, ?, ?, ?, ?, 0)").run(show.id, day, words, iso(at), new Date(until).toISOString(), noteId);
    gives(noteId, Number(lastInsertRowid));
    for (const id of peopleAt(show.id, day)) stir(id);
    return endOf(show, until);
  });
}
/** What became of each: "Taken back at 10:03 PM". Whoever stands at the desk reads that list out, so it never leaves open what still holds. `all`: the words to everybody, newest first. */
function became(show: Show, n: NoteRow, all: NoteRow[], now: number): string {
  if (!n.until) return "";
  const newer = n.gone < 0 ? all[all.indexOf(n) - 1] : all.find((x) => x.id === n.gone);
  const t = (at: string) => endOf(show, Date.parse(at));
  if (n.off.startsWith(TAKEN_DOWN)) return `Taken down at ${t(n.off.slice(TAKEN_DOWN.length))}`;
  if (newer?.fixes === n.id) return `Wrong. ${n.off ? `Taken back at ${t(n.off)}, corrected` : "Corrected"} at ${t(newer.at)}`;
  if (n.off) return `Taken back at ${t(n.off)}`;
  if (newer && newer.at < n.until) return `Replaced at ${t(newer.at)}`;
  return Date.parse(n.until) > now ? "" : `It stood until ${t(n.until)}`;
}

/** Organizer only: a short word to every vendor of the show, as an alert on the site. Returns how many it went to. */
export function noteToVendors(userId: number, showId: number, text: string, at: Clock = new Date()): number {
  assertActive(userId);
  return tx(() => {
    const show = assertRuns(userId, showId, at), day = showToday(show.timezone, at);
    const words = shortWords(text, MAX_NOTE);
    if (sentOn(show, day, false) >= MAX_NOTES) throw new ValidationError(`${MAX_NOTES} notes a day is the most, and you have sent them. Your vendors read them when they open ShowSwap`);
    const { lastInsertRowid } = getDb().prepare("INSERT INTO organizer_notes (show_id, day, text, at) VALUES (?, ?, ?, ?)").run(show.id, day, words, iso(at));
    // Who has blocked them or turned these notes off is not counted out loud: the number is of those it went to.
    const closed = closedTo(userId);
    const to = all<{ id: number; user_id: number }>("SELECT id, user_id FROM show_vendors WHERE show_id = ? AND removed_at = '' AND hush = 0 AND user_id <> ?", show.id, userId).filter((v) => !closed.has(v.user_id));
    for (const v of to) notify(v.user_id, { kind: "organizer", dedupeKey: `organizer:note:${lastInsertRowid}`, href: `/my-shows/${show.slug}#organizer`, text: `From the organizer of ${show.name}: “${words}”` });
    return to.length;
  });
}
/** Vendor only: no more of those notes from this show. What the organizer changes about their own table they still hear. */
export function hushOrganizer(userId: number, showVendorId: number, on: boolean): void {
  assertActive(userId);
  if (regOf(showVendorId)?.user_id !== userId) throw new NotAllowedError("That table belongs to another vendor");
  getDb().prepare("UPDATE show_vendors SET hush = ? WHERE id = ? AND hush <> ?").run(Number(on), showVendorId, Number(on));
}

// ---------------------------------------------------------------- what each of them reads

export interface OrganizerTable {
  id: number; name: string; booth: string; mine: boolean;
  /** Only for a table that sells no cards (@/lib/tables/none): its line, "" when it wrote none. */
  line?: string;
  /** The number is not on the show's map. */
  off_map: boolean;
  /** "" as usual. "today": not at the table today. "break": back soon. */
  away: "" | "today" | "break";
  about: string;
  /** The two do not agree: what the vendor said, in a sentence. Settled at the table. */
  apart: string[];
  /** One of those is about the number: the organizer can say that the vendor's is right. */
  number: boolean;
  /** It lost its number to somebody else while it was off the show, and has none yet. In a sentence. */
  lost: string;
}
export interface PassedOn { id: number; what: string; words: string; day: string }
export interface DeskNote { id: number; text: string; at: string; /** "2:10 PM", and with the day when that was not today. */ time: string; all: boolean; until?: string; /** "Taken back at 10:03 PM", "Replaced at 2:20 PM", or "". */ became: string; corrected: boolean; /** It can be corrected now. */ fix: boolean }
export interface OrganizerDesk { tables: OrganizerTable[]; reports: PassedOn[]; /** `all`: to everybody at the show. `until`: it still stands on the pages, and how long. */ notes: DeskNote[]; /** Notes to the vendors, words to everybody and corrections that are left today. */ left: number; left_all: number; left_fixes: number; /** Why none to everybody can go out now, or "". */ no_word: string }

const LOST = (c: { name: string; booth: string; user_id: number }, fix: Fix | undefined, showId: number) => {
  const now = fix && !fix.now && isNoBooth(c.booth) ? boothHolder(showId, fix.was, c.user_id) : null;
  return now ? `Booth ${fix!.was} went to ${now.name} while this table was off your show. ${c.name} needs a new number.` : "";
};
const APART = (r: { name: string }, fix: Fix | null, row: { ended_at: string | null; by_organizer: number; ended_by: string } | undefined, booth: string, show: Show) => [
  ...(fix ? [`You changed the number to ${fix.now}. ${r.name} says ${named(booth)}.`] : []),
  ...(row && row.by_organizer === 1 && row.ended_at && row.ended_by !== "time" ? [`You said nobody is here today. ${r.name} has been at the table since ${clock(show, row.ended_at)}.`] : []),
];
/** Everything about the tables of their own show. No holds, no messages, and of a complaint never who sent it. */
export function organizerDesk(userId: number, showId: number, at: Clock = new Date()): OrganizerDesk {
  const show = getShow(showId);
  if (!show || show.organizer_id !== userId) throw new NotAllowedError("Only the organizer of this show can see this");
  const day = showToday(show.timezone, at), map = getShowMap(showId), labels = map && boothIndex(map.booths.map((b) => b.label)), away = breaksAt(show, at);
  const fixes = new Map(all<Fix>("SELECT f.* FROM show_vendors sv JOIN booth_fixes f ON f.show_vendor_id = sv.id WHERE sv.show_id = ? AND (f.day = ? OR f.now = '')", showId, day).map((f) => [f.show_vendor_id, f]));
  const gone = new Map(all<BreakRow>("SELECT b.* FROM show_vendors sv JOIN booth_breaks b ON b.show_vendor_id = sv.id WHERE sv.show_id = ? AND b.day = ? AND b.by_organizer > 0 ORDER BY b.id", showId, day).map((b) => [b.show_vendor_id, b]));
  const tables = openCases(showId).map((c): OrganizerTable => {
    const b = away.get(c.id), fix = fixes.get(c.id), apart = fix && disagree(fix, c) ? fix : null;
    return {
      id: c.id, name: c.typed ?? c.name, booth: c.booth, mine: c.user_id === userId, ...(noCards(c) && { line: c.blurb }), off_map: Boolean(labels) && !isNoBooth(c.booth) && !matchBooths(c.booth, labels!).length,
      away: b ? (b.about === NOT_TODAY ? "today" : "break") : "", about: b?.about ?? "", number: apart !== null, apart: APART(c, apart, gone.get(c.id), c.booth, show), lost: LOST(c, fixes.get(c.id), showId),
    };
  }).sort((a, b) => b.apart.length - a.apart.length || Number(b.lost !== "") - Number(a.lost !== "") || Number(b.off_map) - Number(a.off_map) || byNumber(a.booth, b.booth) || a.id - b.id);
  // As many as one day can have (4, 3 and 2), and some of the day before.
  const rows = all<NoteRow>("SELECT * FROM organizer_notes WHERE show_id = ? ORDER BY id DESC LIMIT 12", showId), toAll = rows.filter((n) => n.until), now = Date.parse(iso(at)), today = rows.filter((n) => n.day === day), on = new Set(standsAt(showId, at).map((w) => w.id));
  const left = (most: number, sent: NoteRow[]) => Math.max(0, most - sent.length), no_word = noWord(show, at), left_fixes = left(MAX_CORRECTIONS, today.filter((n) => n.fixes));
  return { tables, reports: passedOn(showId), left: left(MAX_NOTES, today.filter((n) => !n.until)), left_all: left(MAX_WORDS, today.filter((n) => n.until && !n.fixes)), left_fixes, no_word,
    notes: rows.map((n) => ({ id: n.id, text: n.text, at: n.at, time: `${n.day === day ? "" : `${dayText(n.day)}, `}${clock(show, n.at)}`, all: n.until !== "", became: became(show, n, toAll, now), corrected: n.fixes > 0,
      ...(on.has(n.id) && { until: endOf(show, Date.parse(n.until)) }), fix: n === toAll[0] && n.day === day && !no_word && left_fixes > 0 && canFix(n, now) })) };
}
const SAID_ABOUT: Partial<Record<ReportKind, string>> = { vendor: "The case", case_photo: "A photo of the case", photo: "The photo of a card", story: "The words about a card" };
/** Complaints about a table that the person who sent them wanted the organizer to read too (./reports). */
function passedOn(showId: number): PassedOn[] {
  return all<{ id: number; kind: ReportKind; words: string; shown: string; created_at: string }>("SELECT id, kind, words, shown, created_at FROM reports WHERE for_show = ? ORDER BY id DESC LIMIT 20", showId).map((r) => {
    const s = JSON.parse(r.shown) as Shown;
    return { id: r.id, what: `${SAID_ABOUT[r.kind] ?? "A table"}: ${s.title}`, words: r.words, day: r.created_at.slice(0, 10) };
  });
}
/** For "What now?" on the day: tables where the two do not agree, and complaints of today. A few rows. */
export function organizerWaits(show: Show, at: Clock): { apart: number; reports: number; off_map: number } {
  const d = organizerDesk(show.organizer_id, show.id, at), day = showToday(show.timezone, at);
  return { apart: d.tables.filter((t) => t.apart.length).length, reports: d.reports.filter((r) => r.day >= day).length, off_map: d.tables.filter((t) => t.off_map).length };
}

export interface FromOrganizer {
  /** A corrected number they have not answered. `was`: the one just before, as in their alert. `back`: one tap puts it back. */
  fix: { was: string; now: string; when: string; back: boolean } | null;
  /** Visitors read that nobody is here today. Since when. */
  gone: string | null;
  /** The notes to all vendors are off. */
  hush: boolean;
  /** One has been sent, so there is something to turn off. */
  notes: boolean;
}
/** The vendor's side, on My case. */
export function fromOrganizer(reg: { id: number; user_id: number; booth: string; hush?: number }, show: Show, at: Clock = new Date()): FromOrganizer {
  const fix = fixOf(reg.id), b = breaksAt(show, at).get(reg.id), row = b?.about === NOT_TODAY ? one<BreakRow>("SELECT * FROM booth_breaks WHERE id = ?", b.id) : undefined;
  return {
    fix: fix && !fix.said && fix.now === reg.booth ? { was: named(fix.was), now: fix.now, when: clock(show, fix.at), back: mayPutBack(show.id, fix.was) } : null,
    gone: row ? clock(show, row.started_at) : null,
    hush: Boolean(reg.hush), notes: show.organizer_id !== reg.user_id && one("SELECT 1 FROM organizer_notes WHERE show_id = ? AND until = '' LIMIT 1", show.id) !== undefined,
  };
}
