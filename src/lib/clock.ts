// How a time of day is written, everywhere: "8:58 PM", in the time of the show. Pure, for pages, phones, notices and files. A full hour that somebody
// chose from a list, or that the doors open at, is "10 AM" (shortTime in ./hours.ts). A field keeps what the phone gives it.

/** Minutes after midnight: 870 -> "2:30 PM". */
export function clockText(min: number): string {
  const all = Math.floor(min), h = Math.floor(all / 60) % 24;
  return `${h % 12 || 12}:${String(all % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
/** The same of a moment. Without a time zone it is the phone's own. */
export const clockAt = (at: string | number | Date, timeZone?: string): string =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(at)).replace(/\s/g, " ");
