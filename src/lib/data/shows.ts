import { getDb, kept, keptWork } from "@/lib/db";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { addsToShowName, otherCity, sameShowName } from "@/lib/look-alike";
import { DEFAULT_TIMEZONE, isValidTimeZone, showPhase, showToday, type Clock } from "@/lib/format";
import { daysText } from "@/lib/post/words";
import { showTodaySql, todayIso } from "./util";
import { notify } from "./notifications";
import { openCases } from "./sheets";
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
  /** Where lost things and problems go: "Beside the entrance". */
  help_desk?: string;
}
export const MAX_ADDRESS = 120, MAX_ENTRY = 40, MAX_HELP_DESK = 100;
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
  return keptWork(`stats ${showId}`, ["show_vendors", "show_cards+"], () => {
    const cases = openCases(showId);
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

function uniqueSlug(name: string): string {
  const db = getDb();
  const base = slugify(name);
  const taken = db.prepare("SELECT 1 FROM shows WHERE slug = ?");
  let slug = base;
  for (let n = 2; taken.get(slug); n++) slug = `${base}-${n}`;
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
/** There is a show of somebody else's with this name in the same days, or on any day under this name with more words to it. The form shows a link to it. */
export class SameNameError extends ValidationError {
  constructor(readonly show: Pick<Show, "slug" | "name" | "city">, far = false) {
    super(`${far ? `${show.name} is the name of another show on ShowSwap, on other days` : `${show.name} is already listed for these days`}. Is yours a different show? Give it another name${show.city ? ", or fill in its city" : ""}. Is it the same show? Join it on its page, or report that page if somebody listed your show as theirs`);
  }
}
const inDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);
/**
 * A name that equals or contains the name of somebody else's show within a week would send people to the wrong page. Whoever of the two was here
 * first with that name can always use it, so nobody can sit on another organizer's next date.
 * On days further apart two shows may have one name, but not one the other's with more words to it ("Motor City Card Show CANCELLED"). `renamed`:
 * the name or the city is new; new dates alone ask nothing about shows far away.
 */
function assertOwnName(userId: number, next: Pick<Show, "name" | "starts_on" | "ends_on" | "city" | "region">, renamed = true): void {
  if (Number.isNaN(Date.parse(next.starts_on)) || Number.isNaN(Date.parse(next.ends_on))) return;
  const db = getDb();
  const near = (db.prepare("SELECT id, slug, name, city, region, organizer_id FROM shows WHERE removed_at = '' AND organizer_id <> ? AND starts_on <= ? AND ends_on >= ? ORDER BY id").all(userId, inDays(next.ends_on, 7), inDays(next.starts_on, -7)) as Show[])
    .filter((s) => sameShowName(next.name, s.name) && !otherCity(next, s));
  const far = renamed ? (db.prepare("SELECT id, slug, name, city, region, organizer_id FROM shows WHERE removed_at = '' AND organizer_id <> ? AND ends_on >= ? ORDER BY id").all(userId, inDays(todayIso(), -365)) as Show[])
    .filter((s) => addsToShowName(next.name, s.name) && !otherCity(next, s) && !near.some((n) => n.id === s.id)) : [];
  for (const s of [...near, ...far]) {
    const first = (organizer: number) => (db.prepare("SELECT id, name FROM shows WHERE organizer_id = ? ORDER BY id").all(organizer) as Pick<Show, "id" | "name">[]).find((o) => sameShowName(o.name, s.name))?.id ?? Infinity;
    if (first(userId) > first(s.organizer_id)) throw new SameNameError(s, !near.includes(s));
  }
}

/** Any signed-in user can opt a show in; they become its organizer. Slug is generated from the name and made unique. */
export function createShow(userId: number, input: ShowInput): Show {
  assertActive(userId);
  const name = (input.name ?? "").trim();
  if (!name) throw new ValidationError("Show name is required");
  const starts_on = (input.starts_on ?? "").trim();
  const ends_on = (input.ends_on ?? "").trim() || starts_on;
  validDates(starts_on, ends_on);
  const timezone = validTimezone(input.timezone, DEFAULT_TIMEZONE);
  assertOwnName(userId, { name, starts_on, ends_on, city: (input.city ?? "").trim(), region: (input.region ?? "").trim() });
  const { n } = getDb().prepare("SELECT COUNT(*) AS n FROM shows WHERE organizer_id = ? AND created_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day')").get(userId) as { n: number };
  if (n >= MAX_SHOWS_DAY) throw new ValidationError(`You listed ${MAX_SHOWS_DAY} shows in a day, which is the most. List the next one tomorrow`);
  const info = getDb()
    .prepare(
      `INSERT INTO shows (slug, name, venue, city, region, starts_on, ends_on, description, timezone, organizer_id, table_count, address, entry, entry_child, help_desk)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      uniqueSlug(name), name, (input.venue ?? "").trim(), (input.city ?? "").trim(), (input.region ?? "").trim(),
      starts_on, ends_on, (input.description ?? "").trim(), timezone, userId, tableCount(input.table_count ?? 0),
      addressText(input.address), entryText(input.entry), entryText(input.entry_child), helpText(input.help_desk),
    );
  return getShow(Number(info.lastInsertRowid))!;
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

/** Organizer only. The slug never changes. */
export function updateShow(userId: number, showId: number, patch: Partial<ShowInput>): Show {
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
    help_desk: patch.help_desk !== undefined ? helpText(patch.help_desk) : show.help_desk ?? "",
  };
  if (!next.name) throw new ValidationError("Show name is required");
  validDates(next.starts_on, next.ends_on);
  if ((["name", "starts_on", "ends_on", "city", "region"] as const).some((k) => next[k] !== show[k])) assertOwnName(userId, next, (["name", "city", "region"] as const).some((k) => next[k] !== show[k]));
  getDb()
    .prepare(
      `UPDATE shows SET name = ?, venue = ?, city = ?, region = ?, starts_on = ?, ends_on = ?, description = ?, timezone = ?, table_count = ?, address = ?, entry = ?, entry_child = ?, help_desk = ? WHERE id = ?`,
    )
    .run(next.name, next.venue, next.city, next.region, next.starts_on, next.ends_on, next.description, next.timezone, next.table_count, next.address, next.entry, next.entry_child, next.help_desk, showId);
  if (next.starts_on !== show.starts_on || next.ends_on !== show.ends_on) tellNewDates(show, next);
  return getShow(showId)!;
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
  return kept<Show>(`SELECT s.* FROM shows s WHERE ${where.join(" AND ")} ORDER BY ${order}`, ...params);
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
