// What a collector's own cards go for. A source is asked about a card once a day at most, and a card that was typed in a minute ago has not
// been asked about, or was written a little differently from the vendor's. When the site already has a figure from a source for the same
// card in the same condition, that figure stands next to theirs too, with its source.
//
// Never the number out of somebody's file: that is what one vendor's app said about that vendor's card (source "import", which is on the
// card itself and not in card_prices). And nobody learns whose card the figure was read for.
import { getDb } from "@/lib/db";
import { getQuotes, headlineQuote, type PriceableCard, type PriceQuote } from "@/lib/pricing";
import { baseName, finishOf, norm, sameName, specialsDiffer } from "@/lib/pricing/cardtext";
import { sameCondition } from "@/lib/shape";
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

/** marketValues, for cards of the person who looks at them, or that they were offered from somebody's collection. */
export function ownValues(cardIds: readonly number[]): MarketValues {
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

/** After "Refresh market values" had nothing to ask: why. */
export function whyNothingChecked(cardIds: readonly number[]): string {
  const values = Object.values(ownValues(cardIds)), none = values.filter((v) => !v).length;
  const { n } = getDb().prepare("SELECT COUNT(DISTINCT card_id) AS n FROM card_price_checks WHERE card_id IN (SELECT value FROM json_each(?))").get(JSON.stringify(cardIds)) as { n: number };
  const has = none === 0 ? "" : none === 1 ? " 1 card has no value." : ` ${none.toLocaleString("en-US")} cards have no value.`;
  const help = none ? " A set name, a card number and a condition help to find one." : "";
  return n ? `Nothing to check again yet: a source is asked about a card once an hour at most.${has}${help}` : `No price source could be asked about these cards.${has}${help}`;
}
