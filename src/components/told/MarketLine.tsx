import { formatPrice } from "@/components/format";
import type { MarketValueData } from "@/components/MarketValue";
import { PRICE_SOURCE_LABEL, fileApp, isAsked, kindOn, otherSays, saidBy } from "@/lib/pricing/types";

/** What the market says, next to what a vendor said. One number that only the vendor's own file has is not the market, and two that are far apart both stand here. */
export function MarketLine({ what, value, sales, className }: { /** " for the PSA 9 on this page", or nothing. */ what: string; value: MarketValueData; /** Where the last sales can be looked up. */ sales?: string; className?: string }) {
  const { apart } = value, app = value.source === "import" ? fileApp(value.from) : null, kind = kindOn(value.source, ""), asked = isAsked(value);
  return (
    <p className={className} data-told-market>
      {value.source === "import"
        ? <>Only the vendor’s own file gives a number{what}: <b>{formatPrice(value.cents)}</b>{app && ` (${app.app}, ${app.day || "no date"})`}. Nobody has checked it.</>
        : <>{kind ? <>{asked ? "Sellers on eBay ask" : `${kind} ${PRICE_SOURCE_LABEL[value.source]} for`} <b>{formatPrice(value.cents)}</b>{what}{value.not_for && `, not for this condition (${value.not_for})`}{asked && ". That is asking, not sold"}</> : <>Market value{what}: <b>{formatPrice(value.cents)}</b> from {saidBy(value)}</>}.{apart && <> {otherSays(apart)} <b>{formatPrice(apart.cents)}</b>.</>}</>}
      {sales && (value.source === "import" || apart) && <> <a href={sales} target="_blank" rel="noopener noreferrer" className="inline-block py-2 font-bold underline decoration-2 underline-offset-4">Look up recent sales<span className="sr-only"> on eBay (opens in a new tab)</span></a></>}
    </p>
  );
}
