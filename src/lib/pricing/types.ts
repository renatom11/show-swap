import type { Card } from "@/lib/types";

/** Where a market value came from. "import" = the value in the vendor's own platform export. */
export type PriceSource = "tcgplayer" | "ebay" | "alt" | "import";

export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  tcgplayer: "TCGplayer",
  ebay: "eBay",
  alt: "Alt",
  import: "Collection app",
};

/** One market reference for one card. Never a vendor's asking price: ShowSwap has none. */
export interface PriceQuote {
  card_id: number;
  source: PriceSource;
  cents: number;
  basis: string;        // short, shown to people: "Market price", "Median of 14 listings", "Last sale, Nov 2026"
  url: string;          // page on the source where a person can check it; '' if none
  fetched_at: string;   // ISO-8601 UTC
}

/** A link to look the card up on a source, available even when no value could be fetched. */
export interface MarketLink { source: PriceSource; label: string; url: string }

/** The fields a provider needs to decide relevance and look a card up. */
export type PriceableCard = Pick<
  Card,
  "id" | "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "source" | "market_cents"
>;

export interface PriceProvider {
  source: Exclude<PriceSource, "import">;
  /** False when the provider cannot work here (for example missing API keys). */
  enabled(): boolean;
  /** Is this source meaningful for this card? (TCGplayer: raw TCG cards. Alt: graded slabs. eBay: anything.) */
  relevant(card: PriceableCard): boolean;
  /** Null when nothing trustworthy was found. Must not throw for ordinary misses. */
  quote(card: PriceableCard): Promise<Omit<PriceQuote, "card_id" | "source" | "fetched_at"> | null>;
  /** Search link for a human, or null. Pure. */
  link(card: PriceableCard): MarketLink | null;
}
