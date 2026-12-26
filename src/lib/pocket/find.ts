// Asking a saved copy of a show the questions the live pages answer. Pure functions.
import { foundWord } from "@/lib/tables/packs";
import { cardSearchText } from "@/lib/db/text";
import { boothIndex, isNoBooth, matchBooths, type FloorMap } from "@/lib/floormap";
import { forTrade, type KindTable } from "@/lib/kids/types";
import { planRoute } from "@/lib/route";
import { searchFor, understand, type Asking, type Understood } from "@/lib/search/ask";
import { meantAmong, nameNear, scopeAmong, scopeWith, type Meant } from "@/lib/search/correct";
import { fitsGrades } from "@/lib/search/grades";
import { inTurn, matchesNeedles, firstOf, searchNeedles, sortLikeCase } from "@/lib/search/match";
import { isOfType } from "@/lib/search/names";
import { readPlace } from "@/lib/search/place";
import { letterOf } from "@/lib/search/types";
import { hasWish, type Wishes } from "@/lib/search/wishes";
import { intentsFor, type CardLocation, type Intent } from "@/lib/types";
import type { PocketCard, PocketShow, PocketVendor } from "./format";

export interface PocketFilters { q?: string; /** One, or several with a comma between them, as in the address of the show's page. */ category?: string; intent?: Intent; location?: CardLocation; vendorId?: number }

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
  const kinds = (f.category ?? "").toLowerCase().split(",").map((c) => c.trim()).filter(Boolean);
  const fit = searchable(show)
    .filter(({ card, text }) =>
      matchesNeedles(text, needles) &&
      (!kinds.length || kinds.includes(card.category.toLowerCase())) &&
      (!f.intent || intentsFor(f.intent).includes(card.intent)) &&
      (!f.location || card.location === f.location) &&
      (f.vendorId === undefined || card.show_vendor_id === f.vendorId));
  const parts = firstOf(f.q).map((p) => { const n = searchNeedles(p); return new Set(fit.filter((x) => matchesNeedles(x.text, n)).map((x) => x.card)); });
  const found = parts.length ? inTurn(fit.map((x) => x.card), parts.map((of) => (c) => of.has(c))) : fit.map((x) => x.card);
  // The cards of a table nobody is at today come last, as on the live pages.
  return found.some(isAbsent) ? [...found.filter((c) => !isAbsent(c)), ...found.filter(isAbsent)] : found;
}
/** Nobody is at its table today. */
export const isAbsent = (c: Pick<PocketCard, "absent">) => c.absent !== undefined && c.absent > Date.now();

/** What a search of this copy that found nothing was probably after, as the live pages say it (src/lib/data/meant.ts). */
export function meantInPocket(show: PocketShow, q: string): Meant | null {
  return meantAmong(q, show.cards, searchable(show).map((x) => x.text));
}
export const nearInPocket = (show: PocketShow, q: string): string => nameNear(q, scopeWith(show.cards, searchable(show).map((x) => x.text)));
const isPokemon = (c: PocketCard) => /^pok[eé]mon/i.test(c.category);
/** The cards that fit these wishes, as narrowSearch in src/lib/data/narrow.ts picks them: what is held comes last for whoever wants to buy. */
export function narrowPocket(cards: readonly PocketCard[], w: Wishes): { cards: PocketCard[]; noValue: number; noYear: number } {
  let noValue = 0, noYear = 0;
  if (!hasWish(w)) return { cards: [...cards], noValue, noYear };
  const kinds = w.kinds?.map((k) => k.toLowerCase());
  const fit = cards.filter((c) => {
    if (w.type && !(isPokemon(c) && isOfType(c.name, letterOf(w.type)))) return false;
    if (w.at && c.location !== w.at) return false;
    if ((w.graded && !c.grader) || (w.grade && !fitsGrades(w.grade, c))) return false;
    if (w.buy && (isGone(c) || c.location === "off_site" || (c.intent !== "for_sale" && c.intent !== "sale_or_trade"))) return false;
    if (kinds?.length && !kinds.includes(c.category.toLowerCase())) return false;
    if (w.from || w.to) {
      const year = c.year || Number(/\b(?:19|20)\d\d\b/.exec(c.set_name)?.[0]) || null;
      if (year === null) { noYear++; return false; }
      if (year < (w.from ?? 0) || year > (w.to ?? 9999)) return false;
    }
    if (w.min !== undefined || w.max !== undefined) {
      if (!c.value) { noValue++; return false; }
      if (c.value.cents < (w.min ?? 0) * 100 || c.value.cents > (w.max ?? Infinity) * 100) return false;
    }
    return true;
  });
  return { cards: w.buy ? [...fit.filter((c) => c.status !== "reserved"), ...fit.filter((c) => c.status === "reserved")] : fit, noValue, noYear };
}

const askingPocket = (show: PocketShow): Asking<PocketVendor> => ({
  place: (q) => readPlace(q, show.map, show.vendors),
  finds: (q) => { const n = searchNeedles(q); return Boolean(n?.length) && searchable(show).some((x) => matchesNeedles(x.text, n)); },
  meant: (q) => meantInPocket(show, q),
  near: (q) => nearInPocket(show, q),
  has: (type) => show.cards.some((c) => isPokemon(c) && isOfType(c.name, letterOf(type))),
  get kinds() { return [...new Set(show.cards.map((c) => c.category).filter(Boolean))]; },
  vendors: show.vendors,
  get names() { return scopeAmong(show.cards).names; },
});
export interface PocketAsked {
  cards: PocketCard[];
  /** What was searched for instead. */
  meant: string;
  asked: Understood<PocketVendor>;
  /** A table was named that has none of it: these are at others. */
  elsewhere: boolean;
  noValue: number; noYear: number;
}
/** searchPocket, and when that finds nothing the same words read as the live pages read them (src/lib/search/ask.ts). `literal`: only as typed. `chosen`: what was filtered for before the signal went. */
export function askPocket(show: PocketShow, f: PocketFilters, literal = false, chosen: Wishes = {}): PocketAsked {
  const q = f.q?.trim() ?? "", cards = searchPocket(show, f), at = askingPocket(show), spot = literal && q ? at.place(q) : null;
  const asked = literal ? { spot, wishes: null, words: q, meant: null, lost: false } : understand(q, cards.length > 0 || Boolean((f.category || f.intent || f.location || hasWish(chosen)) && at.finds(q)), at);
  const words = searchFor(asked), table = asked.tables?.[0].id;
  const look = (vendorId = f.vendorId) => narrowPocket(words || asked.wishes || !q ? (words === q ? cards : searchPocket(show, { ...f, vendorId, q: words })) : [], { ...chosen, ...asked.wishes });
  const theirs = look(table), elsewhere = table !== undefined && !theirs.cards.length;
  return { ...(elsewhere ? look() : theirs), elsewhere, meant: asked.meant?.found ? asked.meant.q : "", asked };
}

export const isGone = (c: Pick<PocketCard, "status">) => c.status === "sold" || c.status === "traded";
/** Still to be had, in the building, and with somebody at the table. */
export const isHere = (c: Pick<PocketCard, "status" | "location" | "absent">) => !isGone(c) && c.location !== "off_site" && !isAbsent(c);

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
    return { kind: "yes", text: `${live ? "Yes" : "Coming"}: ${here.length.toLocaleString("en-US")} ${foundWord(here)}${here.length === 1 ? "" : "s"}${where}${all}` };
  }
  const empty = found.filter((c) => !isGone(c) && c.location !== "off_site").length;
  if (empty) return { kind: "away", text: empty === 1 ? "1 card, but its table is not here today" : `${empty} cards, but their tables are not here today` };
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
  const stops = new Map<string, { show_vendor_id: number; booth: string; cards: number }>();
  for (const c of cards) {
    if (!isHere(c)) continue;
    const at = `${c.show_vendor_id} ${c.booth}`, s = stops.get(at);
    if (s) s.cards++;
    else stops.set(at, { show_vendor_id: c.show_vendor_id, booth: c.booth, cards: 1 });
  }
  const all = [...stops.values()];
  if (!map || all.length < 2 || all.length > MAX_ROUND) return all;
  const index = boothIndex(map.booths.map((b) => b.label));
  const plan = planRoute({ map, here: from, stops: all.map((s, id) => ({ id, booths: matchBooths(s.booth, index) })) });
  return [...plan.legs.map((l) => l.id), ...plan.unreachable].map((id) => all[id]);
}

export { agoText } from "@/lib/ago";

/** The tables that are glad to see kids, as kindTables() has them (src/lib/data/kids.ts). */
export function kindInPocket(show: PocketShow): KindTable[] {
  const now = Date.now();
  return show.vendors.filter((v) => v.kids && !(v.away && v.away.until > now))
    .map((v) => ({ id: v.id, name: v.name, booth: v.booth, line: v.kids!, trade: show.cards.filter((c) => c.show_vendor_id === v.id && forTrade(c)).length }))
    .sort((a, b) => a.booth.localeCompare(b.booth, "en", { numeric: true }));
}
/** Why nobody is at a table right now, as the copy knows it. */
export const awayInPocket = (show: PocketShow, id: number) => { const a = show.vendors.find((v) => v.id === id)?.away; return a && a.until > Date.now() ? a : undefined; };
