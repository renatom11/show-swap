// Which cards go in the night-before picture. Not the dearest ones: a mix that says what this case is about, with the cards people coming
// to this show are looking for, and what nobody else there has. Pure, so that the phone can offer the next best card at a tap.
import { normalizeText } from "@/lib/db/text";
import type { Card, CardLocation } from "@/lib/types";

export interface PostCard extends Pick<Card, "name" | "set_name" | "card_number" | "year" | "variant" | "grader" | "grade" | "category"> {
  /** The show card's id. */
  id: number;
  behind: boolean;
  /** Personal collection that is in the room: to see, not to have. */
  toSee: boolean;
  /** Where it stands among the vendor's own cards by market value, 0 to 1. Only ever used to choose, never shown. */
  standing: number;
  /** People coming who look for it. 0 unless at least three do. */
  wanted: number;
  /** No other case at the show has this card. False when there are hardly any other cases to say it of. */
  alone: boolean;
  /** Not even another version of it. */
  aloneByName: boolean;
  /** Somebody has asked for it, so it may be gone soon. */
  asked: boolean;
}
export const MOST_CARDS = 7;
/** A case with at least this many is drawn as rows and rows, with the chosen ones on top. */
export const MANY = 40;

export type Holo = Pick<PostCard, "variant">;
export const isHolo = (c: Holo) => /\bholo|\bfoil|shining|crystal/i.test(c.variant) && !/reverse/i.test(c.variant);

/** Something several cards of a case have in common. */
export interface Theme { key: string; /** After a number: "Base Set holos". */ words: string; /** Alone: "Base Set". */ name: string; weight: number; has: (c: PostCard) => boolean; n: number }

/** What the text needs to know of the whole case, without the whole case. */
export interface CaseAbout {
  /** Cards that can be in the picture; `own`: without those that are only to see. */
  size: number;
  own: number;
  theme: Pick<Theme, "key" | "words" | "name" | "n"> | null;
}
export function aboutCase(cards: readonly PostCard[]): CaseAbout {
  const [t] = themes(cards);
  return { size: cards.length, own: cards.filter((c) => !c.toSee).length, theme: t ? { key: t.key, words: t.words, name: t.name, n: t.n } : null };
}

const DULL_SETS = /^$|promo|unknown|other/i;
/** What this case is about, most telling first. */
export function themes(cards: readonly PostCard[]): Theme[] {
  const found = new Map<string, Theme>();
  // Every card adds each theme it has once, so this counts them too.
  const add = (key: string, words: string, name: string, weight: number, has: Theme["has"]) => { const t = found.get(key); if (t) t.n++; else found.set(key, { key, words, name, weight, has, n: 1 }); };
  const own = cards.filter((c) => !c.toSee);
  const norm = new Map(cards.map((c) => [c, { set: normalizeText(c.set_name), name: normalizeText(c.name), category: normalizeText(c.category) }]));
  for (const c of own) {
    const { set, name, category } = norm.get(c)!;
    if (!DULL_SETS.test(set)) {
      add(`set:${set}`, `${c.set_name} cards`, c.set_name, 1, (x) => norm.get(x)!.set === set);
      if (isHolo(c)) add(`holo:${set}`, `${c.set_name} holos`, c.set_name, 1.35, (x) => norm.get(x)!.set === set && isHolo(x));
    }
    add(`name:${name}`, `${c.name} cards`, c.name, 1.5, (x) => norm.get(x)!.name === name);
    if (/^10\b/.test(c.grade) && c.grader) add(`ten:${c.grader}`, `${c.grader} 10s`, `${c.grader} 10s`, 0.9, (x) => x.grader === c.grader && /^10\b/.test(x.grade));
    if (category) add(`cat:${category}`, `${/pok/i.test(category) ? "Pokémon" : c.category.toLowerCase()} cards`, /pok/i.test(category) ? "Pokémon" : c.category.toLowerCase(), 0.3, (x) => norm.get(x)!.category === category);
  }
  return [...found.values()].filter((t) => t.n >= 3 && t.n * (t.key.startsWith("cat:") ? 3 : 8) >= own.length).sort((a, b) => b.n * b.weight - a.n * a.weight || (a.key < b.key ? -1 : 1));
}

const wantedScore = (c: PostCard) => (c.wanted ? 1.5 + Math.min(1.5, (c.wanted - 3) * 0.15) : 0);
/** What makes somebody stop. */
const SEALED = /\b(?:booster|sealed|blaster|box|pack)\b/i;
export const stopping = (c: PostCard) => (SEALED.test(`${c.name} ${c.variant}`) && !c.grader ? -1.8 : 0) + wantedScore(c) * 1.1 + 2 * c.standing ** 1.5 + (c.alone ? 0.3 + 0.6 * c.standing : 0) + (/^10\b/.test(c.grade) ? 0.25 : 0) + (c.grader ? 0.1 : 0) - (c.asked ? 0.8 : 0);

const sameName = (a: PostCard, b: PostCard) => {
  const [x, y] = [a, b].map((c) => normalizeText(c.name));
  return x === y || x.split(" ").at(-1) === y.split(" ").at(-1) && a.category === b.category;
};

/** How much this card adds to the ones chosen already. */
function worth(c: PostCard, chosen: readonly PostCard[], about: readonly Theme[], size: number): number {
  let s = stopping(c) + (c.behind ? 0.25 : 0);
  for (const t of about.slice(0, 3)) if (t.has(c)) s += 1.1 * Math.min(1, (t.n / size) * 1.6) * 0.62 ** chosen.filter(t.has).length;
  if (c.toSee) s += chosen.some((x) => x.toSee) ? -9 : -0.4;
  const names = chosen.filter((x) => sameName(x, c)).length;
  s -= names * (about[0]?.key.startsWith("name:") && about[0].has(c) ? 0.25 : 1.3);
  if (chosen.some((x) => normalizeText(x.name) === normalizeText(c.name) && normalizeText(x.set_name) === normalizeText(c.set_name) && x.card_number === c.card_number)) s -= 3;
  const inSet = chosen.filter((x) => x.set_name === c.set_name).length;
  return s - Math.max(0, inSet - 2) * 0.4;
}
const bestOf = (cards: readonly PostCard[], score: (c: PostCard) => number): PostCard | undefined => {
  let best: PostCard | undefined, most = -Infinity;
  for (const c of cards) { const s = score(c); if (s > most || (s === most && c.id < best!.id)) { best = c; most = s; } }
  return best;
};

/** How many cards look right: seven or five lie well around a large one, and fewer than five lie in a row. */
export const howMany = (n: number) => (n >= MOST_CARDS ? MOST_CARDS : Math.min(5, n));

/** The first one is drawn large. */
export function choose(cards: readonly PostCard[], count = howMany(cards.length), start: readonly PostCard[] = []): PostCard[] {
  const about = themes(cards), size = Math.max(1, cards.length);
  const out = [...start];
  while (out.length < Math.min(count, cards.length)) {
    const left = cards.filter((c) => !out.includes(c));
    // The large one has to be something people can have.
    const pick = out.length ? bestOf(left, (c) => worth(c, out, about, size)) : bestOf(left.some((c) => !c.toSee) ? left.filter((c) => !c.toSee) : left, stopping);
    out.push(pick!);
  }
  return out;
}

/** One tap on a card: the next best one in its place. `seen`: what was there before, not offered again until everything was. */
export function swapFor(cards: readonly PostCard[], picks: readonly PostCard[], at: number, seen: ReadonlySet<number>): PostCard | null {
  const others = picks.filter((_, i) => i !== at);
  const free = cards.filter((c) => !picks.includes(c));
  const fresh = free.filter((c) => !seen.has(c.id));
  const about = themes(cards);
  const from = fresh.length ? fresh : free;
  const own = at === 0 ? from.filter((c) => !c.toSee) : from;
  return bestOf(own.length ? own : from, (c) => worth(c, others, about, cards.length)) ?? null;
}

/** Why it is in the picture, for the vendor alone. */
export function whyChosen(c: PostCard, cards: readonly PostCard[]): string {
  if (c.wanted) return `${c.wanted} people look for it at this show`;
  if (c.toSee) return "Just to see. The picture says so";
  if (cards.length && cards.length <= howMany(cards.length)) return "Your whole case fits in the picture";
  if (c.alone) return "No other case there has one so far";
  const about = themes(cards).find((t) => !t.key.startsWith("cat:") && t.has(c));
  if (about) return `${about.name}: what your case is about`;
  if (c.standing >= 0.8) return "One of your strongest cards";
  return c.behind ? "Nobody sees it walking by: it is behind the case" : "Adds something different";
}
/** Where a card is, from its row. */
export const isBehind = (location: CardLocation) => location === "behind_case";
