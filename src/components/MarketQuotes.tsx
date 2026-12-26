import { timeAgo } from "@/app/inbox/_lib/time";
import type { ReactNode } from "react";
import { FairNumber } from "@/components/FairNumber";
import { cx } from "@/components/cx";
import { formatPrice } from "@/components/format";
import { PRICE_SOURCE_LABEL, fromWhere, fileApp, fileFigure, isAsked, type MarketLink, type PriceQuote, type PriceSource } from "@/lib/pricing/types";

export interface MarketQuotesProps {
  /** Every stored quote for the card, best first (getQuotes). */
  quotes: readonly PriceQuote[];
  /** Look-up links on each relevant source (marketLinks). Shown even when there are no quotes. */
  links: readonly MarketLink[];
  /** For a card without a quote: who has not answered, and the button that asks again (TryPriceAgain). */
  silent?: readonly PriceSource[];
  again?: ReactNode;
  /** The time of this request (nowIso()), for "checked 2 hr ago". Passed in because a component must not read the clock. */
  now: string;
  /** Tighter, for the vendor's own edit page. */
  compact?: boolean;
  /** Who is reading: changes the one sentence about the price. */
  audience?: "attendee" | "vendor" | "buying";
  /** They are for a copy in another shape than the one this is about: "PSA 9". */
  about?: string;
  headingId?: string;
  className?: string;
  /** Closed, with the figures from lowest to highest on its line: the best one stands at the top of the page already. Open where a seller has no figure (`fair`). */
  fold?: boolean;
  /** Without a figure: how to find a fair number. For whoever sells the card or is asked to buy it. */
  fair?: boolean;
  /** One line more under all of it. */
  children?: ReactNode;
}

const OUT = "font-bold underline decoration-line-strong decoration-2 underline-offset-4 hover:decoration-ink";

/** "What it's going for": each source's value with how it was worked out, then links to check it yourself. */
export function MarketQuotes({ quotes, links, now, compact, audience = "attendee", about, headingId = "market-title", className, fold, fair = audience !== "attendee", children, silent = [], again }: MarketQuotesProps) {
  const at = Date.parse(now);
  const cents = quotes.map((q) => q.cents), low = formatPrice(Math.min(...cents)), high = formatPrice(Math.max(...cents));
  const title = about ? `What it’s going for as ${about}` : "What it’s going for";
  const inside = (
    <>
      {quotes.length === 0 && silent.length > 0 ? (
        <div className="mt-2" data-silent>
          <p><b>{silent.map((s) => PRICE_SOURCE_LABEL[s]).join(" and ")} {silent.length === 1 ? "has" : "have"} not answered yet.</b> This says nothing about what the card goes for.</p>
          {again}
        </div>
      ) : quotes.length === 0 ? (
        <p className="mt-2 text-muted">
          No market value yet. {links.length > 0 ? "None of the sources has a figure for this card so far. You can look it up below." : "None of the sources has a figure for this card so far."}
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {quotes.map((q) => {
            const checked = timeAgo(q.fetched_at, at);
            return (
              <li key={q.source} className="flex items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
                <div className="min-w-0">
                  <p className="font-bold">
                    {q.url ? (
                      <a href={q.url} target="_blank" rel="noopener noreferrer" className={OUT}>
                        {PRICE_SOURCE_LABEL[q.source]}<span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : q.source === "import" ? (fileApp(q.from) ? fileFigure(fileApp(q.from)!) : "The vendor’s own file") : PRICE_SOURCE_LABEL[q.source]}
                  </p>
                  <p className="text-sm text-muted wrap-anywhere">
                    {[q.basis, fileApp(q.from) ? "" : q.source === "import" ? "age unknown, nobody has checked it" : checked && `checked ${checked}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <p className={cx("type-number shrink-0", compact ? "text-xl" : "text-2xl")}>{formatPrice(q.cents)}</p>
              </li>
            );
          })}
        </ul>
      )}
      {links.length > 0 && (
        <div className="mt-3">
          <h3 className="text-sm font-bold">Check it yourself</h3>
          <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
            {links.map((l) => (
              <li key={`${l.source}:${l.url}`}>
                <a href={l.url} target="_blank" rel="noopener noreferrer" className={cx(OUT, "inline-flex min-h-11 items-center")}>
                  {l.label}<span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      {fair && quotes.length === 0 && <FairNumber className="mt-2 mb-3" />}
      <p className={cx("text-sm text-muted", links.length > 0 ? "mt-1" : "mt-3")}>
        {quotes.length > 0 && "All in US dollars. "}{audience === "buying" ? "These are market references from those sources. What you pay is between the two of you." : audience === "vendor"
          ? "These are market references from those sources, shown next to your card. They are not your price: you set that in person at the booth."
          : "These are market references from those sources, not the vendor’s price. The vendor sets the price in person at the booth."}
      </p>
      {children}
    </>
  );
  const box = cx("rounded-xl border border-line bg-surface", className);
  if (fold) {
    return (
      <details open={fair && audience !== "buying" && !quotes.length} className={cx("group", box)} data-quotes>
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 leading-snug [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <h2 id={headingId} className="font-bold">{title}</h2>
            <span className="block text-sm text-muted">{!cents.length ? silent.length ? "No answer from the price sites yet. Try again" : "No figure yet, and where to look it up" : cents.length === 1 ? `${low} ${quotes[0].source === "import" ? fileApp(quotes[0].from) ? "from Collectr, in the vendor’s file" : "in the vendor’s own file" : quotes[0].source === "tcgplayer" ? "on TCGplayer" : fromWhere(quotes[0].source)}, and where to check it` : `${low === high ? low : `${low} to ${high}`} in ${cents.length} places${quotes.some(isAsked) ? ", eBay’s is asking, not sold" : ""}. Where to check it`}</span>
          </span>
          <span aria-hidden="true" className="text-xl leading-none transition-transform group-open:rotate-180">⌄</span>
        </summary>
        <div className="px-4 pb-4">{inside}</div>
      </details>
    );
  }
  return (
    <section aria-labelledby={headingId} className={cx(box, compact ? "p-4" : "p-4 md:p-5")}>
      <h2 id={headingId} className={cx("type-title", compact ? "text-lg" : "text-xl")}>{title}</h2>
      {inside}
    </section>
  );
}
