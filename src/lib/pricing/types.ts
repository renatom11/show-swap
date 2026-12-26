import { isWorn } from "@/lib/shape";
import type { Card } from "@/lib/types";

/** Where a market value came from. "import" = the value in the vendor's own platform export. */
export type PriceSource = "tcgplayer" | "ebay" | "alt" | "import";

export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  tcgplayer: "TCGplayer",
  ebay: "eBay",
  alt: "Alt",
  import: "the owner’s own file",
};
/** What kind of figure a source gives. eBay's Browse interface knows what is for sale and not what was sold (providers/ebay.ts); one from Alt is a last sale. */
export const isAsked = (v: { source: PriceSource } | null | undefined): boolean => v?.source === "ebay";
/** Before the name of the source: "Asking on" eBay, "Sold on" Alt, and `or` for TCGplayer, whose market price is its own. Never "the market" for what somebody asks. */
export const kindOn = (source: PriceSource, or: string): string => (source === "ebay" ? "Asking on" : source === "alt" ? "Sold on" : or);
/** The same after a figure: "$92 asked on eBay". */
export const fromWhere = (source: PriceSource): string => `${source === "ebay" ? "asked on" : source === "alt" ? "sold on" : "from"} ${PRICE_SOURCE_LABEL[source]}`;
export const ASKED_NOT_SOLD = "Numbers from eBay are what sellers ask now, not what somebody paid.";
/** What eBay's figure is made of. */
export const askedBasis = (count: number | string): string => `${count} for sale now, the middle one asks this`;
/** A figure out of an app's own file (cards.market_from): "Collectr", and the day it is from. null: nobody can tell whose it is. */
export function fileApp(from: string | undefined): { app: string; day: string } | null {
  const [app, iso = ""] = (from ?? "").split(" ");
  if (app !== "collectr") return null;
  const [y, m, d] = iso.split("-").map(Number);
  return { app: "Collectr", day: iso ? `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${d}, ${y}` : "" };
}
/** "Collectr market price, Dec 20, 2026". */
export const fileFigure = (f: { app: string; day: string }): string => `${f.app} market price, ${f.day || "date not in the file"}`;
/** Under a number that is only in the vendor's own file, from no app that says when. */
export const MAY_BE_OLD = "Not checked. The number may be old";
export const NOT_CHECKED = "From the file the vendor brought in, not checked by ShowSwap";
/** "HP" for a figure that is the same for every condition, next to a played raw card. undefined: it fits, or nobody can tell. */
export function notFor(source: PriceSource, c: Pick<Card, "condition" | "grader" | "grade">): string | undefined {
  const condition = c.condition.trim();
  return source !== "import" && !c.grader && !c.grade && isWorn(condition) ? condition.toUpperCase() : undefined;
}
/** `kept`: out of the file of the vendor somebody bought it from, so not of its owner. */
interface Said { source: PriceSource; not_for?: string; from?: string; kept?: true }
/** After "from": who says so, and whether it is for this card's condition. */
export const saidBy = (v: Said): string => `${fileApp(v.from) ? `${fileApp(v.from)!.app} (${v.kept ? "a vendor’s" : "the owner’s"} file, ${fileApp(v.from)!.day || "no date"}), not checked by ShowSwap` : PRICE_SOURCE_LABEL[v.source]}${v.not_for ? `, not for this condition (${v.not_for})` : ""}`;

/** Only the file of whoever owns the card says so: their number, and never called a market value. */
export const isOwn = (v: { source: PriceSource } | null | undefined): boolean => v?.source === "import";
/** After the figure, in a line of text. */
export const figureSays = (v: Said & { not_for?: string }): string => (v.source === "ebay" || v.source === "alt" ? `${fromWhere(v.source)}${isAsked(v) ? ", not sold" : ""}${v.not_for ? `, not for this condition (${v.not_for})` : ""}` : !isOwn(v) ? `market value, from ${saidBy(v)}` : fileApp(v.from) ? `from ${saidBy(v)}` : `only from ${v.kept ? "a vendor’s" : "the owner’s"} own file. Nobody has checked it.`);
/** Figures added up. `own`: some are only out of a file: "all" of them, or "some". `parts`: "asked on eBay", "from TCGplayer", for a sum of more than one kind. */
export function addUp(values: readonly ({ cents: number; source: PriceSource } | null | undefined)[]): { cents: number; own: "" | "some" | "all"; parts: [cents: number, from: string][] } {
  const by = new Map<PriceSource, number>(), known = values.filter((v) => !!v);
  for (const v of known) by.set(v.source, (by.get(v.source) ?? 0) + v.cents);
  const sum = (l: Iterable<number>) => [...l].reduce((a, b) => a + b, 0);
  return { cents: sum(by.values()), own: !by.has("import") ? "" : by.size > 1 ? "some" : "all", parts: [...by].sort(([a], [b]) => Number(a === "import") - Number(b === "import")).map(([s, cents]) => [cents, fromWhere(s)]) };
}

/** Another number for the same card, more than double or less than half of the one that is shown: both have to be seen. */
export interface Apart { cents: number; source: PriceSource; from?: string }
/** Out of all figures of a card, best first: the one that is furthest from the best. undefined: none is more than double apart. */
export function farApart(quotes: readonly Pick<PriceQuote, "cents" | "source" | "from">[]): Apart | undefined {
  const [best, ...rest] = quotes, times = (q: { cents: number }) => Math.max(q.cents / best.cents, best.cents / q.cents);
  const [far] = rest.filter((q) => times(q) > 2).sort((a, b) => times(b) - times(a));
  return far && { cents: far.cents, source: far.source, ...(far.from && { from: far.from }) };
}
/** Before that number. */
export const otherSays = (a: Apart): string => (a.source === "ebay" ? "Sellers on eBay ask" : a.source === "alt" ? "Sold on Alt for" : a.source !== "import" ? `${PRICE_SOURCE_LABEL[a.source]} says` : `The vendor’s own file${fileApp(a.from) ? ` (${fileApp(a.from)!.app})` : ""}, which nobody has checked, says`);
/** eBay's page of what was sold, for these words. */
export const soldOnEbay = (words: string): string => `https://www.ebay.com/sch/i.html?${new URLSearchParams({ _nkw: words, LH_Sold: "1", LH_Complete: "1" })}`;

/** One market reference for one card. Never a vendor's asking price: ShowSwap has none. */
export interface PriceQuote {
  card_id: number;
  source: PriceSource;
  cents: number;
  basis: string;        // short, shown to people: "Market price", "14 for sale now, the middle one asks this", "Last sale, Nov 2026"
  url: string;          // page on the source where a person can check it; '' if none
  fetched_at: string;   // ISO-8601 UTC. For "import": when the card was last written, not how old the figure is
  /** "HP": the source has one figure for every condition, and this card is played. */
  not_for?: string;
  /** Only "import": whose figure it is, see fileApp. */
  from?: string;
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
