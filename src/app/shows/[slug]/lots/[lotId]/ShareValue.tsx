import { formatPrice, plural } from "@/components/format";
import type { LotCard, MarketValues } from "@/lib/data";

/** What these cards are going for elsewhere, added up, and how many of them nobody has a figure for. Never an amount to pay. */
export function ShareValue({ cards, values, className }: { cards: readonly LotCard[]; values: MarketValues; className?: string }) {
  const known = cards.flatMap((c) => (c.entry && values[c.entry.id]) || []);
  const unknown = cards.length - known.length;
  if (!cards.length) return null;
  return (
    <p className={className ?? "text-sm text-muted"}>
      {known.length === 0
        ? `No market value yet for ${cards.length === 1 ? "this card" : `these ${cards.length} cards`}.`
        : <>Market value <b className="type-number text-base text-ink">{formatPrice(known.reduce((sum, v) => sum + v.cents, 0))}</b>{unknown > 0 && ` for ${known.length} of ${plural(cards.length, "card")}. ${unknown === 1 ? "The other one has" : `The other ${unknown} have`} none yet`}.</>}
    </p>
  );
}
