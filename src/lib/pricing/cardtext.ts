// Reading a vendor's free-text card fields well enough to find the same card elsewhere. Pure functions.
import { normalizeText } from "@/lib/db/text";
import type { PriceableCard } from "./types";

export interface Game {
  /** TCGplayer category ids, as listed by tcgcsv.com. */
  categoryId: number;
  /** Product line in a TCGplayer search URL; "all" where the exact name was not confirmed. */
  slug: string;
}

const GAMES: [RegExp, Game][] = [
  [/^(pokemon|pkmn)\b/, { categoryId: 3, slug: "pokemon" }],
  [/^(magic|mtg)\b/, { categoryId: 1, slug: "magic" }],
  [/^(yu ?gi ?oh|ygo)\b/, { categoryId: 2, slug: "all" }],
  [/^(one piece|optcg)\b/, { categoryId: 68, slug: "all" }],
  [/^(disney )?lorcana\b/, { categoryId: 71, slug: "all" }],
  [/^digimon\b/, { categoryId: 63, slug: "all" }],
  [/^(flesh and blood|fab)\b/, { categoryId: 62, slug: "all" }],
  [/^star wars unlimited\b/, { categoryId: 79, slug: "all" }],
  [/^dragon ball super fusion world\b/, { categoryId: 80, slug: "all" }],
  [/^union arena\b/, { categoryId: 81, slug: "all" }],
  [/^gundam card game\b/, { categoryId: 86, slug: "all" }],
  [/^riftbound\b/, { categoryId: 89, slug: "all" }],
];
export const POKEMON = 3;
const POKEMON_JAPAN = 85;

const amp = (s: string) => s.replace(/&/g, " and ");
/** normalizeText plus "C.J." -> "cj", so initials match however they are written. */
export function norm(s: string): string {
  let n = known.get(s);
  if (n !== undefined) return n;
  n = normalizeText(amp(s)).replace(/\b([a-z]) (?=[a-z]\b)/g, "$1");
  if (known.size >= MAX_KNOWN) known.clear();
  if (s.length <= 60) known.set(s, n);
  return n;
}
/** A case holds the same few names, sets and conditions over and over, and putting one in order takes longer than looking it up. */
const known = new Map<string, string>();
const MAX_KNOWN = 10_000;
export const tokens = (s: string) => norm(s).split(" ").filter(Boolean);

/** The card's own words, for asking "does this card say X?". */
export const cardText = (c: PriceableCard) => norm(`${c.name} ${c.set_name} ${c.variant}`);

export const isGraded = (c: Pick<PriceableCard, "grader" | "grade">) => Boolean(c.grader.trim() || c.grade.trim());

const JAPANESE = /\b(japanese|japan|jpn|jp)\b/;
const OTHER_LANGUAGE = /\b(korean|chinese|thai|indonesian|german|french|italian|spanish|portuguese|russian|dutch|polish)\b/;
export type Language = "english" | "japanese" | "other";
/** Prices differ by language, so a card that says it is not English must never get an English price. */
export function languageOf(c: PriceableCard): Language {
  const raw = `${c.name} ${c.set_name} ${c.variant}`;
  // Collection apps file them under a category of their own: "Pokemon Japan".
  const text = `${cardText(c)} ${norm(c.category ?? "")}`;
  if (JAPANESE.test(text) || /[\u3040-\u30ff]/.test(raw) || /^pokemon card /.test(norm(c.set_name))) return "japanese";
  return OTHER_LANGUAGE.test(text) || /[\u3400-\u9fff\uac00-\ud7af]/.test(raw) ? "other" : "english";
}

const namedGame = (c: PriceableCard): Game | null => {
  const text = norm(c.category) || norm(c.set_name);
  return GAMES.find(([re]) => re.test(text))?.[1] ?? null;
};
/** Whether gameOf finds one, without looking for the language. */
export const isGame = (c: PriceableCard) => namedGame(c) !== null;
/** Which game this is, or null for sports and anything TCGplayer does not carry. */
export function gameOf(c: PriceableCard): Game | null {
  const game = namedGame(c);
  return game?.categoryId === POKEMON && languageOf(c) === "japanese" ? { ...game, categoryId: POKEMON_JAPAN } : game;
}

/** Boxes, packs and decks: listed under the same names as singles but worth something quite different. */
export function isSealed(c: PriceableCard): boolean {
  const t = norm(`${c.name} ${c.variant}`);
  return /\bsealed\b|\b(booster|elite trainer|hobby|blaster|mega) (box|pack|bundle|case|display)\b|\b(theme|trainer|starter|structure|commander) deck\b|\bdisplay (box|lot|case)\b/.test(t);
}

/**
 * One key for the many ways a set is written: "SWSH07: Evolving Skies" = "Evolving Skies",
 * "SV: Scarlet & Violet 151" = "151", "EX Deoxys" = "Deoxys", "Alpha Edition" = "Limited Edition Alpha".
 */
export function setKey(name: string): string {
  let s = norm(name.replace(/^\s*[A-Za-z0-9.-]{1,7}:\s*/, "").replace(/^\s*(XY|SM|BW)\s+-\s+/i, ""));
  const strip = (re: RegExp) => { const t = s.replace(re, "").trim(); if (t) s = t; };
  strip(/^(18|19|20)\d\d( \d\d)? /);
  strip(/^(pokemon( tcg)?|magic the gathering|disney lorcana|yu gi oh) (?!card\b)/);
  strip(/^ex (?=[a-z])/);
  strip(/^(scarlet and violet|sword and shield|sun and moon|black and white|diamond and pearl) (?!promo|energ|base|black star)/);
  strip(/(?<=.) base set$/);
  strip(/^limited edition /);
  strip(/ edition$/);
  return s;
}

/** Card numbers as a comparable key: "4/102" -> "4", "085" -> "85", "TG05/TG30" -> "tg5", "LOB-EN001" -> "lob-1". */
export function numberKey(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/[#\s]/g, "").split("/")[0]
    .replace(/(^|-)en(?=\d)/, "$1")
    .split("-").map((p) => p.replace(/^([a-z]*)0+(?=\d)/, "$1")).join("-");
}

/** Same number? A bare "24" also matches "OP01-024", because the set has been matched already. */
export function sameNumber(card: string, listed: string): boolean {
  const a = numberKey(card), b = numberKey(listed);
  if (!a || !b) return false;
  return a === b || (!a.includes("-") && b.includes("-") && b.split("-").pop() === a);
}

/** "Umbreon VMAX (Alternate Art Secret)" -> "Umbreon VMAX", "Charizard ex - 199/165" -> "Charizard ex". */
export function baseName(name: string): string {
  const s = name.replace(/[([][^)\]]*[)\]]/g, " ").replace(/\s-\s*[A-Za-z]*\d[\w/-]*\s*$/, "").replace(/\s+/g, " ").trim();
  return s || name.trim();
}

/** For a played raw card: no source prices by condition, so the value says it was not adjusted. */
export function wornNote(c: PriceableCard): string {
  const condition = c.condition.trim();
  return !isGraded(c) && /^(lp|mp|hp|dmg|poor|damaged|played)$/i.test(condition) ? `, not adjusted for ${condition.toUpperCase()}` : "";
}

/** Same card name, allowing one side to say more ("Charizard ex" and "Charizard ex - 199/165"). */
export function sameName(a: string, b: string, exact = false): boolean {
  const x = tokens(a), y = tokens(b);
  if (!x.length || !y.length) return false;
  if (exact) return x.join(" ") === y.join(" ");
  return x.every((t) => y.includes(t)) || y.every((t) => x.includes(t));
}

/**
 * Printings sold as separate products at very different prices. If one side says it and the other does not,
 * they are not the same card. Each entry is one idea with its spellings.
 */
export const SPECIAL_PRINTINGS: readonly RegExp[] = [
  /\bshadowless\b/, /\bmaster ?ball\b/, /\bpoke ?ball\b/, /\bstamp(ed)?\b/, /\bpre ?release\b/, /\bstaff\b/,
  /\b(jumbo|oversized?)\b/, /\b(error|misprint|miscut)\b/, /\bno (set )?symbol\b/, /\bred cheeks\b/, /\bcosmos\b/,
  /\bcracked ice\b/, /\bworld championships?\b/, /\bgold star\b/, /\bserial(ized)?\b/, /\bmanga\b/,
  /\bborderless\b/, /\bshowcase\b/, /\bextended art\b/, /\bretro frame\b/, /\betched\b/, /\b(signed|autograph(ed)?)\b/,
];

/** True when a special printing named on either side is missing from the other. */
export function specialsDiffer(cardSide: string, listedSide: string): boolean {
  return SPECIAL_PRINTINGS.some((re) => re.test(cardSide) !== re.test(listedSide));
}

export interface Finish { first: boolean; unlimited: boolean; reverse: boolean; foil: boolean; plain: boolean }
/** What the vendor's variant text says about the finish. All false means it says nothing. */
export function finishOf(c: PriceableCard): Finish {
  const t = norm(c.variant);
  const plain = /\bnon ?(holo|foil)|\b(normal|regular)\b/.test(t);
  return {
    first: /\b(1st|first) ed/.test(t),
    unlimited: /\bunlimited\b/.test(t),
    reverse: /\brev(erse)?\b/.test(t),
    foil: !plain && /\b(holo|foil|holofoil|holographic|etched)\b/.test(t),
    plain,
  };
}

/**
 * Pick the one TCGplayer printing that matches the card, from keys like "holofoil", "reverse-holofoil",
 * "1st-edition-holofoil", "unlimited". Null when what the card claims is not on offer: the price of a
 * different printing is worse than no price.
 */
export function choosePrinting(finish: Finish, available: readonly string[]): string | null {
  const isFoil = (k: string) => /foil/.test(k);
  let keys = available.filter((k) => /^1st/.test(k) === finish.first);
  keys = keys.filter((k) => /reverse/.test(k) === finish.reverse);
  if (finish.plain) keys = keys.filter((k) => !isFoil(k));
  else if (finish.foil) keys = keys.filter(isFoil);
  if (keys.length > 1) {
    const unlimited = keys.filter((k) => /^unlimited/.test(k));
    if (unlimited.length) keys = unlimited;
  }
  // Still more than one and the card does not say: take the ordinary printing. `basis` names it.
  if (keys.length > 1 && !finish.foil) keys = keys.filter((k) => !isFoil(k));
  return keys.length === 1 ? keys[0] : null;
}

export const printingKey = (name: string) => norm(name).replace(/ /g, "-");
/** "reverse-holofoil" -> "Reverse Holofoil" */
export const printingLabel = (key: string) => key.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
