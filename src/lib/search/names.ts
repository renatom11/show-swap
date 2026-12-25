// Pokemon names in other languages, and the words that exist. Both are too big for ordinary pages, so they come in from outside: the
// server has them from the start (./all.ts), a phone fetches them when a search needs them (./load.ts). Until then a search works
// without them. This module only holds what has arrived.
import { normalizeText } from "@/lib/db/text";

/** One spelling to look a name up by. normalizeText takes Korean apart; this puts it back together. */
export const nameKey = (normal: string) => (/^[\x00-\x7f]*$/.test(normal) ? normal : normal.normalize("NFC"));

const foreign = new Map<string, string[]>();
/** The first word of names of more than one. */
const starts = new Set<string>();
let asian: string[] = [];
let english: string[] = [];
let known: ((word: string) => boolean) | null = null;
let other: ((word: string) => boolean) | null = null;

export const has = { species: false, asian: false, words: false, types: false };
export const ASIAN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u1100-\u11ff]/;

/** `lists`: names in Pokedex order, separated by "|"; empty where the English name is used. */
function add(en: string, lists: readonly string[]): string[] {
  const proper = en.split("|").map(normalizeText);
  const added: string[] = [];
  for (const list of lists) {
    list.split("|").forEach((n, i) => {
      const key = n && nameKey(normalizeText(n));
      if (!key) return;
      const have = foreign.get(key);
      if (!have) { foreign.set(key, [proper[i]]); added.push(key); }
      else if (!have.includes(proper[i])) have.push(proper[i]);
      const space = key.indexOf(" ");
      if (space > 0) starts.add(key.slice(0, space));
    });
  }
  return added;
}
export function addSpecies(en: string, lists: readonly string[]): void {
  if (has.species) return;
  add(en, lists);
  english = [...new Set(en.split("|").map(normalizeText).filter((n) => /^[a-z]{4,}$/.test(n)))];
  has.species = true;
}
export function addAsian(en: string, lists: readonly string[]): void {
  if (has.asian) return;
  asian = add(en, lists);
  has.asian = true;
}
export function addWords(isKnown: (word: string) => boolean, isOther: (word: string) => boolean): void {
  [known, other] = [isKnown, isOther];
  has.words = true;
}

/** The English names for a whole name in another language, in normal form. */
export const inEnglish = (key: string): readonly string[] | undefined => foreign.get(key);
export const startsName = (word: string) => starts.has(word);
/** For a name that is still being typed. Nothing when it could be many. */
export function beginning(key: string): readonly string[] | undefined {
  if (key.length < 3) return undefined;
  const all = new Set(asian.filter((n) => n.startsWith(key)).flatMap((n) => foreign.get(n)!));
  return all.size && all.size <= 3 ? [...all] : undefined;
}

let types: (name: string) => string = () => "";
export function addTypes(of: (name: string) => string): void {
  types = of;
  has.types = true;
}
/** Whether a card with this name shows a Pokemon of that type (a letter, ./types.ts). Never, while the list is not there. */
export const isOfType = (name: string, letter: string): boolean => types(name).includes(letter);

export const speciesNames = (): readonly string[] => english;
/**
 * "known": a first name, a player, a Pokemon or a name on some card. "other": anybody's surname or an English word.
 * "unsure" while the list is not there, and then nothing is corrected.
 */
export function standing(word: string): "known" | "other" | "none" | "unsure" {
  if (!known || !other) return "unsure";
  return known(word) || foreign.has(word) || english.includes(word) ? "known" : other(word) ? "other" : "none";
}
