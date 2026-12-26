// "Pikachu or Charizard", "Charizard and Pikachu": two things in one search. A name that has the word in it, "Sword and Shield" or a card of
// both, has been looked for before, and each of the two has to be here by itself. Pure text.
import { normalizeText } from "@/lib/db/text";
import type { Asking } from "./ask";
import type { Meant } from "./correct";
import { EITHER, plainName } from "./match";
import type { PlaceVendor } from "./place";
import { speciesNames } from "./names";
import { askedFor } from "./spoken";
import { BRANDS } from "./words";

const JOIN = /\s(?:or|and|ou|et|oder|und|&)\s|,|(?<=\p{L}{2})\s*\/\s*(?=\p{L}{2})/iu, OR = /\s(?:or|ou|oder)\s/i;
const CUT = /\s*,\s*(?:(?:or|and|ou|et|oder|und|&)\s+)?|\s+(?:or|and|ou|et|oder|und|&)\s+|(?<=\p{L}{2})\s*\/\s*(?=\p{L}{2})/iu;
/** They say how a card is, and not which: "charizard holo or reverse", "psa 9 or 10". */
const HOW = new Set("psa bgs bvg cgc sgc tag gem mint near nm lp mp hp raw graded ungraded slab slabs holo holos reverse foil rookie rookies rc auto autos autograph signed 1st first second edition ed shadowless unlimited promo promos japanese english french german ex gx v vmax vstar card cards new old modern vintage base alt full art other others any more".split(" "));
/** One name, also where no card of it is. */
const SETS = /\b(?:sword and shield|sun and moon|scarlet and violet|black and white|diamond and pearl|ruby and sapphire|heartgold and soulsilver|firered and leafgreen|allen and ginter|flesh and blood)\b/;
const MOST = 4;
/** "Charizard Pikachu": nothing but names of Pokemon. */
function species(said: string): string[] {
  const words = normalizeText(said).split(" ").filter((w) => w !== "cards" && w !== "card"), all = new Set(speciesNames()), out: string[] = [];
  for (let i = 0; i < words.length;) {
    const n = [3, 2, 1].find((k) => i + k <= words.length && all.has(words.slice(i, i + k).join(" ")));
    if (!n) return [];
    out.push(words.slice(i, i + n).join(" "));
    i += n;
  }
  return out;
}
const names = (part: string) => normalizeText(part).split(" ").some((w) => !HOW.has(w) && (/\p{L}{3}/u.test(w) || /[^\p{ASCII}\d]/u.test(w)));

export interface Either<V extends PlaceVendor> { any: string[]; vendors: V[] }
/** The parts that are each on a card, and those that are a vendor's name. Null: it is not two things, or one of them is not here. `all`: also not when it would do without that one. */
export function eitherIn<V extends PlaceVendor>(said: string, at: Pick<Asking<V>, "finds" | "meant" | "place">, all: boolean): Either<V> | null {
  const joined = JOIN.test(` ${said} `);
  const parts = [...new Map((joined ? said.split(CUT) : species(said)).map((p) => p.trim()).filter(Boolean).map((p) => [normalizeText(p), p])).values()], or = OR.test(said), one = parts.join(" ");
  if (parts.length < 2 || parts.length > MOST || !parts.every(names) || SETS.test(normalizeText(said)) || at.finds(said)) return null;
  // "Sword and Shield", or two Pokemon on one card, also with a slip in it.
  if (!or && (at.finds(one) || at.meant(one)?.found)) return null;
  const any: string[] = [], vendors = new Map<number, V>();
  /** Of "A or B" the one that is here is an answer. "Bonnie and Clyde" is not Clyde, but "Mew and Raichu" is Mew where nobody has a Raichu. */
  const optional = (p: string) => !all && (or || speciesNames().includes(normalizeText(p)));
  let missing = false;
  for (const p of parts) {
    const bare = askedFor(p), card = at.finds(p) ? plainName(p) : at.finds(bare) ? bare : "";
    if (card) { any.push(card); continue; }
    const who = at.place(p)?.vendors ?? [], slip = who.length ? null : at.meant(p);
    if (who.length) for (const v of who) vendors.set(v.id, v);
    else if (slip?.found) any.push(slip.q);
    else if (optional(p)) missing = true;
    else return null;
  }
  if (missing && (!any.length || vendors.size)) return null;
  return { any: [...new Map(any.map((a) => [normalizeText(a), a])).values()], vendors: [...vendors.values()] };
}

const MAKERS = new Set(BRANDS.split(" "));
/** "Do you have Kobe or LeBron?" as "Kobe or LeBron", and everything that is one thing as askedFor has it: "bins 10, 11 and 12", "Griffey, Topps". */
export function askedOf(text: string): string {
  const said = text.trim().slice(0, 200), parts = JOIN.test(` ${said} `) ? said.split(CUT).map((p) => p.trim()).filter(Boolean) : [];
  const what = parts.map((p) => normalizeText(askedFor(p)).split(" ").some((w) => w.length > 2 && !MAKERS.has(w)) && names(p) ? askedFor(p) : "");
  return parts.length < 2 || parts.length > MOST || what.includes("") || SETS.test(normalizeText(said)) ? askedFor(text) : what.join(OR.test(said) ? " or " : " and ");
}
export const isTwo = (asked: string): boolean => / (?:or|and) /.test(asked) && askedOf(asked) === asked;
/**
 * The cards of each, for a vendor's own table and collection, as one search (EITHER in ./match.ts). Also of "Kobe and LeBron" the one that is here: a
 * customer who hears "no" goes to another table for the Kobe that lies in this case. "" for what is one thing, or when neither is here.
 */
export function bothOf(asked: string, at: { finds(q: string): boolean; meant(q: string): Meant | null }): string {
  if (!isTwo(asked)) return "";
  const one = askedFor(asked);
  if (at.finds(one)) return "";
  const both = eitherIn(asked, { ...at, place: () => null }, false) ?? (at.meant(one)?.found && !at.meant(one)!.odd ? null : eitherIn(asked.replaceAll(" and ", " or "), { ...at, place: () => null }, false));
  return both?.any.join(EITHER) ?? "";
}
