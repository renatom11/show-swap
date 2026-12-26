import type { ReactNode } from "react";
import { CardFace, type CardFaceData } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, formatPrice, plural } from "@/components/format";
import { MarketValue, type MarketValueData } from "@/components/MarketValue";
import { cx } from "@/components/cx";
import { ASKED_NOT_SOLD, addUp, fromWhere, isAsked, isOwn } from "@/lib/pricing/types";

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
/** One card on a side of a trade: face, name, grade, set and market value. "/pick": in the sheet of CardPicker with large text. */
export function TradeCardRow({ card, value, children, action, faded, mine }: TradeCardRowProps) {
  const set = cardSetLine(card);
  const grade = cardGradeLine(card);
  return (
    <div className="flex flex-wrap items-start gap-3 @max-[19rem]/pick:gap-y-0">
      <span className={cx("w-11 shrink-0 @max-[19rem]/pick:absolute @max-[19rem]/pick:top-10 @max-[19rem]/pick:left-4 @max-[19rem]/pick:w-6", faded && "opacity-50 grayscale")}><CardFace card={card} compact /></span>
      <span className="min-w-0 flex-1 basis-24">
        <span className="block leading-snug font-bold wrap-anywhere">{card.name}</span>
        {grade && <span className="block text-sm font-semibold">{grade}</span>}
        {set && <span className="block text-sm leading-snug text-muted wrap-anywhere">{set}</span>}
        {children}
      </span>
      <MarketValue value={value} layout="stack" whose={mine ? "your" : "the owner’s"} className="shrink-0 @max-[19rem]/pick:w-full @max-[19rem]/pick:max-w-none @max-[19rem]/pick:flex-row @max-[19rem]/pick:flex-wrap @max-[19rem]/pick:items-baseline @max-[19rem]/pick:gap-x-2 @max-[19rem]/pick:text-left" />
      {action}
    </div>
  );
}

/** Under a sum: "$88 from TCGplayer, $92 asked on eBay, $230 from the owner’s own file". Nothing when all of it is a market price. */
export const sumSays = (sum: ReturnType<typeof addUp>, mine = false): string => {
  if (sum.own === "all") return `This number is from ${mine ? "your" : "the owner’s"} own file. Nobody has checked it.`;
  const asked = sum.parts.some(([, from]) => from === fromWhere("ebay"));
  if (sum.parts.length < 2) return asked ? "Asked on eBay, not sold." : "";
  return `${sum.parts.map(([cents, from]) => `${formatPrice(cents)} ${mine && from === fromWhere("import") ? "from your own file" : from}`).join(", ")}.${asked ? " Asked is not sold." : ""}${sum.own ? " Nobody has checked the number from the file." : ""}`;
};
/** The values of one side added up. Says how many cards are missing from the sum, and how much of it only the owner's own file says. */
export function SideTotal({ values, mine }: { values: (MarketValueData | null | undefined)[]; mine?: boolean }) {
  const known = values.filter((v) => !!v);
  const missing = values.length - known.length;
  if (values.length === 0) return null;
  const sum = addUp(known), says = sumSays(sum, mine);
  return (
    <p className="mt-3 border-t border-line pt-2">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-bold">{says ? "Value" : "Market value"}{values.length > 1 && " together"}</span>
        <span className="type-number text-xl leading-7">{known.length ? formatPrice(sum.cents) : "None yet"}</span>
      </span>
      {says && <span className="block text-sm font-semibold" data-own>{says}</span>}
      {known.length === 0 && <span className="block text-sm text-muted">No price source has a figure for {missing === 1 ? "this card" : "these cards"} yet. Look {missing === 1 ? "it" : "them"} up together at the table.</span>}
      {missing > 0 && known.length > 0 && (
        <span className="block text-sm font-semibold">
          {plural(missing, "card")} {missing === 1 ? "has" : "have"} no value yet and {missing === 1 ? "is" : "are"} not counted.
        </span>
      )}
    </p>
  );
}

type Values = readonly (MarketValueData | null | undefined)[];
/** Closer together than this part of the larger side is "about equal": the figures are not that exact. */
const EVEN = 0.05;
/** Who gives more, in one sentence, for the person who gives `give`. No difference at all while a card has no value that fits it. */
export function givesMore(give: Values, get: Values): string {
  const all = [...give, ...get], none = all.filter((v) => !v).length, unfit = all.filter((v) => v?.not_for).length;
  if (none + unfit) return `${!unfit ? `${plural(none, "card")} ${none === 1 ? "has" : "have"} no value` : !none ? `The value of ${plural(unfit, "card")} is for another condition` : `${none + unfit} cards have no value, or one for another condition`}, so this cannot say who gives more.`;
  const mine = addUp(give).cents, theirs = addUp(get).cents, more = Math.abs(mine - theirs);
  const says = more <= Math.max(mine, theirs) * EVEN ? "Both sides are about equal." : `By these values you ${mine > theirs ? "give" : "get"} ${formatPrice(more)} more.`;
  return [says, all.some(isAsked) && "Part of this is what sellers ask on eBay, not what somebody paid.", all.some(isOwn) && "Part of this is from an owner’s own file. Nobody has checked it."].filter(Boolean).join(" ");
}
/** The figures decide nothing, and no sum is written anywhere. */
export const EVEN_OUT = "One side may pay some money to make it even. You agree on that at the table.";
/** Above "Send", and in a trade that is not over yet. */
export function GivesMore({ give, get }: { give: Values; get: Values }) {
  const [first, ...rest] = givesMore(give, get).split(/(?<=\.) /);
  return (
    <p className="rounded-lg bg-sunken px-3 py-2 text-sm" data-gives-more>
      <b className="block text-base">{first}</b> {[...rest, `Values are only a reference. ${EVEN_OUT}`].join(" ")}
    </p>
  );
}

/** `values`: those on the page, for whether they come from outside at all. */
export function ReferenceNote({ values, className }: { values: readonly (MarketValueData | null | undefined)[]; className?: string }) {
  const own = values.some(isOwn), outside = values.some((v) => v && !isOwn(v));
  return (
    <p className={cx("text-sm text-muted", className)}>
      {!own ? "Market values come from outside sources and are only a reference."
        : outside ? "Some numbers are from the owner’s own file. Nobody has checked them. The others come from outside sources and are only a reference."
        : "These numbers are from the owner’s own file. Nobody has checked them."}{values.some(isAsked) && ` ${ASKED_NOT_SOLD}`} {EVEN_OUT}
    </p>
  );
}
