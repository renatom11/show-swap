// What the shared screen says about the card that is open, in the reader's language, without translating anything: names come from the table
// that search has, everything else is a set phrase, a number or what is printed on the slab.
import { cardGradeLine, cardSetLine } from "@/components/format";
import { normalizeText } from "@/lib/db/text";
import { JAPANESE_FORMS } from "@/lib/search/words";
import type { Card, Intent } from "@/lib/types";
import { PHRASES, type Lang, type Phrase } from "./phrases";
import type { Known } from "./talk";

export type AcrossCard = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url"> & { intent: Intent };

const SPORTS = /\b(basketball|baseball|football|hockey|soccer|futbol|wrestling|racing|golf|tennis|boxing|nba|mlb|nfl|nhl|ufc|wwe|f1)\b/i;
const FIRST = /\b(1st|first) ed(ition)?\b/i;
const TONGUES: readonly (readonly [RegExp, Phrase | null])[] = [[/\b(japanese|japan|jpn?)\b/i, "cardJa"], [/\b(korean|korea|kor)\b/i, "cardKo"], [/\b(chinese|china)\b/i, "cardZh"], [/\benglish\b/i, null]];
const said = (c: AcrossCard) => `${c.variant} ${c.set_name}`;
const tongueOf = (c: AcrossCard) => TONGUES.find(([re]) => re.test(said(c)));

/** The last Pokemon cards with that mark are Japanese ones from 2016. */
const noFirst = (c: AcrossCard) => /pok[eé]mon/i.test(c.category) && c.year !== null && c.year > 2016;

/** Of whoever holds the phone, and only on their own page of this card at this table: is it kept for them, and the name the table reads. */
export interface MyHold { confirmed: boolean; name?: string }
export const knownOf = (c: AcrossCard, hold?: MyHold | null): Known => ({ ...(hold && { hold: hold.confirmed ? "yes" : "asked" }), intent: c.intent, tongue: tongueOf(c) !== undefined, first: FIRST.test(said(c)) || noFirst(c), sports: SPORTS.test(c.category) });

const INTENT: Record<Intent, Phrase> = { for_sale: "forSale", for_trade: "forTrade", sale_or_trade: "forBoth", pc: "forNone" };
/** Short facts in one language. Only what the listing says: a card without a language on it gets none. */
export function facts(c: AcrossCard, lang: Lang): string[] {
  const grade = cardGradeLine(c), tongue = tongueOf(c)?.[1];
  return [
    grade && (c.grader ? grade : `${PHRASES.condition[lang]}: ${grade}`),
    tongue && PHRASES[tongue][lang],
    FIRST.test(said(c)) && PHRASES.edition[lang],
    PHRASES[INTENT[c.intent]][lang],
  ].filter((f): f is string => Boolean(f));
}
/** Set and number, as printed. The variant is left out: what is known of it is among the facts. */
export const printed = (c: AcrossCard): string => cardSetLine({ ...c, variant: "" });

// ---- Names ----

/** Names in Pokedex order, as in src/lib/search/data. Empty where the English one is used. */
export type Names = Partial<Record<Lang, readonly string[]>> & { en: readonly string[] };
/** What stands behind a name on cards of every language. */
const BEHIND = new Set(["ex", "gx", "v", "vmax", "vstar"]);
const FORMS = new Map(Object.entries(JAPANESE_FORMS).map(([ja, en]) => [en, ja]));
const places = new WeakMap<object, Map<string, number>>();

function placeOf(names: Names): Map<string, number> {
  let at = places.get(names);
  if (!at) {
    at = new Map();
    const twice = new Set<string>();
    names.en.forEach((n, i) => { const key = normalizeText(n); if (at!.has(key)) twice.add(key); else at!.set(key, i); });
    // The two Nidoran are one word once their signs are gone.
    for (const key of twice) at.delete(key);
    places.set(names, at);
  }
  return at;
}
/** The card's name in this language, or null when it has none here and is shown as it is listed. */
export function nameIn(name: string, lang: Lang, names: Names): string | null {
  const list = names[lang];
  if (lang === "en" || !list) return null;
  const at = placeOf(names), words = name.replace(/[([][^)\]]*[)\]]/g, " ").trim().split(/\s+/);
  for (let size = Math.min(3, words.length); size > 0; size--) {
    for (let i = 0; i + size <= words.length; i++) {
      const place = at.get(normalizeText(words.slice(i, i + size).join(" ")));
      if (place === undefined) continue;
      const own = list[place], before = words.slice(0, i).map(normalizeText).filter((w) => w !== "team"), after = words.slice(i + size);
      // Two Pokemon on one card, "Clefairy Doll" and the like are not that Pokemon.
      if (!own || !after.every((w) => BEHIND.has(w.toLowerCase()))) return null;
      const tail = after.length ? ` ${after.join(" ")}` : "";
      if (!before.length) return own + tail;
      const form = lang === "ja" && before.length === 1 ? FORMS.get(before[0]) : undefined;
      return form ? `${form}${/^(アローラ|ガラル|ヒスイ)$/.test(form) ? " " : ""}${own}${tail}` : null;
    }
  }
  return null;
}
