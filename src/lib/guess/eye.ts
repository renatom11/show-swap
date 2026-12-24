// What somebody guessed, and what that says about their eye. Pure.
//
// WHEN "YOUR EYE" SAYS ANYTHING. A handful of guesses is a small sample, so:
//   - fewer than FROM (5) slabs: only how many there are.
//   - A lean, "a grade too high", needs an average of half a grade or more AND an average that chance alone would rarely give: it has to be
//     further from zero than CRITICAL times the standard error (one time in twenty on that side, by Student's t). The spread of the guesses is
//     never taken as smaller than half a grade, because guesses come in steps: five that are each one too high do not prove a spread of none.
//   - A slab that can only be missed in one direction proves nothing about that direction: a 10 cannot be guessed too high, so 10s do not
//     count towards "too low", and 1s not towards "too high". What is left must still be five.
//   - Otherwise it says that no lean shows, and "close" only when four out of five guesses were within half a grade.
// The difference is always between a guess and the label on that slab, within the scale of its own company. A PSA 8 is never set against a BGS 8.
import type { Company } from "./scale";

export interface Guess {
  /** The covered slab: a key of its own (src/lib/data/guess.ts). */
  key: string;
  guess: number;
  /** What stood on the label. */
  grade: number;
  company: Company;
  /** show_vendors.id: over how many tables the guesses go. */
  table: number;
  /** It is one of the guesses the table's picture is made of. */
  counted: boolean;
}

export const FROM = 5;
const LEAN = 0.5, LEAST_SPREAD = 0.5;
/** 1.65 for many, 2.15 for five: within 0.05 of the t table from five up. */
const critical = (n: number) => 1.65 + 2 / (n - 1);

export interface Lean { way: "high" | "low"; /** In halves of a grade, at least one. */ by: number; slabs: number; tables: number }
function leanTo(way: 1 | -1, all: readonly Guess[]): Lean | null {
  const used = all.filter((g) => g.grade !== (way === 1 ? 1 : 10)), n = used.length;
  if (n < FROM) return null;
  const off = used.map((g) => (g.guess - g.grade) * way), mean = off.reduce((a, b) => a + b, 0) / n;
  const spread = Math.max(LEAST_SPREAD, Math.sqrt(off.reduce((a, d) => a + (d - mean) ** 2, 0) / (n - 1)));
  if (mean < LEAN || mean < critical(n) * (spread / Math.sqrt(n))) return null;
  return { way: way === 1 ? "high" : "low", by: Math.round(mean * 2) / 2, slabs: n, tables: new Set(used.map((g) => g.table)).size };
}
export const leanOf = (all: readonly Guess[]): Lean | null => leanTo(1, all) ?? leanTo(-1, all);

const NUMBER = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const inWords = (n: number) => NUMBER[n] ?? String(n);
const start = (s: string) => s[0].toUpperCase() + s.slice(1);
/** "half a grade", "a grade", "a grade and a half", "two grades" */
function grades(by: number): string {
  if (by === 0.5) return "half a grade";
  if (by === 1) return "a grade";
  if (by === 1.5) return "a grade and a half";
  return Number.isInteger(by) ? `${inWords(by)} grades` : `${inWords(Math.floor(by))} and a half grades`;
}
/** One guess: "Right on the label." or "A grade too high." */
export function offWords(guess: number, grade: number): string {
  const by = guess - grade;
  return by === 0 ? "Right on the label." : `${start(grades(Math.abs(by)))} ${by > 0 ? "too high" : "too low"}.`;
}
const slabs = (n: number) => `${inWords(n)} ${n === 1 ? "slab" : "slabs"}`, tables = (n: number) => `${inWords(n)} ${n === 1 ? "table" : "tables"}`;
const restsOn = (l: { slabs: number; tables: number }) => start(`${slabs(l.slabs)}, ${tables(l.tables)}`);

/** "Five slabs, four tables: you tend to say a grade too high." "" while there is no guess at all. */
export function eyeWords(all: readonly Guess[]): string {
  const n = all.length;
  if (!n) return "";
  if (n < FROM) return `${start(slabs(n))} so far. After ${inWords(FROM)} you hear whether you tend to guess high or low.`;
  const lean = leanOf(all);
  if (lean) return `${restsOn(lean)}: you tend to say ${grades(lean.by)} too ${lean.way}.`;
  const over = restsOn({ slabs: n, tables: new Set(all.map((g) => g.table)).size });
  const near = all.filter((g) => Math.abs(g.guess - g.grade) <= 0.5).length;
  return near >= n * 0.8 ? `${over}: ${near === n ? "every guess" : "nearly every guess"} was within half a grade.` : `${over}: no habit of guessing high or low shows yet.`;
}
/** On the page of a raw card of their own. Only a lean that bears it, and never what this card would get. */
export function rawCardWords(all: readonly Guess[]): string {
  const lean = leanOf(all);
  return lean ? `Thinking of having it graded? On ${slabs(lean.slabs)} with a covered label you guessed about ${grades(lean.by)} too ${lean.way}. That is about your eye, not about this card.` : "";
}

// ---- What others guessed at the same slab ----

export type Tally = Record<string, number>;
export interface Spread { /** Highest first, no gaps between the ends. */ bars: { grade: number; people: number }[]; people: number; words: string }
/** Only from this many others on. The same number as everywhere (src/lib/data/small-groups.ts). */
export const FEWEST_OTHERS = 3;
/** `steps`: the grades of the company. The label and their own guess are always inside. */
export function spreadOf(tally: Tally, steps: readonly number[], grade: number, own: number | null): Spread | null {
  const n = (g: number) => (tally[g] ?? 0) - (own === g ? 1 : 0);
  const said = steps.filter((g) => n(g) > 0), people = said.reduce((a, g) => a + n(g), 0);
  if (people < FEWEST_OTHERS) return null;
  const shown = [...said, grade, ...(own === null ? [] : [own])], top = Math.max(...shown), low = Math.min(...shown);
  // Halves nobody picked would only make the picture wide.
  const bars = steps.filter((g) => g <= top && g >= low && (Number.isInteger(g) || shown.includes(g))).map((g) => ({ grade: g, people: Math.max(0, n(g)) }));
  const most = Math.max(...said.map(n)), first = said.filter((g) => n(g) === most);
  const others = `${start(inWords(people))} others guessed this one`;
  return { bars, people, words: said.length === 1 ? `${others}, and all of them said ${said[0]}.` : `${others}, from ${Math.min(...said)} to ${Math.max(...said)}.${first.length === 1 ? ` The most common guess was ${first[0]}.` : ""}` };
}
