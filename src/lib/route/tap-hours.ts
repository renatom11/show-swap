// "When are you coming?": the hours of the show's days, to tap. Pure. What a tap writes is plain words, which parseEta reads as well as the vendor does.
import type { DayHours } from "@/lib/hours";
import { clockText, parseEta, type EtaContext } from "./eta";

export interface TapDay { day: string; /** "Today", "Saturday". */ word: string; hours: number[]; closes: number | null }
export interface TapHours extends EtaContext { days: TapDay[] }
const DAY = 86_400_000, MOST_DAYS = 4;

/** `today` and `minute`: now, where the show is. Null without a door time to go by: no hour is made up. */
export function tapHours(show: { starts_on: string; ends_on: string }, doors: readonly DayHours[], today: string, minute: number): TapHours | null {
  const length = Math.round((Date.parse(show.ends_on) - Date.parse(show.starts_on)) / DAY) + 1;
  const days = doors.slice(0, length).flatMap(({ opens, closes }, i): TapDay[] => {
    const day = new Date(Date.parse(show.starts_on) + i * DAY).toISOString().slice(0, 10), now = day === today;
    if (day < today || opens === null || closes === null || (now && minute >= closes)) return [];
    const hours = Array.from({ length: 24 }, (_, h) => h * 60).filter((m) => m >= opens && m < closes && (!now || m > minute));
    // A name of a day says which one only inside a week.
    return [{ day, word: now ? "Today" : length > 7 ? "" : new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" }), hours, closes }];
  }).filter((d) => d.word).slice(0, MOST_DAYS);
  return days.length ? { days, writtenOn: today, writtenAt: minute, starts_on: show.starts_on, ends_on: show.ends_on } : null;
}
/** "Today, 3:00 PM" */
export const tapWords = (d: Pick<TapDay, "word">, minute: number): string => `${d.word}, ${clockText(minute)}`;

/** The day whose doors have closed by the time that was written. Null when they have not, or when it cannot be told. */
export function afterClosing(text: string, t: TapHours): TapDay | null {
  const { day, window } = parseEta(text, t), at = t.days.find((d) => d.day === day);
  if (!at || at.closes === null || !window) return null;
  // "Around 6" is read as a quarter of an hour to both sides.
  const from = window.from === null ? null : window.to === window.from + 30 ? window.from + 15 : window.from;
  return from !== null && from >= at.closes ? at : null;
}
