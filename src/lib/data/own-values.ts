// What a collector's own cards go for. A source is asked about a card once a day at most, and a card that was typed in a minute ago has not
// been asked about, or was written a little differently from the vendor's. When the site already has a figure from a source for the same
// card in the same condition, that figure stands next to theirs too, with its source.
//
// Never the number out of somebody's file: that is what one vendor's app said about that vendor's card (source "import", which is on the
// card itself and not in card_prices). And nobody learns whose card the figure was read for.
//
// One exception, for its owner alone: a card they bought here keeps the number that its vendor's file gave when they bought it, said to be out of
// a vendor's file and checked by nobody, until any other figure is there (keptFigures). It is written down with the purchase, which is theirs
// alone too: who does not pass `viewer` never gets one, and no page of anybody else does.
import { getDb } from "@/lib/db";
import { getQuotes, headlineQuote, looked, type Looked, type PriceableCard, type PriceQuote } from "@/lib/pricing";
import { baseName, finishOf, isSealed, norm, sameName, specialsDiffer } from "@/lib/pricing/cardtext";
import { categoryOf } from "@/lib/sets/kind";
import { sameCondition } from "@/lib/shape";
import type { Card } from "@/lib/types";
import { cardGradeLine, cardSetLine } from "@/components/format";
import type { KeptFigure } from "./bought";
import { marketValues, type MarketValue, type MarketValues } from "./market";

/** Cards without a value that are looked up at a time, and copies looked at in all. A page of My cards has fewer. */
const MOST = 200, MOST_COPIES = 600;
type Face = PriceableCard & { set_key: string; slot: string };

/** The same card, printing, and condition or grade. What only one side says is no difference unless it is a printing with a price of its own. */
export function sameForValue(a: PriceableCard, b: PriceableCard): boolean {
  if (!sameCondition(a.condition, b.condition) || (["grader", "grade"] as const).some((k) => norm(a[k]) !== norm(b[k])) || !sameName(baseName(a.name), baseName(b.name))) return false;
  const x = finishOf(a), y = finishOf(b), text = (c: PriceableCard) => norm(`${c.name} ${c.variant}`);
  return x.first === y.first && x.reverse === y.reverse && !(x.plain && y.foil) && !(x.foil && y.plain) && !specialsDiffer(text(a), text(b));
}

/** marketValues, for cards of the person who looks at them, or that they were offered from somebody's collection. `viewer`: who looks, on a page of theirs alone. */
export function ownValues(cardIds: readonly number[], viewer?: number): MarketValues {
  const out = foundValues(cardIds);
  if (viewer !== undefined) for (const [id, q] of keptFigures(viewer, Object.keys(out).map(Number).filter((id) => !out[id]))) out[id] = { cents: q.cents, source: "import", kept: true, ...(q.from && { from: q.from }) };
  return out;
}
/** What the file of its vendor said about a card they bought at a show and have as it was since. */
export function keptFigures(userId: number, cardIds: readonly number[]): Map<number, PriceQuote> {
  if (!cardIds.length) return new Map();
  const rows = getDb().prepare(
    `SELECT c.id, c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.condition, c.grader, c.grade, c.source, c.market_cents, b.facts
     FROM bought b JOIN cards c ON c.id = b.card_id AND c.owner_id = b.user_id WHERE b.user_id = ? AND b.card_id IN (SELECT value FROM json_each(?)) AND instr(b.facts, '"figure"') > 0`,
  ).all(userId, JSON.stringify(cardIds)) as (PriceableCard & { facts: string })[];
  return new Map(rows.flatMap(({ facts, ...c }): [number, PriceQuote][] => {
    const f = JSON.parse(facts) as PriceableCard & { figure?: KeptFigure };
    // Written over since, as a PSA 9 say: that number was for another card.
    return f.figure && sameForValue(c, f) ? [[c.id, { card_id: c.id, source: "import", cents: f.figure.cents, basis: f.figure.basis, url: "", fetched_at: f.figure.at, ...(f.figure.from && { from: f.figure.from }) }]] : [];
  }));
}
function foundValues(cardIds: readonly number[]): MarketValues {
  const out = marketValues(cardIds), none = Object.keys(out).map(Number).filter((id) => !out[id]).slice(0, MOST);
  if (!none.length) return out;
  const db = getDb(), cols = "c.id, c.name, c.category, c.set_name, c.card_number, c.year, c.variant, c.condition, c.grader, c.grade, c.source, c.market_cents, k.set_key, k.slot";
  const mine = db.prepare(`SELECT ${cols} FROM card_slots k JOIN cards c ON c.id = k.card_id WHERE k.card_id IN (SELECT value FROM json_each(?)) AND k.set_key <> '' AND k.slot <> ''`).all(JSON.stringify(none)) as Face[];
  if (!mine.length) return out;
  const others = db.prepare(
    `SELECT DISTINCT ${cols} FROM json_each(?) j CROSS JOIN card_slots k ON k.set_key = json_extract(j.value, '$[0]') AND k.slot = json_extract(j.value, '$[1]')
     CROSS JOIN card_prices p ON p.card_id = k.card_id JOIN cards c ON c.id = k.card_id LIMIT ${MOST_COPIES}`,
  ).all(JSON.stringify([...new Set(mine.map((c) => JSON.stringify([c.set_key, c.slot])))].map((s) => JSON.parse(s) as string[]))) as Face[];
  if (!others.length) return out;
  // The figure is taken whole, as the page of that card shows it; the quotes only say which one is the newest.
  const ids = others.map((c) => c.id), quotes = getQuotes(ids), values = marketValues(ids);
  for (const c of mine) {
    // The newest answer of the best source, so that two copies in one hall do not lend two figures.
    let best: PriceQuote | null = null, value: MarketValue | null = null;
    for (const o of others) {
      if (o.id === c.id || o.set_key !== c.set_key || o.slot !== c.slot || !sameForValue(c, o)) continue;
      const q = headlineQuote(quotes[o.id] ?? []), v = values[o.id];
      if (q && v && q.source !== "import" && v.source === q.source && (!best || q.fetched_at > best.fetched_at)) [best, value] = [q, v];
    }
    if (value) out[c.id] = value;
  }
  return out;
}

type Gap = "category" | "set" | "number" | "condition";
/** What a card still lacks that helps to find its value: the field to fill in first, and the words for the way there. Null: nothing. */
export function valueGap(c: PriceableCard): { fill: Gap; words: string } | null {
  const gaps: Gap[] = [];
  if (!c.set_name.trim()) gaps.push("set");
  if (!c.card_number.trim() && !isSealed(c)) gaps.push("number");
  if (!c.condition.trim() && !c.grade.trim() && !isSealed(c)) gaps.push("condition");
  // The price sites are asked by the kind of card: without one no site is asked about an ungraded card.
  if (!gaps.length && !categoryOf(c) && !c.grade.trim()) gaps.push("category");
  if (!gaps.length) return null;
  const the = gaps.map((g) => `the ${g}`);
  return { fill: gaps[0], words: `Add ${the.length > 1 ? `${the.slice(0, -1).join(", ")} and ${the.at(-1)}` : the[0]}` };
}
export interface NoValue { id: number; name: string; about: string; gap: ReturnType<typeof valueGap>; looked?: Looked }
/** Why each of these cards, none of which has a value, has none: what is missing on it, or how the sources answered. */
export function whyNoValue(cards: readonly (PriceableCard & { id: number })[]): Map<number, Pick<NoValue, "gap" | "looked">> {
  const gaps = cards.map((c) => [c.id, valueGap(c)] as const), said = looked(gaps.flatMap(([id, gap]) => (gap ? [] : id)));
  return new Map(gaps.map(([id, gap]) => [id, { gap, looked: said[id] }]));
}
/** Their own cards among these that have no value, those they can do something about first. */
export function withoutValue(userId: number, cardIds: readonly number[]): NoValue[] {
  const values = ownValues(cardIds, userId), none = cardIds.filter((id) => !values[id]);
  if (!none.length) return [];
  const cards = getDb().prepare("SELECT * FROM cards WHERE owner_id = ? AND id IN (SELECT value FROM json_each(?)) ORDER BY name COLLATE NOCASE, id").all(userId, JSON.stringify(none)) as Card[], why = whyNoValue(cards);
  return cards.map((c) => ({ id: c.id, name: c.name, about: [cardSetLine(c), cardGradeLine(c)].filter(Boolean).join(" · "), ...why.get(c.id)! })).sort((a, b) => Number(!a.gap) - Number(!b.gap));
}

/** After "Refresh market values" had nothing to ask: why. */
export function whyNothingChecked(cardIds: readonly number[]): string {
  const { n } = getDb().prepare("SELECT COUNT(DISTINCT card_id) AS n FROM card_price_checks WHERE card_id IN (SELECT value FROM json_each(?))").get(JSON.stringify(cardIds)) as { n: number };
  return n ? "Nothing to check again yet: a source is asked about a card once an hour at most." : "No price source could be asked about these cards.";
}
