// A typed line as a whole card, with the name of a Pokemon set taken out of it too: "greninja ex twilight masquerade 198/167 nm". Used by the
// quick table, a pasted list, the form's one line, and by the import when it looks for a card that was saved before lines were read this way.
import { set151 } from "@/lib/importers/normalize";
import { norm } from "@/lib/pricing/cardtext";
import { thingOfLine } from "@/lib/sell/kinds";
import { isNonSport } from "./nonsport";
import { readCard, type CardLine, type TypedCard } from "./line";

/** The set, where the name ends or begins with one: "Lugia Neo Genesis". */
export function splitSet(name: string, pokemon: boolean): Pick<CardLine, "name" | "set_name"> {
  const words = name.split(" ");
  if (!pokemon || words.length < 2) return { name, set_name: "" };
  if (/^base$/i.test(words[words.length - 1])) return { name: words.slice(0, -1).join(" "), set_name: "Base Set" };
  const set = thingOfLine("", name).setName, is = (part: string[]) => norm(part.join(" ")) === set;
  for (let i = 1; set && i < words.length; i++) if (is(words.slice(i))) return { name: words.slice(0, i).join(" "), set_name: words.slice(i).join(" ") };
  // "Deoxys ex" and "Team Rocket Mewtwo" are names.
  if (!/^(team rocket|mega evolution)\b/i.test(name)) for (let i = 2; set && i < words.length; i++) if (is(words.slice(0, i))) return { name: words.slice(i).join(" "), set_name: words.slice(0, i).join(" ") };
  return { name, set_name: "" };
}

/** `category`: what the show knows about the card, for a caller that can ask. Without it, what the words themselves say: "", "Pokemon" or "Non-sport". */
export function readWhole(text: string, max?: number, category = ""): TypedCard & { category: string } {
  const card = readCard(text, max), other = !category && isNonSport(text), rest = !other && !card.set_name && (!category || category === "Pokemon") ? set151(card.name, card.card_number) : null;
  if (rest) return { ...card, name: rest, set_name: "151", category: "Pokemon" };
  const pokemon = category ? category === "Pokemon" : !other && !card.set_name && Boolean(thingOfLine("", card.name).kinds[0]?.startsWith("pokemon"));
  return { ...card, ...(card.set_name ? {} : splitSet(card.name, pokemon)), category: category || (other ? "Non-sport" : pokemon ? "Pokemon" : "") };
}
