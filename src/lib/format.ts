import type { Card, Show } from "@/lib/types";

/** "$1,250" or "$12.50". */
export function formatMoney(cents: number): string {
  const whole = cents % 100 === 0;
  return (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parts(iso: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/** "Dec 23". */
export function dayText(day: string): string {
  const a = parts(day);
  return a ? `${MONTHS[a.m - 1] ?? ""} ${a.d}` : "";
}
/** "Dec 23, 2026", "Dec 23–24, 2026", "Nov 30 – Dec 1, 2026", "Dec 31, 2026 – Jan 1, 2027". */
export function formatDateRange(starts_on: string, ends_on: string): string {
  const a = parts(starts_on);
  const b = parts(ends_on) ?? a;
  if (!a || !b) return "";
  const mon = (p: { m: number }) => MONTHS[p.m - 1] ?? "";
  if (a.y === b.y && a.m === b.m && a.d === b.d) return `${mon(a)} ${a.d}, ${a.y}`;
  if (a.y === b.y && a.m === b.m) return `${mon(a)} ${a.d}–${b.d}, ${a.y}`;
  if (a.y === b.y) return `${mon(a)} ${a.d} – ${mon(b)} ${b.d}, ${a.y}`;
  return `${mon(a)} ${a.d}, ${a.y} – ${mon(b)} ${b.d}, ${b.y}`;
}

export const DEFAULT_TIMEZONE = "America/New_York";

/** Zones offered on the show form (the form adds the show's current / browser zone when it is not one of these). */
export const COMMON_TIMEZONES: readonly { value: string; label: string }[] = [
  { value: "America/New_York", label: "Eastern (New York, Toronto)" },
  { value: "America/Chicago", label: "Central (Chicago, Dallas)" },
  { value: "America/Denver", label: "Mountain (Denver, Calgary)" },
  { value: "America/Phoenix", label: "Arizona (no daylight saving)" },
  { value: "America/Los_Angeles", label: "Pacific (Los Angeles, Vancouver)" },
  { value: "America/Anchorage", label: "Alaska" },
  { value: "Pacific/Honolulu", label: "Hawaii" },
  { value: "America/Halifax", label: "Atlantic (Halifax)" },
  { value: "America/St_Johns", label: "Newfoundland" },
  { value: "America/Puerto_Rico", label: "Puerto Rico" },
  { value: "America/Mexico_City", label: "Mexico City" },
];

const zoneFormats = new Map<string, Intl.DateTimeFormat | null>();
function zoneFormat(timeZone: string): Intl.DateTimeFormat | null {
  let f = zoneFormats.get(timeZone);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
    } catch {
      f = null;
    }
    zoneFormats.set(timeZone, f);
  }
  return f;
}

/** True for an IANA zone name this runtime knows ("America/Los_Angeles", "UTC"). Offsets like "+05:00" are refused. */
export function isValidTimeZone(timeZone: unknown): timeZone is string {
  return typeof timeZone === "string" && /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(timeZone) && zoneFormat(timeZone) !== null;
}

/**
 * The calendar date as YYYY-MM-DD at instant `d`. With `timeZone` (IANA name) it is the date in that zone,
 * otherwise the server's local date. Use showToday / showPhase for anything about a show.
 */
export function todayIso(d: Date = new Date(), timeZone?: string): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const f = timeZone ? zoneFormat(timeZone) : null;
  if (f) {
    const get = (type: string, parts: Intl.DateTimeFormatPart[]) => parts.find((x) => x.type === type)?.value ?? "";
    const parts = f.formatToParts(d);
    return `${get("year", parts)}-${get("month", parts)}-${get("day", parts)}`;
  }
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The current instant as an ISO-8601 UTC string. Pass it as the `today` of showPhase / listShows / searchAllShows. */
export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * A point in time for show rules: a Date or ISO instant ("2026-12-24T00:30:00Z") is turned into each show's own
 * local date; a plain "YYYY-MM-DD" is taken as that date for every show (handy in tests).
 */
export type Clock = string | Date;

const PLAIN_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "Today" as YYYY-MM-DD where the show is. An unknown or missing zone falls back to DEFAULT_TIMEZONE. */
export function showToday(timeZone: string | null | undefined, at: Clock = new Date()): string {
  if (typeof at === "string" && PLAIN_DATE.test(at)) return at;
  let d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime())) d = new Date();
  return todayIso(d, timeZone && zoneFormat(timeZone) ? timeZone : DEFAULT_TIMEZONE);
}

export type ShowPhase = "upcoming" | "live" | "past";

/**
 * Where a show is in its life, judged by the calendar date in the show's own time zone (not the server's),
 * so a show is live through the end of its last day on the floor. `at` defaults to now; see Clock.
 */
export function showPhase(show: Pick<Show, "starts_on" | "ends_on"> & { timezone?: string | null }, at: Clock = new Date()): ShowPhase {
  const today = showToday(show.timezone, at);
  if (today < show.starts_on) return "upcoming";
  if (today > show.ends_on) return "past";
  return "live";
}

export type CardTitleFields = Pick<Card, "name"> &
  Partial<Pick<Card, "year" | "set_name" | "card_number" | "variant" | "grader" | "grade">>;

/** e.g. "2018 Prizm Luka Doncic #280 Silver PSA 10". Works on Card, CaseEntry, ReservationView. */
export function cardTitle(card: CardTitleFields): string {
  const num = (card.card_number ?? "").trim();
  const grade = [card.grader, card.grade].map((s) => (s ?? "").trim()).filter(Boolean).join(" ");
  return [
    card.year ? String(card.year) : "",
    (card.set_name ?? "").trim(),
    card.name.trim(),
    num ? (num.startsWith("#") ? num : `#${num}`) : "",
    (card.variant ?? "").trim(),
    grade,
  ]
    .filter(Boolean)
    .join(" ");
}
