// Test helpers: a fake network that answers like the real services. Not used by the app.
import type { PriceableCard } from "./types";
import { setPricingFetch } from "./http";
import { clearEbayToken } from "./providers/ebay";
import { clearTcgcsvCache } from "./providers/tcgcsv";
import { clearTcgdexCache } from "./providers/tcgdex";
import { EBAY_TOKEN, ebayResult } from "./fixtures/ebay";
import { tcgcsvAnswer } from "./fixtures/tcgcsv";
import { tcgdexAnswer } from "./fixtures/tcgdex";

export const priceable = (c: Partial<PriceableCard> & { name: string }): PriceableCard => ({
  id: 1, category: "Pokemon", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "", grade: "",
  source: "manual", market_cents: null, ...c,
});

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

export interface Net { calls: { url: URL; init: RequestInit }[]; hosts(): string[]; to(host: string): number }

/** Install the fake network. `override` answers first; return undefined to fall through to the fixtures. */
export function fakeNetwork(opts: {
  listings?: unknown[]; timeoutMs?: number;
  override?: (url: URL, init: RequestInit) => Response | Promise<Response> | undefined;
} = {}): Net {
  clearEbayToken(); clearTcgcsvCache(); clearTcgdexCache();
  const calls: Net["calls"] = [];
  setPricingFetch(async (raw, init) => {
    const url = new URL(raw);
    calls.push({ url, init });
    const special = opts.override?.(url, init);
    if (special) return special;
    if (url.pathname === "/identity/v1/oauth2/token") return json(EBAY_TOKEN);
    const body = url.host === "api.ebay.com" ? ebayResult(opts.listings ?? [])
      : url.host === "api.tcgdex.net" ? tcgdexAnswer(url) : tcgcsvAnswer(url);
    return body === null ? json({ error: "not found" }, 404) : json(body);
  }, { timeoutMs: opts.timeoutMs });
  return { calls, hosts: () => [...new Set(calls.map((c) => c.url.host))], to: (h) => calls.filter((c) => c.url.host === h).length };
}
