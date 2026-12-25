// The same as ./all.ts for a phone, in pieces and only when a search needs them.
import { addAsian, addSpecies, addTypes, addWords, ASIAN, has } from "./names";
import { typeIn } from "./types";

async function species() {
  if (has.species) return;
  const s = await import("@/lib/search/data/species");
  addSpecies(s.EN, [s.FR, s.DE, s.ES, s.IT]);
}
async function asian() {
  if (has.asian) return;
  const [s, a] = await Promise.all([import("@/lib/search/data/species"), import("@/lib/search/data/species-asian")]);
  addAsian(s.EN, [a.JA, a.KO, a.ZH_HANT, a.ZH_HANS]);
}
async function types() {
  if (!has.types) addTypes((await import("./data/pokemon-types")).typesOf);
}
async function words() {
  if (has.words) return;
  const [w, { wordFilter }] = await Promise.all([import("@/lib/search/data/real-words"), import("./filter")]);
  addWords(wordFilter(w.KNOWN), wordFilter(w.OTHER));
}

/**
 * What this search needs and is not there yet, or null. `nothing`: it found no card, so the names in Latin letters and the list of real
 * words are worth fetching (15 KB and 165 KB, once). A name in Japanese, Korean or Chinese is worth it at once.
 */
export function fetchFor(q: string, nothing: boolean): Promise<unknown> | null {
  const need: Promise<unknown>[] = [];
  if (ASIAN.test(q.normalize("NFKC"))) { if (!has.asian) need.push(asian()); }
  else if (nothing && typeIn(q)) { if (!has.types) need.push(types()); }
  else if (nothing && /\p{L}{3}/u.test(q)) {
    if (!has.species) need.push(species());
    if (!has.words) need.push(words());
  }
  return need.length ? Promise.all(need) : null;
}
