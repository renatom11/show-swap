import { getQuotes, headlineQuote, marketLinks, type MarketLink, type PriceQuote, type PriceSource, type PriceableCard } from "@/lib/pricing";
import type { CaseEntry } from "@/lib/types";
import { CASE_SELECT, countShowSearch, searchShow, searchShowIds, type ShowSearch } from "./case";
import { getDb } from "@/lib/db";
import { chunks, clampLimit, clampOffset, placeholders } from "./util";

/** The one market reference printed next to a card: what it goes for and who says so. Never a vendor's price. */
export interface MarketValue { cents: number; source: PriceSource }
/** Card id -> headline value; null when no source has one yet. Every id asked for is a key. */
export type MarketValues = Record<number, MarketValue | null>;

/**
 * Headline market value for many cards with one stored-quotes read. Pages call this once for every card they
 * show and pass the result down. A failure to read quotes means "no value yet", never a broken page.
 */
export function marketValues(cardIds: readonly number[]): MarketValues {
  const ids = [...new Set(cardIds)];
  const out: MarketValues = {};
  let quotes: ReturnType<typeof getQuotes> = {};
  try {
    quotes = ids.length ? getQuotes(ids) : {};
  } catch (err) {
    console.error("market values unavailable", err);
  }
  for (const id of ids) {
    const q = headlineQuote(quotes[id] ?? []);
    out[id] = q ? { cents: q.cents, source: q.source } : null;
  }
  return out;
}

/** Everything the card page says about one card's market: every stored quote (best first) and the look-up links. */
export function cardMarket(card: PriceableCard): { quotes: PriceQuote[]; links: MarketLink[] } {
  let quotes: PriceQuote[] = [];
  let links: MarketLink[] = [];
  try {
    quotes = getQuotes([card.id])[card.id] ?? [];
    links = marketLinks(card);
  } catch (err) {
    console.error("market values unavailable", err);
  }
  return { quotes, links };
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

/** Case entries for these show card ids, in the order given. Unknown ids are skipped. */
export function getCaseEntries(showCardIds: readonly number[]): CaseEntry[] {
  const db = getDb();
  const byId = new Map<number, CaseEntry>();
  for (const part of chunks([...showCardIds])) {
    const rows = db.prepare(`${CASE_SELECT} WHERE sv.removed_at = '' AND sc.id IN (${placeholders(part.length)})`).all(...part) as CaseEntry[];
    for (const r of rows) byId.set(r.show_card_id, r);
  }
  return showCardIds.flatMap((id) => byId.get(id) ?? []);
}

export interface ShowPage {
  entries: CaseEntry[];
  /** Headline values for the cards in `entries`. */
  values: MarketValues;
  total: number;
}

/** From this many cards on, the values of the whole show are kept instead of being worked out for every page somebody asks for. */
const MANY = 300;
const MAX_SHOWS = 4;
const known = new Map<number, { stamp: string; values: MarketValues }>();
/** Headline values of every card in a show's cases. The stamp changes with the cards, with the quotes, and by itself as quotes run out. */
function valuesAt(showId: number): MarketValues {
  const db = getDb();
  const cards = db
    .prepare("SELECT s.created_at AS show, COUNT(*) AS n, TOTAL(sc.id) AS ids, MAX(c.updated_at) AS printed FROM shows s JOIN show_vendors sv ON sv.show_id = s.id JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN cards c ON c.id = sc.card_id WHERE s.id = ? AND sv.removed_at = ''")
    .get(showId) as object;
  const quotes = db
    .prepare("SELECT COUNT(*) AS n, TOTAL(p.cents) AS cents, MAX(p.fetched_at) AS at FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN card_prices p ON p.card_id = sc.card_id WHERE sv.show_id = ? AND sv.removed_at = ''")
    .get(showId) as object;
  const stamp = JSON.stringify([cards, quotes, Math.floor(Date.now() / 300_000)]);
  const old = known.get(showId);
  if (old?.stamp === stamp) return old.values;
  const ids = db
    .prepare("SELECT sc.card_id AS id FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ? AND sv.removed_at = ''")
    .all(showId) as { id: number }[];
  const values = marketValues(ids.map((r) => r.id));
  known.delete(showId);
  known.set(showId, { stamp, values });
  if (known.size > MAX_SHOWS) known.delete(known.keys().next().value!);
  return values;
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
  const page = sortByValue(all, (r) => r.card_id, values, sort).slice(offset, offset + clampLimit(filters.limit, 60));
  const entries = getCaseEntries(page.map((r) => r.show_card_id));
  return { entries, values: Object.fromEntries(entries.map((e) => [e.id, values[e.id] ?? null])), total: all.length };
}
