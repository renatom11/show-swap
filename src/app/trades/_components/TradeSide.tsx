import type { ReactNode } from "react";
import { CardFace, type CardFaceData } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, formatPrice, plural } from "@/components/format";
import { MarketValue, type MarketValueData } from "@/components/MarketValue";
import { cx } from "@/components/cx";
import { PRICE_SOURCE_LABEL, addUp, isOwn } from "@/lib/pricing/types";

export type TradeRowCard = CardFaceData & { condition: string };

export interface TradeCardRowProps {
  card: TradeRowCard;
  value: MarketValueData | null | undefined;
  /** Badges and warnings under the card's details. */
  children?: ReactNode;
  /** Right of the row, for example a remove button. */
  action?: ReactNode;
  faded?: boolean;
  /** Theirs who reads this. */
  mine?: boolean;
}
/** One card on a side of a trade: face, name, grade, set and market value. */
export function TradeCardRow({ card, value, children, action, faded, mine }: TradeCardRowProps) {
  const set = cardSetLine(card);
  const grade = cardGradeLine(card);
  return (
    <div className="flex flex-wrap items-start gap-3">
      <span className={cx("w-11 shrink-0", faded && "opacity-50 grayscale")}><CardFace card={card} compact /></span>
      <span className="min-w-0 flex-1 basis-24">
        <span className="block leading-snug font-bold wrap-anywhere">{card.name}</span>
        {grade && <span className="block text-sm font-semibold">{grade}</span>}
        {set && <span className="block text-sm leading-snug text-muted wrap-anywhere">{set}</span>}
        {children}
      </span>
      <MarketValue value={value} layout="stack" whose={mine ? "your" : "the owner’s"} className="shrink-0" />
      {action}
    </div>
  );
}

/** Under a sum: "$88 from TCGplayer, $230 from the owner’s own file". Nothing when all of it is from outside. */
export const sumSays = (sum: ReturnType<typeof addUp>, mine = false): string => (sum.own === "all" ? `From ${mine ? "your" : "the owner’s"} own file, nobody checked it.` : sum.own ? `${sum.parts.map(([cents, from]) => `${formatPrice(cents)} from ${mine && from === PRICE_SOURCE_LABEL.import ? "your own file" : from}`).join(", ")}, which nobody checked.` : "");
/** The values of one side added up. Says how many cards are missing from the sum, and how much of it only the owner's own file says. */
export function SideTotal({ values, mine }: { values: (MarketValueData | null | undefined)[]; mine?: boolean }) {
  const known = values.filter((v) => !!v);
  const missing = values.length - known.length;
  if (values.length === 0) return null;
  const sum = addUp(known);
  return (
    <p className="mt-3 border-t border-line pt-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-bold">{sum.own ? "Value" : "Market value"}{values.length > 1 && " together"}</span>
        <span className="type-number text-xl leading-7">{known.length ? formatPrice(sum.cents) : "None yet"}</span>
      </span>
      {sum.own && <span className="block text-sm font-semibold" data-own>{sumSays(sum, mine)}</span>}
      {known.length === 0 && <span className="block text-sm text-muted">No price source has a figure for {missing === 1 ? "this card" : "these cards"} yet. Look {missing === 1 ? "it" : "them"} up together at the table.</span>}
      {missing > 0 && known.length > 0 && (
        <span className="block text-sm font-semibold">
          {plural(missing, "card")} {missing === 1 ? "has" : "have"} no value yet and {missing === 1 ? "is" : "are"} not counted.
        </span>
      )}
    </p>
  );
}

/** `values`: those on the page, for whether they come from outside at all. */
export function ReferenceNote({ values, className }: { values: readonly (MarketValueData | null | undefined)[]; className?: string }) {
  const own = values.some(isOwn), outside = values.some((v) => v && !isOwn(v));
  return (
    <p className={cx("text-sm text-muted", className)}>
      {!own ? "Market values come from outside sources and are only a reference."
        : outside ? "What is from the owner’s own file was checked by nobody. Market values come from outside sources. All of it is only a reference."
        : "What is from the owner’s own file was checked by nobody, and is only a reference."} Any cash difference is settled at the table.
    </p>
  );
}
