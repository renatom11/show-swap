import { cx } from "@/components/cx";
import { formatPrice } from "@/components/format";
import { PRICE_SOURCE_LABEL, type PriceSource } from "@/lib/pricing/types";

/** What a card is going for and who says so. Structurally the same as MarketValue in @/lib/data. */
export interface MarketValueData { cents: number; source: PriceSource }

export interface MarketValueProps {
  /** Null or undefined: no source has a value for this card yet. */
  value: MarketValueData | null | undefined;
  /**
   * strip: a full-width line under the card art (tiles). stack: value over its source, right-aligned (rows).
   * block: the large one at the top of a card page. chip: a small pill for felt (the landing page's example cards).
   */
  layout?: "strip" | "stack" | "block" | "chip";
  className?: string;
}

const NONE = "No market value yet";

/**
 * A market reference, never a price tag: ShowSwap has no asking prices, the vendor names one at the booth.
 * So it is drawn as a quoted figure with its source (flat, neutral, always labelled "market") and not as a sticker.
 */
export function MarketValue({ value, layout = "strip", className }: MarketValueProps) {
  const source = value ? PRICE_SOURCE_LABEL[value.source] : "";
  if (layout === "stack") {
    return (
      <span className={cx("flex max-w-[42vw] flex-col items-end text-right", className)}>
        {value ? (
          <>
            <span className="type-number text-lg leading-6">{formatPrice(value.cents)}</span>
            <span className="text-[0.6875rem] leading-4 text-muted">Market · <b className="font-bold">{source}</b></span>
          </>
        ) : (
          <span className="max-w-20 text-[0.6875rem] leading-4 text-muted">{NONE}</span>
        )}
      </span>
    );
  }
  if (layout === "chip") {
    return (
      <span className={cx("on-surface inline-flex items-baseline gap-1.5 rounded-md border border-line bg-surface px-2 py-0.5 whitespace-nowrap", className)}>
        {value ? (
          <>
            <span className="type-number text-base leading-6">{formatPrice(value.cents)}</span>
            <span className="text-[0.6875rem] leading-4 text-muted">{source}</span>
          </>
        ) : (
          <span className="text-[0.6875rem] leading-6 text-muted">{NONE}</span>
        )}
      </span>
    );
  }
  if (layout === "block") {
    return (
      <p className={cx("inline-flex max-w-full flex-col rounded-lg border border-line bg-sunken px-[min(1rem,3vw)] py-3", className)}>
        <span className="text-sm font-bold text-muted">Market value</span>
        {value ? (
          <>
            <span className="type-number text-[min(2.25rem,11vw)] leading-[1.22]">{formatPrice(value.cents)}</span>
            <span className="text-sm text-muted">from <b className="font-bold text-ink">{source}</b></span>
          </>
        ) : (
          <span className="mt-0.5 font-bold">None yet</span>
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
            <span>Market value</span>
            <b className="font-bold text-ink">{source}</b>
          </span>
        </>
      ) : (
        <span className="text-xs leading-4 text-muted">{NONE}</span>
      )}
    </p>
  );
}
