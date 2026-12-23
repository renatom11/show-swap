// What there is to like about a card: its game or sport, its era, set, character or player, the town they played for, the finish,
// graded or raw, and what it goes for. Pure functions, used on the server and on the phone.
import { isGraded, isSealed, norm, setKey } from "@/lib/pricing/cardtext";
import type { PriceableCard } from "@/lib/pricing/types";
import type { Card } from "@/lib/types";
import { townsOf } from "./towns";

/** The little a taste needs to know about a card. Kept with an answer, so it still means something once the card is gone. */
export type TasteCard = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade"> & {
  /** The show card. */
  id: number;
  /** Market value, null when nobody has one. */
  cents: number | null;
};

export type Facet = "cat" | "era" | "set" | "who" | "town" | "look" | "form" | "band";
export interface Trait { facet: Facet; key: string; /** As people say it: "Pokémon", "vintage", "Evolving Skies", "Detroit". */ label: string }
/** `look` can have several, `town` two. The rest at most one. */
export type Traits = Record<Facet, Trait[]> & { sport: boolean };

const HOBBIES: [RegExp, string, sport?: boolean][] = [
  [/pokemon|pkmn/, "Pokémon"], [/magic|mtg/, "Magic"], [/yu ?gi ?oh|ygo/, "Yu-Gi-Oh!"], [/one piece/, "One Piece"], [/lorcana/, "Lorcana"],
  [/basketball|nba/, "basketball", true], [/baseball|mlb/, "baseball", true], [/football|nfl/, "football", true],
  [/hockey|nhl/, "hockey", true], [/soccer|futbol/, "soccer", true], [/\b(golf|racing|nascar|f1|boxing|ufc|mma|wrestling|wwe|tennis)\b/, "", true],
];

/** "Dark Charizard", "Blaine's Charizard", "Charizard ex" and "Shining Charizard" are all Charizard. */
export function whoOf(name: string, sport: boolean): { key: string; label: string } | null {
  let s = name.replace(/[([][^)\]]*[)\]]/g, " ").replace(/\s+/g, " ").trim();
  const strip = (re: RegExp) => { const t = s.replace(re, "").trim(); if (t) s = t; };
  if (sport) strip(/[\s,]+(jr|sr|ii|iii|iv)\.?$/i);
  else {
    strip(/[\s-]+(ex|gx|v|vmax|vstar|v-union|lv\.?\s?x|break|δ|☆|star|gold star|prime|legend)$/i);
    strip(/^\S+['’]s\s+/);
    strip(/^(dark|light|shining|crystal|radiant|shadow|mega|m|alolan|galarian|hisuian|paldean|team rocket['’]s)\s+/i);
  }
  const key = norm(s);
  return key ? { key, label: s } : null;
}

/** Card games had their vintage years later than sports did. */
export function eraOf(year: number | null, sport: boolean): { key: string; label: string } | null {
  if (!year || year < 1850) return null;
  if (sport) {
    return year < 1980 ? { key: "old", label: "vintage" } : year < 2000 ? { key: "80s", label: "’80s and ’90s" }
      : year < 2010 ? { key: "00s", label: "2000s" } : { key: "new", label: "modern" };
  }
  return year < 2004 ? { key: "old", label: "vintage" } : year < 2017 ? { key: "mid", label: "mid-era" } : { key: "new", label: "modern" };
}

function looksOf(text: string, sport: boolean): [key: string, label: string][] {
  const out: [string, string][] = [];
  const has = (re: RegExp, key: string, label: string) => { if (re.test(text)) out.push([key, label]); };
  if (sport) {
    has(/\b(rookie|rookies|rc|xrc|young guns|1st bowman|rated rookie)\b/, "rookie", "rookie card");
    has(/\b(auto|autos|autograph|autographed|signed|patch)\b/, "auto", "autograph");
    has(/\b(silver|refractor|holo|tie dye|gold|parallel|mojo|wave|shimmer|foil|tiffany)\b/, "shine", "refractor");
  } else {
    has(/\b(alternate|alt art|illustration|full art|manga)\b/, "art", "alt-art");
    has(/\b(holo|holofoil|shining|crystal|gold star)\b/, "holo", "holo");
    has(/\b(1st|first) (edition|ed)\b/, "first", "1st Edition");
  }
  return out;
}

export const BANDS: { key: string; label: string; under: number }[] = [
  { key: "low", label: "under $50", under: 50_00 },
  { key: "mid", label: "$50 to $500", under: 500_00 },
  { key: "high", label: "$500 and up", under: Infinity },
];

const cache = new WeakMap<TasteCard, Traits>();
export function traitsOf(c: TasteCard): Traits {
  const known = cache.get(c);
  if (known) return known;
  const text = norm(c.category);
  const hobby = HOBBIES.find(([re]) => re.test(text));
  const sport = Boolean(hobby?.[2]);
  const cat = hobby?.[1] || c.category.trim();
  const catKey = norm(cat) || "other";
  const era = eraOf(c.year, sport);
  const sealed = isProduct(c);
  const who = sealed ? null : whoOf(c.name, sport);
  const set = c.set_name.trim() && setKey(c.set_name);
  const group = sport ? "sports" : catKey;
  const band = c.cents === null || c.cents <= 0 ? null : BANDS.find((b) => c.cents! < b.under)!;
  const one = (facet: Facet, key: string, label: string): Trait[] => [{ facet, key: `${facet}:${key}`, label }];
  const out: Traits = {
    sport,
    cat: cat ? one("cat", catKey, cat) : [],
    era: era && cat ? one("era", `${catKey}:${era.key}`, era.label) : [],
    // "Prizm" is a different set in every sport.
    set: set ? one("set", `${catKey}:${set}`, c.set_name.trim()) : [],
    who: who ? one("who", who.key, who.label) : [],
    town: sport && who ? townsOf(who.key).map((t) => ({ facet: "town", key: `town:${t}`, label: t })) : [],
    look: sealed ? [] : looksOf(norm(`${c.set_name} ${c.variant}`), sport).map(([key, label]) => ({ facet: "look", key: `look:${group}:${key}`, label })),
    form: sealed ? [] : isGraded(c) ? one("form", "graded", "graded") : one("form", "raw", "raw"),
    band: band ? one("band", band.key, band.label) : [],
  };
  cache.set(c, out);
  return out;
}

/** The same card in another case, whatever its grade: nobody wants to be asked about it twice. */
export function sameDesign(c: TasteCard): string {
  let k = designs.get(c);
  if (k === undefined) designs.set(c, (k = `${norm(c.name)}|${setKey(c.set_name)}|${norm(c.card_number)}`));
  return k;
}
const designs = new WeakMap<TasteCard, string>();
/** A box, a pack or a pile of commons: nothing to fall for on sight, and no character or player. */
export function isProduct(c: TasteCard): boolean {
  let is = products.get(c);
  if (is === undefined) products.set(c, (is = isSealed(c as unknown as PriceableCard) || /\b(bulk|lot|binder|complete set)\b/i.test(c.name)));
  return is;
}
const products = new WeakMap<TasteCard, boolean>();
