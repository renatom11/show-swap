// The last thing that is tried, when nothing else understood a search: the name of a card that is here, somewhere in what was typed. "Charizard,
// what can I get for 30 dollars?" No patterns: whole words, held against the names on the cards of this hall. Pure text.
import { normalizeText } from "@/lib/db/text";
import { speciesNames } from "./names";
import { POLITE, SAID } from "./spoken";
import { BRANDS } from "./words";

/** Small words that also stand in names: "Mew and Mewtwo", "Force of Will". */
const JOINING = new Set("a an and the of for in with from to by it this that".split(" "));
const TALK = new Set("she he they we his her their what which who how why when where about loves likes love like wants turning turns old said says tell show if so but was".split(" "));
/** Somebody is talking, and not typing what is printed on a card: "charizard base set psa 3" is a card that is not here. */
const isTalk = (words: readonly string[]) => words.some((w) => !JOINING.has(w) && (TALK.has(w) || POLITE.has(w) || SAID.has(w)));
const MOST = 4;
const ON_CARDS = new Set(`${BRANDS} rookie auto autograph psa bgs cgc sgc holo foil refractor edition promo jersey patch parallel sealed booster`.split(" "));

/**
 * Five words or more that nothing here understood, and that are no card either: a person said something. Not "2018 Topps Update Ronald Acuna": a year, a
 * brand, a Pokemon or a word from the names here says that it is a card which nobody has.
 */
export function isSentence(typed: string, names: readonly string[]): boolean {
  const all = normalizeText(typed).split(" ").filter(Boolean);
  if (all.length < 5) return false;
  const species = new Set(speciesNames());
  if (all.some((w) => species.has(w) || ON_CARDS.has(w))) return false;
  if (isTalk(all)) return true;
  const known = new Set(names.flatMap((n) => n.split(" ")));
  return !all.some((w) => /\d/.test(w) || (w.length > 3 && known.has(w)));
}

/**
 * The names in what was typed, in that order. `sure`: that is what they are after. `maybe`: worth a button and no more, because the name is also a
 * word ("Mew", "Will", "Lance") or because the rest says which card of that name. `left`: what was not understood. `names`: in normal form.
 */
export function namesIn(typed: string, left: string, names: readonly string[]): { sure: string[]; maybe: string[] } {
  const text = ` ${normalizeText(typed)} `, species = new Set(speciesNames()), hits = new Map<string, { at: number; end: number; sure: boolean }>();
  for (const name of names) {
    const at = name.length < 3 ? -1 : text.indexOf(` ${name} `), words = at < 0 ? [] : name.split(" ");
    if (at < 0 || !/\p{L}/u.test(name) || words.every((w) => POLITE.has(w) || SAID.has(w) || TALK.has(w))) continue;
    hits.set(name, { at, end: at + name.length, sure: species.has(name) || (words.length > 1 && words.some((w) => /\p{L}{4}/u.test(w))) });
  }
  // "Charizards", "Pikachu's".
  for (const m of text.matchAll(/[a-z]{4,}/g)) {
    const name = species.has(m[0]) ? m[0] : m[0].replace(/s$/, "");
    if (species.has(name) && !hits.has(name)) hits.set(name, { at: m.index - 1, end: m.index - 1 + m[0].length, sure: true });
  }
  // The longest name counts: "Charizard ex", and not Charizard as well.
  const kept: { name: string; at: number; end: number; sure: boolean }[] = [];
  for (const [name, h] of [...hits].sort((a, b) => b[0].length - a[0].length)) if (!kept.some((k) => h.at < k.end && h.end > k.at)) kept.push({ name, ...h });
  const list = kept.sort((a, b) => a.at - b.at), sure = list.filter((k) => k.sure).slice(0, MOST).map((k) => k.name);
  return sure.length && isTalk(normalizeText(left).split(" ")) ? { sure, maybe: [] } : { sure: [], maybe: sure.length ? sure : list.slice(0, MOST).map((k) => k.name) };
}
