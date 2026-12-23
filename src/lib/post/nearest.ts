// A card in the picture has gone. What does the same vendor still have that comes closest?
import { normalizeText } from "@/lib/db/text";
import type { Card } from "@/lib/types";

export type LikeCard = Pick<Card, "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade" | "category">;
const FILLER = new Set(["the", "of", "and", "dark", "light", "shining", "crystal", "v", "vmax", "vstar", "ex", "gx", "jr", "sr", "ii", "iii"]);
const words = (s: string) => normalizeText(s).split(" ").filter((w) => w && !FILLER.has(w));

export interface Nearest<C> { card: C; /** "another Gengar", "also from Fossil" */ how: string }
/** Null when nothing is like it: then the whole case is a better answer than something far off. */
export function nearest<C extends LikeCard>(gone: LikeCard, have: readonly C[]): Nearest<C> | null {
  const name = words(gone.name), set = normalizeText(gone.set_name);
  // Two people who share a first name are not alike, so the last word has to agree.
  const person = !/pok|magic|yu-?gi|lorcana|one ?piece/i.test(gone.category);
  let best: Nearest<C> | null = null, most = 0;
  for (const c of have) {
    if (normalizeText(c.category) !== normalizeText(gone.category)) continue;
    const other = words(c.name);
    const same = name.length > 0 && name.join(" ") === other.join(" ");
    const part = !same && !person && name.some((w) => w.length > 2 && other.includes(w));
    const sameSet = Boolean(set) && normalizeText(c.set_name) === set;
    if (!same && !part && !sameSet) continue;
    const score = (same ? 6 : part ? 4 : 0) + (sameSet ? 2 : 0) + (c.card_number === gone.card_number && sameSet ? 1.5 : 0) + (Boolean(c.grader) === Boolean(gone.grader) ? 0.5 : 0)
      + (normalizeText(c.variant) === normalizeText(gone.variant) ? 0.6 : 0) + (gone.year && c.year ? Math.max(0, 0.5 - Math.abs(c.year - gone.year) * 0.05) : 0);
    if (score > most) { most = score; best = { card: c, how: normalizeText(c.name) === normalizeText(gone.name) ? `another ${gone.name}` : same || part ? "the closest to it" : `also from ${c.set_name}` }; }
  }
  return best;
}
