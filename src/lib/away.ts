// "Back in ten": the rules and the words for a vendor who leaves the table for a while. Pure: shared by the pages, the phone's
// queue and the server (src/lib/data/away.ts).
import { clockText } from "./clock";

/** What a vendor can tap, in minutes. */
export const AWAY_CHOICES = [5, 15, 30, 45] as const;
/** And what a phone may still send that was tapped on an older page, or without signal. */
export const isAwayChoice = (minutes: number) => [...AWAY_CHOICES, 10, 20].includes(minutes);
/** One absence, everything added to it included. After that it is not a break any more. */
export const MAX_AWAY = 60;
/** In one show day. "Back about" on a booth all day would be a way to look sought after, and people would stop believing it. */
export const MAX_AWAY_DAY = 120;
export const MAX_AWAYS_DAY = 8;
/** After the time has run out, this long the vendor can still add to it or say they are back. */
export const OVERDUE_MIN = 15;
export const MAX_STAND_IN = 30;
/** What `about` says instead of a time when the organizer has said that nobody is at this table today (src/lib/data/organizer.ts). */
export const NOT_TODAY = "not today";
/** What `about` says when the vendor is done for the day: the sentence itself, because a day has to be in it. `back`: "Saturday, 10 AM", "" on the last day. */
export const goneWords = (back: string): string => (back ? `Gone for today. Back ${back}` : "Gone home");
const isGoneToday = (about: string) => about.startsWith("Gone ");
/** Not a break: there is nobody to walk to for the rest of the day, whoever said so. */
export const isNotToday = (away: { about: string } | null | undefined): boolean => away?.about === NOT_TODAY || isGoneToday(away?.about ?? "");
/** Is there a time at which somebody can be told that they are back? */
export const hasReturn = (about: string): boolean => !isGoneToday(about) || /\d/.test(about);
/** The only words there are for an empty table: never who said so, or why. */
export const backWords = (about: string) => (about === NOT_TODAY ? "Not at the table today" : isGoneToday(about) ? about : `Back about ${about}`);
/** The same as a sentence about the table. */
export const emptyWords = (about: string) => (about === NOT_TODAY ? "Nobody is at the table today" : isGoneToday(about) ? about : `Nobody is at the table until about ${about}`);

/** After "Done for today" with "I still call these 2". True for as long as somebody is left. */
export const LAST_ONES = "Nobody new gets a number. Call the last ones, then tap “Done for today” again.";

/** One tap on the vendor's phone. `tap` names it, so that sending it twice is the same as once. */
export type AwayTap =
  | { op: "away"; minutes: number; tap: string; ageMs: number }
  | { op: "more"; minutes: number; tap: string; ageMs: number }
  | { op: "who"; name: string; tap: string; ageMs: number }
  /** Done for today. `line`: what becomes of the people who wait. "": nobody has said, and then it is asked. */
  | { op: "done"; line: "" | "last" | "off"; tap: string; ageMs: number }
  /** "Not yet", to "That was the last one. Done for today?" */
  | { op: "stay"; tap: string; ageMs: number }
  | { op: "back"; tap: string; ageMs: number }
  | { op: "read"; tap: string; ageMs: number };

/** The time everybody is told: up to the next five minutes, because nobody is back early. */
export const aboutTime = (min: number): string => clockText(Math.ceil(min / 5) * 5);

const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const people = (n: number) => `${COUNT[n] ?? n} ${n === 1 ? "person" : "people"}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const joinNames = (names: readonly string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Somebody expected at the table. A name only for people the vendor has an agreement with; everybody else is one of a number. */
export interface Due { minute: number; /** Two with one name are two people when this differs. */ key?: string; name?: string; /** What they come for. */ what?: string }

export interface AwayOption { minutes: number; /** Nobody ShowSwap knows of comes in that time. */ clear: boolean; /** "nobody due", "Casey, 2:15 PM", "Casey, 2:15 PM + 2" */ cost: string }
export interface Forecast {
  /** Now is a good time. */
  good: boolean;
  line: string;
  /** Who is due, without any advice, or "". */
  who: string;
  options: AwayOption[];
}

/** How far ahead it looks. */
const AHEAD = 60;
/** A conversation at the table, about. Nobody gets up in the middle of one. */
const TALK = 15;
/** Shorter than this is not worth calling a good time. */
const GAP = 10;
/** People on one route within this many minutes of each other are named in one breath. */
const TOGETHER = 5;

/**
 * The same with people in the line at the table (src/lib/line): whoever stands there comes before whoever may come, so it is never a good time.
 * On the page, because the line moves on without the rest of it.
 */
export function withLine(f: Forecast, { waiting, called }: { waiting: number; called: number }): Forecast {
  if (!waiting && !called) return f;
  const line = waiting ? `${cap(people(waiting))} ${waiting === 1 ? "is" : "are"} waiting at your table.` : `${cap(people(called))} ${called === 1 ? "was" : "were"} called and should be here soon.`;
  const here = waiting ? `${waiting} waiting` : `${called} called`;
  return { ...f, good: false, line: f.who ? `${line} ${f.who}.` : line, options: f.options.map((o) => ({ ...o, clear: false, cost: o.clear ? here : `${here}, ${o.cost}` })) };
}

/** When to go. `max`: the longest absence that is still possible, by the doors and by what was used up today. */
export function forecast(all: readonly Due[], now: number, max: number): Forecast {
  // Somebody whose time has just passed is about to turn up.
  const dues = all.filter((d) => d.minute > now - GAP && d.minute <= now + AHEAD).map((d) => ({ ...d, minute: Math.max(d.minute, now) })).sort((a, b) => a.minute - b.minute);
  const options = AWAY_CHOICES.filter((m) => m <= max).map((minutes): AwayOption => {
    // Back at the minute somebody is due is too late: "back about" is up to five minutes later.
    const missed = dues.filter((d) => d.minute <= now + minutes);
    const names = [...new Map(missed.flatMap((d) => (d.name ? [[d.key ?? d.name, d] as const] : [])).reverse()).values()].sort((a, b) => a.minute - b.minute);
    const others = missed.filter((d) => !d.name).length;
    const cost = names.length ? `${names[0].name}, ${clockText(names[0].minute)}${names.length + others > 1 ? ` + ${names.length + others - 1}` : ""}` : others ? `${others} on the way` : "nobody due";
    return { minutes, clear: !missed.length, cost };
  });
  if (!dues.length) return { good: true, line: "Good time: nobody is due for the next hour.", who: "", options };

  const gap = Math.floor((dues[0].minute - now) / 5) * 5;
  const named = dues.find((d) => d.name);
  const walkers = dues.filter((d) => !d.name);
  const soon = walkers.filter((d) => d.minute - walkers[0].minute <= TOGETHER);
  const inMin = soon.length ? Math.round((soon[0].minute - now) / 5) * 5 : 0;
  const says: { minute: number; text: string }[] = [];
  const namedText = named ? `${named.name} is due ${named.minute - now < 3 ? "any minute" : `at ${clockText(named.minute)}`}${named.what ? ` for ${named.what}` : ""}` : "";
  if (named) says.push({ minute: named.minute, text: namedText });
  if (soon.length) says.push({ minute: soon[0].minute, text: `${soon.length === 1 ? "one person’s route reaches" : `${people(soon.length)}’s routes reach`} you ${inMin < 5 ? "any minute" : `in about ${inMin} minutes`}` });
  // A second lot of people is worth a word when nobody has a time.
  const next = walkers.slice(soon.length).filter((d) => d.minute - now <= 25);
  if (!named && next.length) says.push({ minute: next[0].minute, text: `${COUNT[next.length] ?? next.length} more in about ${Math.max(5, Math.round((next[0].minute - now) / 5) * 5)} minutes` });
  says.sort((a, b) => a.minute - b.minute);
  // What is far off is not worth a word next to what is close.
  const close = says.filter((s) => s.minute <= dues[0].minute + 30);
  const who = cap(close.map((s) => s.text).join(", and "));

  if (gap >= 25) return { good: true, line: `Good time: nobody is due for ${gap} minutes.${namedText && ` ${namedText}.`}`, who: namedText, options };
  if (gap >= GAP) return { good: true, line: `You have about ${gap} minutes. ${who}.`, who, options };
  for (let t = Math.ceil((now + 5) / 5) * 5; t < now + AHEAD; t += 5) {
    if (dues.some((d) => d.minute > t - TALK && d.minute < t + GAP)) continue;
    return { good: false, line: `${who}. ${clockText(t)} looks clear.`, who, options };
  }
  return { good: false, line: `${who}. The next hour is busy, so a short one is best.`, who, options };
}
