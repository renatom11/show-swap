// Market values for cards: stored quotes, look-up links and the refresh that fills them. Server only
// (client components import ./types). Signatures of the four main functions are fixed; see README.md.
import { getDb } from "@/lib/db";
import { baseName, norm } from "./cardtext";
import { categoryOf } from "@/lib/sets/kind";
import { alt } from "./providers/alt";
import { ebay } from "./providers/ebay";
import { tcgplayer } from "./providers/tcgplayer";
import { NOT_CHECKED, askedBasis, fileApp, notFor } from "./types";
import type { MarketLink, PriceableCard, PriceProvider, PriceQuote, PriceSource } from "./types";

export * from "./types";
import { NotAskedError } from "./http";
export { OUTBOUND_HOSTS, setPricingFetch } from "./http";

type LiveSource = PriceProvider["source"];
type Outcome = "hit" | "miss" | "error";
type CardRow = PriceableCard & { updated_at: string; market_from?: string; copy_of?: number | null };

const PROVIDERS: Record<LiveSource, PriceProvider> = { tcgplayer, ebay, alt };
const HOUR_MS = 3600_000;

/** Best source first. Ungraded: TCGplayer's market price. Slabs: only eBay and Alt trade in grades. */
const ORDER: readonly LiveSource[] = ["tcgplayer", "ebay", "alt"];

/**
 * How long a stored quote may still be shown when it cannot be refreshed. eBay's API licence allows 24 hours
 * for content other than listings, which is also why eBay is asked again a little before that.
 */
const SHOW_FOR_HOURS: Record<LiveSource, number> = { tcgplayer: 14 * 24, ebay: 24, alt: 14 * 24 };
const EBAY_REFRESH_HOURS = 20;
/** A source that failed is left alone this long before it is asked about the same card again. */
const RETRY_ERROR_HOURS = 0.25;
/** The same when somebody asks for it with a tap. */
const RETRY_TAP_HOURS = 1 / 60;
const CONCURRENCY = 4;

/** Platforms whose exports carry their own valuation. A typed-in or spreadsheet number is not a market source. */
const IMPORT_NAMES: Record<string, string> = {
  collectr: "Collectr", alt: "Alt", cardladder: "Card Ladder", rarecandy: "Rare Candy",
};

const IMPORTED = Object.keys(IMPORT_NAMES).map((s) => `'${s}'`).join(",");

/** What a lookup depends on. Two copies of the same card share one key; editing the card changes it. */
function lookupKey(c: PriceableCard): string {
  return JSON.stringify([
    norm(c.name), norm(categoryOf(c)), norm(c.set_name), c.card_number.trim().toLowerCase(), c.year,
    c.variant.trim().toLowerCase(), norm(c.condition), norm(c.grader), norm(c.grade),
  ]);
}

const relevantProviders = (card: PriceableCard) => ORDER.map((s) => PROVIDERS[s]).filter((p) => p.relevant(card));

/** For cards without a value. "none": every source that can be asked was, and has no price. "waiting": one did not answer, or was not asked yet. "nobody": there is no source for it. */
export type Looked = "none" | "waiting" | "nobody";
export function looked(cardIds: readonly number[]): Record<number, Looked> {
  if (!cardIds.length) return {};
  const checks = getDb().prepare("SELECT card_id, source, lookup_key FROM card_price_checks WHERE card_id IN (SELECT value FROM json_each(?)) AND outcome <> 'error'")
    .all(JSON.stringify(cardIds)) as { card_id: number; source: string; lookup_key: string }[];
  const answered = new Set(checks.map((k) => `${k.card_id} ${k.source} ${k.lookup_key}`));
  return Object.fromEntries(readCards(cardIds).map((c) => {
    const ask = relevantProviders(c).filter((p) => p.enabled());
    return [c.id, !ask.length ? "nobody" : ask.every((p) => answered.has(`${c.id} ${p.source} ${lookupKey(c)}`)) ? "none" : "waiting"];
  }));
}

/** The sources that have not answered about this card: they did not reply, or nobody has asked them yet. */
export function noAnswerFrom(card: PriceableCard): PriceSource[] {
  const said = new Set(getDb().prepare("SELECT source FROM card_price_checks WHERE card_id = ? AND lookup_key = ? AND outcome <> 'error'").pluck().all(card.id, lookupKey(card)) as string[]);
  return relevantProviders(card).filter((p) => p.enabled() && !said.has(p.source)).map((p) => p.source);
}

/** `priced`: the ones known to have a quote. Of the others only those that came with a value from a platform are read. */
function readCards(ids: readonly number[], priced?: readonly number[]): CardRow[] {
  const only = priced ? `AND (id IN (SELECT value FROM json_each(?)) OR (market_cents > 0 AND (source IN (${IMPORTED}) OR copy_of IS NOT NULL)))` : "";
  const rows = getDb().prepare(
    `SELECT id, name, category, set_name, card_number, year, variant, condition, grader, grade, source, market_cents, market_from, updated_at, copy_of
     FROM cards WHERE id IN (SELECT value FROM json_each(?)) ${only}`,
  ).all(JSON.stringify(ids), ...(priced ? [JSON.stringify(priced)] : [])) as CardRow[];
  // A card from before its set filled this in.
  for (const c of rows) c.category ||= categoryOf(c);
  return rows;
}

type Figure = Pick<PriceQuote, "cents" | "basis" | "url" | "fetched_at">;
type Row = PriceQuote & { lookup_key: string; shown_from: string; was: string };
/**
 * Looking at a card is what makes us ask the sources about it, so the figure in a list was another one by the time the card's own page opened,
 * and "$40 or less" let cards in and out. So what a look brings in is shown from the next night on, when nobody stands in a hall. A card
 * that had no figure at all gets it at once.
 */
const NIGHT_UTC = 9; // 1 AM in Los Angeles, 5 AM in New York
function nextNight(now: number): string {
  const d = new Date(now);
  d.setUTCHours(NIGHT_UTC, 0, 0, 0);
  if (d.getTime() <= now) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}
/** Which figure of a row counts now: the new one, the one before it, or none until the night (null). */
function figureOf(r: Omit<Row, "card_id" | "lookup_key">, now: number): { figure: Figure | null; until?: number } {
  const from = r.shown_from ? Date.parse(r.shown_from) : 0;
  if (now >= from) return { figure: r };
  if (!r.was) return { figure: null, until: from };
  const was = JSON.parse(r.was) as Figure, ends = quoteEnds({ source: r.source, fetched_at: was.fetched_at });
  return now > ends ? { figure: r } : { figure: was, until: Math.min(from, ends) };
}

/** Stored quotes per card id (every id is a key), best first. Synchronous DB read; never fetches. `known`: the cards, if they have been read. */
export function getQuotes(cardIds: readonly number[], known?: ReadonlyMap<number, CardRow>): Record<number, PriceQuote[]> {
  const ids = [...new Set(cardIds)];
  const out: Record<number, PriceQuote[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const stored = new Map<number, Row[]>();
  const rows = getDb().prepare(
    `SELECT p.card_id, p.source, p.cents, p.basis, p.url, p.fetched_at, p.shown_from, p.was, k.lookup_key
     FROM card_prices p JOIN card_price_checks k ON k.card_id = p.card_id AND k.source = p.source
     WHERE p.card_id IN (SELECT value FROM json_each(?))`,
  ).all(JSON.stringify(ids)) as Row[];
  for (const r of rows) {
    const at = stored.get(r.card_id);
    if (at) at.push(r);
    else stored.set(r.card_id, [r]);
  }
  const now = Date.now();
  for (const card of known ? ids.flatMap((id) => known.get(id) ?? []) : readCards(ids, [...stored.keys()])) {
    const quotes = out[card.id];
    const mine = stored.get(card.id);
    const key = mine ? lookupKey(card) : "", waiting: PriceQuote[] = [];
    let until = Infinity;
    if (mine) for (const { source } of relevantProviders(card)) {
      const row = mine.find((r) => r.source === source);
      if (!row || row.lookup_key !== key) continue; // the card was edited since: that quote is for another card
      const shown = figureOf(row, now), f = shown.figure ?? row;
      if (now > quoteEnds({ source, fetched_at: f.fetched_at })) continue;
      if (shown.until) until = Math.min(until, shown.until);
      (shown.figure ? quotes : waiting).push({ card_id: card.id, source, cents: f.cents, basis: f.basis.replace(/^Median of (\d+)(?: current)? listings/, (_, n: string) => askedBasis(n)), url: f.url, fetched_at: f.fetched_at, not_for: notFor(source, card) });
    }
    // A copy that was sold has a value here only if the line it came from had one from an app (src/lib/data/copies.ts).
    const platform = IMPORT_NAMES[card.source] ?? (card.copy_of ? "collection app" : undefined);
    if (platform && card.market_cents !== null && card.market_cents > 0) {
      quotes.push({
        card_id: card.id, source: "import", cents: card.market_cents, ...(card.market_from && { from: card.market_from }),
        // Somebody who calls a sheet of their own a Collectr file does not make it Collectr's figure.
        basis: fileApp(card.market_from) ? NOT_CHECKED : `Value from the vendor's ${card.source === "collectr" ? "own file" : `${platform} export`}`,
        url: "", fetched_at: card.updated_at,
      });
    }
    if (!quotes.length) quotes.push(...waiting);
    else if (until < Infinity) quotes[0].until = until;
  }
  return out;
}

/** When a stored quote may not be shown any more, in ms since 1970. */
export const quoteEnds = (q: Pick<PriceQuote, "source" | "fetched_at" | "until">): number =>
  Math.min(q.until ?? Infinity, q.source === "import" ? Infinity : Date.parse(q.fetched_at) + SHOW_FOR_HOURS[q.source] * HOUR_MS);

/** The one value to print next to a card, or null. Picks the most relevant fresh source. */
export function headlineQuote(quotes: readonly PriceQuote[]): PriceQuote | null {
  return quotes[0] ?? null; // getQuotes has already dropped stale quotes and put the best source first
}

/** Look-up links for a card on each relevant source. Pure, no network. */
export function marketLinks(card: PriceableCard): MarketLink[] {
  if (!baseName(card.name)) return [];
  return relevantProviders(card).flatMap((p) => p.link(card) ?? []);
}

// ---- Refresh ----

interface Answer { outcome: Outcome; quote: Awaited<ReturnType<PriceProvider["quote"]>> }
interface Job { provider: PriceProvider; card: PriceableCard; key: string; cardIds: number[] }

/** Lookups running now, so two page views do not ask the same question twice. */
const inFlight = new Set<string>();

function validQuote(q: Answer["quote"]): Answer["quote"] {
  if (!q || !Number.isSafeInteger(q.cents) || q.cents <= 0) return null;
  return { cents: q.cents, basis: q.basis.slice(0, 200), url: /^https:\/\//.test(q.url) ? q.url : "" };
}

/** What a card shows instead of its newest figure until the night: `was` is "" for one that has another source's figure. */
interface Held { shown_from: string; was: string }
const AT_ONCE: Held = { shown_from: "", was: "" };
/** One short transaction per answer. An error keeps the last good quote; a miss removes it. `later`: the figure on show stays until the night. `twin`: how the copy it is taken from holds it. */
function store(source: LiveSource, key: string, cardIds: readonly number[], a: Answer, at: string, later = false, twin = AT_ONCE): void {
  const db = getDb();
  const check = db.prepare(
    `INSERT INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at)
     SELECT id, ?, ?, ?, ? FROM cards WHERE id = ?
     ON CONFLICT (card_id, source) DO UPDATE SET outcome = excluded.outcome, lookup_key = excluded.lookup_key, checked_at = excluded.checked_at`,
  );
  const price = db.prepare(
    `INSERT INTO card_prices (card_id, source, cents, basis, url, fetched_at, shown_from, was)
     SELECT id, ?, ?, ?, ?, ?, ?, ? FROM cards WHERE id = ?
     ON CONFLICT (card_id, source) DO UPDATE SET cents = excluded.cents, basis = excluded.basis, url = excluded.url, fetched_at = excluded.fetched_at,
       shown_from = excluded.shown_from, was = excluded.was`,
  );
  const now = Date.now();
  const held = (id: number, cents: number): Held => {
    if (!later) return AT_ONCE;
    const on = getQuotes([id])[id], mine = on.find((q) => q.source === source);
    if (!on.length) return twin;
    if (mine) return mine.cents === cents ? AT_ONCE : { shown_from: nextNight(now), was: JSON.stringify({ cents: mine.cents, basis: mine.basis, url: mine.url, fetched_at: mine.fetched_at }) };
    return { shown_from: nextNight(now), was: "" };
  };
  const drop = db.prepare("DELETE FROM card_prices WHERE card_id = ? AND source = ?");
  const previousKey = db.prepare("SELECT lookup_key FROM card_price_checks WHERE card_id = ? AND source = ?").pluck();
  db.transaction(() => {
    for (const id of cardIds) {
      if (a.outcome === "miss" || (a.outcome === "error" && previousKey.get(id, source) !== key)) drop.run(id, source);
      const h = a.outcome === "hit" && a.quote ? held(id, a.quote.cents) : AT_ONCE;
      check.run(source, a.outcome, key, at, id);
      if (a.outcome === "hit" && a.quote) price.run(source, a.quote.cents, a.quote.basis, a.quote.url, at, h.shown_from, h.was, id);
    }
  })();
}

/**
 * Fetch and store values for cards whose quotes are missing or older than maxAgeHours. Safe to call often. `later`: somebody is only
 * looking, so a figure that is on show stays until the night. `retry`: they tapped "Try again". `missed` is filled with the cards a source did not answer about.
 */
export async function refreshPrices(
  cardIds: readonly number[],
  opts: { force?: boolean; maxAgeHours?: number; later?: boolean; retry?: boolean; missed?: Set<number> } = {},
): Promise<{ checked: number; updated: number; failed: number }> {
  const checked = new Set<number>();
  const updated = new Set<number>();
  let failed = 0;
  let firstError: unknown;
  const fail = (err: unknown, n = 1) => { failed += n; firstError ??= err; };

  /** Still good? Errors are retried sooner than misses, and eBay is asked again before its quote expires. */
  const fresh = (source: LiveSource, outcome: Outcome, at: string) => {
    const wanted = opts.maxAgeHours ?? 24;
    const hours = outcome === "error" ? Math.min(opts.retry ? RETRY_TAP_HOURS : RETRY_ERROR_HOURS, wanted) : source === "ebay" ? Math.min(EBAY_REFRESH_HOURS, wanted) : wanted;
    return !opts.force && Date.now() - Date.parse(at) < hours * HOUR_MS;
  };

  const jobs = new Map<string, Job>();
  try {
    const db = getDb();
    const lastCheck = db.prepare("SELECT outcome, lookup_key, checked_at FROM card_price_checks WHERE card_id = ? AND source = ?");
    // Another vendor's copy of the same card may already have an answer.
    const twin = db.prepare(
      `SELECT k.outcome, k.checked_at, p.cents, p.basis, p.url, p.shown_from, p.was FROM card_price_checks k
       LEFT JOIN card_prices p ON p.card_id = k.card_id AND p.source = k.source
       WHERE k.lookup_key = ? AND k.source = ? AND k.outcome <> 'error' ORDER BY k.checked_at DESC LIMIT 1`,
    );
    for (const card of readCards([...new Set(cardIds)])) {
      const key = lookupKey(card);
      for (const provider of relevantProviders(card)) {
        if (!provider.enabled()) continue;
        const { source } = provider;
        const last = lastCheck.get(card.id, source) as { outcome: Outcome; lookup_key: string; checked_at: string } | undefined;
        if (last && last.lookup_key === key && fresh(source, last.outcome, last.checked_at)) continue;
        checked.add(card.id);
        const t = twin.get(key, source) as { outcome: Outcome; checked_at: string; cents: number | null; basis: string; url: string } & Held | undefined;
        if (t && fresh(source, t.outcome, t.checked_at) && (t.outcome === "miss" || t.cents !== null)) {
          const quote = t.cents === null ? null : { cents: t.cents, basis: t.basis, url: t.url };
          store(source, key, [card.id], { outcome: quote ? "hit" : "miss", quote }, t.checked_at, opts.later, quote ? { shown_from: t.shown_from, was: t.was } : AT_ONCE);
          if (quote) updated.add(card.id);
          continue;
        }
        const id = `${source}|${key}`;
        const job = jobs.get(id);
        if (job) job.cardIds.push(card.id);
        else if (!inFlight.has(id)) jobs.set(id, { provider, card, key, cardIds: [card.id] });
      }
    }
  } catch (err) {
    fail(err);
  }

  for (const id of jobs.keys()) inFlight.add(id);
  const queue = [...jobs.entries()];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [id, { provider, card, key, cardIds: ids }] = next;
      let answer: Answer;
      try {
        const quote = validQuote(await provider.quote(card));
        answer = { outcome: quote ? "hit" : "miss", quote };
      } catch (err) {
        fail(err);
        for (const cardId of ids) opts.missed?.add(cardId);
        // Nothing to write down: while a host is down every view of a page would otherwise write a row for every card on it.
        if (err instanceof NotAskedError) { inFlight.delete(id); continue; }
        answer = { outcome: "error", quote: null };
      }
      try {
        store(provider.source, key, ids, answer, new Date().toISOString(), opts.later);
        if (answer.outcome === "hit") for (const cardId of ids) updated.add(cardId);
      } catch (err) {
        fail(err);
      } finally {
        inFlight.delete(id);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));

  if (failed) console.warn(`market values: ${failed} lookup(s) failed, first: ${firstError instanceof Error ? firstError.message : String(firstError)}`);
  return { checked: checked.size, updated: updated.size, failed };
}
