// "water type", "fire", "Lightning Pokemon": the words. Which Pokemon that is stands in ./data/pokemon-types.ts.
import { normalizeText } from "@/lib/db/text";

const LETTERS = {
  normal: "n", fire: "f", water: "w", electric: "e", grass: "g", ice: "i", fighting: "k", poison: "p", ground: "u", flying: "y", psychic: "s", bug: "b", rock: "r", ghost: "h", dragon: "d", dark: "a", steel: "m", fairy: "q",
} as const;
export type PokemonType = keyof typeof LETTERS;
/** As the cards call them. */
const ON_CARDS: Record<string, PokemonType> = { lightning: "electric", darkness: "dark", metal: "steel" };
export const letterOf = (t: PokemonType): string => LETTERS[t];
export const isType = (s: string): s is PokemonType => Object.hasOwn(LETTERS, s);

const ANY = [...Object.keys(LETTERS), ...Object.keys(ON_CARDS)].join("|");
const ALONE = new RegExp(`^(${ANY})(?: (?:pokemons?|cards?))*$`), SAID = new RegExp(`(?:^| )(?:(${ANY}) types?|types? (${ANY}))(?= |$)`);
export interface TypeAsked { type: PokemonType; /** What was typed besides. */ q: string; /** "Water type". Not "water", which can be a word on a card. */ sure: boolean }
export function typeIn(typed: string): TypeAsked | null {
  const text = normalizeText(typed), said = SAID.exec(text), word = said ? said[1] ?? said[2] : ALONE.exec(text)?.[1];
  if (!word) return null;
  return { type: ON_CARDS[word] ?? (word as PokemonType), q: said ? text.replace(said[0], " ").replace(/(?<= |^)(?:pokemons?|cards?)(?= |$)/g, " ").replace(/\s+/g, " ").trim() : "", sure: Boolean(said) };
}
export const typeWords = (t: PokemonType) => `${t}-type Pokemon`;
