import type { Card } from "@/lib/types";

/** Where a market value came from. "import" = the value in the vendor's own platform export. */
export type PriceSource = "tcgplayer" | "ebay" | "alt" | "import";

export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  tcgplayer: "TCGplayer",
  ebay: "eBay",
  alt: "Alt",
  import: "the owner’s own file",
};
/** "HP" for a figure that is the same for every condition, next to a played raw card. undefined: it fits, or nobody can tell. */
export function notFor(source: PriceSource, c: Pick<Card, "condition" | "grader" | "grade">): string | undefined {
  const condition = c.condition.trim();
  return source !== "import" && !c.grader && !c.grade && /^(lp|mp|hp|dmg|vg|poor|damaged|played)$/i.test(condition) ? condition.toUpperCase() : undefined;
}
/** After "from": who says so, and whether it is for this card's condition. */
export const saidBy = (v: { source: PriceSource; not_for?: string }): string => `${PRICE_SOURCE_LABEL[v.source]}${v.not_for ? `, not for this condition (${v.not_for})` : ""}`;

/** One market reference for one card. Never a vendor's asking price: ShowSwap has none. */
export interface PriceQuote {
  card_id: number;
  source: PriceSource;
  cents: number;
  basis: string;        // short, shown to people: "Market price", "Median of 14 listings", "Last sale, Nov 2026"
  url: string;          // page on the source where a person can check it; '' if none
  fetched_at: string;   // ISO-8601 UTC. For "import": when the card was last written, not how old the figure is
  /** "HP": the source has one figure for every condition, and this card is played. */
  not_for?: string;
  /** Another figure takes its place then, in ms since 1970. */
  until?: number;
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
