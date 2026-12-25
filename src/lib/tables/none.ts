// A table that sells no cards: a grading company, a shop with sleeves. One tick next to its line, `show_vendors.partial` = 2, and no second kind of
// account. Pure text: the pages, the search and the copy on a phone read it here.
import { normalizeText } from "@/lib/db/text";

/** `show_vendors.partial`. */
export const NO_CARDS = 2;
export const noCards = (v: { partial?: number } | null | undefined): boolean => v?.partial === NO_CARDS;

/** What it is called on every form, and what is said of such a table. */
export const NO_CARDS_TICK = "We have no cards here", NO_CARDS_LINE = "No cards for sale here", NO_CARDS_TABLE = "No cards for sale at this table.";
export const LINE_LABEL = "What you are bringing", LINE_ASKS = "What do you do here?";
/** With the first card. */
export const TICK_OFF = "Your table no longer says that it has no cards.";

/** "No grading here", "we don't take submissions". */
const NOT = /\b(?:no|not|dont|doesnt|do not|does not|cant|cannot|without|never)(?: (?:do|any|take|offer|for|here|we|card|cards|your|a|psa))* (?:grad\p{L}*|submi\p{L}*|slabb\p{L}*)/gu;
/** Not "graded cards": half the hall sells those. */
const GRADES = /\b(?:grade|grades|grading|graders?|slabbing|(?:psa|bgs|beckett|cgc|sgc|tag|grading|card) submissions?|submissions?|submit)\b|\bcards? graded\b/u;
/** The line of a table says that it takes cards in for grading. */
export const aboutGrading = (line: string): boolean => GRADES.test(normalizeText(line).replace(NOT, " "));

const bare = (w: string) => (w.length > 3 ? w.replace(/(?<!s)s$/, "") : w);
/** Every one of the words stands in the line, "sleeve" also as "sleeves". */
export function saysAll(line: string, words: readonly string[]): boolean {
  const has = new Set(normalizeText(line).split(" ").map(bare));
  return words.length > 0 && words.every((w) => has.has(bare(w)));
}
