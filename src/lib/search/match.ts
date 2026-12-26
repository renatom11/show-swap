// The rules of "is this card at the show?", with no database in sight, so the server (tokenClauses in src/lib/data/util.ts)
// and a phone with no signal (src/lib/pocket) give the same answer.
import { normalizeText, shortSet } from "@/lib/db/text";
import type { CardLocation, ShowCardStatus } from "@/lib/types";
import { KEPT_AS } from "./words";
import { asTyped, decadeOf, spansOf, yearWays, type Span, type Way } from "./meaning";
import { speciesNames } from "./names";

/**
 * Split a free text query into search tokens in the shared normal form
 * ("Charizard #4/102 PSA-9" -> charizard, 4, 102, psa, 9; "Dončić" -> doncic; "Farfetch’d" -> farfetchd).
 */
export function tokenize(q: string | null | undefined): string[] {
  if (!q) return [];
  const tokens = shortSet(normalizeText(q)).split(" ").filter(Boolean);
  return [...new Set(tokens)].slice(0, 10);
}

/** "2x Pikachu 58/102", "Wemby Prizm #136 x2": how many somebody wants is on no card. */
function uncounted(tokens: string[]): string[] {
  const rest = tokens.filter((t, i) => !/^(?:\d{1,2}x|x\d{1,2})$/.test(t) && !(i < 2 && /^\d$/.test(tokens[0]) && tokens[1] === "x"));
  return rest.length ? rest : tokens;
}

/** One thing to find: text that must be there, or several ways it can be written, each a list of texts that must all be there. */
export type Needle = string | readonly Way[];
/** A search binds each text as a value, and Cloudflare allows 100. Past this many, words count only as typed. */
const MOST = 48;

/** "A pikachu", as a child says it. "A.J. Brown" and "A-Rod" have no space there. */
const ARTICLE = /^\s*(?:an?|the|une?)\s+\p{L}/iu;
/**
 * Without the article, which would have to begin a word on the card like any other: "a pikachu" was the one Pikachu with "Alternate" on it. "A Rod" and
 * "The Great One" are names (./words.ts), and "A J Brown" has initials. What comes after it is a whole word then, or stands on a card that has the article
 * too: "The Rock" is not every Rocket.
 */
function bare(q: string, spans: Span[]): { spans: Span[]; first?: Way[] } {
  const [article, next] = spans;
  if (!next || !ARTICLE.test(q) || article.typed.length > 1 || article.ways.length || !/^\p{L}{2}/u.test(next.typed[0])) return { spans };
  const [w] = next.typed, rest = spans.slice(1);
  return next.ways.length || speciesNames().includes(w) ? { spans: rest } : { spans: rest, first: [[` ${w} `], [` ${w}s `], [` ${article.typed[0]} `, ` ${w}`]] };
}

/** "A Charizard" as it is said back: "Charizard". */
export function plainName(q: string): string {
  const all = spansOf(tokenize(q)), { spans, first } = bare(q, all);
  return first || spans === all ? q : q.replace(/^\s*\S+\s+/, "");
}

const twoDigits = (q: string, before: RegExp) => new Set([...q.matchAll(before)].map((m) => m[1]));
/** "#57" is a number, and "'89" a year. */
const numbered = (q: string) => twoDigits(q, /#\s*(\d\d)(?!\d)/g), dated = (q: string) => twoDigits(q, /(?<![\p{L}\d])['\u2018\u2019\u201B`\u00B4](\d\d)(?![\p{L}\d])/gu);
/** "“Raw”" is that word on the card and no loose card. */
const quoted = (q: string) => new Set([...q.matchAll(/["\u201C\u201E]([\p{L}\d]+)["\u201C\u201D]/gu)].map((m) => normalizeText(m[1])));
const inQuotes = (q: string, which: (word: string) => boolean): string => q.replace(/(?<![\p{L}\d"\u201C\u201E'\u2019])[\p{L}\d]+(?![\p{L}\d"\u201D'\u2019])/gu, (w) => (which(normalizeText(w)) ? `"${w}"` : w));
/** Read for what they say of a card (./wishes.ts): "80s", "graded". The same search for only the words themselves; null where there is none. */
export function wishAsPrinted(q: string): string | null {
  const only = inQuotes(q.replace(/(?<=\d0)['\u2019](?=s\b)/gi, ""), (w) => decadeOf(w) !== null || /^(?:graded|slab|slabs|slabbed)$/.test(w));
  return only === q ? null : only;
}

/**
 * The words that can be printed on a card and also say something about it, as only what is printed: number 89 before the year 1989, and "Mint" in the
 * name of a set before a card in mint condition. Null where there are none in the search.
 */
export function asPrinted(q: string): string | null {
  if (q.includes(EITHER)) return null;
  const words = inQuotes(q, (w) => Object.hasOwn(KEPT_AS, w));
  return asNumber(words) ?? (words === q ? null : words);
}
/** "Griffey 89" as a search for number 89 alone, or null where nothing in it is also a year: those cards come before the ones of 1989. */
export function asNumber(q: string): string | null {
  if (!/\d\d/.test(q) || q.includes(EITHER)) return null;
  const no = numbered(q), at = dated(q), year = spansOf(uncounted(tokenize(q))).find((s) => s.year && !no.has(s.typed[0]) && !at.has(s.typed[0]));
  return year ? q.replace(new RegExp(`(?<![\\d#])${year.typed[0]}(?!\\d)`), "#$&") : null;
}

/**
 * What a card's search text (cardSearchText) must contain, all of it, to match. Words match by prefix ("char" finds
 * Charizard); pure numbers must match a whole word, so "9" finds grade 9 but not 1999 or #95. A nickname, an abbreviation or a name
 * in another language matches as typed or as what it stands for (./meaning.ts).
 * Null: nothing was asked, everything matches. Empty: only punctuation was typed, nothing matches.
 */
export function searchNeedles(q: string | null | undefined): Needle[] | null {
  if (q?.startsWith(WHOLE)) return searchNeedles(q.slice(1))?.map((n) => (typeof n === "string" ? wholeWord(n) : n.map((way, i) => (i ? way : way.map(wholeWord))))) ?? null;
  if (q?.includes(EITHER)) return [eitherOf(partsOf(q))];
  const tokens = uncounted(tokenize(q));
  if (!tokens.length) return (q ?? "").trim() ? [] : null;
  let room = MOST - tokens.length;
  const { spans, first } = bare(q ?? "", spansOf(tokens)), no = numbered(q ?? ""), at = dated(q ?? ""), only = quoted(q ?? "");
  return spans.flatMap((s, i): Needle[] => {
    if (first && i === 0) return [first];
    // "Slabs" alone is a shop.
    if (s.typed.every((t) => only.has(t)) || (spans.length === 1 && /^slab/.test(s.typed[0]))) return s.typed.map(asTyped);
    if (s.typed.length === 1 && at.has(s.typed[0])) return [yearWays(s.typed[0])];
    if (s.year && no.has(s.typed[0])) return s.typed.map(asTyped);
    const typed = s.typed.map(asTyped);
    const size = s.ways.reduce((n, w) => n + w.length, 0);
    if (!size || size > room) return typed;
    room -= size;
    return [[typed, ...s.ways]];
  });
}

/** In front of a search whose words are written out, as an export of a game does: "Swamp" does not begin "Swampert". Nobody can type it into a box. */
export const WHOLE = "\r";
/** "Holo" is on a card that says "Holofoil", and so on: words that no name is told by. */
const LOOSE = /^ (?:holo|foil|rev|reverse|full|alt|art|promo|1st)$/;
const wholeWord = (n: string): string => (n.endsWith(" ") || LOOSE.test(n) ? n : `${n} `);

/** Between two searches that are one: the cards of any of them. Nobody can type it into a box. Made in ./either.ts. */
export const EITHER = "\n";
export const partsOf = (q: string | undefined): string[] => (q?.includes(EITHER) ? q.split(EITHER) : []);
/** Searches whose cards come first (inTurn): each of the two, or the one that takes "89" for a number and "mint" for a word on the card. */
export const firstOf = (q: string | undefined): string[] => { const n = q ? asPrinted(q) : null; return n ? [n] : partsOf(q); };
function eitherOf(parts: readonly string[]): Way[] {
  return parts.flatMap((part): Way[] => {
    const all = searchNeedles(part) ?? [], typed = tokenize(part).map(asTyped);
    if (!all.length) return [];
    const ways = all.reduce<Way[]>((sofar, n) => (sofar.length > MOST ? sofar : sofar.flatMap((w) => (typeof n === "string" ? [[...w, n]] : n.map((x) => [...w, ...x])))), [[]]);
    return ways.reduce((n, w) => n + w.length, 0) > MOST / parts.length ? [typed] : ways;
  });
}

export function matchesNeedles(text: string, needles: readonly Needle[] | null): boolean {
  return needles === null || (needles.length > 0 && needles.every((n) => (typeof n === "string" ? text.includes(n) : n.some((way) => way.every((w) => text.includes(w))))));
}

const RANK: Record<ShowCardStatus, number> = { available: 0, reserved: 1, sold: 3, traded: 3 };
const rankOf = (c: { status: ShowCardStatus; location: CardLocation }) => (c.location === "off_site" ? Math.max(RANK[c.status], 2) : RANK[c.status]);
/** For somebody who asked for two things: a card of each in turn, so that both are on the first page. A card of both comes first, and what is gone still after what is there. */
export function inTurn<T extends { status: ShowCardStatus; location: CardLocation }>(cards: readonly T[], parts: readonly ((c: T) => boolean)[]): T[] {
  const piles = new Map<number, T[][]>();
  for (const c of cards) {
    const r = rankOf(c) * 2 + Number(!parts.every((is) => is(c))), at = Math.max(0, parts.findIndex((is) => is(c)));
    if (!piles.has(r)) piles.set(r, parts.map(() => []));
    piles.get(r)![at].push(c);
  }
  return [...piles.keys()].sort((a, b) => a - b).flatMap((r) => { const p = piles.get(r)!; return Array.from({ length: Math.max(...p.map((x) => x.length)) }, (_, i) => p.flatMap((x) => x.slice(i, i + 1))).flat(); });
}
/** SQLite's NOCASE folds A to Z only and compares what is left character by character. */
const fold = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The order of inOrder() in src/lib/data/sheets.ts: available first, then reserved, then not at the show, then gone; by name inside each group. */
export function sortLikeCase<T extends { show_card_id: number; name: string; set_name: string; status: ShowCardStatus; location: CardLocation }>(cards: readonly T[]): T[] {
  return cards
    .map((card) => ({ card, rank: rankOf(card), name: fold(card.name), set: fold(card.set_name) }))
    .sort((a, b) => a.rank - b.rank || compare(a.name, b.name) || compare(a.set, b.set) || a.card.show_card_id - b.card.show_card_id)
    .map((x) => x.card);
}
