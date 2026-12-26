// "Two binders": a fair swap out of the cards that two people look for in each other's, and how even any swap is. Market values are a
// reference for the two of them and never a price: nothing here says what anybody should pay. No database here.
import { formatPrice, plural } from "@/components/format";

export interface Weighed { id: number; cents: number | null; /** Only the file of its owner says so. */ own?: boolean; /** What sellers ask on eBay. */ asked?: boolean }

/** Nobody wants to begin with a pile. With 12 cards a side these are at most 793 sets a side. */
export const MOST_EACH = 4;
/** "About even": within a tenth of the larger side, and a dollar is never a difference. */
const EVEN = 0.1, SMALL_CHANGE = 100;
/** Further apart than this is no suggestion any more. */
const FAR = 0.25;

const apart = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b, 1);
export const isEven = (a: number, b: number) => apart(a, b) <= EVEN || Math.abs(a - b) <= SMALL_CHANGE;

interface Pile { ids: number[]; sum: number }
function piles(cards: readonly Weighed[]): Pile[] {
  const valued = cards.filter((c): c is { id: number; cents: number } => c.cents !== null && c.cents > 0);
  const out: Pile[] = [];
  const add = (from: number, pile: Pile) => {
    for (let i = from; i < valued.length; i++) {
      const next = { ids: [...pile.ids, valued[i].id], sum: pile.sum + valued[i].cents };
      out.push(next);
      if (next.ids.length < MOST_EACH) add(i + 1, next);
    }
  };
  add(0, { ids: [], sum: 0 });
  return out.sort((x, y) => x.sum - y.sum || x.ids.length - y.ids.length);
}

/**
 * One swap to start from, as card ids. As much as possible of what the two look for changes hands, and a difference counts three times
 * as much as that. Null when one side has nothing with a value, or nothing comes near.
 * Of all piles on the other side only the nearest below and above can be best, so this takes about 1,600 steps at most.
 */
export function suggestSwap(mine: readonly Weighed[], theirs: readonly Weighed[]): number[] | null {
  const a = piles(mine), b = piles(theirs);
  let best: { ids: number[]; score: number } | null = null, i = 0;
  for (const x of a) {
    while (i < b.length && b[i].sum < x.sum) i++;
    for (const y of [b[i - 1], b[i]]) {
      if (!y || (apart(x.sum, y.sum) > FAR && !isEven(x.sum, y.sum))) continue;
      const ids = [...x.ids, ...y.ids];
      // Of two that are as good, the one with fewer cards to check and hand over.
      const score = Math.min(x.sum, y.sum) - 3 * Math.abs(x.sum - y.sum) - ids.length;
      if (!best || score > best.score) best = { ids, score };
    }
  }
  return best?.ids ?? null;
}

/** How even the ticked cards are, for the person whose cards are `mine`. The second line is about cards nobody has a value for. */
export function balanceWords(mine: readonly Weighed[], theirs: readonly Weighed[], name: string): { line: string; note: string } {
  const sum = (l: readonly Weighed[]) => l.reduce((n, c) => n + (c.cents ?? 0), 0);
  const without = [...mine, ...theirs].filter((c) => c.cents === null).length;
  const known = (l: readonly Weighed[]) => l.some((c) => c.cents !== null);
  const own = [...mine, ...theirs].filter((c) => c.own && c.cents !== null).length;
  const asked = [...mine, ...theirs].filter((c) => c.asked && c.cents !== null).length;
  const note = [without && `${plural(without, "card")} without a market value ${without === 1 ? "is" : "are"} not counted.`, own && `${own === 1 ? "One number is" : `${own} of the numbers are`} only from the owner’s own file. Nobody has checked ${own === 1 ? "it" : "them"}.`, asked && `${asked === 1 ? "One number is" : `${asked} of the numbers are`} what sellers ask on eBay, not what somebody paid.`].filter(Boolean).join(" ");
  if (!mine.length && !theirs.length) return { line: "No cards picked yet", note };
  if (!mine.length || !theirs.length) {
    const side = mine.length ? mine : theirs;
    return { line: `Only ${mine.length ? "your cards" : `cards of ${name}’s`} so far${known(side) ? `: ${formatPrice(sum(side))}` : ""}`, note };
  }
  if (!known(mine) || !known(theirs)) return { line: "Not enough market values to compare", note };
  const a = sum(mine), b = sum(theirs);
  return { line: `${isEven(a, b) ? "About even" : "Not even"}: your ${formatPrice(a)} against ${formatPrice(b)}`, note };
}
