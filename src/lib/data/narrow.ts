// Narrowing a search by what a card goes for, how old it is and whether it is in a slab. Everything comes from the lists that are kept of
// the cases (./sheets) and the values kept with them, so a filter is no new question to the database.
import { fitsGrades } from "@/lib/search/grades";
import { isOfType } from "@/lib/search/names";
import { letterOf, type PokemonType } from "@/lib/search/types";
import { hasWish, type Wishes } from "@/lib/search/wishes";
import { listedFor, type ShowSearch } from "./case";
import { MANY, marketValues, valuesAt } from "./market";
import { isAtTable, isThere, listedAt, sameNocase, type Listed } from "./sheets";

export interface Narrowed {
  filters: ShowSearch;
  /** Cards that fit everything else, but nobody can say on which side of the limit they are. */
  noValue: number; noYear: number;
  /** On hold for somebody, where the wish is to buy: listed last, and counted by themselves. */
  held: number;
}
const isPokemon = (l: Listed) => /^pok[eé]mon/i.test(l.category);
/** Whether a Pokemon of this type is listed at a show. */
export const typeAtShow = (showId: number, type: PokemonType): boolean => listedAt(showId).some((l) => isPokemon(l) && isOfType(l.name, letterOf(type)));
/** How many a filter for the type lists. `there`: without what is gone, as the search over all shows lists it. */
export const countType = (showId: number, type: PokemonType, there = false): number => listedAt(showId).filter((l) => (!there || isThere(l)) && isPokemon(l) && isOfType(l.name, letterOf(type))).length;
/** `filters` with these wishes as well: hand the result to searchShowPage, countShowSearch or the map. The figures are the ones the pages print. */
export function narrowSearch(showId: number, filters: ShowSearch, w: Wishes): Narrowed {
  let noValue = 0, noYear = 0;
  if (!hasWish(w)) return { filters, noValue, noYear, held: 0 };
  let fit = listedFor(showId, filters).filter((l) =>
    (!w.type || (isPokemon(l) && isOfType(l.name, letterOf(w.type)))) &&
    (!w.at || l.location === w.at) &&
    (!w.graded || l.grader !== "") &&
    (!w.grade || fitsGrades(w.grade, l)) &&
    (!w.buy || (isAtTable(l) && (l.intent === "for_sale" || l.intent === "sale_or_trade"))) &&
    (!w.kinds?.length || w.kinds.some((k) => sameNocase(k, l.category))));
  if (w.from || w.to) {
    fit = fit.filter((l) => {
      if (l.year === null) { noYear++; return false; }
      return l.year >= (w.from ?? 0) && l.year <= (w.to ?? 9999);
    });
  }
  if (w.min !== undefined || w.max !== undefined) {
    const values = fit.length > MANY ? valuesAt(showId) : marketValues(fit.map((l) => l.card_id));
    const low = (w.min ?? 0) * 100, high = w.max === undefined ? Infinity : w.max * 100;
    fit = fit.filter((l) => {
      const v = values[l.card_id];
      if (!v) { noValue++; return false; }
      return v.cents >= low && v.cents <= high;
    });
  }
  const held = w.buy ? fit.filter((l) => l.status === "reserved").map((l) => l.id) : [];
  return { filters: { ...filters, among: new Set(fit.map((l) => l.id)), ...(held.length && { held: new Set(held) }) }, noValue, noYear, held: held.length };
}
