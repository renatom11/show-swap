// "Kids' hunt": five to eight things for a family to spot at real tables. Making one is a single question from a phone; everything after
// that happens on the phone, without signal too. The hunt itself: src/lib/kids.
//
// NOTHING IS KNOWN ABOUT A CHILD, AND NOTHING IS KEPT. The question holds two numbers, how hard, 1 to 3, and how many minutes, and whether it
// is to be mostly Pokémon. None of it is written down, not in a table and not in a log. No account is looked at. The name on the certificate never leaves the phone.
//
// WHAT IS WRITTEN: for a table that says it is glad to see kids, that one more hunt led past it. One row for the whole show, no times.
// The vendor reads the number from three up. It counts hunts, not people: whoever makes two is counted twice.
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { makeHunt } from "@/lib/kids/make";
import type { HuntItem } from "@/lib/kids/tasks";
import { KIDS_LINES, LEVELS, MAX_KIDS_LINE, NO_KIDS, forTrade, kidsLine, type Hunt, type HuntCard, type KindTable, type Length, type Level } from "@/lib/kids/types";
import type { Show } from "@/lib/types";
import { unfitWords } from "./ask-text";
import { breaksAt } from "./away";
import { crowdOn } from "./crowd";
import { NotFoundError, ValidationError } from "./errors";
import { doorsNow } from "./hours";
import { getShowMap } from "./maps";
import { printedIn } from "./pocket";
import { openCases, type Listed, type OpenCase } from "./sheets";
import { getShow } from "./shows";
import { enough } from "./small-groups";
import { assertActive } from "./standing";
import { updateRegistration } from "./vendors";
import { assertLine, assertOwnLine } from "./own-line";

// ---------------------------------------------------------------- what a table says

/** One of ours, words of their own, "" for nothing, or NO_KIDS to be left out of hunts. */
export function setKidsLine(userId: number, showVendorId: number, said: string): string {
  assertActive(userId);
  // Checks whose it is.
  const reg = updateRegistration(userId, showVendorId, {});
  const line = said.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim();
  if (line !== NO_KIDS && !(KIDS_LINES as readonly string[]).includes(line)) {
    if (line.length > MAX_KIDS_LINE) throw new ValidationError(`Keep the line for kids to ${MAX_KIDS_LINE} letters`);
    assertLine(userId, reg.show_id, line);
    if (unfitWords(line)) throw new ValidationError("That line will not do for families. No links, addresses or phone numbers, and no rough words.");
    if (line !== reg.kids) assertOwnLine(userId, reg.show_id, reg.booth, line);
  }
  getDb().prepare("UPDATE show_vendors SET kids = ? WHERE id = ? AND kids <> ?").run(line, showVendorId, line);
  return line;
}
const lineOf = (c: Pick<OpenCase, "kids">) => kidsLine(c.kids);

/** Tables that are glad to see kids, and are there. */
export function kindTables(show: Show, at: Clock = new Date()): KindTable[] {
  const away = breaksAt(show, at);
  return openCases(show.id).filter((c) => lineOf(c) && !away.has(c.id)).map((c) => ({ id: c.id, name: c.name, booth: c.booth, line: lineOf(c), trade: c.cards.filter(forTrade).length }))
    .sort((a, b) => a.booth.localeCompare(b.booth, "en", { numeric: true }));
}

// ---------------------------------------------------------------- a hunt

export type KidsState = "open" | "before" | "closed" | "off";
/** Whether there are tables to hunt at right now. */
export function kidsState(show: Show, at: Clock = new Date()): { state: KidsState; left: number | null } {
  const doors = showPhase(show, at) === "live" ? doorsNow(show, at) : null;
  return doors ? { state: doors.state, left: doors.left } : { state: "off", left: null };
}

const itemsOf = new WeakMap<readonly Listed[], HuntItem[]>();
/** What lies on a table to be seen: not behind the case, not on hold, not gone. */
function onTable(c: OpenCase): HuntItem[] {
  let items = itemsOf.get(c.cards);
  if (!items) {
    const there = new Set(c.cards.filter((l) => l.location === "on_floor" && l.status === "available").map((l) => l.id));
    items = there.size < 2 ? [] : printedIn(c.id).flatMap((p): HuntItem[] => (there.has(p.show_card_id)
      ? [{ id: p.show_card_id, name: p.name, category: p.category, set_name: p.set_name, card_number: p.card_number, year: p.year, variant: p.variant, grader: p.grader, grade: p.grade }] : []));
    itemsOf.set(c.cards, items);
  }
  return items;
}

/** Tables that hunts lead to, with what lies on them. */
const huntTables = (show: Show, at: Clock) => {
  const away = breaksAt(show, at);
  return openCases(show.id).filter((c) => c.kids !== NO_KIDS && !away.has(c.id)).map((c) => ({ id: c.id, name: c.name, booth: c.booth, kids: lineOf(c), cards: onTable(c) }));
};
/** Whether "Mostly Pokémon" is a choice here: there is a hunt of it for every age. */
export function pokemonHunts(show: Show, at: Clock = new Date()): boolean {
  if (kidsState(show, at).state !== "open") return false;
  const tables = huntTables(show, at), year = Number(showToday(show.timezone, at).slice(0, 4));
  return LEVELS.every((level) => makeHunt({ tables, map: null, level, minutes: 30, year, rand: () => 0.5, pokemon: true }));
}

/** Null: the doors are not open, or there is not enough on the tables for a fair one. */
export function kidsHunt(showId: number, level: Level, minutes: Length, at: Clock = new Date(), rand: () => number = Math.random, pokemon = false): Hunt | null {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (kidsState(show, at).state !== "open") return null;
  const map = getShowMap(show.id), today = showToday(show.timezone, at);
  const busy = new Map<string, number>();
  for (const a of crowdOn(show, map, at)?.areas ?? []) for (const [x, y] of a.cells) busy.set(`${x},${y}`, Math.max(busy.get(`${x},${y}`) ?? 0, a.level));
  const made = makeHunt({
    tables: huntTables(show, at), map, busy, level, minutes, year: Number(today.slice(0, 4)), rand, pokemon,
  });
  if (!made) return null;
  const ids = made.tasks.map((t) => t.card);
  const cards = new Map((getDb().prepare(
    `SELECT sc.id AS id, c.name, c.set_name, c.card_number, c.year, c.variant, c.grader, c.grade, c.category, c.image_url FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id IN (${ids.map(() => "?").join()})`,
  ).all(...ids) as (HuntCard & { id: number })[]).map(({ id, ...c }) => [id, c]));
  countHunt(show, made.stops.filter((s) => s.kids).map((s) => s.id));
  return {
    v: 1, slug: show.slug, show: show.name, easy: level === 1,
    day: new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }),
    stops: made.stops, tasks: made.tasks.map((t) => ({ ...t, card: cards.get(t.card)! })), map: map && made.stops.some((s) => s.label) ? map : null, start: made.start,
  };
}

// ---------------------------------------------------------------- how many came by

/** Written rows are few on the free plan, and anybody can ask for a hunt. Past this many in an hour they are made and not counted. */
const COUNTED_PER_HOUR = 200;
let counted = { from: 0, n: 0 };
interface CountRow { day: string; led: string }
const read = (showId: number) => getDb().prepare("SELECT day, led FROM kids_hunts WHERE show_id = ?").get(showId) as CountRow | undefined;
/** `day`: the first day of the show. When that moves, as it does in the demo, the count starts again. */
const ledIn = (row: CountRow | undefined, show: Pick<Show, "starts_on">): Record<string, number> => {
  if (row?.day !== show.starts_on) return {};
  try { return JSON.parse(row.led) as Record<string, number>; } catch { return {}; }
};
function countHunt(show: Show, tables: readonly number[]): void {
  const now = Date.now();
  if (now - counted.from > 3600_000 || now < counted.from) counted = { from: now, n: 0 };
  if (!tables.length || counted.n >= COUNTED_PER_HOUR) return;
  counted.n++;
  try {
    const led = ledIn(read(show.id), show);
    for (const id of tables) led[id] = (led[id] ?? 0) + 1;
    getDb().prepare("INSERT INTO kids_hunts (show_id, day, led) VALUES (?, ?, ?) ON CONFLICT (show_id) DO UPDATE SET day = excluded.day, led = excluded.led").run(show.id, show.starts_on, JSON.stringify(led));
  } catch (err) {
    // The day's written rows are used up. The family gets its hunt all the same.
    console.warn("hunt not counted", err);
  }
}
/** For the vendor alone: how many hunts led past their table at this show. Null for fewer than three. */
export function kidsHuntsPast(userId: number, showVendorId: number): number | null {
  const reg = ownTable(userId, showVendorId);
  const show = reg && getShow(reg.show_id);
  if (!show || !reg.kids || reg.kids === NO_KIDS) return null;
  const n = ledIn(read(show.id), show)[showVendorId] ?? 0;
  return enough(n) ? n : null;
}
const ownTable = (userId: number, id: number) => getDb().prepare("SELECT show_id, kids FROM show_vendors WHERE id = ? AND user_id = ?").get(id, userId) as { show_id: number; kids: string } | undefined;
