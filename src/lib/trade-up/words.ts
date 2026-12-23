// What the page says about a path of trades (./find). Reference values only: never what a table will accept, and never a price of theirs.
import { formatPrice } from "@/components/format";
import { EVEN } from "./find";

const NUMBER = ["", "One", "Two", "Three", "Four", "Five", "Six"];
export const and = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** Nobody can say what a card is worth to the dollar. */
const about = (cents: number) => { const by = cents < 10_000 ? 500 : cents < 100_000 ? 1_000 : 5_000; return formatPrice(Math.max(by, Math.round(cents / by) * by)); };

/** How two sides of a trade compare. `unknown`: names of cards without a value. */
export function gapWords(give: number, get: number, unknown: readonly string[] = []): string {
  if (unknown.length) return `There is no market value for ${and(unknown)}, so ShowSwap cannot compare this one. Look up recent sales before you agree`;
  const off = get - give;
  if (Math.abs(off) <= Math.max(get * EVEN, 200)) return "About even by market value";
  return off > 0 ? `By market value you would be about ${about(off)} short: bring cash or another card` : `By market value you would give about ${about(-off)} more than you get`;
}

/** "Three trades: from an Umbreon V to a Charizard." No values, no names of tables. */
export function ladderLine(from: readonly string[], to: string, trades: number): string {
  return `${trades === 1 ? "One trade" : `${NUMBER[trades] ?? trades} trades`}: from ${from.length === 1 ? a(from[0]) : and(from)} to ${a(to)}`;
}
export const a = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`;
/** Something to say at the table. Not a word about where it leads. */
export const sayThis = (give: readonly string[], get: string) => `Hi, I have ${and(give.map(a))}. Would you trade your ${get} for ${give.length === 1 ? "it" : "them"}?`;
