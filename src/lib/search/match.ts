// The rules of "is this card at the show?", with no database in sight, so the server (tokenClauses in src/lib/data/util.ts)
// and a phone with no signal (src/lib/pocket) give the same answer.
import { normalizeText, shortSet } from "@/lib/db/text";
import type { CardLocation, ShowCardStatus } from "@/lib/types";
import { asTyped, spansOf, type Way } from "./meaning";

/**
 * Split a free text query into search tokens in the shared normal form
 * ("Charizard #4/102 PSA-9" -> charizard, 4, 102, psa, 9; "Dončić" -> doncic; "Farfetch’d" -> farfetchd).
 */
export function tokenize(q: string | null | undefined): string[] {
  if (!q) return [];
  const tokens = shortSet(normalizeText(q)).split(" ").filter(Boolean);
  return [...new Set(tokens)].slice(0, 10);
}

/** One thing to find: text that must be there, or several ways it can be written, each a list of texts that must all be there. */
export type Needle = string | readonly Way[];
/** A search binds each text as a value, and Cloudflare allows 100. Past this many, words count only as typed. */
const MOST = 48;

/**
 * What a card's search text (cardSearchText) must contain, all of it, to match. Words match by prefix ("char" finds
 * Charizard); pure numbers must match a whole word, so "9" finds grade 9 but not 1999 or #95. A nickname, an abbreviation or a name
 * in another language matches as typed or as what it stands for (./meaning.ts).
 * Null: nothing was asked, everything matches. Empty: only punctuation was typed, nothing matches.
 */
export function searchNeedles(q: string | null | undefined): Needle[] | null {
  const tokens = tokenize(q);
  if (!tokens.length) return (q ?? "").trim() ? [] : null;
  let room = MOST - tokens.length;
  return spansOf(tokens).flatMap((s): Needle[] => {
    const typed = s.typed.map(asTyped);
    const size = s.ways.reduce((n, w) => n + w.length, 0);
    if (!size || size > room) return typed;
    room -= size;
    return [[typed, ...s.ways]];
  });
}

export function matchesNeedles(text: string, needles: readonly Needle[] | null): boolean {
  return needles === null || (needles.length > 0 && needles.every((n) => (typeof n === "string" ? text.includes(n) : n.some((way) => way.every((w) => text.includes(w))))));
}

const RANK: Record<ShowCardStatus, number> = { available: 0, reserved: 1, sold: 3, traded: 3 };
/** SQLite's NOCASE folds A to Z only and compares what is left character by character. */
const fold = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The order of inOrder() in src/lib/data/sheets.ts: available first, then reserved, then not at the show, then gone; by name inside each group. */
export function sortLikeCase<T extends { show_card_id: number; name: string; set_name: string; status: ShowCardStatus; location: CardLocation }>(cards: readonly T[]): T[] {
  return cards
    .map((card) => ({ card, rank: card.location === "off_site" ? Math.max(RANK[card.status], 2) : RANK[card.status], name: fold(card.name), set: fold(card.set_name) }))
    .sort((a, b) => a.rank - b.rank || compare(a.name, b.name) || compare(a.set, b.set) || a.card.show_card_id - b.card.show_card_id)
    .map((x) => x.card);
}
