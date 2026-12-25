// Which Pokemon a card shows. By itself, without what a child sees of it: search needs only this (src/lib/search/data/pokemon-types.ts).
import { normalizeText } from "@/lib/db/text";
import { EN } from "@/lib/search/data/species";

let byName: Map<string, number> | null = null;
let names: string[] = [];
function load(): Map<string, number> {
  if (!byName) {
    names = EN.split("|");
    byName = new Map(names.map((n, i) => [normalizeText(n), i + 1]));
  }
  return byName;
}
export const speciesName = (id: number): string => { load(); return names[id - 1]; };
/** The number of the Pokemon in a card's name: "Dark Charizard", "Team Rocket's Mewtwo ex", "Mr. Mime". 0: none. The first of several. */
export function speciesIn(name: string): number {
  const by = load(), words = normalizeText(name).split(" ");
  for (let i = 0; i < words.length; i++) for (let n = Math.min(3, words.length - i); n > 0; n--) {
    const id = by.get(words.slice(i, i + n).join(" "));
    if (id) return id;
  }
  return 0;
}
