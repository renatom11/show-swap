// Trade night: fifty strangers with binders, seated in rounds so that everybody has somebody to talk to about a card. The organizer
// sets one up and runs it, anybody with an account sits down. What a person is told about others: the name they chose for the
// evening, and only while they share a table the cards that matter between the two. What others want is told only as "wants your card".
import { randomInt } from "node:crypto";
import { getDb } from "@/lib/db";
import { cardTitle, nowIso, showPhase } from "@/lib/format";
import { shortTime } from "@/lib/hours";
import { carryOn, EARLY_MINUTES, MAX_NIGHT_MINUTES, pause, roundsInAll, ROUND_MINUTES, startNow, tick, type NightClock } from "@/lib/trade-night/clock";
import { talkAmong, type Level } from "@/lib/trade-night/reasons";
import { longDay, reason, startWith } from "@/lib/trade-night/words";
import type { Show } from "@/lib/types";
import { blockPerson } from "./blocking";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { showLength } from "./hours";
import { notify } from "./notifications";
import { getShow } from "./shows";
import { apartCheck, assertActive } from "./standing";
import {
  bump, clockOf, fillChairs, guestsOf, MAX_NIGHT_CARDS, nightClock, nightDay, nightNow, nightRow, peopleOf, personOf, placeNow, putCards, saveClock, seatRound, seatsOf,
  sittingNow, sweepNights, takeOut, touch, tradeable, usualCards, type Night, type NightCard, type NightRow, type NightStatus, type PersonRow,
} from "./trade-night-seat";
import { openToTrade } from "./trades";
import { cleanIds, tx } from "./util";

export { MAX_NIGHT_CARDS, type NightCard, type NightStatus } from "./trade-night-seat";

export const MAX_NIGHT_NAME = 40;
export const MAX_NIGHT_TABLES = 100;
export const MIN_NIGHT_SEATS = 3;
export const MAX_NIGHT_SEATS = 12;
export const MAX_NIGHT_PEOPLE = 500;
export const MAX_NIGHT_GUESTS = 3;
/** Friends at one table, all told. One chair at least is for somebody new. */
export const partyLimit = (seats: number) => Math.min(4, seats - 1);
const MOVES_A_ROUND = 2;
const MAX_EXTRA = 6;
/** In the evening: coming, sitting, or somebody said that their chair is empty. */
const IN: readonly NightStatus[] = ["coming", "here", "away"];
const isIn = (p: PersonRow | null | undefined): p is PersonRow => !!p && IN.includes(p.status);

// ---------------------------------------------------------------- the organizer

export interface NightInput { day_no: number; starts: number; ends: number; place: string; tables: number; seats: number }

function myShow(userId: number, showId: number): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can do that");
  return show;
}
function myNight(userId: number, showId: number, now: number): Night {
  myShow(userId, showId);
  const night = nightNow(showId, now);
  if (!night) throw new NotFoundError("This show has no trade night");
  return night;
}
const spanOf = (n: Pick<NightInput, "starts" | "ends">) => `${shortTime(n.starts)} to ${shortTime(n.ends % 1440)}`;
const whenOf = (show: Show, n: Pick<NightRow, "day_no" | "starts" | "ends" | "place">) => `${longDay(nightDay(show, n.day_no))}, ${spanOf(n)}${n.place ? `, ${n.place}` : ""}`;

/** Switch it on, or change it. Whoever is in already hears about a new time or place. After an evening that is over, this is a new one. */
export function setNight(userId: number, showId: number, input: NightInput, now = Date.now()): void {
  assertActive(userId);
  const show = myShow(userId, showId);
  const { day_no, starts, tables, seats } = input;
  const minute = (m: number) => Number.isInteger(m) && m >= 0 && m < 1440;
  if (!Number.isInteger(day_no) || day_no < 0 || day_no >= showLength(show)) throw new ValidationError("Pick a day of the show");
  if (!minute(starts) || !minute(input.ends)) throw new ValidationError("Enter a start and an end");
  // "7 PM to 1 AM" ends the next day.
  const ends = input.ends <= starts ? input.ends + 1440 : input.ends;
  if (ends - starts < ROUND_MINUTES) throw new ValidationError(`Make it at least ${ROUND_MINUTES} minutes, which is one round`);
  if (ends - starts > MAX_NIGHT_MINUTES) throw new ValidationError(`Make it ${MAX_NIGHT_MINUTES / 60} hours at most. Is the end before the start?`);
  if (!Number.isInteger(tables) || tables < 1 || tables > MAX_NIGHT_TABLES) throw new ValidationError(`Enter 1 to ${MAX_NIGHT_TABLES} tables`);
  if (!Number.isInteger(seats) || seats < MIN_NIGHT_SEATS || seats > MAX_NIGHT_SEATS) throw new ValidationError(`Enter ${MIN_NIGHT_SEATS} to ${MAX_NIGHT_SEATS} seats at a table`);
  const place = String(input.place ?? "").replace(/\s+/g, " ").trim();
  if (place.length > 80) throw new ValidationError("Keep the place under 80 characters");
  const next = { day_no, starts, ends, place, tables, seats };
  const night = nightNow(showId, now);
  const db = getDb();
  if (!night) {
    if (clockOf({ ...next, demo: 0, extra: 0, round: 0, round_ends: "", paused_at: "", ended_at: "" } as NightRow, show).ends_at <= now) throw new ValidationError("That is over already. Pick a later time");
    db.prepare("INSERT INTO trade_nights (show_id, day_no, starts, ends, place, tables, seats, created_at) VALUES (@show_id, @day_no, @starts, @ends, @place, @tables, @seats, @at)").run({ ...next, show_id: showId, at: nowIso() });
    return;
  }
  const { row, clock } = night;
  const moved = row.day_no !== day_no || row.starts !== starts || row.ends !== ends;
  if (moved && clockOf({ ...row, ...next, extra: 0 }, show).ends_at <= now) throw new ValidationError("That is over already. Pick a later time");
  tx(() => {
    db.prepare("UPDATE trade_nights SET day_no = @day_no, starts = @starts, ends = @ends, place = @place, tables = @tables, seats = @seats, v = v + 1 WHERE id = @id").run({ ...next, id: row.id });
    if (clock.ended_at) {
      if (!moved) return;
      db.prepare("DELETE FROM trade_night_people WHERE night_id = ?").run(row.id);
      db.prepare("UPDATE trade_nights SET round = 0, round_ends = '', paused_at = '', ended_at = '', extra = 0 WHERE id = ?").run(row.id);
    } else if (moved || row.place !== place) {
      for (const p of peopleOf(row.id).filter(isIn)) notify(p.user_id, { kind: "night", href: `/shows/${show.slug}/trade-night`, dedupeKey: `night:${row.id}:set:${row.v}`, text: `The trade night at ${show.name} has changed: ${whenOf(show, next)}.` });
    }
  });
}

/** Take it off the show. Everything about it goes. */
export function cancelNight(userId: number, showId: number, now = Date.now()): void {
  assertActive(userId);
  const { row, show, clock } = myNight(userId, showId, now);
  if (row.demo) throw new ValidationError("This is the demo’s trade night, and the next visitor wants to see it too. At a show of your own you can cancel it");
  tx(() => {
    if (!clock.ended_at) for (const p of peopleOf(row.id).filter(isIn)) notify(p.user_id, { kind: "night", href: `/shows/${show.slug}`, dedupeKey: `night:${row.id}:off`, text: `The trade night at ${show.name} is cancelled.` });
    getDb().prepare("DELETE FROM trade_nights WHERE id = ?").run(row.id);
  });
}

export type NightMove = "start" | "pause" | "carry_on" | "one_more" | "end";
/** The organizer's buttons. A button that no longer fits, because the round ended meanwhile, does nothing. */
export function runNight(userId: number, showId: number, move: NightMove, now = Date.now()): void {
  assertActive(userId);
  const night = myNight(userId, showId, now);
  const { row, show, clock } = night;
  if (clock.ended_at) return;
  if (move === "one_more") {
    if (row.extra >= MAX_EXTRA) throw new ValidationError(`${MAX_EXTRA} extra rounds is the most`);
    getDb().prepare("UPDATE trade_nights SET extra = extra + 1, v = v + 1 WHERE id = ?").run(row.id);
    return;
  }
  if (move === "start" && now < clock.starts_at - EARLY_MINUTES * 60_000) throw new ValidationError(`You can start it from ${EARLY_MINUTES} minutes before ${shortTime(row.starts)}`);
  const next: NightClock = move === "start" ? startNow(clock, now) : move === "pause" ? pause(clock, now) : move === "carry_on" ? carryOn(clock, now) : { ...clock, ended_at: now };
  if (next === clock) return;
  tx(() => {
    saveClock(row, next);
    if (!clock.round && next.round) seatRound({ row: nightRow(showId)!, show, clock: next }, next.round);
  });
}

export interface NightPerson { id: number; name: string; status: NightStatus; guests: number; table: number }
/** For the organizer: who is in, by the name of the evening. Neither cards nor wants. */
export function listNightPeople(userId: number, showId: number, now = Date.now()): NightPerson[] {
  const night = myNight(userId, showId, now);
  const { table } = sittingNow(night);
  return peopleOf(night.row.id).map((p) => ({ id: p.id, name: p.name, status: p.status, guests: p.guests, table: table.get(p.id) ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
}
/** Out, and not in again this evening. Their page says so in one plain sentence. */
export function removeFromNight(userId: number, showId: number, personId: number, now = Date.now()): void {
  assertActive(userId);
  const { row } = myNight(userId, showId, now);
  const p = peopleOf(row.id).find((x) => x.id === personId);
  if (!p) throw new NotFoundError("That person is not here any more");
  if (p.status !== "removed") tx(() => takeOut(p, "removed", now));
}

export interface NightRoomTable { no: number; names: string[]; /** People there who did not say yes to the screen, and friends without a phone. */ more: number }
export interface NightRoom { night: NightInfo; tables: NightRoomTable[]; waiting: number; v: number }
/** The big screen. Names only of those who said yes to it. */
export function getNightRoom(userId: number, showId: number, now = Date.now()): NightRoom {
  const night = myNight(userId, showId, now);
  const { people, table } = sittingNow(night);
  const tables = Map.groupBy(people.filter((p) => table.get(p.id)), (p) => table.get(p.id)!);
  return {
    night: infoOf(night, now), v: night.row.v,
    tables: [...tables].sort((a, b) => a[0] - b[0]).map(([no, at]) => {
      const named = at.filter((p) => p.on_screen);
      return { no, names: named.map((p) => p.name), more: at.length - named.length + at.reduce((n, p) => n + p.guests, 0) };
    }),
    waiting: people.filter((p) => table.get(p.id) === 0).length,
  };
}

// ---------------------------------------------------------------- taking part

const HIDDEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/gu;
function nightName(raw: string): string {
  // A joiner inside an emoji is a hidden character too, and the one that may stay.
  const name = String(raw ?? "").replace(HIDDEN, (c) => (c === "\u200d" ? c : " ")).replace(/\s+/g, " ").trim();
  if (!name.replace(/\u200d/g, "")) throw new ValidationError("Enter the name you want to go by tonight");
  if ([...name].length > MAX_NIGHT_NAME) throw new ValidationError(`Keep the name under ${MAX_NIGHT_NAME} characters`);
  return name;
}
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

function openNight(showId: number, now: number): Night {
  const night = nightNow(showId, now);
  if (!night) throw new NotFoundError("This show has no trade night");
  if (night.clock.ended_at) throw new ValidationError("This trade night is over");
  return night;
}
function meIn(userId: number, showId: number, now: number): { night: Night; me: PersonRow } {
  const night = openNight(showId, now);
  const me = personOf(night.row.id, userId);
  if (!isIn(me)) throw new ValidationError("You are not in this trade night");
  return { night, me };
}
const early = (clock: NightClock, now: number) => !clock.round && now < clock.starts_at - EARLY_MINUTES * 60_000;
const sizeOf = (people: readonly PersonRow[]) => people.reduce((n, p) => n + 1 + p.guests, 0);
const partyOf = (people: readonly PersonRow[], p: PersonRow) => people.filter((o) => o.id === p.id || (p.party > 0 && o.party === p.party && isIn(o)));

export interface JoinInput {
  name: string;
  on_screen?: boolean;
  /** Friends with them who are not in the app. */
  guests?: number;
  /** A friend's code. */
  with?: string;
}
function guestCount(n: number | undefined, seats: number): number {
  const guests = Math.floor(Number(n) || 0);
  const most = Math.min(MAX_NIGHT_GUESTS, partyLimit(seats) - 1);
  if (guests < 0 || guests > most) throw new ValidationError(most ? `Up to ${most} friends can sit with you, so that there is a chair for somebody new` : "The tables here are too small to bring somebody along");
  return guests;
}
function together(night: Night, me: PersonRow, code: string): void {
  const people = peopleOf(night.row.id);
  const friend = people.find((p) => p.code === code.trim().toUpperCase() && isIn(p));
  if (!friend || friend.id === me.id) throw new ValidationError("That code is not one from tonight. Ask your friend to show it again");
  const party = partyOf(people, friend);
  if (party.some((p) => p.id === me.id)) return;
  if (sizeOf(party) + 1 + me.guests > partyLimit(night.row.seats)) throw new ValidationError(`Up to ${partyLimit(night.row.seats)} friends can sit together here, so that there is a chair for somebody new`);
  if (apartCheck()([me.user_id, ...party.map((p) => p.user_id)])) throw new ValidationError("You can’t sit with that group. You can still join on your own");
  const db = getDb();
  if (!friend.party) db.prepare("UPDATE trade_night_people SET party = id WHERE id = ?").run(friend.id);
  db.prepare("UPDATE trade_night_people SET party = ? WHERE id = ?").run(friend.party || friend.id, me.id);
  touch(friend);
}

/** "I'm in, with my binder." Brings what they marked for trade; bringCards changes that. In the hour before it starts, and during it, they are here at once. */
export function joinNight(userId: number, showId: number, input: JoinInput, now = Date.now()): void {
  assertActive(userId);
  const night = openNight(showId, now);
  const { row, clock } = night;
  const name = nightName(input.name);
  const guests = guestCount(input.guests, row.seats);
  const before = personOf(row.id, userId);
  if (before?.status === "removed") throw new NotAllowedError("The organizer has taken you off this trade night. Talk to them if that is a mistake");
  if (isIn(before)) return;
  if (peopleOf(row.id).filter(isIn).length >= MAX_NIGHT_PEOPLE) throw new ValidationError("This trade night is full");
  tx(() => {
    const status = early(clock, now) ? "coming" : "here";
    getDb().prepare(
      `INSERT INTO trade_night_people (night_id, user_id, name, code, guests, status, on_screen, joined_at) VALUES (@night, @user, @name, @code, @guests, @status, @screen, @at)
       ON CONFLICT (night_id, user_id) DO UPDATE SET name = excluded.name, code = excluded.code, guests = excluded.guests, status = excluded.status, on_screen = excluded.on_screen, party = 0, keep = 0, rev = rev + 1`,
    ).run({ night: row.id, user: userId, name, code: newCode(), guests, status, screen: input.on_screen ? 1 : 0, at: new Date(now).toISOString() });
    const me = personOf(row.id, userId)!;
    putCards(me, usualCards(userId, showId));
    if (input.with?.trim()) together(night, me, input.with);
    bump(row.id);
    if (status === "here") placeNow(night, [me.id]);
  });
}

/** Name, big screen, and how many friends without a phone. A bigger group may need another table; the next round sees to that. */
export function changeMeTonight(userId: number, showId: number, input: Pick<JoinInput, "name" | "on_screen" | "guests">, now = Date.now()): void {
  assertActive(userId);
  const { night, me } = meIn(userId, showId, now);
  const name = nightName(input.name), guests = guestCount(input.guests, night.row.seats);
  const party = partyOf(peopleOf(night.row.id), me);
  if (sizeOf(party) - me.guests + guests > partyLimit(night.row.seats)) throw new ValidationError(`Up to ${partyLimit(night.row.seats)} friends can sit together here, so that there is a chair for somebody new`);
  tx(() => {
    getDb().prepare("UPDATE trade_night_people SET name = ?, on_screen = ?, guests = ? WHERE id = ?").run(name, input.on_screen ? 1 : 0, guests, me.id);
    touch(me);
    const { table } = sittingNow(night);
    const t = table.get(me.id);
    if (!t || guests <= me.guests) return;
    const used = peopleOf(night.row.id).filter((p) => table.get(p.id) === t).reduce((n, p) => n + 1 + p.guests, 0);
    if (used > night.row.seats) placeNow(night, party.filter((p) => table.get(p.id) === t).map((p) => p.id), [t]);
  });
}

/** "I'm here", or "I'm still here" after somebody said that the chair is empty. */
export function arriveAtNight(userId: number, showId: number, now = Date.now()): void {
  assertActive(userId);
  const { night, me } = meIn(userId, showId, now);
  if (me.status === "here") return;
  if (early(night.clock, now)) throw new ValidationError(`Too early: you can say that from ${EARLY_MINUTES} minutes before the start`);
  const db = getDb();
  tx(() => {
    db.prepare("UPDATE trade_night_people SET status = 'here' WHERE id = ?").run(me.id);
    // In their own words: nobody can say it of them again this round.
    if (me.status === "away" && night.clock.round) db.prepare("INSERT OR IGNORE INTO trade_night_empty (person_id, round, by_id) VALUES (?, ?, ?)").run(me.id, night.clock.round, me.id);
    touch(me);
    const { people, table } = sittingNow(night);
    const t = table.get(me.id);
    const at = people.filter((p) => t && table.get(p.id) === t);
    if (!t || sizeOf(at) > night.row.seats || apartCheck()(at.map((p) => p.user_id))) placeNow(night, [me.id]);
  });
}

/** Quietly: nobody is told, the chair is just free. They can come back. */
export function leaveNight(userId: number, showId: number, now = Date.now()): void {
  const night = nightNow(showId, now);
  const me = night && personOf(night.row.id, userId);
  if (night && isIn(me) && !night.clock.ended_at) tx(() => takeOut(me, "left", now));
}

export function sitWithFriend(userId: number, showId: number, code: string, now = Date.now()): void {
  assertActive(userId);
  const { night, me } = meIn(userId, showId, now);
  tx(() => {
    together(night, me, code);
    const people = peopleOf(night.row.id), { table } = sittingNow(night);
    const mine = people.find((p) => p.id === me.id)!;
    const friend = partyOf(people, mine).find((p) => p.id !== me.id && table.get(p.id));
    // To the friend's table now if there is a chair; the next round puts them together in any case.
    if (friend && mine.status === "here" && table.get(friend.id) !== table.get(me.id)) {
      const t = table.get(friend.id)!, at = people.filter((p) => table.get(p.id) === t);
      if (sizeOf(at) + 1 + me.guests <= night.row.seats) placeNow(night, [me.id]);
    }
    touch(mine);
  });
}
export function sitAlone(userId: number, showId: number, now = Date.now()): void {
  assertActive(userId);
  const { me } = meIn(userId, showId, now);
  if (!me.party) return;
  getDb().prepare("UPDATE trade_night_people SET party = 0 WHERE id = ?").run(me.id);
  touch(me);
}

/** For somebody who does not want to get up, or for a child: the table stays, and others come to it. */
export function keepSeat(userId: number, showId: number, keep: boolean, now = Date.now()): void {
  assertActive(userId);
  const { night, me } = meIn(userId, showId, now);
  if (keep && !sittingNow(night).table.get(me.id)) throw new ValidationError("You can keep a seat once you have one");
  getDb().prepare("UPDATE trade_night_people SET keep = ? WHERE id = ?").run(keep ? 1 : 0, me.id);
  touch(me);
}

/** Another table, now, without a word about why. Friends come along. */
export function otherTable(userId: number, showId: number, now = Date.now()): void {
  assertActive(userId);
  const { night, me } = meIn(userId, showId, now);
  const { people, table } = sittingNow(night);
  const t = table.get(me.id);
  if (!t) throw new ValidationError("You have no table just now");
  const been = seatsOf(night.row.id, night.clock.round).filter((s) => s.person_id === me.id && s.table_no).map((s) => s.table_no);
  if (been.length > MOVES_A_ROUND) throw new ValidationError(`${MOVES_A_ROUND} moves in one round is the most. The next round brings a new table`);
  tx(() => {
    if (!placeNow(night, partyOf(people, me).filter((p) => table.get(p.id) === t).map((p) => p.id), been)) throw new ValidationError("No other table has room for you right now. If you want to be away from somebody, block them or tell the organizer");
    getDb().prepare("UPDATE trade_night_people SET keep = 0 WHERE id = ?").run(me.id);
    fillChairs(night);
  });
}

/** Two at the same table in this round, and what I may do about the other. */
function tablemate(userId: number, showId: number, personId: number, now: number) {
  const { night, me } = meIn(userId, showId, now);
  const { people, table } = sittingNow(night);
  const other = people.find((p) => p.id === personId);
  if (!other || other.id === me.id || !table.get(me.id) || table.get(me.id) !== table.get(other.id)) throw new ValidationError("That person is not at your table any more");
  return { night, me, other, at: people.filter((p) => table.get(p.id) === table.get(me.id)) };
}
/** "Nobody is on that chair." At a table with four or more others it takes two to say so. Their phone asks whether they are still here. */
export function chairIsEmpty(userId: number, showId: number, personId: number, now = Date.now()): void {
  assertActive(userId);
  const { night, me, other, at } = tablemate(userId, showId, personId, now);
  const db = getDb(), round = night.clock.round;
  if (db.prepare("SELECT 1 FROM trade_night_empty WHERE person_id = ? AND round = ? AND by_id = ?").get(other.id, round, other.id)) throw new ValidationError(`${other.name} has said they are still here`);
  tx(() => {
    db.prepare("INSERT OR IGNORE INTO trade_night_empty (person_id, round, by_id) VALUES (?, ?, ?)").run(other.id, round, me.id);
    const { n } = db.prepare("SELECT COUNT(*) AS n FROM trade_night_empty WHERE person_id = ? AND round = ?").get(other.id, round) as { n: number };
    if (n < (at.length - 1 >= 4 ? 2 : 1)) return;
    db.prepare("UPDATE trade_night_people SET status = 'away' WHERE id = ?").run(other.id);
    touch(other);
    fillChairs(night);
  });
}

/** Whoever I sit or sat with tonight, for a block or a report. */
export function nightCompanion(userId: number, personId: number): { user_id: number; name: string; show_name: string } | null {
  return (getDb().prepare(
    `SELECT o.user_id, o.name, s.name AS show_name FROM trade_night_people o JOIN trade_nights n ON n.id = o.night_id JOIN shows s ON s.id = n.show_id
     WHERE o.id = @person AND o.user_id <> @me AND (s.organizer_id = @me OR EXISTS (SELECT 1 FROM trade_night_seats a JOIN trade_night_people m ON m.id = a.person_id AND m.user_id = @me
       JOIN trade_night_seats b ON b.night_id = a.night_id AND b.round = a.round AND b.table_no = a.table_no AND b.person_id = o.id WHERE a.night_id = o.night_id AND a.table_no > 0))`,
  ).get({ me: userId, person: personId }) as { user_id: number; name: string; show_name: string } | undefined) ?? null;
}
/** The block there is, on somebody known only by tonight's name. The list on the account page says that name too. */
export function blockTablemate(userId: number, personId: number): void {
  const other = nightCompanion(userId, personId);
  if (!other) throw new NotFoundError("That person is not here any more");
  const known = getDb().prepare("SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?").get(userId, other.user_id);
  blockPerson(userId, other.user_id);
  if (!known) getDb().prepare("UPDATE blocks SET called = ? WHERE blocker_id = ? AND blocked_id = ?").run(other.name, userId, other.user_id);
}

// ---------------------------------------------------------------- the binder

export interface NightBinder { cards: (NightCard & { along: boolean })[] }
/** What they can bring, with what is along. */
export function getNightBinder(userId: number, showId: number, now = Date.now()): NightBinder {
  const { me } = meIn(userId, showId, now);
  const along = new Set((getDb().prepare("SELECT card_id AS id FROM trade_night_cards WHERE person_id = ?").all(me.id) as { id: number }[]).map((r) => r.id));
  return { cards: tradeable(userId, showId).map((c) => ({ ...c, along: along.has(c.card_id) })).sort((a, b) => Number(b.along) - Number(a.along) || Number(openToTrade(b.intent as never)) - Number(openToTrade(a.intent as never))) };
}
export function bringCards(userId: number, showId: number, cardIds: readonly number[], now = Date.now()): void {
  assertActive(userId);
  const { me } = meIn(userId, showId, now);
  const can = new Set(tradeable(userId, showId).map((c) => c.card_id));
  const ids = cleanIds(cardIds).filter((id) => can.has(id));
  if (ids.length > MAX_NIGHT_CARDS) throw new ValidationError(`${MAX_NIGHT_CARDS} cards is the most for one evening. Leave some out`);
  tx(() => { putCards(me, ids); touch(me); });
}
/** "It's gone": traded at the table, or not for trade after all. Only takes it off tonight's list. */
export function cardGoneTonight(userId: number, showId: number, cardId: number, now = Date.now()): void {
  assertActive(userId);
  const { me } = meIn(userId, showId, now);
  tx(() => {
    if (getDb().prepare("DELETE FROM trade_night_cards WHERE person_id = ? AND card_id = ?").run(me.id, cardId).changes) touch(me);
  });
}

// ---------------------------------------------------------------- what a phone shows

export type NightState = "soon" | "early" | "on" | "paused" | "over";
export interface NightInfo {
  state: NightState;
  day: string; when: string; starts: number; place: string; tables: number; seats: number; demo: boolean;
  round: number; rounds: number; round_minutes: number;
  /** ms until the round ends, or until it begins. */
  left: number;
  /** ms since the evening ended. */
  over_for: number;
  can_start: boolean;
}
function infoOf({ row, show, clock }: Night, now: number): NightInfo {
  const state: NightState = clock.ended_at ? "over" : clock.paused_at ? "paused" : clock.round ? "on" : early(clock, now) ? "soon" : "early";
  const at = clock.paused_at || now;
  return {
    state, day: nightDay(show, row.day_no), when: whenOf(show, row), starts: row.starts, place: row.place, tables: row.tables, seats: row.seats, demo: row.demo === 1,
    round: clock.round, rounds: roundsInAll(clock), round_minutes: ROUND_MINUTES,
    left: clock.ended_at ? 0 : Math.max(0, (clock.round ? clock.round_ends : clock.starts_at) - at), over_for: clock.ended_at ? now - clock.ended_at : 0,
    can_start: !clock.round && !clock.ended_at && now >= clock.starts_at - EARLY_MINUTES * 60_000,
  };
}

/** Only the clock of it and nobody in it, for the big board (./board), which asks all day. */
export function nightAt(showId: number, now: number): NightInfo | null {
  const night = nightClock(showId, now);
  return night && infoOf(night, now);
}

export interface NightTableCard { card_id: number; title: string; face: Pick<NightCard, "name" | "set_name" | "category" | "variant" | "grader" | "grade" | "year" | "card_number" | "image_url">; /** want: they asked for it. set: a hole. near: close to a want. */ why: "want" | "set" | "near"; /** My own want or set. */ mine: string; want_id: number | null }
export interface Tablemate {
  person_id: number; name: string; guests: number; friend: boolean; met: boolean; level: Level;
  /** "has the Umbreon VMAX you want, and wants your Gengar", or "" */
  reason: string;
  /** Cards of theirs that I look for. */
  theirs: NightTableCard[];
  /** Cards of mine that they look for. */
  mine: NightTableCard[];
  /** The ordinary trade proposal, when it works between these two: the other has a case here with that card in it. */
  deal: string | null;
}
export interface MyNight {
  person_id: number; name: string; code: string; status: NightStatus; guests: number; on_screen: boolean; keep: boolean; cards: number;
  friends: { id: number; name: string }[];
  /** 0: no chair this round. Null: nobody is seated. */
  table: number | null;
  start: string;
  mates: Tablemate[];
  /** Afterwards: everybody they shared a table with. */
  sat_with: { person_id: number; name: string }[];
}
export interface NightView { info: NightInfo; people: number; me: MyNight | null; party_limit: number; friend: string | null; /** What nightPulse says for this very page. */ pulse: string }

/** Everything for the page. `code`: somebody opened a friend's link. */
export function getNight(showId: number, userId: number | null, { now = Date.now(), code = "" }: { now?: number; code?: string } = {}): NightView | null {
  sweepNights(now);
  const night = nightNow(showId, now);
  if (!night) return null;
  const people = peopleOf(night.row.id);
  const me = userId === null ? undefined : people.find((p) => p.user_id === userId);
  const friend = code && !isIn(me) ? people.find((p) => p.code === code.toUpperCase() && isIn(p)) : undefined;
  return {
    info: infoOf(night, now), people: people.filter(isIn).reduce((n, p) => n + 1 + p.guests, 0), party_limit: partyLimit(night.row.seats),
    // Whoever holds the code was given it, and joins the person by this name.
    friend: friend?.name ?? null, me: me ? mineOf(night, people, me) : null,
    pulse: userId === null ? "" : nightPulse(showId, userId, false, now)?.v ?? "",
  };
}

function mineOf(night: Night, people: readonly PersonRow[], me: PersonRow): MyNight {
  const { row, show, clock } = night;
  const base = {
    person_id: me.id, name: me.name, code: me.code, status: me.status, guests: me.guests, on_screen: me.on_screen === 1, keep: me.keep === 1,
    cards: (getDb().prepare("SELECT COUNT(*) AS n FROM trade_night_cards WHERE person_id = ?").get(me.id) as { n: number }).n,
    friends: isIn(me) ? partyOf(people, me).filter((p) => p.id !== me.id).map((p) => ({ id: p.id, name: p.name })) : [],
    table: null, start: "", mates: [], sat_with: [],
  };
  const check = apartCheck();
  const seats = seatsOf(row.id);
  const shared = Map.groupBy(seats.filter((s) => s.table_no), (s) => `${s.round}:${s.table_no}`);
  const metIn = (before: number) => new Set([...shared.values()].filter((at) => at[0].round < before && at.some((s) => s.person_id === me.id)).flatMap((at) => at.map((s) => s.person_id)));
  if (clock.ended_at) {
    const met = metIn(Infinity);
    return { ...base, friends: [], sat_with: people.filter((p) => met.has(p.id) && p.id !== me.id && !check([me.user_id, p.user_id])).map((p) => ({ person_id: p.id, name: p.name })) };
  }
  if (me.status !== "here" || !clock.round) return base;
  const { people: here, table } = sittingNow(night);
  const mine = table.get(me.id) ?? 0;
  if (!mine) return { ...base, table: 0 };
  const mates = here.filter((p) => p.id !== me.id && table.get(p.id) === mine && !check([me.user_id, p.user_id]));
  const talk = talkAmong(guestsOf([me, ...mates], show.id));
  const met = metIn(clock.round);
  const account = new Map((getDb().prepare("SELECT id, name FROM users WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(mates.map((p) => p.user_id))) as { id: number; name: string }[]).map((u) => [u.id, u.name]));
  const view = mates.map((p) => {
    const gets = talk.gets(me.id, p.id), gives = talk.gets(p.id, me.id);
    const between = { mine: gets, theirs: gives, common: talk.common(me.id, p.id) };
    const friend = me.party > 0 && p.party === me.party;
    const card = (c: NightCard, why: NightTableCard["why"], own = "", want_id: number | null = null): NightTableCard => ({ card_id: c.card_id, title: cardTitle(c), face: faceOf(c), why, mine: own, want_id });
    const mate: Tablemate = {
      person_id: p.id, name: p.name, guests: p.guests, friend, met: met.has(p.id), level: talk.level(me.id, p.id), reason: reason(between),
      theirs: gets ? [...gets.want.map((g) => card(g.card, "want", g.want.query, g.want.id)), ...gets.hole.map((g) => card(g.card, "set", g.set)), ...gets.near.map((g) => card(g.card, "near", g.want.query))] : [],
      // Which words they typed, and which set it is, stays with them.
      mine: gives ? [...gives.want.map((g) => card(g.card, "want")), ...gives.hole.map((g) => card(g.card, "set")), ...gives.near.map((g) => card(g.card, "near"))] : [],
      deal: null,
    };
    // Under another name tonight: a link to the case would say who it is.
    if (account.get(p.user_id) === p.name) mate.deal = dealWith(show, p.user_id, me.user_id, mate.theirs.map((c) => c.card_id));
    return { mate, worth: talk.value(me.id, p.id) * (met.has(p.id) ? 0.25 : 1), line: startWith(p.name, between, met.has(p.id)) };
  }).sort((a, b) => Number(a.mate.friend) - Number(b.mate.friend) || b.worth - a.worth || a.mate.person_id - b.mate.person_id);
  const first = view.find((m) => !m.mate.friend);
  return { ...base, table: mine, start: first?.line ?? "", mates: view.map((m) => m.mate) };
}

const faceOf = ({ name, set_name, category, variant, grader, grade, year, card_number, image_url }: NightCard) => ({ name, set_name, category, variant, grader, grade, year, card_number, image_url });
function dealWith(show: Show, vendorId: number, myId: number, cardIds: readonly number[]): string | null {
  if (!cardIds.length || vendorId === myId || showPhase(show) === "past") return null;
  const e = getDb().prepare(
    `SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id JOIN cards c ON c.id = sc.card_id
     WHERE sv.show_id = ? AND sv.user_id = ? AND sv.removed_at = '' AND sc.status = 'available' AND sc.lent = 0 AND c.intent IN ('for_trade','sale_or_trade')
       AND sc.card_id IN (SELECT value FROM json_each(?)) ORDER BY sc.id LIMIT 1`,
  ).get(show.id, vendorId, JSON.stringify(cardIds)) as { id: number } | undefined;
  return e ? `/trades/new?card=${e.id}` : null;
}

export interface Pulse { v: string; left: number; round: number }
/** For a phone in a pocket: a few bytes that change when its page would. `room`: the organizer's screens, where everything counts. */
export function nightPulse(showId: number, userId: number, room = false, now = Date.now()): Pulse | null {
  const night = nightNow(showId, now);
  if (!night) return null;
  const { row, show, clock } = night;
  const pulse = (v: string): Pulse => ({ v, round: clock.round, left: infoOf(night, now).left });
  if (room) return show.organizer_id === userId ? pulse(`r${row.v}`) : null;
  const all = [row.id, clock.round, row.round_ends, row.paused_at, row.ended_at, row.starts, row.ends, row.day_no, row.extra, row.place].join("|");
  const me = personOf(row.id, userId);
  if (!me) return pulse(all);
  const { people, table } = sittingNow(night);
  const t = table.get(me.id);
  const at = people.filter((p) => p.id !== me.id && ((t && table.get(p.id) === t) || (me.party && p.party === me.party)));
  return pulse([all, me.status, me.rev, t ?? "", ...at.map((p) => `${p.id}.${p.rev}`)].join("|"));
}

/** One line for the show page. Writes nothing. Null: no trade night, or it is over. */
export function nightLine(show: Show, userId: number | null, now = Date.now()): { note: string; mine: boolean } | null {
  const row = nightRow(show.id);
  if (!row) return null;
  const clock = row.demo ? { ...clockOf(row, show), ended_at: 0 } : tick(clockOf(row, show), now);
  if (clock.ended_at) return null;
  const me = userId === null ? undefined : personOf(row.id, userId);
  const on = row.demo === 1 || clock.round > 0;
  const { n } = getDb().prepare("SELECT COALESCE(SUM(1 + guests), 0) AS n FROM trade_night_people WHERE night_id = ? AND status IN ('coming','here','away')").get(row.id) as { n: number };
  const note = isIn(me) ? (on ? "Your table for this round" : `You are in. ${whenOf(show, row)}`) : on ? `On now, ${n} in the room. We find you a table with somebody to trade with` : whenOf(show, row);
  return { note, mine: isIn(me) };
}

/** For the organizer's form. */
export function getNightSetup(userId: number, showId: number, now = Date.now()): (NightInput & { info: NightInfo; people: number }) | null {
  myShow(userId, showId);
  const night = nightNow(showId, now);
  if (!night) return null;
  const { day_no, starts, ends, place, tables, seats } = night.row;
  return { day_no, starts, ends: ends % 1440, place, tables, seats, info: infoOf(night, now), people: peopleOf(night.row.id).filter(isIn).length };
}
