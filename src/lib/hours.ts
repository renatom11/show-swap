// Door times: what the organizer's form sends, and how they are written. Pure: shared by the form and the server.

/** Minutes after midnight where the show is. Null: the organizer has not said. */
export interface DayHours { opens: number | null; closes: number | null }
export const NO_HOURS: DayHours = { opens: null, closes: null };
/** Days of a show that can have door times of their own. */
export const MAX_HOUR_DAYS = 14;

/** "09:30" -> 570. Null for anything else. */
export function parseTime(text: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
/** 570 -> "09:30", the form a time input wants. */
export function timeValue(min: number | null): string {
  return min === null ? "" : `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** One field for every day, first day first: "10:00-17:00,10:00-16:00". An empty side is a time nobody gave. */
export function hoursField(days: readonly DayHours[]): string {
  return days.map((d) => `${timeValue(d.opens)}-${timeValue(d.closes)}`).join(",");
}
/** Reads hoursField. An error is ready to be shown. */
export function readHoursField(text: string): { days: DayHours[]; error?: string } {
  const days: DayHours[] = [];
  for (const [i, part] of (text.trim() ? text.split(",") : []).slice(0, MAX_HOUR_DAYS).entries()) {
    const [a = "", b = ""] = part.split("-");
    const day = { opens: parseTime(a), closes: parseTime(b) };
    if ((a.trim() && day.opens === null) || (b.trim() && day.closes === null)) return { days: [], error: `Enter real times for day ${i + 1}` };
    if (day.opens !== null && day.closes !== null && day.closes <= day.opens) return { days: [], error: `Day ${i + 1}: the doors have to close after they open` };
    days.push(day);
  }
  return { days };
}

/** 600 -> "10 AM", 990 -> "4:30 PM". */
export function shortTime(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
/** "10 AM to 5 PM", "from 10 AM", "until 5 PM", or "" when nothing is known. */
export function hoursText({ opens, closes }: DayHours): string {
  if (opens !== null && closes !== null) return `${shortTime(opens)} to ${shortTime(closes)}`;
  if (opens !== null) return `from ${shortTime(opens)}`;
  return closes !== null ? `until ${shortTime(closes)}` : "";
}

const NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** The door times of every day of a show in one line: "10 AM to 5 PM", "Sat 10 AM to 5 PM, Sun 10 AM to 4 PM". A day without times is left out; "" when none has any. */
export function hoursLine(from: string, days: readonly DayHours[]): string {
  const said = days.map(hoursText), name = (i: number) => NAMES[new Date(Date.parse(from) + i * 86_400_000).getUTCDay()];
  if (!said.some(Boolean)) return "";
  if (said.every((s) => s === said[0])) return days.length > 1 ? `${said[0]} ${days.length === 2 ? "both days" : "every day"}` : said[0];
  return said.flatMap((s, i) => (s ? [`${name(i)} ${s}`] : [])).join(", ");
}

/** "35 minutes", "1 hour 20 minutes". Never "0 minutes": under one is still "1 minute". */
export function spanText(min: number): string {
  const m = Math.max(1, Math.ceil(min));
  const h = Math.floor(m / 60);
  const words = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  return [h ? words(h, "hour") : "", m % 60 ? words(m % 60, "minute") : ""].filter(Boolean).join(" ");
}
