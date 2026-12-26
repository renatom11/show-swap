// "Want to buy it?": somebody holds a card out over a vendor's table. Which card is it, who else here has it, and what is it worth to say
// about it in one glance. Pure, because a phone without signal answers from its copy of the show with the same rules (src/lib/data/offered.ts
// is the other half: who looks for it, the vendor's own cards at home, and the market references as they are stored).
//
// The same card is the same printing (src/lib/best/printing.ts). A grade makes it another copy of it, never another card.
import { cardSetLine } from "@/components/format";
import { printingOf, type PrintedCard } from "@/lib/best/printing";
import { normalizeText } from "@/lib/db/text";
import type { PriceQuote } from "@/lib/pricing/types";
import { sameCondition } from "@/lib/shape";
import { askedFor } from "@/lib/search/spoken";
import { MAKERS, readLine } from "@/lib/tables/line";
import type { CardLocation, Intent, ShowCardStatus } from "@/lib/types";

export interface Shape { grader: string; grade: string; condition: string }
export const NO_SHAPE: Shape = { grader: "", grade: "", condition: "" };
export const isSaid = (s: Shape) => Boolean(s.grade || s.condition);
export const isSlab = (s: Shape) => Boolean(s.grader.trim() || s.grade.trim());
/** "PSA 9", "LP", "" while nobody has said. */
export const shapeWord = (s: Shape) => (isSlab(s) ? `${s.grader} ${s.grade}`.trim() : s.condition.trim());
const sameShape = (a: Shape, b: Shape) => normalizeText(shapeWord(a)) === normalizeText(shapeWord(b)) || (!isSlab(a) && !isSlab(b) && sameCondition(a.condition, b.condition));

/** A card in a case here, from the database or from the phone's copy. */
export type HallCard = PrintedCard & { show_card_id: number; show_vendor_id: number; vendor_name: string; booth: string; status: ShowCardStatus; location: CardLocation; intent: Intent; /** Read again: its name was a whole line. */ line?: true };

/** What was typed, without the shape of the card and without the words people say around it. */
export function readOffer(text: string): { words: string; shape: Shape } {
  const r = readLine(askedFor(text));
  return { words: [r.year, r.name, r.card_number].filter(Boolean).join(" "), shape: { grader: r.grader, grade: r.grade, condition: r.condition } };
}

export interface OfferPick { /** Any listing with this printing. */ of: number; name: string; line: string }
/** "None of these": it is a card nobody has listed. */
export const NONE = -1;
export const MOST_PICKS = 8;
const plainKey = (c: PrintedCard) => [c.name, c.set_name, c.card_number, c.variant].map(normalizeText).join("|");
export const cardKey = (c: PrintedCard) => printingOf(c)?.key ?? `=${plainKey(c)}`;
/** "Topps Nolan Ryan rookie", 1968, no set: typed as one line once, and its maker is still part of its name. */
const isLine = (c: HallCard) => c.line === true || (!c.set_name && MAKERS.test(c.name));
const wordsOf = (text: string) => new Set(normalizeText(text).split(" ").filter((w) => w && w !== "rookie" && w !== "rc"));
const within = (a: ReadonlySet<string>, b: ReadonlySet<string>) => [...a].every((w) => b.has(w));
/** The same card. One that is still a whole line says less, and is a copy of the one with the same name, set and year. */
export function isSame(a: HallCard, b: HallCard): boolean {
  if (cardKey(a) === cardKey(b)) return true;
  if (isLine(a) === isLine(b) || a.year !== b.year) return false;
  const x = wordsOf(`${a.name} ${a.set_name}`), y = wordsOf(`${b.name} ${b.set_name}`);
  return x.size === y.size && within(x, y);
}
/** What was typed says all that this whole line says: then its name is no better. */
export const saysAsMuch = (typed: string, c: HallCard) => isLine(c) && within(wordsOf(`${c.name} ${c.set_name} ${c.year ?? ""}`), wordsOf(typed));
const pickOf = (c: HallCard): OfferPick => ({ of: c.show_card_id, name: c.name, line: cardSetLine(c) });

export interface Which<C> { /** Null: not known, or not yet. */ card: C | null; picks: OfferPick[]; /** More than can be listed. */ more: boolean }
/**
 * Which card somebody means by `words`, among the listed ones that these words find. One card: that one. Several: they are asked. A single
 * word that is not the whole name ("charizard", and one Charizard VMAX in the hall) is asked about too, instead of taken for that one.
 */
export function whichCard<C extends HallCard>(found: readonly C[], words: string, of: number): Which<C> {
  const none: Which<C> = { card: null, picks: [], more: false };
  if (of === NONE) return none;
  const kinds = new Map<string, C>(), seen = new Set<string>();
  for (const c of found) {
    const key = cardKey(c), looks = `${normalizeText(c.name)}|${normalizeText(cardSetLine(c))}`;
    if (c.show_card_id === of) return { card: c, picks: [], more: false };
    if (kinds.has(key) || seen.has(looks)) continue;
    kinds.set(key, c); seen.add(looks);
  }
  // "pikachu": the ones that are called just that before "Ash's Pikachu".
  const exact = (c: C) => Number(!` ${normalizeText(words)} `.includes(` ${normalizeText(c.name)} `));
  const all = [...kinds.values()].filter((c, _, every) => !isLine(c) || !every.some((x) => !isLine(x) && isSame(x, c))).sort((a, b) => exact(a) - exact(b));
  if (!all.length) return none;
  if (all.length === 1 && (words.includes(" ") || normalizeText(all[0].name) === normalizeText(words))) return { card: all[0], picks: [], more: false };
  return { card: null, picks: all.slice(0, MOST_PICKS).map(pickOf), more: all.length > MOST_PICKS };
}

const isThere = (c: HallCard) => c.status === "available" || c.status === "reserved";
export interface OtherTable { booth: string; vendor: string; shape: string; held: boolean; /** Only to look at. */ see?: true }
export const SHOWN_TABLES = 3;
/** Other tables that have this card with them. `n`: to sell or trade. `see`: those that only show one, after the others. */
export function otherTables(same: readonly HallCard[], me: number): OfferAnswer["tables"] {
  const by = new Map<number, HallCard>(), rank = (c: HallCard) => (c.intent === "pc" ? 2 : Number(c.status === "reserved"));
  for (const c of same) {
    if (c.show_vendor_id === me || !isThere(c) || c.location === "off_site") continue;
    const had = by.get(c.show_vendor_id);
    if (!had || rank(c) < rank(had)) by.set(c.show_vendor_id, c);
  }
  const list = [...by.values()].sort((a, b) => rank(a) - rank(b) || a.booth.localeCompare(b.booth, "en", { numeric: true }) || a.show_vendor_id - b.show_vendor_id);
  const see = list.filter((c) => c.intent === "pc").length;
  return { n: list.length - see, list: list.slice(0, SHOWN_TABLES).map((c) => ({ booth: c.booth.trim(), vendor: c.vendor_name, shape: shapeWord(c), held: c.status === "reserved", ...(c.intent === "pc" && { see: true as const }) })), ...(see && { see }) };
}
/** The vendor's own ones. `id`: the entry in this case, 0 for one that is in no case here. */
export interface OwnOne { id: number; shape: string; at: CardLocation | "" }
export const ownHere = (same: readonly HallCard[], me: number): OwnOne[] =>
  same.filter((c) => c.show_vendor_id === me && isThere(c)).map((c) => ({ id: c.show_card_id, shape: shapeWord(c), at: c.location }));

/** Listed copies in the order in which their market reference says something about the one in the hand. The first is one like it, if there is one. */
export function likeIt<C extends HallCard>(same: readonly C[], shape: Shape): C[] {
  const far = (c: HallCard) => (sameShape(c, shape) ? 0 : isSlab(c) === isSlab(shape) ? 1 : 2);
  return [...same].sort((a, b) => far(a) - far(b) || a.show_card_id - b.show_card_id);
}

export interface OfferAnswer {
  /** What was asked, so that a late answer is not taken for the one to the next card. */
  q: string;
  picks: OfferPick[]; more: boolean;
  /** Null while it has to be picked. `of` 0: nobody has it listed, and these are the words that were typed. */
  card: OfferPick | null;
  /** Nobody has what was typed, and this is about what was probably meant. */
  meant: string;
  /** Different people at this show who look for it. 0: fewer than three, and that is all anybody is told. Null: not known, there is no signal. */
  people: number | null;
  /** How many of them would take it in this shape: enough to say so, or not. "": the shape is not known, or there is nobody to speak of. */
  like: "some" | "few" | "";
  next: { name: string; people: number } | null;
  tables: { n: number; list: OtherTable[]; see?: number };
  own: OwnOne[];
  /** References for a listed copy. `for`: whose they are, when that is another shape than the one in the hand. */
  market: { for: string; quotes: PriceQuote[] } | null;
  links: { source: PriceQuote["source"]; label: string; url: string }[];
  /** The doors have not opened for the first time yet: vendors among themselves, and nobody is "here". */
  early?: true;
}
export const NO_OFFER: OfferAnswer = { q: "", picks: [], more: false, card: null, meant: "", people: 0, like: "", next: null, tables: { n: 0, list: [] }, own: [], market: null, links: [] };

/** Names a question: words, choice and shape. */
export const offerKey = (words: string, of: number, s: Shape) => [normalizeText(words), of, shapeWord(s)].join("|");
