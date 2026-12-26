// Packs, team bags and lots: they are listed like cards, and nobody calls them that. Pure.
/** Sealed ones are no box to dig through, and "Black Lotus Box Topper" is a card. */
export const SEALED = /\b(?:(?:wax|cello|rack|hobby|booster|blister|blaster|mega|jumbo|fat|sealed|unopened|retail|foil)\s+(?:packs?|box(?:es)?|cases?)|packs|team (?:bag|set)s?|(?:complete|factory) sets?|elite trainer box(?:es)?|etbs?)\b|\b(?:pack|lot)$|^lot of\b/i;
/** "3 packs", "1 bag": what a search found, when all of it is such. Otherwise they are cards. */
export function foundWord(all: readonly { name: string; card_number: string; grade: string }[]): "card" | "pack" | "bag" | "item" {
  if (!all.length || !all.every((c) => SEALED.test(c.name) && !c.card_number && !c.grade)) return "card";
  const is = (word: RegExp) => all.every((c) => word.test(c.name));
  return is(/\bpacks?\b/i) ? "pack" : is(/\bbags?\b/i) ? "bag" : "item";
}
