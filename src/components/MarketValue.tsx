import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import { formatPrice } from "@/components/format";
import { MAY_BE_OLD, NOT_CHECKED, PRICE_SOURCE_LABEL, fileApp, fileFigure, isAsked, kindOn, otherSays, type Apart, type PriceSource } from "@/lib/pricing/types";
import type { Intent } from "@/lib/types";

/** What a card is going for and who says so. Structurally the same as MarketValue in @/lib/data. */
export interface MarketValueData {
  cents: number; source: PriceSource;
  /** "HP": the source has one figure for every condition, and this card is played. */
  not_for?: string;
  from?: string;
  kept?: true;
  apart?: Apart;
}

export interface MarketValueProps {
  /** Null or undefined: no source has a value for this card yet. */
  value: MarketValueData | null | undefined;
  /**
   * strip: a full-width line under the card art (tiles). stack: value over its source, right-aligned (rows).
   * block: the large one at the top of a card page. chip: a small pill for felt (the landing page's example cards).
   */
  layout?: "strip" | "stack" | "block" | "chip";
  /** Only the block: stands directly under the number, "Not the price. Ask at booth B18." */
  note?: ReactNode;
  /** Only the block: what the number is for (figureIsFor in @/lib/search/worth). */
  scope?: string;
  /** Only the block: eBay's page of what this very card sold for. A link and no figure. */
  sales?: string;
  className?: string;
  /** Whose file it is out of, only for strip and stack. "your" next to a card of whoever reads this. */
  whose?: "your" | "the vendor’s" | "the owner’s";
}

const NONE = "No market value yet";

/**
 * A market reference, never a price tag: ShowSwap has no asking prices, the vendor names one at the booth.
 * So it is drawn as a quoted figure with its source (flat, neutral, always labelled "market") and not as a sticker.
 */
export function MarketValue({ value, layout = "strip", note, scope, sales, className, whose = "the vendor’s" }: MarketValueProps) {
  const source = value ? PRICE_SOURCE_LABEL[value.source] : "";
  // What the seller's app said is not what the market says, and a figure for good copies says nothing about a played one: both stand there.
  // An app that is known by its file is named, never as if it were asked just now.
  const file = value ? fileApp(value.from) : null;
  const own = value?.source === "import", unfit = value?.not_for && `Not for this condition (${value.not_for})`;
  if (layout === "stack") {
    return (
      <span className={cx("flex max-w-[42vw] max-[11rem]:max-w-[40vw] flex-col items-end text-right", className)}>
        {value ? (
          <>
            <span className="type-number text-lg leading-6">{formatPrice(value.cents)}</span>
            <span className="text-[0.6875rem] leading-4 text-muted">{file ? <><b className="font-bold">{file.app}</b>, from {value.kept ? "the vendor’s" : whose} file{value.kept && ", unchecked"}</> : <>{own ? "From" : kindOn(value.source, "Market ·")} <b className="font-bold">{value.kept ? "the vendor’s own file" : own && whose === "your" ? "your own file" : source}</b>{value.kept && ", unchecked"}</>}</span>
            {unfit && <span className="text-[0.6875rem] leading-4 font-bold">{unfit}</span>}
          </>
        ) : (
          <span className="max-w-20 text-[0.6875rem] leading-4 text-muted">{NONE}</span>
        )}
      </span>
    );
  }
  if (layout === "chip") {
    return (
      <span className={cx("on-surface inline-flex max-w-full flex-wrap items-baseline gap-x-1.5 rounded-md border border-line bg-surface px-2 py-0.5", className)}>
        {value ? (
          <>
            <span className="type-number text-base leading-6">{formatPrice(value.cents)}</span>
            <span className="text-[0.6875rem] leading-4 text-muted">{file ? `${file.app}, from the vendor’s file` : `${kindOn(value.source, "")} ${source}`.trim()}{value.not_for && `, not for ${value.not_for}`}</span>
          </>
        ) : (
          <span className="text-[0.6875rem] leading-6 text-muted">{NONE}</span>
        )}
      </span>
    );
  }
  if (layout === "block") {
    // Taller to the finger than to the eye: the first screen has no room for one more line.
    const sold = sales && <a href={sales} target="_blank" rel="noopener noreferrer" data-sold className="relative font-bold whitespace-nowrap text-ink underline decoration-2 underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-3">What it sold for<span className="sr-only"> on eBay (opens in a new tab)</span></a>;
    return (
      <p className={cx("inline-flex max-w-full flex-col rounded-lg border border-line bg-sunken px-[min(1rem,3vw)] py-3", className)}>
        <span className="text-sm font-bold text-muted">{file ? fileFigure(file) : own ? "Value in the vendor’s own file" : value && kindOn(value.source, "") ? `${kindOn(value.source, "")} ${source}` : "Market value"}</span>
        {value ? (
          <>
            <span className="type-number text-[min(2.25rem,11vw)] leading-[1.22]">{formatPrice(value.cents)} <span className="font-sans text-sm font-bold tracking-normal">US dollars</span></span>
            {note && <b className="leading-snug wrap-anywhere" data-not-the-price>{note}</b>}
            <span className="text-sm text-muted">{file ? sold ? "From the vendor’s file, not checked" : NOT_CHECKED : own ? MAY_BE_OLD : isAsked(value) ? !sold && "Asking, not sold" : value.source === "alt" ? "Last sale" : <>{!sold && "from "}<b className="font-bold text-ink">{source}</b></>}{sold && <>{!isAsked(value) && ". "}{sold}</>}</span>
            {unfit && <span className="text-sm font-bold">{unfit}</span>}
            {scope && !unfit && <span className="max-w-prose text-sm leading-snug" data-scope>{scope}</span>}
            {value.apart && <span className="text-sm" data-apart>{otherSays(value.apart)} <b>{formatPrice(value.apart.cents)}</b></span>}
          </>
        ) : (
          <span className="mt-0.5"><b>None yet</b>{sold && <>. {sold}</>}</span>
        )}
      </p>
    );
  }
  return (
    <p className={cx("flex min-h-11 flex-wrap items-center gap-x-2 border-b border-line bg-sunken px-3 py-1.5", className)}>
      {value ? (
        <>
          <span className="type-number text-xl leading-7">{formatPrice(value.cents)}</span>
          <span className="flex flex-col text-[0.6875rem] leading-[0.875rem] text-muted">
            <span>{file ? <><b className="font-bold text-ink">{file.app}</b>, from</> : own ? "Value in the" : kindOn(value.source, "Market value")}</span>
            {file ? <span>the vendor’s file</span> : <b className="font-bold text-ink">{own ? "vendor’s own file" : source}</b>}
          </span>
          {unfit && <b className="basis-full text-[0.6875rem] leading-[0.875rem]">{unfit}</b>}
        </>
      ) : (
        <span className="text-xs leading-4 text-muted">{NONE}</span>
      )}
    </p>
  );
}

/** Once above the first card of a list: a visitor takes the number for what they pay. */
export const NotThePrice = ({ at = "the table", className }: { at?: string; className?: string }) => <p className={cx("mb-3 text-sm leading-snug text-muted", className)} data-not-the-price>The dollar number is <b className="text-ink">not the price</b>. Ask at {at}.</p>;

/** What to do about the price of one card, for `note`. `at`: "booth B18" or "the table"; "" where nobody can be asked there. */
export const notThePrice = (intent: Intent, at: string): string =>
  `Not the price.${intent === "pc" ? " It is not for sale." : intent === "for_trade" ? " They want a trade." : at ? ` Ask at ${at}.` : " Ask the vendor."}`;
