// "What now?": out of everything ShowSwap knows about one person at one show, the best next thing to do at this moment.
// Pure functions: no database and no clock. src/lib/data/what-now.ts gathers the facts, ./words.ts says them, and this file
// decides which one comes first. The same facts at the same minute always give the same answer.
import { put, type Fact, type Moment, type Said } from "./words";

export type { Fact, Moment, Place } from "./words";

/** 2: do it now or lose it. 1: worth doing soon. 0: nothing is lost by waiting. */
export type Level = 0 | 1 | 2;

/** Why something ranks where it does. Every part is between 0 and 1 and they are multiplied: one reason to wait is enough. */
export interface Weight {
  /** How much is gone if they never do it. */
  loss: number;
  /** How close that moment is, once the walk there is taken off. */
  pressure: number;
  /** How likely it is to work out. */
  sure: number;
  /** 1 where they stand, less the further it is: that never decides much. Half when nobody is at the table right now. */
  near: number;
  /** How much this person has shown they care: they asked for it, they listed it, they once looked at it. */
  care: number;
}
export interface Suggestion {
  /** Names the thing and not its words, so "Not now" still knows it when the minutes have moved on. */
  key: string;
  level: Level;
  score: number;
  weight: Weight;
  /** The answer, with the reason in it. */
  text: string;
  /** The same as a runner-up: one short line. */
  short: string;
  href: string;
  /** On the button. */
  action: string;
}
/** "Not now", said about something that was at this level. */
export interface Passed { key: string; level: number; /** Minutes ago. */ ago: number }

/** "Not now" lasts this long, unless the thing becomes more pressing first. */
export const PASS_MINUTES = 60;
/** The answer and two quieter ones are on the page. A few more are kept ready for "Not now". */
export const MAX_SUGGESTIONS = 8;

/** With this much time to spare or less there is no more waiting; with FAR or more the clock does not matter yet. */
const NEAR_MIN = 10;
const FAR_MIN = 120;
/** Nobody has said when it ends. */
const NO_HURRY = 0.35;

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** 1 when it is now or never, NO_HURRY when it can wait. `left` and `walk` are minutes. */
export function pressure(left: number | null, walk: number, idle = NO_HURRY): number {
  if (left === null) return idle;
  const t = clamp((left - walk - NEAR_MIN) / (FAR_MIN - NEAR_MIN));
  return Math.max(idle, 1 - t * (1 - NO_HURRY));
}

export function weigh(said: Said, moment: Moment): { weight: Weight; score: number; level: Level } {
  const walk = said.place?.walk ?? 0;
  // Whatever is at a booth is out of reach when the doors close.
  const doors = said.place ? moment.left : null;
  const left = said.left === null ? doors : doors === null ? said.left : Math.min(said.left, doors);
  const weight: Weight = {
    loss: said.loss, pressure: round(pressure(left, walk, said.idle)), sure: said.sure, near: round((1 - clamp(walk / 50, 0, 0.2)) * (said.place?.back ? 0.5 : 1)), care: said.care,
  };
  const score = round(weight.loss * weight.pressure * weight.sure * weight.near * weight.care);
  const matters = weight.loss * weight.sure * weight.care;
  return { weight, score, level: weight.pressure >= 0.85 && matters >= 0.45 && !said.place?.back ? 2 : score >= 0.2 ? 1 : 0 };
}

/**
 * The facts, best first. One card, one trade or one booth is spoken of once: whatever ranks highest speaks for it.
 * Something passed over keeps its card and booth quiet too, so "Not now" is not answered with the same booth in other words.
 */
export function whatNow(facts: readonly Fact[], moment: Moment, passed: readonly Passed[] = []): { suggestions: Suggestion[]; passed: number } {
  const waved = new Map(passed.filter((p) => p.ago < PASS_MINUTES).map((p) => [p.key, p.level]));
  const all = facts
    .map((f) => { const said = put(f, moment); return { said, ...weigh(said, moment) }; })
    .sort((a, b) => b.score - a.score || (a.said.key < b.said.key ? -1 : a.said.key > b.said.key ? 1 : 0));
  const out: Suggestion[] = [];
  const told = new Set<string>();
  let quiet = 0;
  // Passed over first: a weaker fact about the same card must not take its place, a more pressing one may.
  const isPassed = (c: (typeof all)[number]) => (waved.get(c.said.key) ?? -1) >= c.level;
  const hushed = new Map<string, Level>();
  for (const c of all) {
    if (!isPassed(c)) continue;
    quiet++;
    for (const s of c.said.about) hushed.set(s, Math.max(hushed.get(s) ?? 0, c.level) as Level);
  }
  for (const c of all) {
    if (isPassed(c)) continue;
    if (c.said.about.some((s) => told.has(s) || (hushed.get(s) ?? -1) >= c.level)) continue;
    for (const s of c.said.about) told.add(s);
    if (out.length < MAX_SUGGESTIONS) {
      const { key, text, short, href, action } = c.said;
      out.push({ key, level: c.level, score: c.score, weight: c.weight, text, short, href, action });
    }
  }
  return { suggestions: out, passed: quiet };
}
