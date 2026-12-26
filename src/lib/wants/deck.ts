// What a pasted list says of itself by its form: that it is a deck, of which game, and which lines are only its basic lands and energies. The page that reads
// a list and the matching of wants (src/lib/data/want-match.ts) both ask here. Whatever is in doubt is no answer. Pure text.
import { normalizeText } from "@/lib/db/text";
import { codeIn } from "@/lib/search/deck";
import { isSetCode } from "@/lib/search/meaning";
import { speciesNames } from "@/lib/search/names";
import { tokenize } from "@/lib/search/match";

/** The games that a list can be known by, as kindsOf (src/lib/sell/kinds.ts) calls them. */
export const DECK_GAMES = ["magic", "pokemon", "one piece", "yu gi oh"] as const;
export type DeckGame = (typeof DECK_GAMES)[number];
export const isDeckGame = (v: unknown): v is DeckGame => DECK_GAMES.includes(v as DeckGame);

const LAND = /^(?:basic )?(?:snow[- ]covered )?(?:plains|islands?|swamps?|mountains?|forests?|wastes)(?![\p{L}\d'’])/iu;
const ENERGY = /^(?:basic )?(?:\{[a-z]\}|grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy) energy(?![\p{L}\d'’])/iu;
const DON = /^don!!(?: cards?)?(?![\p{L}\d'’])/iu;
/** What an export writes behind the name: "(ANA) 3", "SVE 2", "SMEnergy 2", "*F*". */
const PRINTING = /^(?:\s*[([][A-Z\d]{2,6}[)\]]|\s+(?:[A-Z\d]{2,5}(?:Energy)?|Energy)(?=\s+\d))?(?:\s+#?\d{1,4}[a-z★]?)?(?:\s+\*[A-Z]\*)*\s*$/;
export type Basic = "land" | "energy" | "don";
/** A basic land or energy with no more than its printing. "Swamp full art" and "Island (Alpha)" say which one. */
export function basicOf(line: string): Basic | null {
  for (const [re, is] of [[LAND, "land"], [ENERGY, "energy"], [DON, "don"]] as const) { const m = re.exec(line); if (m) return PRINTING.test(line.slice(m[0].length)) ? is : null; }
  return null;
}
/** "6 Forest", "Forests (ANA) 3", "Basic Island x4": a want that is nothing but a basic land, as it is looked for, without how many. Null: it is a want like others. */
export function landOf(query: string): string | null {
  const line = (counted(query) ?? query).replace(/[\s,]+[x×]\s?\d{1,2}$|\s\(\d{1,2}\)$/i, "").trim();
  return basicOf(line) === "land" ? line.replace(/^basic /i, "").replace(/^((?:snow[- ]covered )?(?:island|swamp|mountain|forest))s(?!\p{L})/iu, "$1") : null;
}
export const BASICS: Record<Basic, string> = { land: "Basic lands", energy: "Basic energies", don: "DON!! cards" };

/** "Orcish Bowmasters (LTR) 103" and "Iono PAL 185": a line as a game writes it, where every word of the name is written out. */
export const isExport = (line: string): boolean => { const c = codeIn(line); return c !== null && c.number !== "" && c.code === c.code.toUpperCase(); };

const COUNT = /^\s*(?:\*\s*)?([1-9]\d?)\s?(?:[x×]\s*|\s)(?=\S)/i;
/** The line without how many, or null when it does not say. */
export const counted = (line: string): string | null => (COUNT.test(line) ? line.replace(COUNT, "").trim() : null);

const MAGIC = /^(?:creatures?|instants?|sorcer(?:y|ies)|planeswalkers?|enchantments?|artifacts?|lands?|commander|companion)\b/i, POKEMON = /^(?:pok[eé]mon|trainers?|energy)\s*[:(]/i, YUGIOH = /^(?:monsters?|traps?|extra ?deck)\b/i, ONE_PIECE = /^(?:don!!|characters?|leaders?|stages?)/i;
const OP_CODE = /\b(?:OP|ST|EB|PRB)\d\d-?\d{3}\b/i, ROUND = /\([A-Z\d]{3,5}\)\s+\d{1,4}[a-z★]?(?:\s|$)/, LIVE = /\s[A-Z]{2,3}(?:-[A-Z]{2})?\s\d{1,3}$/;
/** The Magic sets of src/lib/search/words.ts. The other codes there are of other games. */
const MAGIC_SET = /^(?:mh2|mh3|2xm|2x2|mmq|ltr)$/i;
/** The name of a Pokemon is in it. */
export const speaks = (line: string) => tokenize(line).some((t) => speciesNames().includes(t));
/** The game of one line, by its form alone. */
function formOf(line: string): DeckGame | null {
  if (OP_CODE.test(line)) return "one piece";
  const basic = counted(line) === null ? null : basicOf(counted(line)!);
  if (basic) return basic === "land" ? "magic" : basic === "energy" ? "pokemon" : "one piece";
  // A code that a Pokemon set has too says nothing here.
  if (ROUND.test(line)) { const c = codeIn(line); return c && !speaks(line) && (!isSetCode(c.code.toLowerCase()) || MAGIC_SET.test(c.code)) ? "magic" : null; }
  return LIVE.test(line) && (speaks(line) || isSetCode(codeIn(line)?.code.toLowerCase() ?? "")) ? "pokemon" : null;
}
/** Whether a list is a deck, and of which game. `lines`: with what may be a card, `heads`: its headings. "" where two games are in it, or nothing says which. */
export function deckOf(lines: readonly string[], heads: readonly string[]): { deck: boolean; game: DeckGame | "" } {
  const deck = heads.length > 0 || (lines.length > 2 && lines.filter((l) => counted(l) !== null).length * 2 >= lines.length);
  const forms = lines.map(formOf), said = new Set(forms.filter((f) => f !== null)), sure = forms.filter(Boolean).length * 2 > lines.length;
  if (said.size > 1) return { deck, game: "" };
  if (said.size === 1) return { deck, game: heads.length || sure ? [...said][0] : "" };
  const named = ([["magic", MAGIC], ["pokemon", POKEMON], ["yu gi oh", YUGIOH], ["one piece", ONE_PIECE]] as const).filter(([, re]) => heads.some((h) => re.test(h)));
  return { deck, game: named.length === 1 ? named[0][0] : "" };
}

/** A card is a basic land or energy only by its whole name: no "Treasure Island", and no "Swamp Mosquito". */
const EXTRA = new Set("basic full art fullart foil holo reverse borderless extended showcase promo textless alternate alt energy".split(" "));
export function isThatBasic(query: string, name: string): boolean {
  const plain = (s: string) => normalizeText(s.replace(/[([].*$|#.*$/, "")).split(" ").filter((w) => !EXTRA.has(w) && !/^\d+$/.test(w)).map((w) => w.replace(/^(island|swamp|mountain|forest)s$/, "$1")).join(" ");
  const of = LAND.exec(query) ?? ENERGY.exec(query) ?? DON.exec(query);
  return !of || /\{/.test(of[0]) || plain(name) === plain(of[0]);
}
