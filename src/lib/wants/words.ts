// What the paste page and the reader of a list (./paste.ts) both know. Pure.
import type { WantForm } from "@/lib/types";
import type { DeckGame } from "./deck";

export interface PastedWant {
  /** Their own words for the card, without marks, price, how many and for whom. */
  query: string;
  whom: string;
  copies: number;
  /** "NM", "PSA 10": read out of the words, which keep it. */
  shape: string;
  /** Said in the line itself: "raw" takes it out of what is chosen for the whole list, and so does "PSA 9", which stays in the words. */
  form?: WantForm;
  /** The line as it was, for what stays in the field. */
  raw: string;
  /** How many each of the lines asks for that are one card here: "2 Thoughtseize", and 1 in the sideboard. `raw` has all of them. */
  parts?: number[];
  /** Of a deck of one game: only its cards are looked for (./deck.ts). */
  game?: DeckGame;
  /** One number of a row below the name of a set. */
  ofSet?: true;
}
/** From this many wants on, the list has one line for each. */
export const LONG_LIST = 12;
/** A note short enough to be a name, and without a number in it: then the list can be read for one of them alone. */
export const isWhom = (note: string): boolean => note.length > 0 && note.length <= 30 && !/[\d.!?:]\s*\S|\d/.test(note.replace(/\b(mr|mrs|ms|dr|jr|sr)\./gi, "$1"));
