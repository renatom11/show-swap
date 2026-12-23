// When a show's doors open and close. Optional: everything that uses these times has to do without them too.
import { getDb } from "@/lib/db";
import { showPhase, showToday, type Clock } from "@/lib/format";
import { MAX_HOUR_DAYS, NO_HOURS, type DayHours } from "@/lib/hours";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { getShow } from "./shows";
import { tx } from "./util";
import { minuteAt } from "./walk";
import { assertActive } from "./standing";

type Dated = Pick<Show, "id" | "starts_on" | "ends_on" | "timezone">;
interface HoursRow extends DayHours { day_no: number; demo: number }

const dayNumber = (show: Pick<Show, "starts_on">, day: string) => Math.round((Date.parse(day) - Date.parse(show.starts_on)) / 86_400_000);
/** How many days the show runs. */
export const showLength = (show: Pick<Show, "starts_on" | "ends_on">) => dayNumber(show, show.ends_on) + 1;

/** What is entered for a day. `demo`: 1 the show that is always on, 2 the one whose hour before the doors can be looked at early (./before-state). */
export function rowOn(show: Dated, day: string): HoursRow | undefined {
  return getDb().prepare("SELECT day_no, opens, closes, demo FROM show_hours WHERE show_id = ? AND day_no = ?").get(show.id, dayNumber(show, day)) as HoursRow | undefined;
}

/** What the organizer entered, one entry per day of the show. */
export function getShowHours(show: Dated): DayHours[] {
  const rows = getDb().prepare("SELECT day_no, opens, closes, demo FROM show_hours WHERE show_id = ?").all(show.id) as HoursRow[];
  return Array.from({ length: Math.min(showLength(show), MAX_HOUR_DAYS) }, (_, i) => {
    const r = rows.find((x) => x.day_no === i);
    return r ? { opens: r.opens, closes: r.closes } : NO_HOURS;
  });
}

/** When the doors open on this day, as the organizer entered it. */
export function opensOn(show: Dated, day: string): number | null {
  return rowOn(show, day)?.opens ?? null;
}

/** Organizer only. The first entry is the first day; days left out lose their times. */
export function setShowHours(userId: number, showId: number, days: readonly DayHours[]): void {
  assertActive(userId);
  const show = getShow(showId);
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can edit this show");
  const ok = (m: number | null) => m === null || (Number.isInteger(m) && m >= 0 && m < 1440);
  const kept = days.slice(0, Math.min(showLength(show), MAX_HOUR_DAYS));
  for (const d of kept) {
    if (!ok(d.opens) || !ok(d.closes)) throw new ValidationError("Enter real door times");
    if (d.opens !== null && d.closes !== null && d.closes <= d.opens) throw new ValidationError("The doors have to close after they open");
  }
  const db = getDb();
  tx(() => {
    const said = kept.map((d, i) => ({ ...d, i })).filter((d) => d.opens !== null || d.closes !== null);
    db.prepare("DELETE FROM show_hours WHERE show_id = ? AND day_no NOT IN (SELECT value FROM json_each(?))").run(showId, JSON.stringify(said.map((d) => d.i)));
    // The demo show stops being one, as far as its doors go, once somebody gives it other times.
    const put = db.prepare(
      `INSERT INTO show_hours (show_id, day_no, opens, closes) VALUES (?, ?, ?, ?) ON CONFLICT (show_id, day_no) DO UPDATE SET
         demo = CASE WHEN opens IS excluded.opens AND closes IS excluded.closes THEN demo ELSE 0 END, opens = excluded.opens, closes = excluded.closes`,
    );
    for (const d of said) put.run(showId, d.i, d.opens, d.closes);
  });
}

/** The doors of a show on a day it is on. */
export interface Doors extends DayHours {
  day: string;
  /** Minutes after midnight now. */
  now: number;
  /** open: also when nobody has said when they open or close. */
  state: "before" | "open" | "closed";
  /** Minutes until they close. Null when nobody has said when that is. */
  left: number | null;
  /** The same as an instant, in ms, for a clock on the page. */
  closes_at: number | null;
  demo: boolean;
}

/** Demo: always between 35 and 95 minutes to go. */
const DEMO_LEFT = 35;

/** Null when the show is not on that day. */
export function doorsNow(show: Dated, at: Clock = new Date()): Doors | null {
  if (showPhase(show, at) !== "live") return null;
  const day = showToday(show.timezone, at);
  const now = minuteAt(show, at);
  const row = rowOn(show, day);
  let { opens, closes } = row ?? NO_HOURS;
  const demo = row?.demo === 1;
  if (demo) {
    // People open the demo at any hour. Worked out from the clock and never written down, so nothing has to keep it going.
    const hour = Math.floor(now / 60) * 60;
    opens = Math.max(0, Math.min(opens ?? hour, hour - 60));
    closes = hour + 60 + DEMO_LEFT;
  }
  const left = closes === null ? null : closes - now;
  const ms = at instanceof Date ? at.getTime() : Date.parse(at);
  return {
    day, now, opens, closes, demo, left: left === null ? null : Math.max(0, left),
    state: left !== null && left <= 0 ? "closed" : opens !== null && now < opens ? "before" : "open",
    closes_at: left === null ? null : Math.floor(ms / 60_000) * 60_000 + left * 60_000,
  };
}
