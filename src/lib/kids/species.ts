// Which Pokemon a card shows, and what a child sees of it. On the server only: the names are in ../search/data/species.
import { normalizeText } from "@/lib/db/text";
import { EN } from "@/lib/search/data/species";
import { ANIMAL, FROM, ODD, TYPE } from "./species-data";

export interface Species { id: number; name: string; type: string; animal: string; /** What it grows from. 0: nothing. */ from: number }

let byName: Map<string, number> | null = null;
let names: string[] = [];
const odd = new Map(ODD.split(",").map((x) => x.split(":").map(Number) as [number, number]));

function load(): Map<string, number> {
  if (!byName) {
    names = EN.split("|");
    byName = new Map(names.map((n, i) => [normalizeText(n), i + 1]));
  }
  return byName;
}
export function speciesOf(id: number): Species {
  load();
  const i = id - 1, back = FROM[i];
  return { id, name: names[i], type: TYPE[i], animal: ANIMAL[i], from: back === "x" ? odd.get(id)! : back === "0" ? 0 : id - Number(back) };
}
/** The number of the Pokemon in a card's name: "Dark Charizard", "Team Rocket's Mewtwo ex", "Mr. Mime". 0: none. The first of several. */
export function speciesIn(name: string): number {
  const by = load(), words = normalizeText(name).split(" ");
  for (let i = 0; i < words.length; i++) for (let n = Math.min(3, words.length - i); n > 0; n--) {
    const id = by.get(words.slice(i, i + n).join(" "));
    if (id) return id;
  }
  return 0;
}
