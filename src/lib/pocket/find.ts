// Asking a saved copy of a show the questions the live pages answer. Pure functions.
import { cardSearchText } from "@/lib/db/text";
import { boothIndex, isNoBooth, matchBooths, type FloorMap } from "@/lib/floormap";
import { planRoute } from "@/lib/route";
import { meantAmong, type Meant } from "@/lib/search/correct";
import { matchesNeedles, searchNeedles, sortLikeCase } from "@/lib/search/match";
import { intentsFor, type CardLocation, type Intent } from "@/lib/types";
import type { PocketCard, PocketShow } from "./format";

export interface PocketFilters { q?: string; category?: string; intent?: Intent; location?: CardLocation; vendorId?: number }

/** Working out a card's search text takes a moment for a whole show, so it is done once per copy. */
const texts = new WeakMap<PocketShow, { card: PocketCard; text: string }[]>();
function searchable(show: PocketShow) {
  let have = texts.get(show);
  if (!have) texts.set(show, (have = sortLikeCase(show.cards).map((card) => ({ card, text: cardSearchText(card) }))));
  return have;
}

/** The same cards in the same order as searchShow in src/lib/data/case.ts, for the same filters. `vendorId` is a registration id. */
export function searchPocket(show: PocketShow, f: PocketFilters = {}): PocketCard[] {
  const needles = searchNeedles(f.q);
  const category = f.category?.trim().toLowerCase();
  return searchable(show)
    .filter(({ card, text }) =>
      matchesNeedles(text, needles) &&
      (!category || card.category.toLowerCase() === category) &&
      (!f.intent || intentsFor(f.intent).includes(card.intent)) &&
      (!f.location || card.location === f.location) &&
      (f.vendorId === undefined || card.show_vendor_id === f.vendorId))
    .map((x) => x.card);
}

/** What a search of this copy that found nothing was probably after, as the live pages say it (src/lib/data/meant.ts). */
export function meantInPocket(show: PocketShow, q: string): Meant | null {
  return meantAmong(q, show.cards, searchable(show).map((x) => x.text));
}
/** searchPocket, and when that finds nothing the search with a slip of the thumb put right. `meant` says what was searched for instead. */
export function askPocket(show: PocketShow, f: PocketFilters): { cards: PocketCard[]; meant: string } {
  const cards = searchPocket(show, f);
  const meant = !cards.length && f.q?.trim() ? meantInPocket(show, f.q) : null;
  return meant?.found ? { cards: searchPocket(show, { ...f, q: meant.q }), meant: meant.q } : { cards, meant: "" };
}

export const isGone = (c: Pick<PocketCard, "status">) => c.status === "sold" || c.status === "traded";
/** Still to be had, and in the building. */
export const isHere = (c: Pick<PocketCard, "status" | "location">) => !isGone(c) && c.location !== "off_site";

/** Booth on the map -> how many of these cards you can walk up to there. The same rule as searchShowBooths. */
export function boothCounts(map: FloorMap, cards: readonly PocketCard[]): Record<string, number> {
  const index = boothIndex(map.booths.map((b) => b.label));
  const out: Record<string, number> = {};
  for (const c of cards) if (isHere(c)) for (const label of matchBooths(c.booth, index)) out[label] = (out[label] ?? 0) + 1;
  return out;
}

const list = (names: readonly string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const NAMED = 4;

export interface Answer {
  /** yes: at the show. away: a vendor has it, but not at the show. gone: it was here. no: nobody lists it. */
  kind: "yes" | "away" | "gone" | "no";
  text: string;
}
/** One line for somebody who is still typing. */
export function quickAnswer(found: readonly PocketCard[], live: boolean): Answer {
  const here = found.filter(isHere);
  if (here.length) {
    const booths = [...new Set(here.map((c) => c.booth.trim()).filter((b) => !isNoBooth(b)))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    const named = booths.length > NAMED + 1 ? [...booths.slice(0, NAMED), `${booths.length - NAMED} more`] : booths;
    const where = booths.length ? ` at ${booths.length === 1 ? "booth" : "booths"} ${list(named)}` : "";
    const all = here.every((c) => c.status === "reserved") ? (here.length === 1 ? ", held for someone" : ", all held for someone") : "";
    return { kind: "yes", text: `${live ? "Yes" : "Coming"}: ${here.length.toLocaleString("en-US")} ${here.length === 1 ? "card" : "cards"}${where}${all}` };
  }
  if (found.some((c) => !isGone(c))) return { kind: "away", text: "Not at the show, but a vendor here has it at home" };
  if (found.length) return { kind: "gone", text: `It was here: ${found.every((c) => c.status === "traded") ? "traded" : "sold"}` };
  return { kind: "no", text: "Nobody has listed that" };
}

export interface Directions { booth: string; steps: string[] }
/** Turn by turn to one vendor. Null when their booth is not on the map or there is no map. */
export function directionsTo(map: FloorMap | null, booth: string, from: string | null): Directions | null {
  if (!map) return null;
  const booths = matchBooths(booth, boothIndex(map.booths.map((b) => b.label)));
  if (!booths.length || (from && booths.includes(from))) return null;
  const plan = planRoute({ map, here: from, stops: [{ id: 1, booths }] });
  return plan.start && plan.legs[0] ? { booth: plan.legs[0].booth, steps: plan.legs[0].steps } : null;
}

/** More booths than this is not a walk anybody asked for. */
const MAX_ROUND = 12;
/** The vendors who have these cards, in the order to walk past them. Vendors with no booth on the map come last. */
export function walkOrder(map: FloorMap | null, cards: readonly PocketCard[], from: string | null): { show_vendor_id: number; booth: string; cards: number }[] {
  const stops = new Map<number, { show_vendor_id: number; booth: string; cards: number }>();
  for (const c of cards) {
    if (!isHere(c)) continue;
    const s = stops.get(c.show_vendor_id);
    if (s) s.cards++;
    else stops.set(c.show_vendor_id, { show_vendor_id: c.show_vendor_id, booth: c.booth, cards: 1 });
  }
  const all = [...stops.values()];
  if (!map || all.length < 2 || all.length > MAX_ROUND) return all;
  const index = boothIndex(map.booths.map((b) => b.label));
  const plan = planRoute({ map, here: from, stops: all.map((s) => ({ id: s.show_vendor_id, booths: matchBooths(s.booth, index) })) });
  return [...plan.legs.map((l) => l.id), ...plan.unreachable].map((id) => stops.get(id)!);
}

/** "just now", "1 minute ago", "3 hours ago", "2 days ago". */
export function agoText(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "just now";
  const [n, unit] = min < 60 ? [min, "minute"] : min < 48 * 60 ? [Math.floor(min / 60) || 1, "hour"] : [Math.floor(min / 1440), "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}
