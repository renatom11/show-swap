// Which set a card belongs to and which pocket it fills there, read from what people really type. Pure functions.
// The answer is stored with every card (card_slots): raise SLOT_VERSION when a rule here changes and it is worked out again.
import { finishOf, gameOf, isSealed, languageOf, norm, POKEMON, setKey } from "@/lib/pricing/cardtext";
import type { PriceableCard } from "@/lib/pricing/types";
import type { SearchableCard } from "@/lib/db/text";

export const SLOT_VERSION = 1;

/** "Trainer Gallery" and the like: numbered on their own, whatever name the main set has. */
export const GALLERIES: Record<string, string> = {
  tg: "Trainer Gallery", gg: "Galarian Gallery", sv: "Shiny Vault", rc: "Radiant Collection", h: "Holo cards",
};
const GALLERY_NAME = / (trainer gallery|galarian gallery|shiny vault|radiant collection)$/;
const SPORT = /\b(basketball|nba|football|nfl|baseball|mlb|hockey|nhl|soccer|futbol|golf|racing|nascar|f1|formula 1|boxing|ufc|mma|wrestling|wwe|tennis|sports?)\b/;
const NO_GAME = /^(tcg|ccg|trading cards?( game)?|cards?|other|n a)?$/;

export interface CardNumber {
  /** One spelling of the number: "4", "tg12", "83t", "us175", "cpa-rg". */
  slot: string;
  prefix: string;
  /** What the number itself says about the size of the set: 102 in "4/102", 30 in "TG12/TG30". */
  total: number | null;
  /** "TG12/TG30": the letters are on both sides, so these cards are a count of their own. */
  ownCount: boolean;
}

/** Reads a card number. `coded`: letters and a dash in front name the set ("OP01-024", "LOB-EN001") and are not part of the number. */
export function parseNumber(raw: string, coded = false): CardNumber | null {
  const [left = "", right = ""] = raw.normalize("NFKC").toLowerCase().replace(/^\s*(no\.?|number)\s*(?=\d)/, "").replace(/\s+of\s+/, "/").replace(/[#\s]/g, "").split("/");
  let s = left;
  if (coded) s = s.replace(/^[a-z]{1,5}\d{0,2}-(en|jp)?(?=\d)/, "");
  const m = /^([a-z]{0,6})-?0*(\d{1,4})([a-z]{0,2})$/.exec(s);
  if (!m) return /^[a-z]{1,6}-[a-z0-9]{1,6}$/.test(s) ? { slot: s, prefix: "", total: null, ownCount: false } : null;
  const [, prefix, digits, suffix] = m;
  if (Number(digits) === 0) return null;
  const r = /^([a-z]*)0*(\d{1,4})$/.exec(right);
  const size = r && r[1] === prefix ? Number(r[2]) : 0;
  const total = size >= 2 && size <= 2000 ? size : null;
  return { slot: `${prefix}${Number(digits)}${suffix}`, prefix, total, ownCount: Boolean(prefix) && total !== null };
}

export interface CardSlot { set_key: string; slot: string; total: number | null }

/** Words in a set's name that say which printing it is and not which set. */
const PRINTING_WORDS = /[([]?\b((1st|first) ed(ition|\.)?|unlimited|shadowless|(reverse )?holo(foil)?s?|english)\b[)\]]?/gi;

/** One key for a Pokemon set however it is written: "Base", "Base Set (Shadowless)" and "1999 Pokemon Base Set" are one. */
export function pokemonSetKey(name: string): string {
  const bare = name.replace(PRINTING_WORDS, " ").replace(/\s+/g, " ").replace(/[\s:,-]+$/, "").trim();
  const key = setKey(bare || name).replace(/\bpromos?( cards?)?$/, "promos");
  if (/^(base|base set|base 1|original base set|base set 1)$/.test(key)) return "base set";
  if (/^base( set)? (2|ii)$/.test(key)) return "base set 2";
  return key;
}

/** "2018-19 Panini Prizm Basketball" -> "prizm". */
function sportsSetKey(name: string): string {
  let s = setKey(name.replace(/^\s*((18|19|20)\d\d)\s*[-/]\s*\d\d(\d\d)?\s+/, ""));
  const strip = (re: RegExp) => { const t = s.replace(re, " ").replace(/\s+/g, " ").trim(); if (t) s = t; };
  strip(/^panini /);
  strip(new RegExp(SPORT.source, "g"));
  strip(/ (trading )?cards$/);
  return s;
}

/** Null when nothing says which pocket this is: no number, no set, or a sealed box. */
export function identify(card: SearchableCard): CardSlot | null {
  if (!card.set_name.trim() || !card.card_number.trim()) return null;
  const c = card as unknown as PriceableCard;
  if (isSealed(c)) return null;
  const category = norm(card.category);
  if (SPORT.test(category)) {
    const num = parseNumber(card.card_number);
    const name = sportsSetKey(card.set_name);
    if (!num || !name) return null;
    const year = card.year ?? Number(/\b(18|19|20)\d\d\b/.exec(card.set_name)?.[0] ?? 0);
    // "12/99" on a sports card is a print run, not the size of the set.
    return { set_key: `${SPORT.exec(category)![0]}:${year || ""}:${name}`, slot: num.slot, total: null };
  }
  const game = gameOf(c);
  const num = parseNumber(card.card_number, true);
  if (!num) return null;
  // "4/102" with no category is a Pokemon card far more often than not, and the set's name still has to agree.
  const pokemon = game ? game.categoryId === POKEMON || norm(card.category).startsWith("pokemon") : NO_GAME.test(category) && num.total !== null;
  if (!pokemon) {
    const name = setKey(card.set_name);
    return name ? { set_key: `${category || "other"}:${name}`, slot: num.slot, total: num.total } : null;
  }
  const language = languageOf(c);
  let name = pokemonSetKey(card.set_name);
  const gallery = num.ownCount || Object.hasOwn(GALLERIES, num.prefix);
  if (gallery) name = name.replace(GALLERY_NAME, "");
  if (!name) return null;
  return { set_key: `pokemon${language === "english" ? "" : `-${language}`}:${name}${gallery ? `~${num.prefix}` : ""}`, slot: num.slot, total: num.total };
}

/** What people call the set, from one card in it. */
export function setLabel(key: string, setName: string, year: number | null): string {
  const [base, gallery] = splitKey(key);
  let name = setName.trim();
  if (base.startsWith("pokemon")) {
    name = name.replace(PRINTING_WORDS, " ").replace(/\s+/g, " ").replace(/[\s:,-]+$/, "").trim() || name;
    if (/^base$/i.test(name)) name = "Base Set";
    if (gallery) {
      name = name.replace(new RegExp(GALLERY_NAME.source, "i"), "").replace(/[\s:,-]+$/, "");
      return `${name} ${GALLERIES[gallery] ?? `${gallery.toUpperCase()} cards`}`;
    }
    return name;
  }
  return year && /^[^:]*:\d{4}:/.test(key) && !name.includes(String(year)) ? `${year} ${name}` : name;
}

/** "pokemon:brilliant stars~tg" -> ["pokemon:brilliant stars", "tg"]. */
export function splitKey(key: string): [base: string, gallery: string] {
  const [base, gallery = ""] = key.split("~");
  return [base, gallery];
}

/** Which printings count for a set somebody is building. */
export type Printing = "any" | "first" | "unlimited" | "reverse";
export const PRINTINGS: readonly Printing[] = ["any", "first", "unlimited", "reverse"];
export const PRINTING_LABEL: Record<Printing, string> = {
  any: "Any printing", first: "1st Edition only", unlimited: "Unlimited only", reverse: "Reverse holo only",
};
export function printingOf(variant: string): { first: boolean; reverse: boolean } {
  const f = finishOf({ variant } as PriceableCard);
  return { first: f.first, reverse: f.reverse };
}
export function fitsPrinting(variant: string, wanted: Printing): boolean {
  if (wanted === "any") return true;
  const p = printingOf(variant);
  return wanted === "first" ? p.first : wanted === "reverse" ? p.reverse : !p.first;
}
