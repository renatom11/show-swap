// How many of what a pasted list asks for lie in My cards already (src/lib/data/own-free.ts says which cards those are). Pure.
import type { WantForm } from "@/lib/types";

/** A card in My cards, how many of it are free, and whether it is a slab. */
export type Own = [card: number, n: number, slab: 0 | 1, /** In their case for others to take: counted only when they say so. */ sale?: 1];
export interface OwnLine { id: number; query: string; whom: string; copies: number; form: WantForm }
/** By line, how many of it they have. `sale`: with what is in their case for sale or trade. No copy counts for two lines, and a line for somebody else is left alone. */
export function haveOf(lines: readonly OwnLine[], own: Readonly<Record<string, readonly Own[]>>, sale = false): Map<number, number> {
  const left = new Map<number, number>(), out = new Map<number, number>();
  const fits = lines.filter((l) => !l.whom.trim()).map((l) => ({ l, cards: (own[l.query] ?? []).filter(([, , slab, forSale]) => (sale || !forSale) && (l.form === "any" || (l.form === "graded") === Boolean(slab))) })).filter((x) => x.cards.length);
  for (const { cards } of fits) cards.sort((a, b) => (a[3] ?? 0) - (b[3] ?? 0));
  for (const { cards } of fits) for (const [card, n] of cards) left.set(card, n);
  // The line that says most about its card is served first: "Counterspell (MMQ)" before "Counterspell".
  for (const { l, cards } of fits.sort((a, b) => a.cards.length - b.cards.length || b.l.query.length - a.l.query.length)) {
    let need = l.copies;
    for (const [card] of cards) { const n = Math.min(need, left.get(card)!); need -= n; left.set(card, left.get(card)! - n); }
    if (need < l.copies) out.set(l.id, l.copies - need);
  }
  return out;
}
