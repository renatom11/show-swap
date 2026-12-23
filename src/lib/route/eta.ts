// Reading "Saturday around 2" from the free text of a reservation. Only what is plain is read: anything that could mean
// two things comes back without a time, and the page shows the person's own words instead.

/** Minutes after midnight. Null on a side: open ("after 2pm" has no `to`). */
export interface TimeWindow { from: number | null; to: number | null }
export interface Eta {
  /** The day meant, YYYY-MM-DD, when it is certain. */
  day: string | null;
  /** Only when both the day and the time are certain. */
  window: TimeWindow | null;
}
export interface EtaContext {
  /** When it was written, where the show is: "today" and a bare "2:30pm" count from here. */
  writtenOn: string;
  writtenAt: number;
  starts_on: string;
  ends_on: string;
}

/** "Around 2" is kept when they get there within this many minutes of it. */
const AROUND = 15;
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_WORD = "sun(?:day)?|mon(?:day)?|tues?(?:day)?|wed(?:s|nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?";

function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** The day named, "none" when no day is mentioned, null when it cannot be told or is not a day of the show. */
function dayOf(text: string, c: EtaContext): string | "none" | null {
  const found = new Set<string>();
  if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(text)) found.add(c.writtenOn);
  if (/\b(tomorrow|tmrw|tmw)\b/.test(text)) found.add(addDays(c.writtenOn, 1));
  for (const m of text.matchAll(new RegExp(`\\b(${DAY_WORD})\\b`, "g"))) {
    const want = DAYS.indexOf(m[1].slice(0, 3));
    let hits = 0;
    for (let d = c.starts_on, i = 0; d <= c.ends_on && i < 31; d = addDays(d, 1), i++) {
      if (new Date(`${d}T00:00:00Z`).getUTCDay() !== want) continue;
      found.add(d);
      hits++;
    }
    if (!hits) return null;
  }
  if (!found.size) return "none";
  const [day] = found;
  return found.size === 1 && day >= c.starts_on && day <= c.ends_on ? day : null;
}

const LEAD = "around|about|approx|at|by|before|after|from|past|til|until|between";
const TIME = new RegExp(
  // What leads up to it, the hour, the minutes, am or pm, and what follows a bare hour.
  `(?:\\b(${LEAD})\\s*|([~@])\\s*)?\\b(\\d{1,2})(?::(\\d{2}))?(?:\\s*(am|pm)\\b|([ap])\\b)?(?:\\s*(o ?clock)\\b)?(ish\\b)?`, "g",
);
const AFTER_BARE = new RegExp(`^\\s*(?:$|[,.;!?()]|(?:on|today|tomorrow|this|in the (?:morning|afternoon|evening)|ish|or so|${DAY_WORD})\\b)`);

interface Clock { min: number; lead: string; sure: boolean; end: number; start: number; half: "am" | "pm" | null }

/** 2 is the afternoon and 10 the morning: nobody is on a show floor at 2 at night. */
function minutes(hour: number, written: string | undefined, half: "am" | "pm" | null): number | null {
  const min = Number(written ?? 0);
  if (min > 59) return null;
  if (half) return hour < 1 || hour > 12 ? null : ((hour % 12) + (half === "pm" ? 12 : 0)) * 60 + min;
  if (hour > 23 || (hour > 12 && written === undefined) || hour === 0) return null;
  return (hour < 8 ? hour + 12 : hour) * 60 + min;
}

function clocks(text: string): Clock[] | null {
  const hint = /\bmorning\b/.test(text) ? "am" as const : /\b(afternoon|evening|tonight)\b/.test(text) ? "pm" as const : null;
  const out: Clock[] = [];
  for (const m of text.matchAll(TIME)) {
    const end = m.index + m[0].length;
    const said = m[5] ?? m[6];
    const half = said ? (said[0] === "a" ? "am" as const : "pm" as const) : null;
    const min = minutes(Number(m[3]), m[4], half ?? (Number(m[3]) <= 12 ? hint : null));
    if (min === null) return null;
    out.push({ min, lead: m[1] ?? m[2] ?? "", sure: Boolean(half || m[4] || m[7] || m[8]), start: m.index, end, half });
  }
  return out;
}

function windowOf(raw: string): TimeWindow | null {
  const text = raw.replace(/\bnot before\b/g, "after").replace(/\b(noon|midday)\b/g, "12:00pm");
  if (/\b(not|never|can ?t|cannot|won ?t|don ?t|unless|except|if|or(?! so\b)|either|half|quarter)\b/.test(text)) return null;
  // A digit stuck to something else (#4, 2nd, 12/5, booth b14) is no time.
  if (/[\p{L}#/.\-]\d|\d(?:st|nd|rd|th|\/)|\d[.]\d/u.test(text.replace(/(\d\s*(?:am|pm)?)\s*(?:-|–|to)\s*(\d)/g, "$1 $2"))) return null;
  const found = clocks(text);
  if (!found || !found.length || found.length > 2) return null;
  const [a, b] = found;
  if (b) {
    // "2-3pm", "between 2 and 3", "from 10am to 11am": a range, and nothing else with two numbers in it.
    const joined = /^\s*(-|–|to|til|until)\s*$/.test(text.slice(a.end, b.start) || (["til", "until"].includes(b.lead) ? b.lead : ""));
    const between = a.lead === "between" && /^\s*and\s*$/.test(text.slice(a.end, b.start));
    if (!joined && !between) return null;
    if (!b.sure && !AFTER_BARE.test(text.slice(b.end))) return null;
    // "10-2pm" starts in the morning, "2-3pm" does not.
    let from = a.min;
    if (!a.half && b.half) {
      const same = a.min % 720 + (b.half === "pm" ? 720 : 0);
      from = same < b.min ? same : a.min % 720;
    }
    return from < b.min && b.min - from <= 6 * 60 ? { from, to: b.min } : null;
  }
  if (["between", "from", "til", "until", "past"].includes(a.lead)) return null;
  // "2 cards" is not two o'clock. A bare hour has to be led up to, or stand on its own.
  if (!a.sure && !(AFTER_BARE.test(text.slice(a.end)) && (a.lead || new RegExp(`^\\s*(?:(?:on\\s+)?(?:${DAY_WORD}|today|tomorrow|this (?:morning|afternoon|evening))[\\s,]*)?$`).test(text.slice(0, a.start))))) return null;
  if (a.lead === "after") return { from: a.min, to: null };
  if (a.lead === "by" || a.lead === "before") return { from: null, to: a.min };
  return { from: a.min - AROUND, to: a.min + AROUND };
}

export function parseEta(text: string, c: EtaContext): Eta {
  const plain = text.normalize("NFKC").toLowerCase().replace(/([ap])\.\s?m\b\.?/g, "$1m").replace(/[’'`]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!plain) return { day: null, window: null };
  const named = dayOf(plain, c);
  if (named === null) return { day: null, window: null };
  const window = windowOf(plain);
  if (named !== "none") return { day: named, window };
  if (!window) return { day: null, window: null };
  // No day given. A one-day show has only one it can be; on the floor, a time still to come means today.
  if (c.starts_on === c.ends_on) return { day: c.starts_on, window };
  const today = c.writtenOn >= c.starts_on && c.writtenOn <= c.ends_on;
  const ahead = (window.to ?? window.from ?? 0) >= c.writtenAt;
  return today && ahead ? { day: c.writtenOn, window } : { day: null, window: null };
}

/** 870 -> "2:30 PM". */
export function clockText(min: number): string {
  const h = Math.floor(min / 60) % 24;
  return `${h % 12 || 12}:${String(Math.round(min % 60)).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
