import { farApart, getQuotes, headlineQuote, marketLinks, noAnswerFrom, quoteEnds, type Apart, type MarketLink, type PriceQuote, type PriceSource, type PriceableCard } from "@/lib/pricing";
import type { Card, CaseEntry } from "@/lib/types";
import { countAbsent, countShowSearch, getCaseEntries, searchShow, searchShowIds, type ShowSearch } from "./case";
import { listMyCardIds, type CardFilters } from "./cards";
import { getDb, keptWork } from "@/lib/db";
import { cardsIn, openCases, type Listed } from "./sheets";
import { clampLimit, clampOffset } from "./util";

/** The one market reference printed next to a card: what it goes for and who says so. Never a vendor's price. */
export interface MarketValue {
  cents: number; source: PriceSource;
  /** "HP": the figure is one for all conditions, and this card is played. */
  not_for?: string;
  /** Out of the file of an app that is known: whose, and from which day (fileApp in src/lib/pricing/types.ts). */
  from?: string;
  /** A number out of the file of the vendor they bought it from (keptFigures in ./own-values.ts): not their own file, and only they see it. */
  kept?: true;
  /** Another source says more than double, or less than half. */
  apart?: Apart;
}
/** Card id -> headline value; null when no source has one yet. Every id asked for is a key. */
export type MarketValues = Record<number, MarketValue | null>;

/**
 * Headline market value for many cards with one stored-quotes read. Pages call this once for every card they
 * show and pass the result down. A failure to read quotes means "no value yet", never a broken page.
 */
export function marketValues(cardIds: readonly number[]): MarketValues {
  return valuesUntil(cardIds).values;
}
/** `days`: when the source of each gave it, YYYY-MM-DD. `until`: when one of them runs out by itself, in ms since 1970. 0 = never. */
interface ValuesUntil { values: MarketValues; days: Record<number, string>; until: number }
function valuesUntil(cardIds: readonly number[], known?: Parameters<typeof getQuotes>[1]): ValuesUntil {
  const ids = [...new Set(cardIds)];
  const out: MarketValues = {};
  const days: Record<number, string> = {};
  let until = Infinity;
  let quotes: ReturnType<typeof getQuotes> = {};
  try {
    quotes = ids.length ? getQuotes(ids, known) : {};
  } catch (err) {
    console.error("market values unavailable", err);
  }
  for (const id of ids) {
    const q = headlineQuote(quotes[id] ?? []), apart = q && farApart(quotes[id]);
    out[id] = q ? { cents: q.cents, source: q.source, ...(q.not_for && { not_for: q.not_for }), ...(q.from && { from: q.from }), ...(apart && { apart }) } : null;
    if (!q) continue;
    days[id] = q.fetched_at.slice(0, 10);
    until = Math.min(until, quoteEnds(q));
  }
  return { values: out, days, until: Number.isFinite(until) ? until : 0 };
}

/** Everything the card page says about one card's market: every stored quote (best first), the look-up links, and for a card without a quote the sources that have not answered. */
export function cardMarket(card: PriceableCard): { quotes: PriceQuote[]; links: MarketLink[]; silent: PriceSource[] } {
  let silent: PriceSource[] = [];
  let quotes: PriceQuote[] = [];
  let links: MarketLink[] = [];
  try {
    quotes = getQuotes([card.id])[card.id] ?? [];
    links = marketLinks(card);
    if (!quotes.length) silent = noAnswerFrom(card);
  } catch (err) {
    console.error("market values unavailable", err);
  }
  return { quotes, links, silent };
}

export type ValueSort = "high" | "low";
export const VALUE_SORTS: readonly ValueSort[] = ["high", "low"];

/**
 * A copy of `items` ordered by market value. Cards with no value go last in both directions, and ties keep the
 * order they came in (so the usual "available first, then by name" order still shows inside a tie).
 */
export function sortByValue<T>(items: readonly T[], cardId: (item: T) => number, values: MarketValues, dir: ValueSort): T[] {
  const sign = dir === "high" ? -1 : 1;
  return items
    .map((item, i) => ({ item, i, cents: values[cardId(item)]?.cents ?? null }))
    .sort((a, b) => {
      if (a.cents === null || b.cents === null) return a.cents === b.cents ? a.i - b.i : a.cents === null ? 1 : -1;
      return a.cents === b.cents ? a.i - b.i : sign * (a.cents - b.cents);
    })
    .map((x) => x.item);
}

/** The first cards of a collection by market value. Reads the quotes of every card that matches, so only for somebody who asked for that order. */
export function myCardsByValue(userId: number, filters: CardFilters, limit: number): { cards: Card[]; values: MarketValues } {
  const values = marketValues(listMyCardIds(userId, filters)), ids = Object.keys(values).map(Number);
  const first = sortByValue(ids, (id) => id, values, "high").slice(0, limit);
  const by = new Map((getDb().prepare("SELECT * FROM cards WHERE id IN (SELECT value FROM json_each(?))").all(JSON.stringify(first)) as Card[]).map((c) => [c.id, c]));
  return { cards: first.flatMap((id) => by.get(id) ?? []), values };
}

export interface ShowPage {
  entries: CaseEntry[];
  /** Headline values for the cards in `entries`. */
  values: MarketValues;
  total: number;
}

/** From this many cards on, the values of the whole show are kept instead of being worked out for every page somebody asks for. */
export const MANY = 300;
/** marketValues for all cards of one case. Kept until one of the cards or quotes changes, or a quote runs out. */
export const caseValues = (showVendorId: number, cards: readonly Pick<Listed, "card_id">[]): MarketValues => caseValuesAndDays(showVendorId, cards).values;
export function caseValuesAndDays(showVendorId: number, cards: readonly Pick<Listed, "card_id">[]): ValuesUntil {
  return keptWork(`values ${showVendorId}`, [`print ${showVendorId}`, `prices ${showVendorId}`], () => valuesUntil(cards.map((l) => l.card_id), cardsIn(showVendorId)), { still: (v) => !v.until || Date.now() <= v.until, worth: 30 });
}
/** Of every card in a show's cases. */
export function valuesAt(showId: number): MarketValues {
  const out: MarketValues = {};
  for (const c of openCases(showId)) Object.assign(out, caseValues(c.id, c.cards));
  return out;
}

/**
 * One page of a show search with the market values of its cards. With no `sort` it is searchShow's own order.
 * Sorting by value takes a fixed number of queries whatever the page size: the ids of every match, one bulk
 * read of their values, then the rows of the page that was asked for.
 */
export function searchShowPage(
  showId: number,
  filters: ShowSearch = {},
  sort?: ValueSort,
  loadValues?: (cardIds: readonly number[]) => MarketValues,
): ShowPage {
  if (!sort) {
    const entries = searchShow(showId, filters);
    return { entries, values: (loadValues ?? marketValues)(entries.map((e) => e.id)), total: countShowSearch(showId, filters) };
  }
  const all = searchShowIds(showId, filters);
  const values = !loadValues && all.length > MANY ? valuesAt(showId) : (loadValues ?? marketValues)(all.map((r) => r.card_id));
  const offset = clampOffset(filters.offset);
  // An empty table comes last in this order too, and before it what is on hold for somebody.
  const cut = all.length - countAbsent(showId, filters), held = filters.held;
  const sorted = (part: typeof all) => { const by = sortByValue(part, (r) => r.card_id, values, sort); return held ? [...by.filter((r) => !held.has(r.show_card_id)), ...by.filter((r) => held.has(r.show_card_id))] : by; };
  const page = [...sorted(all.slice(0, cut)), ...sorted(all.slice(cut))].slice(offset, offset + clampLimit(filters.limit, 60));
  const entries = getCaseEntries(page.map((r) => r.show_card_id));
  return { entries, values: Object.fromEntries(entries.map((e) => [e.id, values[e.id] ?? null])), total: all.length };
}

export { getCaseEntries } from "./case";
