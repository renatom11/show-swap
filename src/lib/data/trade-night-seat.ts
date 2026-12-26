// Trade night, the inside: the rows, the clock written down, and who gets which chair. What people and organizers do is in
// ./trade-night. Nothing here runs by itself: whoever looks first after a round has ended seats the next one (nightNow).
import { getDb } from "@/lib/db";
import { instantOf, ROUND_MINUTES, tick, type NightClock } from "@/lib/trade-night/clock";
import { talkAmong, type BroughtCard, type Guest, type Level, type NightWant, type Talk } from "@/lib/trade-night/reasons";
import { findChairs, seat, type Sitter } from "@/lib/trade-night/seating";
import type { Show } from "@/lib/types";
import { cameFrom } from "./came-from";
import { builtSetsOf, type SetChase } from "./sets";
import { getShow } from "./shows";
import { apartCheck } from "./standing";
import { unavailableCollectionCards } from "./trades";
import { tx } from "./util";

export type NightStatus = "coming" | "here" | "away" | "left" | "removed";
export interface NightRow {
  id: number; show_id: number; day_no: number; starts: number; ends: number; place: string; tables: number; seats: number; extra: number;
  round: number; round_ends: string; paused_at: string; ended_at: string; v: number; demo: number; cycle: number; created_at: string;
}
export interface PersonRow {
  id: number; night_id: number; user_id: number; name: string; code: string; party: number; guests: number; status: NightStatus;
  on_screen: number; keep: number; rev: number; stays: number; joined_at: string;
}
export interface SeatRow { night_id: number; round: number; person_id: number; table_no: number; sits: number; good: Level }
export interface Night { row: NightRow; show: Show; clock: NightClock }
export type NightCard = BroughtCard & { year: number | null; card_number: string; condition: string; image_url: string; intent: string };

/** Cards one person can have along. Nobody goes through more in 25 minutes, and 200 people are matched in one go. */
export const MAX_NIGHT_CARDS = 200;
/** The evening stays on the phones of those who were there for this long, to be able to report or block somebody. Then it is gone. */
export const AFTER_MS = 24 * 3600_000;

// ---------------------------------------------------------------- the demo's evening

/** Four rounds long. Each evening of the demo has had one round already when it begins and is replaced in its fifth, so it is always in full swing. */
const DEMO_CYCLE = 4 * ROUND_MINUTES * 60_000;
/** Somebody paused or ended the demo's: it starts again after this, for the next visitor. */
const DEMO_REST = 10 * 60_000;
/** What it goes back to, whatever a visitor has set. */
export const DEMO_ROOM = { place: "Hall B, behind the food", tables: 8, seats: 5 };

function demoClock(cycle: number): Pick<NightClock, "starts_at" | "ends_at"> {
  const starts_at = cycle * DEMO_CYCLE - ROUND_MINUTES * 60_000;
  return { starts_at, ends_at: starts_at + 6 * ROUND_MINUTES * 60_000 };
}
function resetDemo(row: NightRow, cycle: number): void {
  const db = getDb();
  db.prepare("DELETE FROM trade_night_seats WHERE night_id = ?").run(row.id);
  db.prepare("DELETE FROM trade_night_people WHERE night_id = ? AND stays = 0").run(row.id);
  db.prepare("DELETE FROM trade_night_empty WHERE person_id IN (SELECT id FROM trade_night_people WHERE night_id = ?)").run(row.id);
  db.prepare("UPDATE trade_night_people SET status = 'here', keep = 0, on_screen = 1, rev = rev + 1, name = COALESCE((SELECT u.name FROM users u WHERE u.id = user_id), name) WHERE night_id = ?").run(row.id);
  for (const p of peopleOf(row.id)) putCards(p, usualCards(p.user_id, row.show_id));
  db.prepare("UPDATE trade_nights SET cycle = ?, round = 0, round_ends = '', paused_at = '', ended_at = '', extra = 0, place = ?, tables = ?, seats = ?, v = v + 1 WHERE id = ?").run(cycle, DEMO_ROOM.place, DEMO_ROOM.tables, DEMO_ROOM.seats, row.id);
}

// ---------------------------------------------------------------- rows

const msOf = (iso: string) => (iso ? Date.parse(iso) : 0);
const isoOf = (ms: number) => (ms ? new Date(ms).toISOString() : "");

export const nightRow = (showId: number) => getDb().prepare("SELECT * FROM trade_nights WHERE show_id = ?").get(showId) as NightRow | undefined;
export const peopleOf = (nightId: number) => getDb().prepare("SELECT * FROM trade_night_people WHERE night_id = ? ORDER BY id").all(nightId) as PersonRow[];
export const personOf = (nightId: number, userId: number) => getDb().prepare("SELECT * FROM trade_night_people WHERE night_id = ? AND user_id = ?").get(nightId, userId) as PersonRow | undefined;

/** The day of the evening. */
export const nightDay = (show: Pick<Show, "starts_on">, dayNo: number) => new Date(Date.parse(`${show.starts_on}T00:00:00Z`) + dayNo * 86_400_000).toISOString().slice(0, 10);

export function clockOf(row: NightRow, show: Show): NightClock {
  const day = nightDay(show, row.day_no);
  const span = row.demo ? demoClock(row.cycle) : { starts_at: instantOf(show, day, row.starts), ends_at: instantOf(show, day, row.ends) };
  return {
    starts_at: span.starts_at, ends_at: span.ends_at + row.extra * ROUND_MINUTES * 60_000,
    round: row.round, round_ends: msOf(row.round_ends), paused_at: msOf(row.paused_at), ended_at: msOf(row.ended_at),
  };
}
export function saveClock(row: NightRow, c: NightClock): void {
  getDb().prepare("UPDATE trade_nights SET round = ?, round_ends = ?, paused_at = ?, ended_at = ?, v = v + 1 WHERE id = ?")
    .run(c.round, isoOf(c.round_ends), isoOf(c.paused_at), isoOf(c.ended_at), row.id);
  // Which cards somebody had along is nobody's business once it is over.
  if (c.ended_at) getDb().prepare("DELETE FROM trade_night_cards WHERE person_id IN (SELECT id FROM trade_night_people WHERE night_id = ?)").run(row.id);
}
/** The room's screen looks again. */
export const bump = (nightId: number) => void getDb().prepare("UPDATE trade_nights SET v = v + 1 WHERE id = ?").run(nightId);
/** So does everybody at this person's table. */
export function touch(p: Pick<PersonRow, "id" | "night_id">): void {
  getDb().prepare("UPDATE trade_night_people SET rev = rev + 1 WHERE id = ?").run(p.id);
  bump(p.night_id);
}

/** The demo's evening begins anew. */
const isStale = (row: NightRow, clock: NightClock, now: number): boolean =>
  Boolean(row.demo) && (Math.floor(now / DEMO_CYCLE) !== row.cycle || [clock.paused_at, clock.ended_at].some((t) => t > 0 && now - t > DEMO_REST));
/** Only what the clock says. Nobody is seated and nothing is written: that is left to the first person who looks at their own table. */
export function nightClock(showId: number, now: number): Night | null {
  const was = nightRow(showId), show = was && getShow(showId);
  if (!was || !show) return null;
  const row = isStale(was, clockOf(was, show), now) ? { ...was, cycle: Math.floor(now / DEMO_CYCLE), round: 0, round_ends: "", paused_at: "", ended_at: "", extra: 0 } : was;
  return { row, show, clock: tick(clockOf(row, show), now) };
}

/** The evening as it stands now, with everybody seated who should be. Null: this show has none. */
export function nightNow(showId: number, now: number): Night | null {
  const row = nightRow(showId);
  const show = row && getShow(showId);
  if (!row || !show) return null;
  const clock = clockOf(row, show);
  const cycle = Math.floor(now / DEMO_CYCLE), stale = isStale(row, clock, now);
  const next = stale ? null : tick(clock, now);
  if (next === clock) return { row, show, clock };
  return tx(() => {
    if (stale) resetDemo(row, cycle);
    const from = nightRow(showId)!;
    const to = next ?? tick(clockOf(from, show), now);
    saveClock(from, to);
    const night: Night = { row: nightRow(showId)!, show, clock: to };
    // The demo's evening has a past, so that somebody who walks in now is not in its first round.
    if (!to.ended_at) for (let r = stale ? 1 : to.round; r > 0 && r <= to.round; r++) seatRound(night, r);
    return night;
  });
}

/** Evenings that are over: finished off a day later, whether or not anybody comes back to look. */
export function sweepNights(now: number): void {
  const db = getDb();
  const open = db.prepare("SELECT n.show_id AS id FROM trade_nights n JOIN shows s ON s.id = n.show_id WHERE n.demo = 0 AND n.ended_at = '' AND s.ends_on < ?")
    .all(new Date(now - 2 * 86_400_000).toISOString().slice(0, 10)) as { id: number }[];
  for (const { id } of open) nightNow(id, now);
  db.prepare("DELETE FROM trade_night_people WHERE night_id IN (SELECT id FROM trade_nights WHERE demo = 0 AND ended_at <> '' AND ended_at < ?)").run(new Date(now - AFTER_MS).toISOString());
}

// ---------------------------------------------------------------- cards

/** What they marked for trade and can bring: theirs, not promised, not sold, and not left at home when they have a case at this show. */
export function tradeable(userId: number, showId: number): NightCard[] {
  const rows = getDb().prepare(
    `SELECT c.id AS card_id, c.name, c.set_name, c.category, c.variant, c.grader, c.grade, c.year, c.card_number, c.condition, c.image_url, c.intent,
       COALESCE(t.text, '') AS text, COALESCE(sl.set_key, '') AS set_key, COALESCE(sl.slot, '') AS slot, sl.total AS total
     FROM cards c LEFT JOIN card_search t ON t.card_id = c.id LEFT JOIN card_slots sl ON sl.card_id = c.id
     WHERE c.owner_id = ? AND c.quantity > 0 AND c.intent <> 'pc'
       AND NOT EXISTS (SELECT 1 FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.card_id = c.id AND sv.show_id = ? AND sc.location = 'off_site')
     ORDER BY c.id DESC`,
  ).all(userId, showId) as NightCard[];
  const gone = unavailableCollectionCards(rows.map((r) => r.card_id));
  return rows.filter((r) => !gone.has(r.card_id));
}
/** Without anybody choosing: everything marked for trade, the newest first. */
export const usualCards = (userId: number, showId: number) =>
  tradeable(userId, showId).filter((c) => c.intent === "for_trade" || c.intent === "sale_or_trade").slice(0, MAX_NIGHT_CARDS).map((c) => c.card_id);

export function putCards(p: Pick<PersonRow, "id">, cardIds: readonly number[]): void {
  const db = getDb();
  db.prepare("DELETE FROM trade_night_cards WHERE person_id = ?").run(p.id);
  db.prepare("INSERT OR IGNORE INTO trade_night_cards (person_id, card_id) SELECT ?, value FROM json_each(?)").run(p.id, JSON.stringify(cardIds.slice(0, MAX_NIGHT_CARDS)));
}

/** These people with what they brought and what they look for. Only for matching: a want or a set of theirs is shown to nobody else. */
export function guestsOf(people: readonly Pick<PersonRow, "id" | "user_id">[], showId: number): Guest<NightCard>[] {
  const db = getDb();
  const ids = JSON.stringify(people.map((p) => p.id)), users = JSON.stringify(people.map((p) => p.user_id));
  const cards = db.prepare(
    `SELECT b.person_id, c.id AS card_id, c.name, c.set_name, c.category, c.variant, c.grader, c.grade, c.year, c.card_number, c.condition, c.image_url, c.intent,
       COALESCE(t.text, '') AS text, COALESCE(sl.set_key, '') AS set_key, COALESCE(sl.slot, '') AS slot, sl.total AS total
     FROM trade_night_cards b JOIN trade_night_people p ON p.id = b.person_id JOIN cards c ON c.id = b.card_id AND c.owner_id = p.user_id
     LEFT JOIN card_search t ON t.card_id = c.id LEFT JOIN card_slots sl ON sl.card_id = c.id
     WHERE b.person_id IN (SELECT value FROM json_each(?)) AND c.quantity > 0 AND c.intent <> 'pc' ORDER BY c.id`,
  ).all(ids) as (NightCard & { person_id: number })[];
  const gone = unavailableCollectionCards(cards.map((c) => c.card_id));
  const wants = db.prepare("SELECT id, user_id, query, form, min_grade, game FROM wants WHERE paused = 0 AND (show_id IS NULL OR +show_id = ?) AND user_id IN (SELECT value FROM json_each(?)) ORDER BY id")
    .all(showId, users) as (NightWant & { user_id: number })[];
  const sets = builtSetsOf(db.prepare("SELECT * FROM set_chases WHERE status = 'on' AND user_id IN (SELECT value FROM json_each(?)) ORDER BY id").all(users) as SetChase[]);
  const came = cameFrom(people.map((p) => p.user_id), showId), gave = (user: number) => new Set([...came].flatMap(([id, c]) => (c.users.has(user) ? [id] : [])));
  const byPerson = Map.groupBy(cards.filter((c) => !gone.has(c.card_id)), (c) => c.person_id);
  const wantsOf = Map.groupBy(wants, (w) => w.user_id), setsOf = Map.groupBy(sets, (s) => s.user_id);
  return people.map((p) => ({
    id: p.id, cards: byPerson.get(p.id) ?? [], wants: wantsOf.get(p.user_id) ?? [], gave: gave(p.user_id),
    sets: (setsOf.get(p.user_id) ?? []).filter((s) => s.missing.length).map((s) => ({ key: s.key, name: s.name, total: s.total, printing: s.printing, missing: new Set(s.missing) })),
  }));
}

// ---------------------------------------------------------------- chairs

export const seatsOf = (nightId: number, round?: number) => (round === undefined
  ? getDb().prepare("SELECT * FROM trade_night_seats WHERE night_id = ? ORDER BY round, person_id").all(nightId)
  : getDb().prepare("SELECT * FROM trade_night_seats WHERE night_id = ? AND round = ? ORDER BY person_id").all(nightId, round)) as SeatRow[];

interface Past { met: (a: number, b: number) => number; waited: Map<number, number>; dry: Map<number, number>; last: Map<number, number> }
function pastOf(seats: readonly SeatRow[], before: number): Past {
  const met = new Map<string, number>(), waited = new Map<number, number>(), dry = new Map<number, number>(), last = new Map<number, number>();
  const add = <K,>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
  const at = Map.groupBy(seats.filter((s) => s.round < before), (s) => `${s.round}:${s.table_no}`);
  for (const group of at.values()) for (const s of group) {
    if (s.sits && s.good < 2) add(dry, s.person_id);
    if (!s.table_no) { add(waited, s.person_id); continue; }
    if (s.sits) last.set(s.person_id, s.table_no);
    for (const o of group) if (o !== s) add(met, `${s.person_id}:${o.person_id}`);
  }
  return { met: (a, b) => met.get(`${a}:${b}`) ?? 0, waited, dry, last };
}

function apartness(people: readonly PersonRow[]): (a: number, b: number) => boolean {
  const check = apartCheck(), user = new Map(people.map((p) => [p.id, p.user_id]));
  return (a, b) => check([user.get(a)!, user.get(b)!]);
}
const sitterOf = (p: PersonRow, past: Past): Sitter => ({
  id: p.id, party: p.party || p.id, size: 1 + p.guests, keep: p.keep ? past.last.get(p.id) ?? 0 : 0, waited: past.waited.get(p.id) ?? 0, dry: past.dry.get(p.id) ?? 0,
});
/** The best reason somebody has at a table: whom they came with and whom they have met does not count. */
function bestOf(p: PersonRow, others: readonly PersonRow[], talk: Talk<NightCard>, past: Past): Level {
  return others.reduce<Level>((n, o) => (o.id === p.id || (o.party || o.id) === (p.party || p.id) || past.met(p.id, o.id) ? n : (Math.max(n, talk.level(p.id, o.id)) as Level)), 0);
}

export function seatRound({ row, show }: Night, round: number): void {
  const db = getDb();
  const people = peopleOf(row.id).filter((p) => p.status === "here" && !apartCheckOne(p.user_id));
  const past = pastOf(seatsOf(row.id), round);
  const talk = talkAmong(guestsOf(people, show.id));
  const { at, waiting } = seat({
    people: people.map((p) => sitterOf(p, past)), tables: row.tables, seats: row.seats, value: talk.value, apart: apartness(people), met: past.met, last: past.last, seed: row.id * 1000 + round,
  });
  const tables = Map.groupBy(people.filter((p) => at.has(p.id)), (p) => at.get(p.id)!);
  const put = db.prepare("INSERT OR REPLACE INTO trade_night_seats (night_id, round, person_id, table_no, sits, good) VALUES (?, ?, ?, ?, 1, ?)");
  db.prepare("DELETE FROM trade_night_seats WHERE night_id = ? AND round = ?").run(row.id, round);
  for (const p of people) {
    const t = at.get(p.id) ?? 0;
    put.run(row.id, round, p.id, t, t ? bestOf(p, tables.get(t)!, talk, past) : 0);
  }
  for (const id of waiting) db.prepare("UPDATE trade_night_people SET keep = 0 WHERE id = ? AND keep = 1").run(id);
}
const apartCheckOne = (userId: number) => getDb().prepare("SELECT 1 FROM accounts_off WHERE user_id = ?").get(userId) !== undefined;

/** Who is on which chair now. Somebody who is away or has left is on none. */
export function sittingNow(night: Night): { people: PersonRow[]; table: Map<number, number> } {
  const people = peopleOf(night.row.id).filter((p) => p.status === "here");
  const here = new Set(people.map((p) => p.id));
  return { people, table: new Map(seatsOf(night.row.id, night.clock.round).filter((s) => s.sits && here.has(s.person_id)).map((s) => [s.person_id, s.table_no])) };
}

/**
 * A chair in the middle of a round for people who belong together: with a friend who sits already, else wherever they have most to talk
 * about, else none until somebody leaves or the next round. `not`: tables they left. Returns the table, 0 for none.
 */
export function placeNow(night: Night, ids: readonly number[], not: readonly number[] = []): number {
  const { row, show, clock } = night;
  if (!clock.round || clock.ended_at) return 0;
  const { people, table } = sittingNow(night);
  const movers = people.filter((p) => ids.includes(p.id));
  if (!movers.length) return 0;
  const past = pastOf(seatsOf(row.id), clock.round);
  const seated = people.filter((p) => (table.get(p.id) ?? 0) > 0 && !movers.includes(p));
  const talk = talkAmong(guestsOf([...seated, ...movers], show.id));
  const apart = apartness(people);
  const as = (p: PersonRow) => ({ ...sitterOf(p, past), table: table.get(p.id) ?? 0 });
  const room = (t: number) => row.seats - seated.filter((p) => table.get(p.id) === t).reduce((n, p) => n + 1 + p.guests, 0);
  const size = movers.reduce((n, p) => n + 1 + p.guests, 0);
  const friend = seated.find((p) => p.party && p.party === movers[0].party && !not.includes(table.get(p.id)!) && room(table.get(p.id)!) >= size
    && !seated.some((o) => table.get(o.id) === table.get(p.id) && movers.some((m) => apart(m.id, o.id))));
  const to = friend ? table.get(friend.id)! : findChairs({ party: movers.map(as), seated: seated.map(as), tables: row.tables, seats: row.seats, not, value: talk.value, apart, met: past.met });
  if (to === null && not.length) return 0;
  const db = getDb();
  const at = seated.filter((p) => table.get(p.id) === to);
  for (const p of movers) {
    db.prepare("DELETE FROM trade_night_seats WHERE night_id = ? AND round = ? AND person_id = ? AND table_no = 0").run(row.id, clock.round, p.id);
    db.prepare("UPDATE trade_night_seats SET sits = 0 WHERE night_id = ? AND round = ? AND person_id = ?").run(row.id, clock.round, p.id);
    db.prepare("INSERT OR REPLACE INTO trade_night_seats (night_id, round, person_id, table_no, sits, good) VALUES (?, ?, ?, ?, 1, ?)")
      .run(row.id, clock.round, p.id, to ?? 0, to ? bestOf(p, [...at, ...movers], talk, past) : 0);
  }
  for (const p of at) db.prepare("UPDATE trade_night_seats SET good = MAX(good, ?) WHERE night_id = ? AND round = ? AND person_id = ? AND sits = 1").run(bestOf(p, [...at, ...movers], talk, past), row.id, clock.round, p.id);
  bump(row.id);
  return to ?? 0;
}

/** A chair is free: whoever has none gets it. */
export function fillChairs(night: Night): void {
  const { people, table } = sittingNow(night);
  const without = people.filter((p) => table.get(p.id) === 0);
  for (const party of Map.groupBy(without, (p) => p.party || p.id).values()) placeNow(night, party.map((p) => p.id));
}

/** Off the chair and out of the evening. Their cards go with them; that they sat with somebody stays until the evening is cleared away. */
export function takeOut(p: PersonRow, status: "left" | "removed", now = Date.now()): void {
  const db = getDb();
  db.prepare("UPDATE trade_night_people SET status = ?, keep = 0, party = 0, on_screen = 0 WHERE id = ?").run(status, p.id);
  db.prepare("DELETE FROM trade_night_cards WHERE person_id = ?").run(p.id);
  touch(p);
  const { show_id } = db.prepare("SELECT show_id FROM trade_nights WHERE id = ?").get(p.night_id) as { show_id: number };
  const night = nightNow(show_id, now);
  if (night) fillChairs(night);
}

/** A block, or an account that is paused or deleted (./ending). Two who are apart are no longer friends at one table, and not at one table by chance either. */
export function partNights(userId: number, withId?: number): void {
  const db = getDb();
  const mine = db.prepare("SELECT p.*, n.show_id FROM trade_night_people p JOIN trade_nights n ON n.id = p.night_id WHERE p.user_id = ? AND n.ended_at = '' AND p.status IN ('coming','here','away')").all(userId) as (PersonRow & { show_id: number })[];
  for (const p of mine) {
    if (withId === undefined) { takeOut(p, "left"); continue; }
    const other = personOf(p.night_id, withId);
    if (!other) continue;
    if (p.party && p.party === other.party) db.prepare("UPDATE trade_night_people SET party = 0 WHERE id = ?").run(p.id);
    touch(p); touch(other);
    const night = nightNow(p.show_id, Date.now());
    if (!night) continue;
    const { table } = sittingNow(night);
    const t = table.get(p.id);
    if (t && t === table.get(other.id)) placeNow(night, [p.id], [t]);
  }
}

