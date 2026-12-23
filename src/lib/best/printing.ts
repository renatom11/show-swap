// Is this the same card? Two copies are only worth holding side by side when they are the same printing: 1st Edition is not Unlimited,
// reverse holo is not normal, Japanese is not English. Vendors type all of that by hand, so this reads what they typed, and when one of
// them says something the other does not, the two are "another printing, or not said": never quietly the same.
import { baseName, finishOf, isGraded, isSealed, languageOf, norm, tokens } from "@/lib/pricing/cardtext";
import type { PriceableCard } from "@/lib/pricing/types";
import { identify } from "@/lib/sets/identify";
import type { Card } from "@/lib/types";

export type PrintedCard = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade"> & { cert_number?: string };
/** Raw cards are compared with raw cards and slabs with slabs. */
export type Kind = "raw" | "slab";
export const kindOf = (c: Pick<Card, "grader" | "grade">): Kind => (isGraded(c) ? "slab" : "raw");

export interface Printing {
  /** The card whatever its printing: set, number and name. */
  family: string;
  /** The card in this printing. */
  key: string;
  total: number | null;
  year: number | null;
}

const LANGUAGE = /\b(korean|chinese|thai|indonesian|german|french|italian|spanish|portuguese|russian|dutch|polish)\b/;
/** Said by other parts of the key, or by nothing at all. */
const SAID = /\b(1st|first) ed(ition)?\b|\bunlimited\b|\brev(erse)?\b|\bnon ?(holo|foil)\b|\b(holo|foil|holofoil|holographic|normal|regular|english|japanese|japan|jpn|jp)\b/g;
/** What a Pokemon card's number already says: 215/203 is the alternate art whether or not the vendor writes it. */
const RARITY = /\b(special|illustration|alternate|alternative|alt|full|art|secret|hyper|ultra|double|triple|super|rainbow|shiny|amazing|radiant|gold|mega attack|character|trainer gallery|common|uncommon|rares?|sir|ir|sar|ar|sr|ur|hr|rr|rrr|aa|fa)\b/g;
/** These are foil in every printing there is, so "Holo" adds nothing. */
const ALWAYS_FOIL = / (v|vmax|vstar|v union|ex|gx|lv x|legend|break)$/;
const ROOKIE = /\b(rated rookie|base rookie|rookie( card)?|rc|base)\b/g;

const cache = new WeakMap<object, Printing | null>();
/** Null: a sealed box, or a card that does not say enough to call another one the same. */
export function printingOf(card: PrintedCard): Printing | null {
  let have = cache.get(card);
  if (have === undefined) cache.set(card, (have = read(card)));
  return have;
}

function read(card: PrintedCard): Printing | null {
  const c = card as unknown as PriceableCard;
  if (isSealed(c)) return null;
  const name = norm(baseName(card.name));
  if (!name) return null;
  const slot = identify({ cert_number: "", ...card });
  // Without a number the set, the year and the name have to do. A player can have two cards in one set, so all three must be there.
  if (!slot && (!card.set_name.trim() || !card.year)) return null;
  const family = slot ? `${slot.set_key}|${slot.slot}|${name}` : `?${norm(card.category)}|${card.year}|${norm(card.set_name)}|${name}|${norm(card.card_number)}`;

  const pokemon = slot ? slot.set_key.startsWith("pokemon") : /^pokemon/.test(norm(card.category));
  // "Umbreon VMAX (Alternate Art)" says in the name what others write under variant.
  const aside = [...card.name.matchAll(/[([]([^)\]]*)[)\]]/g)].map((m) => m[1]).join(" ");
  const inSet = [...card.set_name.matchAll(/\b(1st ed(ition)?|first edition|unlimited|shadowless|reverse holo)\b/gi)].map((m) => m[0]).join(" ");
  const said = norm(`${card.variant} ${aside} ${inSet}`);
  const f = finishOf({ ...c, variant: said });
  let rest = said.replace(SAID, " ").replace(LANGUAGE, " ");
  let foil = f.foil ? "h" : f.plain ? "n" : "";
  if (pokemon) {
    const plain = rest.replace(RARITY, " ");
    const secret = slot?.total != null && Number(/\d+/.exec(slot.slot)?.[0]) > slot.total;
    if (ALWAYS_FOIL.test(` ${name}`) || secret || (plain !== rest && /\b(art|secret|hyper|ultra|double|super|rainbow|shiny|amazing|radiant|illustration|sir|ir|sar|ar|sr|ur|hr|rr)\b/.test(rest))) foil = "";
    rest = plain;
  }
  if (slot && !pokemon) rest = rest.replace(ROOKIE, " ");
  // Every 1st Edition of the first set is shadowless: some vendors write it, some do not.
  if (f.first) rest = rest.replace(/\bshadowless\b/g, " ");
  const words = [...new Set(tokens(rest))].sort().join(" ");
  const language = languageOf(c);
  const tongue = language === "other" ? LANGUAGE.exec(norm(`${card.name} ${card.set_name} ${card.variant}`))?.[0] ?? "other" : language;
  return {
    family, total: slot?.total ?? null, year: card.year,
    key: [family, tongue, f.first ? "1st" : f.unlimited ? "unl" : "", f.reverse ? "rev" : foil, words].join("|"),
  };
}

/** same: this printing. other: this card, but another printing, or one of the two does not say. null: another card. */
export function relation(a: PrintedCard, b: PrintedCard): "same" | "other" | null {
  const x = printingOf(a), y = printingOf(b);
  if (!x || !y || x.family !== y.family) return null;
  // 4/102 and 4/130 are two sets, whatever name both were given. A reprint years later is not the same card either.
  const apart = (x.total !== null && y.total !== null && x.total !== y.total) || (x.year !== null && y.year !== null && Math.abs(x.year - y.year) > 1);
  return x.key === y.key && !apart ? "same" : "other";
}
