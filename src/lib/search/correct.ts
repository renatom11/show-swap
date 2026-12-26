// Slips of the thumb. Asked only when a search found nothing, exact answers always win, and what comes out is a guess: whoever shows it
// says so ("Nothing for “charzard”. Showing Charizard.") with a way back.
//
// It is careful in one direction. A word is only read as another when that other word is on a card in the same place, when nothing else is
// as close, and when the word typed is not a word itself:
//   - Numbers, grades and cert numbers are never touched, nor any word with a digit in it.
//   - First names, players, Pokemon and names on cards (standing "known") stay as they are: Jordon is not Jordan, Beth is not Seth.
//   - Anybody's surname or an English word (standing "other") is only read as a player's next to another part of that player's name:
//     "tom bradey" is Tom Brady. Alone only when it sounds the same: "bradey" and "griffy" are, "jovic" is not Jokic.
//   - A first name that sounds the same, next to the whole surname, is the one who is here: "Isaiah Thomas" where only Isiah is.
import { normalizeText } from "@/lib/db/text";
import { edits } from "./edits";
import { matchesNeedles, searchNeedles, tokenize } from "./match";
import { decadeOf, isSetCode, spansOf } from "./meaning";
import { speciesNames, standing } from "./names";
import { askedFor } from "./spoken";
import { BRANDS, KEPT_AS, LEAGUES, MISSPELLED } from "./words";

export interface Scope {
  /** Names of cards and of sets in normal form, each once. */
  names: readonly string[];
  /** Every word on those cards that a word may be corrected to: names, sets and variants. */
  words: ReadonlySet<string>;
  /** Whether a search finds a card here. */
  finds(q: string): boolean;
}
export interface Meant {
  /** The search with the slip put right, in small letters. */
  q: string;
  /** False: the name is certain (a Pokemon), and no card here has it either. */
  found: boolean;
  /** Words that no card here has, or none together with the others: they were left out. */
  odd?: readonly string[];
}

const LETTERS = /^[a-z]+$/;
/** A Map: "constructor" is in every plain object. */
const SLIPS = new Map(Object.entries(MISSPELLED));
/** Shorter words have too many neighbours. */
const SHORTEST = 4;
/** More guesses than this in one search is a different search. */
const MOST_SLIPS = 3;
const MOST_TRIES = 6;

const allowed = (typed: string, word: string) => (typed.length < SHORTEST || word.length < SHORTEST ? 0 : typed.length >= 7 && word.length >= 8 ? 2 : 1);
/** The first letter is hardly ever the wrong one, but it can be swapped with the second. */
const sameStart = (a: string, b: string) => a[0] === b[0] || (a[0] === b[1] && a[1] === b[0]);

function nearest(typed: string, words: Iterable<string>): { at: number; words: string[] } {
  let at = 3, best: string[] = [];
  for (const w of words) {
    if (Math.abs(w.length - typed.length) > 2 || !sameStart(typed, w) || !LETTERS.test(w)) continue;
    const most = Math.min(allowed(typed, w), at);
    if (!most) continue;
    const n = edits(typed, w, most);
    if (n > most) continue;
    if (n < at) [at, best] = [n, []];
    best.push(w);
  }
  // "refractor" and "refractors": a word also finds what goes on after it.
  best.sort((a, b) => a.length - b.length);
  return { at, words: best.filter((w, i) => !best.some((o, j) => j < i && w.startsWith(o))) };
}

/** On a label or a price tag and in no name. */
const LABEL = new Set("psa bgs bvg cgc sgc tag hga ace raw gem mint near excellent good poor played graded grade slab nm lp mp hp dmg".split(" "));

/** How a card is kept, and what few vendors write: "raw charizard" and "luka prizm rookie" are not searches without a result when the card is here without that word. */
const KIND = new Set("rookie rookies rc rcs raw ungraded unslabbed slab slabs slabbed graded single singles loose".split(" "));

/** The site knows them and they can be missing on a card that is right: how it is kept, a sport, a decade. */
const SOFT = new Set(`${Object.keys(KEPT_AS).join(" ")} centre cond condition ${Object.keys(LEAGUES).join(" ")} hockey football baseball basketball soccer pokemon nice clean sharp corner corners shiny holo foil`.split(" "));
const soft = (t: string) => SOFT.has(t) || KIND.has(t) || decadeOf(t) !== null;
/** With one of these it is the name of another card: "Dark Magician Girl". */
const TITLES = new Set("girl boy man woman king queen prince princess lord lady master knight kid dragon warrior wizard mage soldier captain".split(" "));
const makers = new Set(BRANDS.split(" "));
/**
 * "Griffey sparkly": no card says that. The search without the word, when what is left names somebody on a card here. Never without a name that we know,
 * and never for a first name alone: "Ken Caminiti" is not every Ken.
 */
function without(q: string, scope: Scope): Meant | null {
  const tokens = tokenize(askedFor(q));
  if (tokens.length < 2 || standing("a") === "unsure") return null;
  const all = [...scope.words], here = (t: string) => all.some((w) => w.startsWith(t));
  const who = people(scope.names);
  const last = new Set(who.map((w) => w.at(-1)!));
  // "Jordan Luv" is somebody else than Michael Jordan.
  const begins = new Set(who.flatMap((w) => (w.length > 1 ? [w[0]] : []))), other = tokens.some((t, i) => i > 0 && !soft(t) && !here(t) && !speciesNames().includes(tokens[i - 1]) && begins.has(tokens[i - 1]));
  const names = (rest: string[]) => rest.some((t) => t.length > 2 && !makers.has(t) && !soft(t) && (last.has(t) || speciesNames().includes(t)));
  const can = tokens.filter((t) => soft(t) || (/^[a-z]{3,}$/.test(t) && !here(t) && standing(t) !== "known" && !TITLES.has(t) && !makers.has(t) && !LABEL.has(t) && !isSetCode(t)));
  const strange = can.filter((t) => !soft(t) && !here(t));
  if (!can.length || strange.length > 2 || other) return null;
  // As few as possible: "mint griffey sparkly" is still a mint one.
  for (const out of [strange, ...can.map((t) => [...new Set([...strange, t])]), can]) {
    const rest = tokens.filter((t) => !out.includes(t));
    if (out.length && names(rest) && scope.finds(rest.join(" "))) return { q: rest.join(" "), found: true, odd: out };
  }
  return null;
}
/** Only the consonants, each once: "isaiah" and "isiah", "griffy" and "griffey". */
const sound = (w: string) => w[0] + w.slice(1).replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1");
const alike = (a: string, b: string) => a !== b && a.length >= 5 && b.length >= 5 && a[0] === b[0] && sound(a) === sound(b) && edits(a, b, 1) === 1;
/** Whether there can be a name in it that nameNear looks at: before a whole collection is read. */
export const hasName = (q: string): boolean => tokenize(askedFor(q)).some((t) => t.length >= 5 && LETTERS.test(t) && !soft(t) && !LABEL.has(t) && !makers.has(t));
/** The same search with a name on a card here that is spelled a little differently, or "". Also asked when the name as typed is here: then it stands beside it. */
export function nameNear(q: string, scope: Scope): string {
  const tokens = tokenize(askedFor(q)), at = tokens.map((t, i) => (i > 0 && t.length > 2 && LETTERS.test(t) && LETTERS.test(tokens[i - 1]) && tokens[i - 1].length >= 5 ? i : -1)).filter((i) => i > 0);
  const lone = tokens.filter((t) => LETTERS.test(t) && t.length > 2 && !soft(t) && !LABEL.has(t) && !makers.has(t)), word = lone.length === 1 && lone[0].length >= 6 && !speciesNames().includes(lone[0]) ? lone[0] : "";
  if (!at.length && !word) return "";
  const out = new Set<string>();
  for (const w of people(scope.names)) {
    if (w.length < 2) continue;
    const last = w[w.length - 1];
    for (const i of at) if (tokens[i] === last && alike(tokens[i - 1], w[0])) out.add(tokens.map((t, j) => (j === i - 1 ? w[0] : t)).join(" "));
    // "Binder" is not Bender: a letter more or less, and no other one.
    if (word && last.length !== word.length && alike(word, last) && /^(?:other|none)$/.test(standing(word))) out.add(tokens.map((t) => (t === word ? last : t)).join(" "));
  }
  const good = [...out].flatMap((s) => (scope.finds(s) ? [s] : [s.split(" ").filter((t) => !KIND.has(t)).join(" ")].filter((r) => r !== s && scope.finds(r))));
  return good.length === 1 ? good[0] : "";
}
const JUNIOR = /^(?:jr|sr|junior|senior|ii|iii|iv|v|ex|gx|vmax|vstar|rc|rookie|\d+)$/;
const named = new WeakMap<readonly string[], string[][]>();
/** The words of each name, without what comes after the surname. */
function people(names: readonly string[]): string[][] {
  let have = named.get(names);
  if (!have) named.set(names, (have = names.map((n) => { const w = n.split(" "); while (w.length > 1 && JUNIOR.test(w.at(-1)!)) w.pop(); return w; })));
  return have;
}
/** What was probably meant by a search that found nothing, or null when there is nothing safe to say. */
export function meantBy(q: string, scope: Scope): Meant | null {
  const slip = slipOf(q, scope);
  if (slip?.found || !scope.words.size || scope.finds(q)) return slip;
  const near = nameNear(q, scope);
  return near ? { q: near, found: true } : without(q, scope) ?? slip;
}
/** The words of a search that are not in what is shown for it, “shiny” and “off center”, or "" when it was only spelled another way. */
export function leftOut(q: string, meant: string): string {
  const said = tokenize(askedFor(q)), shown = tokenize(meant), parts: string[] = [];
  if (!shown.length || !shown.every((t) => said.includes(t))) return "";
  said.forEach((t, i) => { if (shown.includes(t)) return; if (i > 0 && !shown.includes(said[i - 1])) parts[parts.length - 1] += ` ${t}`; else parts.push(t); });
  return parts.map((p) => `“${p}”`).join(" and ");
}
/** Everything in the search that is on a card is in what is shown for it. */
export const allOf = (q: string, meant: string): boolean => { const said = tokenize(askedFor(q)), shown = tokenize(meant); return said.length === shown.length && said.every((t) => shown.includes(t)); };
function slipOf(q: string, scope: Scope): Meant | null {
  if (!scope.words.size) return null;
  const typed = tokenize(q), named = typed.filter((t) => !KIND.has(t));
  if (named.length && named.length < typed.length && !scope.finds(q)) {
    const said = named.join(" ");
    if (scope.finds(said)) return { q: said, found: true };
    // "Graded griffeys": still only the graded ones, when there are any.
    const m = slipOf(said, scope), all = m?.found ? `${typed.filter((t) => KIND.has(t)).join(" ")} ${m.q}` : "";
    return all && scope.finds(all) ? { q: all, found: true } : m;
  }
  // "do you have charizard": said to a person, not to a search box.
  const bare = askedFor(q);
  const tokens = tokenize(bare);
  if (!tokens.length) return null;
  if (tokens.length < tokenize(q).length && !scope.finds(q) && scope.finds(bare)) return { q: tokens.join(" "), found: true };
  // "Wembanyamas". Not "Evans", which is a name and not two of Evan.
  const single = tokens.map((t) => (/^[a-z]{3,}[^s\d]s$/.test(t) && scope.words.has(t.slice(0, -1)) && standing(t) === "none" ? t.slice(0, -1) : t)).join(" ");
  if (single !== tokens.join(" ") && !scope.finds(q) && scope.finds(single)) return { q: single, found: true };
  const slip = tokens.findIndex((t) => SLIPS.has(t));
  const letters = tokens.filter((t) => LETTERS.test(t)).slice(0, 2);
  const both = SLIPS.get(letters.join(" "));
  if (both || slip >= 0) {
    let n = 0;
    const said = tokens.map((t, i) => (both ? (LETTERS.test(t) && n < 2 ? both.split(" ")[n++] : t) : i === slip ? SLIPS.get(t) : t)).join(" ");
    return scope.finds(q) ? null : { q: said, found: scope.finds(said) };
  }

  const all = [...scope.words];
  const here = (t: string) => LABEL.has(t) || scope.words.has(t) || all.some((w) => w.startsWith(t));
  const spans = spansOf(tokens);
  /** Each part of the search with the words it could be, best first. */
  let ways: string[][] = [[]];
  let slips = 0;
  let certain = true;
  /** Words run together or apart can be on a card's number or label as they are. */
  let spacing = false;
  const add = (options: string[]) => { ways = ways.flatMap((w) => options.map((o) => [...w, o])).slice(0, MOST_TRIES); };
  /** Slips in words that exist: they need a name next to them. */
  const doubtful: string[] = [];

  for (let i = 0; i < spans.length; i++) {
    const s = spans[i], t = s.typed[0], next = spans[i + 1]?.typed[0];
    if (s.ways.length || s.typed.length > 1 || !LETTERS.test(t)) { add([s.typed.join(" ")]); continue; }
    // "char izard", "mew two"
    if (next && !spans[i + 1].ways.length && LETTERS.test(next) && scope.words.has(t + next) && !(here(t) && here(next))) {
      slips++; i++; spacing = true;
      add([t + next]);
      continue;
    }
    if (here(t)) { add([t]); continue; }
    // "evolvingskies"
    const cut = t.length < 7 ? -1 : [...t].findIndex((_, at) => at >= 3 && t.length - at >= 3 && scope.words.has(t.slice(0, at)) && scope.words.has(t.slice(at)));
    if (cut > 0) { slips++; spacing = true; add([`${t.slice(0, cut)} ${t.slice(cut)}`]); continue; }

    const is = standing(t);
    if (is === "known" || is === "unsure") return null;
    const close = nearest(t, all);
    const pokemon = is === "none" ? nearest(t, speciesNames()) : { at: 3, words: [] };
    // A Pokemon nobody here has is closer: then that is what was meant.
    if (pokemon.words.length === 1 && pokemon.at < close.at) { slips++; add(pokemon.words); continue; }
    if (!close.words.length) return null;
    if (is === "other") doubtful.push(t);
    slips++;
    certain &&= close.words.length === 1 && speciesNames().includes(close.words[0]);
    add(close.words);
  }
  if (!slips || slips > MOST_SLIPS || (spacing && scope.finds(q))) return null;

  /** The words typed right, each as a search of its own ("cj" is also "C.J."). */
  const right = spans.filter((x) => !LABEL.has(x.typed[0]) && (x.ways.length || x.typed[0].length >= 3)).map((x) => x.typed);
  /** The corrected words stand in the name of one card or set, together with something that was typed right. */
  const backed = (said: string[]) => {
    const now = said.join(" ").split(" ");
    const changed = now.filter((w) => !tokens.includes(w));
    const same = right.filter((r) => r.every((w) => now.includes(w))).map((r) => searchNeedles(r.join(" ")));
    return scope.names.some((n) => { const of = n.split(" "); return changed.every((c) => of.includes(c)) && same.some((r) => matchesNeedles(` ${n} `, r)); });
  };
  const good = ways.filter((w) => (!doubtful.length || backed(w)) && scope.finds(w.join(" ")));
  if (good.length === 1) return { q: good[0].join(" "), found: true };
  if (good.length || doubtful.length || ways.length > 1 || !certain) return null;
  return { q: ways[0].join(" "), found: false };
}

/** normalizeText without the slow parts, for the many names that need none of them. */
const plainText = (t: string) => (/^[\w ,:&/()#-]*$/.test(t) ? t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() : normalizeText(t));

/** What meantBy goes by, from the names of cards and sets and from everything else a word may be corrected to (variants, categories). */
export function scopeOf(names: Iterable<string>, rest: Iterable<string>): Pick<Scope, "names" | "words"> {
  const normal = (list: Iterable<string>) => [...new Set(list)].map(plainText).filter(Boolean);
  const all = [...new Set(normal(names))];
  const words = new Set<string>();
  for (const list of [all, normal(rest)]) for (const t of list) for (const w of t.split(" ")) words.add(w);
  return { names: all, words };
}

export type NamedCard = { name: string; set_name: string; variant: string; category: string };
const kept = new WeakMap<object, Pick<Scope, "names" | "words">>();
/** The names and words on cards in memory. */
export function scopeAmong(cards: readonly NamedCard[]): Pick<Scope, "names" | "words"> {
  let scope = kept.get(cards);
  if (!scope) kept.set(cards, (scope = scopeOf(cards.flatMap((c) => [c.name, c.set_name]), cards.flatMap((c) => [c.variant, c.category]))));
  return scope;
}
/** The scope of cards in memory. `texts`: their search text, in the same order. */
export const scopeWith = (cards: readonly NamedCard[], texts: readonly string[]): Scope =>
  ({ ...scopeAmong(cards), finds: (text) => { const n = searchNeedles(text); return Boolean(n?.length) && texts.some((t) => matchesNeedles(t, n)); } });
/** meantBy for cards in memory: a vendor's own case, a packing list, a show saved on the phone. `texts`: their search text, in the same order. */
export function meantAmong(q: string, cards: readonly NamedCard[], texts: readonly string[]): Meant | null {
  return meantBy(q, scopeWith(cards, texts));
}
