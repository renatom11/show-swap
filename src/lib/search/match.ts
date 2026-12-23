// The rules of "is this card at the show?", with no database in sight, so the server (tokenClauses in src/lib/data/util.ts)
// and a phone with no signal (src/lib/pocket) give the same answer.
import { normalizeText } from "@/lib/db/text";
import type { ShowCardStatus } from "@/lib/types";

/**
 * Split a free text query into search tokens in the shared normal form
 * ("Charizard #4/102 PSA-9" -> charizard, 4, 102, psa, 9; "Dončić" -> doncic; "Farfetch’d" -> farfetchd).
 */
export function tokenize(q: string | null | undefined): string[] {
  if (!q) return [];
  const tokens = normalizeText(q).split(" ").filter(Boolean);
  return [...new Set(tokens)].slice(0, 10);
}

/**
 * What a card's search text (cardSearchText) must contain, all of it, to match. Words match by prefix ("char" finds
 * Charizard); pure numbers must match a whole word, so "9" finds grade 9 but not 1999 or #95.
 * Null: nothing was asked, everything matches. Empty: only punctuation was typed, nothing matches.
 */
export function searchNeedles(q: string | null | undefined): string[] | null {
  const tokens = tokenize(q);
  if (!tokens.length) return (q ?? "").trim() ? [] : null;
  return tokens.map((t) => (/^\d+(\.\d+)?$/.test(t) ? ` ${t} ` : ` ${t}`));
}

export function matchesNeedles(text: string, needles: readonly string[] | null): boolean {
  return needles === null || (needles.length > 0 && needles.every((n) => text.includes(n)));
}

const RANK: Record<ShowCardStatus, number> = { available: 0, reserved: 1, sold: 2, traded: 2 };
/** SQLite's NOCASE folds A to Z only and compares what is left character by character. */
const fold = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The order of CASE_ORDER in src/lib/data/case.ts: available first, then reserved, then gone; by name inside each group. */
export function sortLikeCase<T extends { show_card_id: number; name: string; set_name: string; status: ShowCardStatus }>(cards: readonly T[]): T[] {
  return cards
    .map((card) => ({ card, rank: RANK[card.status], name: fold(card.name), set: fold(card.set_name) }))
    .sort((a, b) => a.rank - b.rank || compare(a.name, b.name) || compare(a.set, b.set) || a.card.show_card_id - b.card.show_card_id)
    .map((x) => x.card);
}
