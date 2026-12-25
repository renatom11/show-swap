// Keeping market values fresh without slowing a page down. Server only.
import { after } from "next/server";
import { refreshPrices } from "@/lib/pricing";

/** At most this many cards per background refresh: a page view should never queue a whole collection. */
const MAX_IDS = 500;

/**
 * Check the sources for these cards once the response has been sent. refreshPrices skips values that are still
 * fresh, so this is safe on every page view. A source that is down or switched off only logs: the page that
 * asked has already rendered from stored values.
 *
 * What it finds is shown from the next night on where a card has a figure already: a list and the page behind it must not say two
 * things. `atOnce`: for cards that have only just been put in, which nobody has looked at.
 */
export function refreshPricesLater(cardIds: readonly number[], atOnce = false): void {
  const ids = [...new Set(cardIds)].slice(0, MAX_IDS);
  if (!ids.length) return;
  after(async () => {
    try {
      await refreshPrices(ids, { later: !atOnce });
    } catch (err) {
      console.error("market value refresh failed", err);
    }
  });
}
