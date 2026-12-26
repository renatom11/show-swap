// A search box over cards that are already on the phone: a vendor's own case, a packing list, the cards without a number.
import { meantAmong, meantBy, scopeWith, type NamedCard } from "./correct";
import { bothOf, isTwo } from "./either";
import { asPrinted, matchesNeedles, searchNeedles } from "./match";
import { askedFor } from "./spoken";
import { isOnly, surnameIn } from "./surname";

type Kind = { name: string; category: string; set_name?: string };
export interface Look<T> {
  found: T[];
  /** What was looked up instead of what was typed, or "". */
  meant: string;
  /** Nothing is spelled the way it was typed. */
  nothing: boolean;
  /** Found only with what its owner wrote about it. They come last. */
  noted?: ReadonlySet<T>;
  /** "clemente", when all of them say only that and "roberto clemente" was typed: nobody has said that it is him. */
  surname?: string;
}
/** `textOf`: the card's search text. `guess`: false after somebody said that they meant what they typed. `noteOf`: the owner's own words about it (noteText), on their own screen. */
export function lookIn<T extends NamedCard>(items: readonly T[], textOf: (item: T) => string, q: string, guess = true, noteOf?: (item: T) => string | undefined): Look<T> {
  // "Kobe or LeBron": a card of both, then one of each.
  if (!isTwo(q)) return lookFor(items, textOf, q, guess, noteOf);
  const both = lookFor(items, textOf, askedFor(q), false, noteOf);
  if (both.found.length || !guess) return both;
  const scope = scopeWith(items, items.map(textOf)), any = bothOf(q, { finds: scope.finds, meant: (p) => meantBy(p, scope) });
  return any ? { ...lookFor(items, textOf, any, false), meant: any, nothing: true } : lookFor(items, textOf, askedFor(q), true, noteOf);
}
function lookFor<T extends NamedCard>(items: readonly T[], textOf: (item: T) => string, q: string, guess: boolean, noteOf?: (item: T) => string | undefined): Look<T> {
  const needles = searchNeedles(q);
  if (!needles) return { found: [...items], meant: "", nothing: false };
  const texts = items.map(textOf);
  const pick = (n: typeof needles) => items.filter((_, i) => matchesNeedles(texts[i], n));
  // "Jordan 57": number 57, and then those of 1957.
  const number = asPrinted(q), first = new Set(number ? pick(searchNeedles(number) ?? []) : []), fit = pick(needles);
  const whole = first.size ? [...first, ...fit.filter((c) => !first.has(c))] : fit, name = surnameIn(q, whole as Kind[], true), rest = name && searchNeedles(name.rest);
  // A dealer writes "Clemente", and whoever stands at the table asks for Roberto Clemente.
  const alone = name && rest ? items.filter((item, i) => isOnly(item as Kind, name.surname) && matchesNeedles(texts[i], rest) && !whole.includes(item)) : [];
  const found = [...whole, ...alone], only = alone.length && !whole.length ? { surname: name!.surname } : {};
  const noted = noteOf ? items.filter((item, i) => !found.includes(item) && matchesNeedles(texts[i] + (noteOf(item) ?? ""), needles)) : [];
  if (noted.length) return { found: [...found, ...noted], meant: "", nothing: false, noted: new Set(noted), ...only };
  if (found.length) return { found, meant: "", nothing: false, ...only };
  const meant = guess ? meantAmong(q, items, texts) : null;
  return meant?.found ? { found: pick(searchNeedles(meant.q) ?? []), meant: meant.q, nothing: true } : { found, meant: "", nothing: true };
}
