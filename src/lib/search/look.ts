// A search box over cards that are already on the phone: a vendor's own case, a packing list, the cards without a number.
import { meantAmong, type NamedCard } from "./correct";
import { matchesNeedles, searchNeedles } from "./match";

export interface Look<T> {
  found: T[];
  /** What was looked up instead of what was typed, or "". */
  meant: string;
  /** Nothing is spelled the way it was typed. */
  nothing: boolean;
}
/** `textOf`: the card's search text. `guess`: false after somebody said that they meant what they typed. */
export function lookIn<T extends NamedCard>(items: readonly T[], textOf: (item: T) => string, q: string, guess = true): Look<T> {
  const needles = searchNeedles(q);
  if (!needles) return { found: [...items], meant: "", nothing: false };
  const texts = items.map(textOf);
  const pick = (n: typeof needles) => items.filter((_, i) => matchesNeedles(texts[i], n));
  const found = pick(needles);
  if (found.length) return { found, meant: "", nothing: false };
  const meant = guess ? meantAmong(q, items, texts) : null;
  return meant?.found ? { found: pick(searchNeedles(meant.q) ?? []), meant: meant.q, nothing: true } : { found, meant: "", nothing: true };
}
