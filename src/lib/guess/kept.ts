// How somebody's guesses are written down: the same line of text in their account and, for whoever has none, in a cookie on their own phone.
// No card is named in it. Nothing in it is trusted: whoever changes their own cookie only fools their own eye.
import type { Guess } from "./eye";
import { COMPANIES, gradesOf } from "./scale";

export const KEY = /^[a-z0-9]{8}$/;
/** What a cookie has room for (about 1 KB), and what an account keeps. The oldest go first. */
export const MAX_COOKIE = 40, MAX_ACCOUNT = 200;

/** "k3x9ab2c-18-16-0-4j-1": the slab, guess and grade in halves, the company, the table, whether it counted. */
export const writeGuesses = (all: readonly Guess[], most: number): string =>
  all.slice(-most).map((g) => [g.key, g.guess * 2, g.grade * 2, COMPANIES.indexOf(g.company), g.table.toString(36), Number(g.counted)].join("-")).join(".");
export function readGuesses(text: string | undefined, most: number): Guess[] {
  const out = new Map<string, Guess>();
  for (const one of (text ?? "").slice(0, 10_000).split(".")) {
    const m = /^([a-z0-9]{8})-(\d{1,2})-(\d{1,2})-(\d)-([a-z0-9]{1,10})-([01])$/.exec(one);
    if (!m) continue;
    const company = COMPANIES[Number(m[4])], guess = Number(m[2]) / 2, grade = Number(m[3]) / 2;
    if (!company || !gradesOf(company).includes(guess) || !gradesOf(company).includes(grade)) continue;
    // The first guess is the one that stands.
    if (!out.has(m[1])) out.set(m[1], { key: m[1], guess, grade, company, table: parseInt(m[5], 36), counted: m[6] === "1" });
  }
  return [...out.values()].slice(-most);
}
/** Two lists of one person, for example from before they signed up. */
export const joinGuesses = (first: readonly Guess[], then: readonly Guess[]): Guess[] => [...first, ...then.filter((g) => !first.some((f) => f.key === g.key))];
