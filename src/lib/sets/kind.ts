// A set that only one game has says what the card is: "Prismatic Evolutions" is a Pokemon card, also when nobody wrote so.
import { placeOfSet } from "@/lib/boxes/sets";
import { speciesIn } from "@/lib/kids/species-in";
import type { Card } from "@/lib/types";

/** Names that a sports card or another game can have too. For these the name of the card has to be a Pokemon's. */
const SHARED = /^pokemon:(base set( 2)?|legendary (collection|treasures)|black and white|perfect order|(20|30)th celebration)$/;
/** The category as it stands on the card, or what its set says when there is none. "": nothing says. */
export function categoryOf(c: Pick<Card, "name" | "category" | "set_name">): string {
  if (c.category.trim() || !c.set_name.trim()) return c.category.trim();
  const { at, key } = placeOfSet({ category: "", set_name: c.set_name, year: null });
  // One word ("Platinum", "Dragon", "151") can be anything.
  return at > 0 && ((key.includes(" ") && !SHARED.test(key)) || /\bpok[eé]mon\b/i.test(c.set_name) || speciesIn(c.name) > 0) ? "Pokemon" : "";
}
