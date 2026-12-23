// When it is "Before the doors" (./before): vendors are setting up, the public is not in yet. All of it in the show's own time zone.
//
// Nobody has told ShowSwap when a hall lets vendors in, so it is the evening before the first day and the morning of every day. It ends by
// itself when that day's doors open. Without a time from the organizer that is 9 AM, and the page says that it is a guess.
import { getDb } from "@/lib/db";
import { showToday, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { rowOn } from "./hours";
import { minuteAt } from "./walk";

/** The evening before the first day, and the morning of a day. */
const EVENING = 17 * 60, MORNING = 5 * 60, DOORS = 9 * 60;
/** The demo: twenty past eight, or this long before the doors when they open earlier. */
const EXAMPLE_AT = 8 * 60 + 20, EXAMPLE_LEFT = 60;
const MINUTE = 60_000, DAY = 86_400_000;

type Dated = Pick<Show, "id" | "starts_on" | "ends_on" | "timezone">;
export interface Before {
  state: "later" | "on" | "open";
  /** The day of the show it is for. */
  day: string;
  /** From when to when, as instants in ms. */
  from: number;
  until: number;
  /** The organizer has said when the doors open. */
  said: boolean;
  /** For the demo's coming show: as if it were the morning of its first day. `from` and `until` are the real ones. */
  example: boolean;
  /** The moment the round is worked out for: now, but for an example. */
  at: number;
}

const ms = (at: Clock) => (at instanceof Date ? at.getTime() : Date.parse(at));
const dayAfter = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
/** When it is this many minutes after midnight on this day where the show is. On the night the clocks change too. */
function instantOf(show: Pick<Show, "timezone">, day: string, minute: number): number {
  const wanted = Date.parse(`${day}T00:00:00Z`) + minute * MINUTE;
  let t = wanted;
  for (let i = 0; i < 2; i++) t += wanted - (Date.parse(`${showToday(show.timezone, new Date(t))}T00:00:00Z`) + minuteAt(show, new Date(t)) * MINUTE);
  return t;
}

function onDay(show: Dated, day: string, now: number): Before {
  const row = rowOn(show, day), doors = row?.opens ?? DOORS;
  const from = day === show.starts_on ? instantOf(show, dayAfter(day, -1), EVENING) : instantOf(show, day, Math.min(MORNING, doors));
  // The demo show that is always on has no hour before it.
  const until = row?.demo === 1 ? from : instantOf(show, day, doors);
  const b: Before = { state: now < from ? "later" : now < until ? "on" : "open", day, from, until, said: row?.opens != null, example: false, at: now };
  return b.state === "later" && row?.demo === 2 ? { ...b, state: "on", example: true, at: instantOf(show, day, Math.min(EXAMPLE_AT, doors - EXAMPLE_LEFT)) } : b;
}
/** Null once the show is over. "open": the doors are open today, or have been. */
export function beforeDoors(show: Dated, at: Clock = new Date()): Before | null {
  const today = showToday(show.timezone, at);
  if (today > show.ends_on) return null;
  return onDay(show, today < show.starts_on ? show.starts_on : today, ms(at));
}

export type Welcome = "yes" | "no" | "";
export const welcomeOf = (n: number | undefined): Welcome => (n === 1 ? "yes" : n === -1 ? "no" : "");
/** "Not before the doors, please" counts until the doors of that day are open, for every way of dealing across a table. */
export function notBeforeDoors(showVendorId: number, show: Dated, at: Clock = new Date()): boolean {
  const row = getDb().prepare("SELECT welcome FROM dealer_doors WHERE show_vendor_id = ?").get(showVendorId) as { welcome: number } | undefined;
  if (row?.welcome !== -1) return false;
  const b = beforeDoors(show, at);
  return b !== null && b.state !== "open";
}
