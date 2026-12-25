// A search box over cards that are already on the phone: a vendor's own case, a packing list, the cards without a number.
import { meantAmong, type NamedCard } from "./correct";
import { matchesNeedles, searchNeedles } from "./match";

export interface Look<T> {
  found: T[];
  /** What was looked up instead of what was typed, or "". */
  meant: string;
  /** Nothing is spelled the way it was typed. */
  nothing: boolean;
  /** Found only with what its owner wrote about it. They come last. */
  noted?: ReadonlySet<T>;
}
/** `textOf`: the card's search text. `guess`: false after somebody said that they meant what they typed. `noteOf`: the owner's own words about it (noteText), on their own screen. */
export function lookIn<T extends NamedCard>(items: readonly T[], textOf: (item: T) => string, q: string, guess = true, noteOf?: (item: T) => string | undefined): Look<T> {
  const needles = searchNeedles(q);
  if (!needles) return { found: [...items], meant: "", nothing: false };
  const texts = items.map(textOf);
  const pick = (n: typeof needles) => items.filter((_, i) => matchesNeedles(texts[i], n));
  const found = pick(needles), noted = noteOf ? items.filter((item, i) => !found.includes(item) && matchesNeedles(texts[i] + (noteOf(item) ?? ""), needles)) : [];
  if (noted.length) return { found: [...found, ...noted], meant: "", nothing: false, noted: new Set(noted) };
  if (found.length) return { found, meant: "", nothing: false };
  const meant = guess ? meantAmong(q, items, texts) : null;
  return meant?.found ? { found: pick(searchNeedles(meant.q) ?? []), meant: meant.q, nothing: true } : { found, meant: "", nothing: true };
}
