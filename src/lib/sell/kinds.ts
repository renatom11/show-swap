// What kind of card something is, in the few words people at a show use for it, and what a vendor says they buy. Pure: the server matches
// with it, and the editor on the page uses the same words.
import { ERAS, gameKey, isSport, placeOfSet } from "@/lib/boxes/sets";
import { boxNameRefused } from "@/lib/dig/dollar-box";
import { isGraded, isSealed, languageOf, norm, tokens } from "@/lib/pricing/cardtext";
import type { PriceableCard } from "@/lib/pricing/types";
import { townsOf } from "@/lib/taste/towns";
import { eraOf, whoOf } from "@/lib/taste/traits";
import type { Card } from "@/lib/types";

/** What a vendor can tap. In this order on the page. */
export const KINDS: readonly (readonly [key: string, label: string])[] = [
  ["pokemon:old", "Pokémon, 1999 to 2003"], ["pokemon:mid", "Pokémon, EX to XY"], ["pokemon:new", "Pokémon, Sun & Moon to now"], ["pokemon:jp", "Japanese Pokémon"],
  ["one piece", "One Piece"], ["magic", "Magic"], ["yu gi oh", "Yu-Gi-Oh!"], ["lorcana", "Lorcana"], ["flesh and blood", "Flesh and Blood"], ["star wars unlimited", "Star Wars Unlimited"],
  ["football", "Football"], ["basketball", "Basketball"], ["baseball", "Baseball"], ["hockey", "Hockey"], ["soccer", "Soccer"], ["racing", "Racing"], ["wrestling", "Wrestling"], ["ufc", "UFC"],
  ["sport:old", "Vintage sports, before 1980"], ["non sport", "Non-sport"],
];
const LABEL = new Map<string, string>([...KINDS, ["pokemon", "Pokémon"], ["marvel", "Marvel"], ["star wars", "Star Wars"], ["digimon", "Digimon"]]);
export const kindLabel = (key: string) => LABEL.get(key) ?? (key ? key[0].toUpperCase() + key.slice(1) : "");

export const BIG_ERA: Record<string, string> = { wotc: "old", ex: "mid", dp: "mid", bw: "mid", xy: "mid", sm: "new", swsh: "new", sv: "new", me: "new" };
const eraName = (key: string) => ERAS.find((e) => e.key === key)?.name ?? "";

export type KindCard = Pick<Card, "name" | "category" | "set_name" | "year"> & Partial<Pick<Card, "card_number" | "variant" | "grader" | "grade" | "condition">>;
export interface KindOf { kinds: string[]; /** Finer than the kind: "swsh", or "new" for a sport. */ era: string; set: string; setName: string; year: number | null }
/** Empty `kinds`: the card does not say what it is. */
export function kindsOf(c: KindCard, japanese = languageOf({ card_number: "", variant: "", grader: "", grade: "", ...c } as PriceableCard) === "japanese"): KindOf {
  const place = placeOfSet(c), setName = c.set_name.trim();
  const game = place.key.startsWith("pokemon:") ? "pokemon" : gameKey(c.category).replace(/^(yugioh|ygo)$/, "yu gi oh").replace(/^mtg$|^magic the gathering$/, "magic").replace(/^disney lorcana$/, "lorcana").replace(/^(nfl)$/, "football").replace(/^(nba|wnba)$/, "basketball").replace(/^mlb$/, "baseball").replace(/^nhl$/, "hockey").replace(/^(formula 1|f1|nascar)$/, "racing").replace(/^(mma)$/, "ufc").replace(/^wwe$/, "wrestling");
  const set = setName ? place.key : "";
  if (!game) return { kinds: [], era: "", set, setName, year: place.year };
  if (game === "pokemon") {
    if (japanese) return { kinds: ["pokemon:jp"], era: place.era, set, setName, year: place.year };
    return { kinds: [BIG_ERA[place.era] ? `pokemon:${BIG_ERA[place.era]}` : "pokemon"], era: place.era, set, setName, year: place.year };
  }
  if (!isSport(game) || !LABEL.has(game) || game === "non sport" || game === "marvel" || game === "star wars") return { kinds: [game], era: "", set, setName, year: place.year };
  const era = eraOf(place.year, true)?.key ?? "";
  return { kinds: era === "old" ? [game, "sport:old"] : [game], era, set, setName, year: place.year };
}

/** A club's name says a town and a sport. Only the ones people at these shows ask for by name. */
const CLUBS: Record<string, [town: string, sport: string]> = {
  lions: ["Detroit", "football"], pistons: ["Detroit", "basketball"], tigers: ["Detroit", "baseball"], "red wings": ["Detroit", "hockey"], bears: ["Chicago", "football"], bulls: ["Chicago", "basketball"], cubs: ["Chicago", "baseball"],
  blackhawks: ["Chicago", "hockey"], lakers: ["Los Angeles", "basketball"], dodgers: ["Los Angeles", "baseball"], cavaliers: ["Cleveland", "basketball"], browns: ["Cleveland", "football"], knicks: ["New York", "basketball"], yankees: ["New York", "baseball"],
  celtics: ["Boston", "basketball"], "red sox": ["Boston", "baseball"], bruins: ["Boston", "hockey"], cowboys: ["Dallas", "football"], eagles: ["Philadelphia", "football"], phillies: ["Philadelphia", "baseball"], warriors: ["San Francisco", "basketball"],
  "49ers": ["San Francisco", "football"], chiefs: ["Kansas City", "football"], steelers: ["Pittsburgh", "football"], penguins: ["Pittsburgh", "hockey"], bucks: ["Milwaukee", "basketball"], packers: ["Green Bay", "football"], spurs: ["San Antonio", "basketball"], vikings: ["Minnesota", "football"],
};
const ERA_WORDS: [RegExp, string][] = [
  [/\b(wotc|wizards|vintage pokemon|base set|neo|e card|e reader)\b/, "wotc"], [/\bex era\b/, "ex"], [/\b(diamond and pearl|platinum|hgss|heartgold)\b/, "dp"], [/\b(black and white|bw)\b/, "bw"], [/\b(xy)\b/, "xy"], [/\b(sun and moon|sm|hidden fates)\b/, "sm"],
  [/\b(sword and shield|swsh)\b/, "swsh"], [/\b(scarlet and violet|sv|sir|sirs)\b/, "sv"], [/\b(mega evolution)\b/, "me"],
];
const SPORT_WORDS: [RegExp, string][] = [
  [/\b(one piece|op ?\d\d)\b/, "one piece"], [/\b(magic|mtg)\b/, "magic"], [/\b(yu ?gi ?oh|ygo)\b/, "yu gi oh"], [/\blorcana\b/, "lorcana"], [/\bflesh and blood\b/, "flesh and blood"], [/\bstar wars unlimited\b/, "star wars unlimited"], [/\bdigimon\b/, "digimon"],
  [/\b(football|nfl)\b/, "football"], [/\b(basketball|nba|wnba)\b/, "basketball"], [/\b(baseball|mlb)\b/, "baseball"], [/\b(hockey|nhl|young guns)\b/, "hockey"], [/\bsoccer\b/, "soccer"], [/\b(racing|f1|formula 1|nascar)\b/, "racing"], [/\b(wrestling|wwe)\b/, "wrestling"], [/\b(ufc|mma)\b/, "ufc"], [/\bnon sports?\b/, "non sport"], [/\bmarvel\b/, "marvel"],
];
let setNames: [name: string, era: string][] | null = null;
/** Pokemon sets by name, the longest first, without the names that are ordinary words in a sentence. */
function pokemonSets(): [string, string][] {
  return (setNames ??= ERAS.flatMap((e) => e.sets.split("|").flatMap((y) => y.split(":")[1].split(";")).map((n): [string, string] => [norm(n), e.key])).filter(([n]) => n.length > 3 && !/^(dragon|jungle|emerald|platinum|arceus|triumphant|undaunted|unleashed|generations|celebrations|evolutions|black star promos)$/.test(n)).sort((a, b) => b[0].length - a[0].length));
}

/** Something for sale, as much as matching needs to know. */
export interface Thing extends KindOf {
  /** "c12" is card 12, "l3" the third line they wrote. */
  key: string;
  name: string;
  /** Everything it says, in normal form. */
  words: string;
  towns: readonly string[];
  slab: boolean;
  sealed: boolean;
  /** A common, or a pile of them. */
  bulk: boolean;
  cents: number | null;
  count: number;
}
/** Under this a raw card goes in the bulk box. */
const BULK_CENTS = 200;
export function thingOfCard(c: KindCard & Pick<Card, "id" | "quantity">, cents: number | null): Thing {
  const k = kindsOf(c), full = { card_number: "", variant: "", grader: "", grade: "", ...c } as unknown as PriceableCard;
  const slab = isGraded(full), sealed = isSealed(full), pile = /\b(bulk|commons)\b/i.test(c.name);
  const who = isSport(k.kinds[0] ?? "") ? whoOf(c.name, true) : null;
  return {
    ...k, key: `c${c.id}`, name: c.name, words: norm(`${c.name} ${c.set_name} ${c.variant ?? ""} ${c.category} ${c.grader ?? ""} ${c.grade ?? ""}`), towns: who ? townsOf(who.key) : [],
    slab, sealed, bulk: pile || (!slab && !sealed && cents !== null && cents < BULK_CENTS), cents, count: Math.max(1, c.quantity),
  };
}
/** "A binder of Sword and Shield holos", for what is not in My cards. `kind`: tapped by hand, for when the words do not say. */
export function thingOfLine(key: string, text: string, kind = ""): Thing {
  const words = norm(text), has = (re: RegExp) => re.test(words), year = Number(/\b(19[0-9]\d|20[0-4]\d)\b/.exec(words)?.[0] ?? 0) || null;
  let kinds: string[] = kind ? [kind] : [], era = "", set = "", setName = "";
  const club = Object.entries(CLUBS).find(([c]) => has(new RegExp(`\\b${c}\\b`)));
  const game = SPORT_WORDS.find(([re]) => has(re))?.[1] ?? club?.[1][1] ?? "";
  if (!game && (!kind || kind.startsWith("pokemon"))) {
    const named = pokemonSets().find(([n]) => has(new RegExp(`\\b${n}\\b`)));
    era = named?.[1] ?? ERA_WORDS.find(([re]) => has(re))?.[1] ?? "";
    if (named) { set = placeOfSet({ category: "Pokemon", set_name: named[0], year: null }).key; setName = named[0]; }
    if (!kind && (era || has(/\b(pokemon|pkmn|pikachu|charizard|eeveelutions?|trainer gallery|japanese)\b/))) {
      const when = era ? BIG_ERA[era] : has(/\bvintage\b/) ? "old" : has(/\bmodern\b/) ? "new" : "";
      kinds = [has(/\b(japanese|jp|jpn)\b/) ? "pokemon:jp" : when ? `pokemon:${when}` : "pokemon"];
      if (when === "old" && !era) era = "wotc";
    }
  } else if (game && !kind) {
    // "Baseball and football": what they carry is both. (A vendor's sentence is taken apart before it comes here.)
    kinds = [game, ...(key.startsWith("l") ? SPORT_WORDS.filter(([re, k]) => k !== game && has(re)).map(([, k]) => k) : [])];
    if (isSport(game)) {
      era = has(/\bvintage\b/) ? "old" : has(/\bmodern\b/) ? "new" : eraOf(year, true)?.key ?? "";
      if (era === "old") kinds.push("sport:old");
    }
  } else if (!kinds.length && has(/\bvintage (sports?|topps)\b/)) kinds = ["sport:old"];
  return {
    key, name: text, words, kinds, era, set, setName, year, towns: club ? [club[1][0]] : [], slab: has(/\b(slabs?|slabbed|graded|psa|bgs|cgc|sgc)\b/), sealed: has(/\b(sealed|booster|elite trainer|etbs?|unopened)\b/),
    bulk: has(/\b(bulk|commons|common|uncommons)\b/), cents: null, count: 1,
  };
}

// ---- What a vendor says ----

export type Form = "any" | "raw" | "slab";
export type When = "any" | "quiet" | "closing";
export interface Buying {
  kinds: string[];
  /** Sets, players, characters, clubs: whatever they ask for by name. */
  names: string[];
  form: Form;
  bulk: boolean;
  sealed: boolean;
  when: When;
  /** In their own words. */
  line: string;
}
export const NO_BUYING: Buying = { kinds: [], names: [], form: "any", bulk: false, sealed: false, when: "any", line: "" };
export const MAX_LINE = 140, MAX_NAMES = 6, MAX_NAME = 40;
const FORMS: readonly Form[] = ["any", "raw", "slab"], WHENS: readonly When[] = ["any", "quiet", "closing"];
const flat = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
const list = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);

/** Whatever came in, made whole. Unknown kinds go. */
export function cleanBuying(v: unknown): Buying {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const names = new Map<string, string>();
  for (const n of list(b.names)) { const s = flat(n, MAX_NAME); if (norm(s) && names.size < MAX_NAMES && !names.has(norm(s))) names.set(norm(s), s); }
  return {
    kinds: KINDS.map(([k]) => k).filter((k) => list(b.kinds).includes(k)), names: [...names.values()], form: FORMS.includes(b.form as Form) ? (b.form as Form) : "any", bulk: b.bulk === true, sealed: b.sealed === true,
    when: WHENS.includes(b.when as When) ? (b.when as When) : "any", line: flat(b.line, MAX_LINE),
  };
}
export const isBuying = (b: Buying) => b.kinds.length > 0 || b.names.length > 0 || b.bulk || b.sealed;

/** A price without a sum: "half off", "3 for 2", "10 for a five". "3 for 1 trades", "PSA 9 for 10 minutes" and "2 kids for 1 ticket" are none. */
const HALF = /\bhalf[- ](?:off\b(?![- ]cent)|price\b(?! for kids))/i, FOR = /(?<!\b(?:trad(?:e|es|ing)|swap|psa|bgs|cgc|sgc|table|booth|row|open|ages?) )(?<![\d/.-])\b(?!1 for 1\b)(?:\d{1,3}|two|three|four|five|six|ten) for (?:an? )?(?:\d{1,2}|one|two|three|four|five|six|ten|twenty)\b(?!\s*(?:trad|swap|psa|bgs|cgc|sgc|min|hours?|days?|weeks?|months?|years?|kids?|people|-))/i;
/** Beside two numbers these say that something is sold: "5 for 5 at the plate" is a day of Gwynn's. */
const SOLD = /\b(?:cards?|commons?|slabs?|rookies|raws?|packs?|box(?:es)?|bins?|binders?|singles|holos?|foils?|vintage|pokemon|autos?|jerseys?|bulk|inserts?|parallels|stickers|everything|anything|all (?=\d)|buy|sell|sale|selling|deals?|specials?|offer|price|cash|money|today|for an? (?:five|ten|twenty))\b/i;
/** In its own sentence, or in the line when nothing else is in that sentence. "2 for 1: my brother shares the table" is none. */
const isOffer = (text: string): boolean => HALF.test(text) || FOR.test(text) && text.split(/[.:;!?\n]+/).some((s) => FOR.test(s) && (SOLD.test(s) || !/[\p{L}\p{N}]/u.test(s.replace(FOR, "")) && (SOLD.test(text) || !/[\p{L}\p{N}]/u.test(text.replace(FOR, "")))));
/** ShowSwap carries no prices: not a sum, not a share of one, not a budget. */
export const saysMoney = (text: string) => boxNameRefused(text, "lines") ||
  /[$€£¥%]|\b\d+(?:[.,]\d+)?\s*(?:k\b|dollars?|bucks|usd|cents?|percent|pct|per ?cent|(?:of\s+|on\s+)?(?:comps?|market|tcg ?(?:player|low|mid)?|ebay|value)\b)|\b(?:pay|pays|paying|offer|offers|offering|budget|spend|up to|max)\s+(?:of\s+|is\s+)?\d+(?!\d|\s*(?:cards?|slabs?|boxes)\b)|\b(?:percent|per cent|budget)\b/i.test(text) || isOffer(text);

/**
 * The same for a line about a whole table or a card, or for a profile, where more is said that only looks like a price: "1999 to 2007", "up to 40 cards", "100% authentic",
 * "90% vintage", "the 2021 Bucks", a "$" in somebody's name. So a sum needs its sign or its word, and a share something it is a share of.
 */
export const namesPrice = (text: string): boolean => boxNameRefused(text, "lines") || isOffer(text) ||
  /(?<![\p{L}$€£¥])[$€£¥]\s?\.?\d|\b(?:us|ca)\$\s?\d|\d\s?[$€£¥](?![$\p{L}])|\d\s?¢|(?<!\b(?:booth|table)\s)\b(?!(?:18|19|20)\d\d\s+bucks)\d+\s*(?:dollars?|bucks|usd|euros?|cents|obo|cent (?:box|bin|cards?))\b|\b(?:two|three|four|five|ten|fifteen|twenty|fifty|hundred|thousand) (?:dollars|bucks)\b/iu.test(text)
  || /\bpay(?:s|ing)?\s+(?:(?:up to|about|around|only|of)\s+)?\d+(?=\s*(?:$|[^\p{L}\p{N}\s]|k\b|(?:for|of|on|cash|a|per|and|or|to|each)\b))|\basking\s+\d|\d\s+(?:of|on) (?:the )?(?:comps?|market(?! day))\b/iu.test(text)
  || [...text.matchAll(/\b(\d+)\s?(?:%|(?:percent|pct|per cent)\b)/gi)].some((m) => {
    const after = text.slice(m.index + m[0].length), before = text.slice(0, m.index);
    return /\b(?:pay(?:s|ing)?|paid|offer(?:s|ing)?|at)\s+(?:(?:up to|about|around)\s+)?(?:\d+\s?[-–]\s?)?$/i.test(before) || /^\s*(?:(?:of|under|below|over|above) (?:the |tcg )?(?:comps?|market|value|ebay|low)|comps?|market|cash|trade|credit|off|fees?|discount|commission)\b/i.test(after) || m[1] !== "100" && !/^\s*(?:of\s+)?\p{L}/iu.test(after);
  });
export const NO_PRICES = "Leave out prices and percentages. You agree a price at the table.";
/** For the owner of a card with a note from before that rule, which buyers do not read. */
export const noteOff = (note: string): string | undefined => (namesPrice(note) ? `Buyers do not read this note. ${NO_PRICES}` : undefined);

/** What they tapped, in words: "Pokémon, 1999 to 2003; Charizard. Slabs only. Bulk too." */
export function buyingWords(b: Buying): string {
  const what = [...b.kinds.map(kindLabel), ...b.names];
  return [
    what.join(" · "), b.form === "raw" ? "Raw only" : b.form === "slab" ? "Slabs only" : "", b.bulk ? (what.length ? "Bulk too" : "Bulk") : "", b.sealed ? (what.length || b.bulk ? "Sealed too" : "Sealed") : "",
  ].filter(Boolean).join(". ");
}
export const WHEN_WORDS: Record<When, string> = { any: "", quiet: "Buys when it is quiet", closing: "Buys in the last hour" };

/** Whether something is what a name on their list means: a set, an era, a club, or words on the card. Holos are holo. */
export function isNamed(t: Thing, name: string): boolean {
  const n = norm(name);
  if (!n) return false;
  const club = CLUBS[n];
  if (club) return t.kinds.includes(club[1]) && (t.towns.includes(club[0]) || new RegExp(`\\b${n}\\b`).test(t.words));
  if (t.kinds.some((k) => k.startsWith("pokemon")) && t.era) {
    const era = ERA_WORDS.find(([re]) => re.test(n));
    if (era && n.replace(era[0], "").trim() === "") return era[1] === t.era;
    if (norm(eraName(t.era)) === n) return true;
  }
  const bare = (w: string) => (w.length > 3 ? w.replace(/s$/, "") : w);
  const said = new Set(t.words.split(" ").map(bare));
  return tokens(n).every((w) => said.has(bare(w)));
}
/** Words for how a card is, or which printing. Half the cards in a hall have one of them, in every game. */
const HOW = new Set("1st 2nd first second edition ed unlimited shadowless holo holofoil foil nonholo reverse rare ultra secret common uncommon promo rookie rc auto autograph autographed signed patch numbered refractor parallel insert variant error misprint alt alternate art full gold silver psa bgs bvg beckett cgc sgc csg tag gem mint near nm lp mp hp played graded raw slab slabbed grade ten vintage modern old new low pop card sealed base set japanese english case hit color colour".split(" "));
const saysHow = (name: string) => norm(name).split(" ").every((w) => HOW.has(w) || HOW.has(w.replace(/s$/, "")) || /^(10|\d(\.5)?)$/.test(w));
/**
 * The name they ask for that this thing has. A player or a club counts for whoever plays ("Pistons" at a table for football), a name in a game only in
 * that game: "Enchanted" is something else in Magic than in Lorcana. "1st Edition" is only said about the kinds that they buy.
 */
export const nameFor = (b: Pick<Buying, "kinds" | "names">, t: Thing): string | undefined => {
  const kind = kindFits(b.kinds, t), other = !t.kinds.length || !b.kinds.length || isSport(t.kinds[0]) || (t.kinds[0].startsWith("pokemon") && b.kinds.some((k) => k.startsWith("pokemon")));
  return b.names.find((n) => isNamed(t, n) && (kind || (other && !saysHow(n))));
};
export const kindFits = (kinds: readonly string[], t: Thing) => kinds.some((k) => t.kinds.includes(k) || (k.startsWith("pokemon") && k !== "pokemon:jp" && t.kinds.includes("pokemon")));
