import { getDb, keptFor } from "@/lib/db";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { DEFAULT_TIMEZONE, isValidTimeZone, type Clock } from "@/lib/format";
import { showTodaySql } from "./util";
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
}
export const MAX_TABLES_IN_HALL = 5000;
function tableCount(n: number): number {
  if (!Number.isInteger(n) || n < 0 || n > MAX_TABLES_IN_HALL) throw new ValidationError("Enter the number of tables as a whole number");
  return n;
}

const STATS_COLS = `
  (SELECT COUNT(*) FROM show_vendors sv WHERE sv.show_id = s.id AND sv.removed_at = '') AS vendor_count,
  (SELECT COUNT(*) FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = s.id AND sv.removed_at = '') AS card_count`;

/** What the counts depend on: not on how the cards are, so a hold or a sale leaves them as they are. */
const STATS_OF = ["shows", "show_vendors", "show_cards+"];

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

/** Any signed-in user can opt a show in; they become its organizer. Slug is generated from the name and made unique. */
export function createShow(userId: number, input: ShowInput): Show {
  assertActive(userId);
  const name = (input.name ?? "").trim();
  if (!name) throw new ValidationError("Show name is required");
  const starts_on = (input.starts_on ?? "").trim();
  const ends_on = (input.ends_on ?? "").trim() || starts_on;
  validDates(starts_on, ends_on);
  const timezone = validTimezone(input.timezone, DEFAULT_TIMEZONE);
  const info = getDb()
    .prepare(
      `INSERT INTO shows (slug, name, venue, city, region, starts_on, ends_on, description, timezone, organizer_id, table_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      uniqueSlug(name), name, (input.venue ?? "").trim(), (input.city ?? "").trim(), (input.region ?? "").trim(),
      starts_on, ends_on, (input.description ?? "").trim(), timezone, userId, tableCount(input.table_count ?? 0),
    );
  return getShow(Number(info.lastInsertRowid))!;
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
    ends_on: patch.ends_on !== undefined ? patch.ends_on.trim() : show.ends_on,
    description: patch.description !== undefined ? patch.description.trim() : show.description,
    timezone: validTimezone(patch.timezone, show.timezone),
    table_count: tableCount(patch.table_count ?? show.table_count ?? 0),
  };
  if (!next.name) throw new ValidationError("Show name is required");
  validDates(next.starts_on, next.ends_on);
  getDb()
    .prepare(
      `UPDATE shows SET name = ?, venue = ?, city = ?, region = ?, starts_on = ?, ends_on = ?, description = ?, timezone = ?, table_count = ? WHERE id = ?`,
    )
    .run(next.name, next.venue, next.city, next.region, next.starts_on, next.ends_on, next.description, next.timezone, next.table_count, showId);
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
}

export function listShows(opts: ListShowsOptions = {}): ShowWithStats[] {
  // A show that the site's owner took down is on no page, as if it were not there (./desk).
  const where: string[] = ["s.removed_at = ''"];
  const params: (string | number)[] = [];
  if (opts.upcoming !== undefined) {
    const today = showTodaySql(opts.today);
    where.push(`s.ends_on ${opts.upcoming ? ">=" : "<"} ${today.sql}`);
    params.push(...today.params);
  }
  if (opts.organizerId !== undefined) { where.push("s.organizer_id = ?"); params.push(opts.organizerId); }
  const order = opts.upcoming === false ? "s.starts_on DESC, s.id DESC" : "s.starts_on ASC, s.id ASC";
  return keptFor<ShowWithStats>(STATS_OF, `SELECT s.*, ${STATS_COLS} FROM shows s WHERE ${where.join(" AND ")} ORDER BY ${order}`, ...params);
}

export function getShowBySlug(slug: string): ShowWithStats | null {
  return keptFor<ShowWithStats>(STATS_OF, `SELECT s.*, ${STATS_COLS} FROM shows s WHERE s.slug = ? AND s.removed_at = ''`, slug)[0] ?? null;
}

/** The show alone. Its counts are read anew after every card that goes into a case, which is a lot for a phone that puts ten in. */
export function getShowOnly(slug: string): Show | null {
  return (getDb().prepare("SELECT * FROM shows WHERE slug = ? AND removed_at = ''").get(slug) as Show | undefined) ?? null;
}

export function getShow(showId: number): Show | null {
  return (getDb().prepare("SELECT * FROM shows WHERE id = ? AND removed_at = ''").get(showId) as Show | undefined) ?? null;
}

export function getShowStats(showId: number): ShowStats {
  return keptFor<ShowStats>(
    STATS_OF,
    `SELECT (SELECT COUNT(*) FROM show_vendors sv WHERE sv.show_id = ? AND sv.removed_at = '') AS vendor_count,
            (SELECT COUNT(*) FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sv.removed_at = '') AS card_count`,
    showId, showId,
  )[0];
}
