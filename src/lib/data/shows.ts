import { getDb, kept, keptWork } from "@/lib/db";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { addsToShowName, exactShowName, oneShowName, otherCity, sameShowName, saysOver } from "@/lib/look-alike";
import { DEFAULT_TIMEZONE, formatDateRange, isValidTimeZone, showPhase, showToday, type Clock } from "@/lib/format";
import { daysText } from "@/lib/post/words";
import { showTodaySql, todayIso } from "./util";
import { notify } from "./notifications";
import { daysChanged } from "./same-day";
import { leftOut, showsAhead, titleAsk, titleWords, type ShowWords } from "./old-names";
import { listedCases, openCases } from "./sheets";
import { assertActive } from "./standing";

export interface ShowStats { vendor_count: number; card_count: number }
export type ShowWithStats = Show & ShowStats;

export interface ShowInput {
  name: string;
  starts_on: string; // YYYY-MM-DD
  ends_on?: string;  // defaults to starts_on
  venue?: string;
  city?: string;
  region?: string;
  description?: string;
  /** IANA time zone of the venue ("America/Los_Angeles"). Defaults to DEFAULT_TIMEZONE (America/New_York). */
  timezone?: string;
  /** How many tables the hall has. 0: not said. */
  table_count?: number;
  address?: string;
  /** What the door costs, for grown-ups and for children: "$5", "free under 12". A bare number is dollars. */
  entry?: string;
  entry_child?: string;
  parking?: string;
  /** Where lost things and problems go: "Beside the entrance". */
  help_desk?: string;
}
export const MAX_ADDRESS = 120, MAX_ENTRY = 40, MAX_PARKING = 80, MAX_HELP_DESK = 100;
const oneLine = (said: string | undefined, max: number, what: string): string => {
  const s = (said ?? "").replace(/\s+/g, " ").trim();
  if (s.length > max) throw new ValidationError(`Keep the ${what} under ${max} characters`);
  return s;
};
/** "5" is "$5", "0" is "free". Anything else stays as it was written. */
export function entryText(said: string | undefined): string {
  const s = oneLine(said, MAX_ENTRY, "entry");
  return /^\$?0+(\.0+)?$/.test(s) ? "free" : /^\d+(\.\d\d)?$/.test(s) ? `$${s}` : s;
}
const helpText = (said: string | undefined) => oneLine(said, MAX_HELP_DESK, "help desk line");
const parkingText = (said: string | undefined) => oneLine(said, MAX_PARKING, "parking line");
const addressText = (said: string | undefined) => oneLine(said, MAX_ADDRESS, "address");
export const MAX_TABLES_IN_HALL = 5000;
function tableCount(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > MAX_TABLES_IN_HALL) throw new ValidationError("Enter the number of tables as a whole number");
  return n;
}

/**
 * From the lists of the cases (./sheets), which are there already for nearly every page. Counting in the tables took a row for each card at
 * the show again, after every single card that went into a case.
 */
function statsOf(showId: number): ShowStats {
  return keptWork(`stats ${showId}`, ["show_vendors", "show_cards+", "users~"], () => {
    const cases = listedCases(showId);
    return { vendor_count: cases.length, card_count: cases.reduce((n, c) => n + c.cards.length, 0) };
  }, { worth: 50 });
}

/** Listed, and fewer than two tables besides the organizer's own have joined: it stands in a part of its own, below the others. Its link, its page and its search work as for any show. */
export const justListed = (show: Pick<Show, "id" | "organizer_id">): boolean => openCases(show.id).filter((c) => c.user_id !== show.organizer_id).length < 2;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function slugify(name: string): string {
  return (
    name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "show"
  );
}

/** /my-shows/what-went is a page of its own. */
const ALL_SHOWS = "what-went";
function uniqueSlug(name: string): string {
  const db = getDb();
  const base = slugify(name);
  const taken = db.prepare("SELECT 1 FROM shows WHERE slug = ?");
  let slug = base;
  for (let n = 2; slug === ALL_SHOWS || taken.get(slug); n++) slug = `${base}-${n}`;
  return slug;
}

function validDates(starts_on: string, ends_on: string): void {
  if (!DATE_RE.test(starts_on) || !DATE_RE.test(ends_on)) throw new ValidationError("Dates must be YYYY-MM-DD");
  if (ends_on < starts_on) throw new ValidationError("The show cannot end before it starts");
}

function validTimezone(tz: string | undefined, fallback: string): string {
  const v = (tz ?? "").trim();
  if (!v) return fallback;
  if (!isValidTimeZone(v)) throw new ValidationError("Pick a time zone from the list");
  return v;
}

/** New shows by one person in 24 hours. */
export const MAX_SHOWS_DAY = 5;
/** Another show, as the question about its name shows it. */
export interface Twin { id: number; slug: string; name: string; city: string; region: string; starts_on: string; ends_on: string; /** Of others than its organizer. */ tables: number }
/** "Is it one of these?" Not a no: the same again with `mine` lists the show. */
export class SameNameError extends ValidationError {
  constructor(readonly shows: Twin[]) {
    super("Another organizer has listed a show with this name");
    this.name = "SameNameError";
  }
}
/** The one name that is refused: another organizer's show, with tables, and "cancelled" or the like. */
export class ShowOverError extends ValidationError {
  constructor(name: string) {
    super(`People would think you mean ${name}, which is another organizer’s show. Your own show? Write its own name`);
    this.name = "ShowOverError";
  }
}
/** The words of a show are about the show: they accuse no table and no other show. Asked about what a change brings. */
function assertFairWords(userId: number, next: ShowWords, was?: Show): void {
  const ask = titleAsk(userId, next, was, was?.id);
  if (ask?.over) throw new ShowOverError(ask.over);
  if (ask?.off) throw new ValidationError(titleWords(ask));
  if (ask) throw new ValidationError(`${titleWords(ask, true)}. Write about your own show. If something is wrong at a table, use “Report” on its page: the people who run ShowSwap read it`);
}
/** Whoever was first with this name hears that there is another on their days, once for each show, and never how it is called: a title can be an insult. */
function tellTwins(show: Show): void {
  if (showPhase(show) === "past") return;
  const near = (getDb().prepare(`${TWIN} AND s.organizer_id <> ? AND s.starts_on <= ? AND s.ends_on >= ? AND s.called_off = ''`).all(show.organizer_id, show.ends_on, show.starts_on) as (Twin & { organizer_id: number })[])
    .filter((s) => oneName(s, show) && !otherCity(s, show));
  if (!near.length) return;
  const mine = openCases(show.id).filter((c) => c.user_id !== show.organizer_id).length;
  for (const s of near) if (s.tables > mine || s.tables === mine && s.id < show.id) notify(s.organizer_id, {
    kind: "desk", dedupeKey: `copy:${show.id}@${show.created_at}:show:${s.id}`, href: `/shows/${show.slug}`,
    text: `Another show with your show’s name is listed for your days (${formatDateRange(s.starts_on, s.ends_on)}). See it. If it is meant to look like yours, tap “Report this show” there.`,
  });
}
const inDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
type Named = Pick<Show, "id" | "name" | "starts_on" | "ends_on" | "city" | "region">;
const TWIN = "SELECT s.id, s.slug, s.name, s.city, s.region, s.starts_on, s.ends_on, s.organizer_id, (SELECT COUNT(*) FROM show_vendors sv WHERE sv.show_id = s.id AND sv.removed_at = '' AND sv.user_id <> s.organizer_id) AS tables FROM shows s WHERE s.removed_at = ''";
type Theirs = Twin & { organizer_id: number };
/** Two shows with one name, in two towns only letter for letter. With one letter wrong ("Moter City") only in the same town, or near each other's days when one of them has not said its town. */
const oneName = (a: Omit<Named, "id">, b: Omit<Named, "id">): boolean => oneShowName(a.name, b.name) && (!otherCity(a, b) || exactShowName(a.name, b.name)) || atOnce(a, b) && oneShowName(a.name, b.name, true);
const atOnce = (a: Omit<Named, "id">, b: Omit<Named, "id">): boolean => !otherCity(a, b) && (Boolean(a.city && b.city) || a.starts_on <= inDays(b.ends_on, 7) && a.ends_on >= inDays(b.starts_on, -7));
/** The one with tables first. */
const byTables = (a: Twin, b: Twin) => b.tables - a.tables || a.id - b.id;
/** Worth naming beside another show of its name: it has tables, or its organizer comes first among all with that name. An empty copy that came later is not. */
const isKnown = (s: Theirs, all: readonly Theirs[]): boolean =>
  s.tables > 0 || all.filter((o) => oneName(o, s) && !otherCity(o, s)).sort(byTables)[0]?.organizer_id === s.organizer_id;
/**
 * Somebody else's show with this name: nobody is stopped by it, only asked once. Asked about are shows within a week whose name equals or is part of this
 * one, whether they have tables or not, and on other days only those with tables whose name got more words. Two cities tell them apart. Whoever has
 * listed a show by this name before is asked nothing, and a show that is changed (`was`) is asked only about what the change brings.
 * Refused is one thing, also in another city: the name of somebody else's show that has tables, with "cancelled" or the like.
 */
function assertOwnName(userId: number, next: Omit<Named, "id">, mine: boolean, was?: Named): void {
  if (Number.isNaN(Date.parse(next.starts_on)) || Number.isNaN(Date.parse(next.ends_on))) return;
  const db = getDb();
  const others = (db.prepare(`${TWIN} AND s.organizer_id <> ? AND s.ends_on >= ? ORDER BY s.id`).all(userId, [inDays(todayIso(), -365), inDays(next.starts_on, -7)].sort()[0]) as Theirs[]).sort(byTables);
  const own = db.prepare(`${TWIN} AND s.organizer_id = ? ORDER BY s.id`).all(userId) as Theirs[];
  if (next.name !== was?.name) for (const s of others) {
    if (s.tables && saysOver(next.name, s.name, atOnce(next, s)) && !own.some((o) => o.tables && o.id < s.id && sameShowName(o.name, s.name))) throw new ShowOverError(s.name);
  }
  if (mine) return;
  const clash = (of: Omit<Named, "id">, s: Theirs) => !otherCity(of, s) && (s.starts_on <= inDays(of.ends_on, 7) && s.ends_on >= inDays(of.starts_on, -7) ? sameShowName(of.name, s.name, true) : s.tables > 0 && addsToShowName(of.name, s.name));
  const asked = others.filter((s) => clash(next, s) && !(was && clash(was, s)) && !own.some((o) => sameShowName(o.name, s.name, atOnce(o, s)) && (o.id !== was?.id || o.id < s.id)) && isKnown(s, others));
  if (asked.length) throw new SameNameError(asked.slice(0, 3));
}

/**
 * Another organizer's show under the same name, for a line on the one that came after it, and only there: a copy must not cast doubt on the show it
 * copies. Before others stands the organizer with the most tables of others at a show by this name, then the one who listed it first; their other
 * shows by this name, also past ones, count for them. An empty copy that came later is never named (isKnown). Shows are few, and their names are kept until one changes.
 */
export function sameNamed(show: Named & Pick<Show, "organizer_id">): Pick<Named, "starts_on" | "ends_on"> | null {
  const others = showsAhead()
    .filter((s) => s.organizer_id !== show.organizer_id && oneName(s, show));
  if (!others.length) return null;
  const all = (getDb().prepare(`${TWIN} AND (s.organizer_id = ? OR s.id IN (SELECT value FROM json_each(?)))`).all(show.organizer_id, JSON.stringify(others.map((s) => s.id))) as Theirs[]).filter((s) => s.organizer_id === show.organizer_id ? oneShowName(s.name, show.name) : oneName(s, show)).sort(byTables);
  const own = all.findIndex((s) => s.organizer_id === show.organizer_id);
  const far = (s: Named) => Math.abs(Date.parse(s.starts_on) - Date.parse(show.starts_on));
  return all.slice(0, Math.max(own, 0)).filter((s) => s.organizer_id !== show.organizer_id && isKnown(s, all)).sort((a, b) => far(a) - far(b))[0] ?? null;
}
/** What the line says. It accuses nobody, and repeats nothing somebody else wrote: a title can be an insult. */
export function listedApart(other: Pick<Named, "starts_on" | "ends_on">, show: Pick<Named, "starts_on" | "ends_on">): string {
  const same = other.starts_on === show.starts_on && other.ends_on === show.ends_on;
  return `Another organizer has a show by this name, ${same ? "on the same days" : formatDateRange(other.starts_on, other.ends_on)}. This is not that one.`;
}

/** Any signed-in user can opt a show in; they become its organizer. Slug is generated from the name and made unique. `mine`: they were asked about other shows with this name, and it is none of them. */
export function createShow(userId: number, input: ShowInput, mine = false): Show {
  assertActive(userId);
  const name = (input.name ?? "").trim();
  if (!name) throw new ValidationError("Show name is required");
  const starts_on = (input.starts_on ?? "").trim();
  const ends_on = (input.ends_on ?? "").trim() || starts_on;
  validDates(starts_on, ends_on);
  const timezone = validTimezone(input.timezone, DEFAULT_TIMEZONE);
  assertOwnName(userId, { name, starts_on, ends_on, city: (input.city ?? "").trim(), region: (input.region ?? "").trim() }, mine);
  assertFairWords(userId, { name, venue: (input.venue ?? "").trim(), city: (input.city ?? "").trim(), description: (input.description ?? "").trim() });
  const { n } = getDb().prepare("SELECT COUNT(*) AS n FROM shows WHERE organizer_id = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')").get(userId) as { n: number };
  if (n >= MAX_SHOWS_DAY) throw new ValidationError(`You listed ${MAX_SHOWS_DAY} shows in a day, which is the most. List the next one tomorrow`);
  const info = getDb()
    .prepare(
      `INSERT INTO shows (slug, name, venue, city, region, starts_on, ends_on, description, timezone, organizer_id, table_count, address, entry, entry_child, help_desk, parking)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      uniqueSlug(name), name, (input.venue ?? "").trim(), (input.city ?? "").trim(), (input.region ?? "").trim(),
      starts_on, ends_on, (input.description ?? "").trim(), timezone, userId, tableCount(input.table_count ?? 0),
      addressText(input.address), entryText(input.entry), entryText(input.entry_child), helpText(input.help_desk), parkingText(input.parking),
    );
  const made = getShow(Number(info.lastInsertRowid))!;
  tellTwins(made);
  return made;
}

/** The last day of a show that begins on another day and lasts as long as before. */
export const movedEnd = (show: Pick<Show, "starts_on" | "ends_on">, starts_on: string): string =>
  new Date(Date.parse(starts_on) + Date.parse(show.ends_on) - Date.parse(show.starts_on)).toISOString().slice(0, 10);

/** Everybody with a table hears of new dates, on the site. Moved again on the same day it is still one alert, new and with the latest dates. */
function tellNewDates(show: Show, next: Pick<Show, "name" | "starts_on" | "ends_on" | "timezone">): void {
  if (showPhase(next) === "past") return;
  const dates = (s: Pick<Show, "starts_on" | "ends_on">) => daysText(s.starts_on, s.ends_on).replace(/\u00a0/g, " ");
  const vendors = getDb().prepare("SELECT user_id AS id FROM show_vendors WHERE show_id = ? AND user_id <> ?").all(show.id, show.organizer_id) as { id: number }[];
  const dedupeKey = `dates:show:${show.id}:${showToday(show.timezone)}`, old = getDb().prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?");
  for (const v of vendors) {
    old.run(v.id, dedupeKey);
    notify(v.id, {
      kind: "organizer", dedupeKey, href: `/my-shows/${show.slug}`,
      text: `New dates for ${next.name}: ${dates(next)}. Before, it was ${dates(show)}. The organizer changed them. Your table and your cards are still there. If you can’t come, you can leave the show on My case.`,
    });
  }
}

/** Organizer only. The slug never changes. `mine`: as in createShow. */
export function updateShow(userId: number, showId: number, patch: Partial<ShowInput>, mine = false): Show {
  assertActive(userId);
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can edit this show");
  const next = {
    name: patch.name !== undefined ? patch.name.trim() : show.name,
    venue: patch.venue !== undefined ? patch.venue.trim() : show.venue,
    city: patch.city !== undefined ? patch.city.trim() : show.city,
    region: patch.region !== undefined ? patch.region.trim() : show.region,
    starts_on: patch.starts_on !== undefined ? patch.starts_on.trim() : show.starts_on,
    // Another first day alone moves the whole show: it stays as long as it was.
    ends_on: patch.ends_on !== undefined ? patch.ends_on.trim() : patch.starts_on !== undefined && DATE_RE.test(patch.starts_on.trim()) ? movedEnd(show, patch.starts_on.trim()) : show.ends_on,
    description: patch.description !== undefined ? patch.description.trim() : show.description,
    timezone: validTimezone(patch.timezone, show.timezone),
    table_count: tableCount(patch.table_count ?? show.table_count ?? 0),
    address: patch.address !== undefined ? addressText(patch.address) : show.address ?? "",
    entry: patch.entry !== undefined ? entryText(patch.entry) : show.entry ?? "",
    entry_child: patch.entry_child !== undefined ? entryText(patch.entry_child) : show.entry_child ?? "",
    parking: patch.parking !== undefined ? parkingText(patch.parking) : show.parking ?? "",
    help_desk: patch.help_desk !== undefined ? helpText(patch.help_desk) : show.help_desk ?? "",
  };
  if (!next.name) throw new ValidationError("Show name is required");
  validDates(next.starts_on, next.ends_on);
  if ((["name", "starts_on", "ends_on", "city", "region"] as const).some((k) => next[k] !== show[k])) assertOwnName(userId, next, mine, show);
  assertFairWords(userId, next, show);
  getDb()
    .prepare(
      `UPDATE shows SET name = ?, venue = ?, city = ?, region = ?, starts_on = ?, ends_on = ?, description = ?, timezone = ?, table_count = ?, address = ?, entry = ?, entry_child = ?, help_desk = ?, parking = ? WHERE id = ?`,
    )
    .run(next.name, next.venue, next.city, next.region, next.starts_on, next.ends_on, next.description, next.timezone, next.table_count, next.address, next.entry, next.entry_child, next.help_desk, next.parking, showId);
  if (next.starts_on !== show.starts_on || next.ends_on !== show.ends_on) { tellNewDates(show, next); daysChanged(showId); }
  const now = getShow(showId)!;
  if ((["name", "starts_on", "ends_on", "city", "region"] as const).some((k) => now[k] !== show[k])) tellTwins(now);
  return now;
}

export interface ListShowsOptions {
  /** true: only shows that have not ended (live + upcoming), soonest first. false: only past shows, most recent first. Omitted: all, soonest first. */
  upcoming?: boolean;
  /** Only shows organized by this user. */
  organizerId?: number;
  /**
   * Defaults to now. A Date or ISO instant is read in each show's own time zone, so a show stays "not ended"
   * through the last minute of its last day where it is held; a plain YYYY-MM-DD is applied to every show.
   */
  today?: Clock;
  /** With `upcoming`: also shows that were called off. They are nowhere to go to, so they are left out otherwise. */
  calledOff?: boolean;
}

/** How many vendors and cards each has comes from the lists of all their cases: for a page that does not say it, listShowsOnly. */
export const listShows = (opts: ListShowsOptions = {}): ShowWithStats[] => listShowsOnly(opts).map((s) => ({ ...s, ...statsOf(s.id) }));
export function listShowsOnly(opts: ListShowsOptions = {}): Show[] {
  // A show that the site's owner took down is on no page, as if it were not there (./desk).
  const where: string[] = ["s.removed_at = ''"];
  const params: (string | number)[] = [];
  if (opts.upcoming !== undefined) {
    const today = showTodaySql(opts.today);
    where.push(`s.ends_on ${opts.upcoming ? ">=" : "<"} ${today.sql}`);
    params.push(...today.params);
    if (opts.upcoming && !opts.calledOff) where.push("s.called_off = ''");
  }
  if (opts.organizerId !== undefined) { where.push("s.organizer_id = ?"); params.push(opts.organizerId); }
  const order = opts.upcoming === false ? "s.starts_on DESC, s.id DESC" : "s.starts_on ASC, s.id ASC";
  const all = kept<Show>(`SELECT s.* FROM shows s WHERE ${where.join(" AND ")} ORDER BY ${order}`, ...params);
  // Its own organizer finds it, and reads there why it is in no other list.
  return opts.organizerId === undefined ? all.filter((s) => !leftOut(s)) : all;
}

export function getShowBySlug(slug: string): ShowWithStats | null {
  const show = getShowOnly(slug);
  return show && { ...show, ...statsOf(show.id) };
}

/** The show alone, for what needs no counts. */
export function getShowOnly(slug: string): Show | null {
  return (getDb().prepare("SELECT * FROM shows WHERE slug = ? AND removed_at = ''").get(slug) as Show | undefined) ?? null;
}

export function getShow(showId: number): Show | null {
  return (getDb().prepare("SELECT * FROM shows WHERE id = ? AND removed_at = ''").get(showId) as Show | undefined) ?? null;
}

export function getShowStats(showId: number): ShowStats {
  return { ...statsOf(showId) };
}
