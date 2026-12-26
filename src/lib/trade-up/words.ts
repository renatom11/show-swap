// What the page says about a path of trades (./find). Reference values only: never what a table will accept, and never a price of theirs.
import { formatPrice } from "@/components/format";
import { a } from "@/lib/say/common";
import { EVEN } from "./find";

/** On the page of a card, the way to Trade up. */
export const GET_IT_BY_TRADES = "Get it by trades";
const NUMBER = ["", "One", "Two", "Three", "Four", "Five", "Six"];
export const and = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** Nobody can say what a card is worth to the dollar. */
const about = (cents: number) => { const by = cents < 10_000 ? 500 : cents < 100_000 ? 1_000 : 5_000; return formatPrice(Math.max(by, Math.round(cents / by) * by)); };

/** How two sides of a trade compare. `unknown`: names of cards without a value. `own`: one of the numbers is only from the file of its owner, or what sellers ask on eBay. */
export function gapWords(give: number, get: number, unknown: readonly string[] = [], own = false): string {
  const by = own ? "by the numbers here" : "by market value", By = `B${by.slice(1)}`;
  if (unknown.length) return `There is no market value for ${and(unknown)}, so ShowSwap cannot compare this one. Look up recent sales before you agree`;
  const off = get - give;
  if (Math.abs(off) <= Math.max(get * EVEN, 200)) return `About even ${by}`;
  return off > 0 ? `${By} you would be about ${about(off)} short: bring cash or another card` : `${By} you would give about ${about(-off)} more than you get`;
}

/** Which of the numbers nobody but the owner of the card gave. */
export const ownWords = (names: readonly string[], kept = false): string => (!names.length ? "" : names.length > 1 ? `The numbers for ${and(names)} are only from ${kept ? "vendors’ or owners’" : "their owners’"} own files. Nobody has checked them` : `The number for ${names[0]} is only from ${kept ? "a vendor’s" : "the owner’s"} own file. Nobody has checked it`);

/** Which of them are what sellers ask on eBay. */
export const askedWords = (names: readonly string[]): string => (names.length ? `The ${names.length > 1 ? "numbers" : "number"} for ${and(names)} ${names.length > 1 ? "are" : "is"} what sellers ask on eBay, not what somebody paid` : "");

/** "Three trades: from an Umbreon V to a Charizard." No values, no names of tables. */
export function ladderLine(from: readonly string[], to: string, trades: number): string {
  return `${trades === 1 ? "One trade" : `${NUMBER[trades] ?? trades} trades`}: from ${from.length === 1 ? a(from[0]) : and(from)} to ${a(to)}`;
}
/** Something to say at the table, in the words of every other page that says one. */
export { offerTrade as sayThis } from "@/lib/say/common";
