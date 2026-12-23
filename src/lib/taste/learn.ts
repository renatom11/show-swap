// Twenty questions with cards. The learner keeps a list of everything a person at this show could be into ("Charizard", "vintage
// holos", "Detroit sports", "graded basketball") and supposes that somebody is into one or two of them. Each answer makes every
// such pair more or less likely (plain Bayes, with room for a slip of the thumb). The next card is the one whose answer is
// expected to settle the most: early on that spreads over the room; after a yes it is the card that half of the remaining
// explanations predict and the other half do not, which is another Charizard, or another 1999 holo.
// Pure: the same cards and answers always give the same next card. No randomness, no clock, no database.
import { isProduct, sameDesign, traitsOf, type Facet, type TasteCard, type Trait } from "./traits";

export interface Answer { card: TasteCard; liked: boolean }

/** One thing somebody can be into: a trait, or two together. */
export interface Interest {
  key: string;
  traits: Trait[];
  /** What it says about a card; also in ./words. */
  kind: string;
}

/** How likely each kind is before the first answer. Only the proportions count. */
const KINDS: [kind: string, weight: number][] = [
  ["who", 1.6], ["era", 1.5], ["cat", 1], ["set", 1], ["town", 1], ["era+look", 1], ["look", 0.6],
  ["era+form", 0.4], ["who+era", 0.4], ["cat+form", 0.4], ["town+cat", 0.3], ["cat+look", 0.4], ["cat+band", 0.3], ["era+band", 0.3], ["who+form", 0.2],
  ["form", 0.15], ["band", 0.15],
];
const PARTS = KINDS.map(([kind, weight]) => ({ kind, weight, facets: kind.split("+") as Facet[] }));
/** Kept small enough that a phone works out the next card between two taps. */
const MAX_INTERESTS = 240;

/** A yes to something they are into, and a yes to something they are not. */
const YES = 0.88, SLIP = 0.07;
const TWO_THINGS = 0.6;
const NOTHING = 0.03;

const bits = (p: number) => (p <= 0 || p >= 1 ? 0 : -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)));
const NOISE_YES = bits(YES), NOISE_SLIP = bits(SLIP);
/** With less than this to learn from the best card left, asking on is a waste of somebody's time. */
const ENOUGH = 0.2;

export function interestsOf(c: TasteCard): Interest[] {
  const t = traitsOf(c);
  return PARTS.flatMap(({ kind, facets: [a, b] }) =>
    t[a].flatMap((x) => (b ? t[b].map((y) => ({ key: `${x.key}+${y.key}`, traits: [x, y], kind })) : [{ key: x.key, traits: [x], kind }])));
}

export class Learner {
  readonly interests: Interest[] = [];
  private readonly index = new Map<string, number>();
  private readonly covers = new Map<TasteCard, number[]>();
  /** joint[i * n + j]: they are into i and j. The diagonal: into i and nothing else. Symmetric; each pair is stored twice. */
  private readonly joint: Float64Array;
  private none = NOTHING;
  readonly answers: Answer[] = [];

  /** `cards`: what the interests are made from. Answers about cards that are not among them are welcome (from another show). */
  constructor(cards: readonly TasteCard[], answers: readonly Answer[] = []) {
    const all = [...new Map([...cards, ...answers.map((a) => a.card)].map((c) => [c.id, c])).values()];
    const found = new Map<string, { interest: Interest; cards: number[] }>();
    all.forEach((c, at) => {
      for (const i of interestsOf(c)) {
        const have = found.get(i.key);
        if (have) have.cards.push(at);
        else found.set(i.key, { interest: i, cards: [at] });
      }
    });
    // Two that cover the same cards cannot be told apart: the simpler, more usual one stands for both.
    const rank = new Map(KINDS.map(([kind], i) => [kind, i]));
    const plain = [...found.values()].filter((f) => f.cards.length > 1)
      .sort((a, b) => a.interest.traits.length - b.interest.traits.length || rank.get(a.interest.kind)! - rank.get(b.interest.kind)! || (a.interest.key < b.interest.key ? -1 : 1));
    const seen = new Set<string>();
    let kept = plain.filter((f) => { const k = f.cards.join(); return !seen.has(k) && Boolean(seen.add(k)); });
    // What many cards share is likelier to be what somebody came for, but not in proportion.
    const share = new Map<string, number>();
    for (const f of kept) share.set(f.interest.kind, (share.get(f.interest.kind) ?? 0) + Math.sqrt(f.cards.length));
    const weight = new Map(KINDS);
    const prior = (f: (typeof kept)[number]) => (weight.get(f.interest.kind)! * Math.sqrt(f.cards.length)) / share.get(f.interest.kind)!;
    if (kept.length > MAX_INTERESTS) {
      const yes = new Set(answers.filter((a) => a.liked).flatMap((a) => interestsOf(a.card).map((i) => i.key)));
      const order = kept.map((f) => ({ f, p: prior(f) + (yes.has(f.interest.key) ? 100 : 0) })).sort((a, b) => b.p - a.p || (a.f.interest.key < b.f.interest.key ? -1 : 1));
      kept = order.slice(0, MAX_INTERESTS).map((o) => o.f);
    }
    kept.forEach((f, i) => { this.interests.push(f.interest); this.index.set(f.interest.key, i); });

    const n = kept.length;
    const p = kept.map(prior);
    const shared = new Uint32Array(n * n);
    const on: number[][] = all.map(() => []);
    kept.forEach((f, i) => { for (const at of f.cards) on[at].push(i); });
    for (const list of on) for (const i of list) for (const j of list) shared[i * n + j]++;
    this.joint = new Float64Array(n * n);
    const single = p.reduce((a, b) => a + b, 0) || 1;
    let pairs = 0;
    // "Charizard and vintage Charizard" is one thing, not two.
    // "Graded cards and raw cards" is everybody.
    const two = (i: number, j: number) => {
      const a = kept[i].cards.length, b = kept[j].cards.length, both = shared[i * n + j];
      return both === Math.min(a, b) || (a + b - both > all.length * 0.9 && all.length > 10) ? 0 : p[i] * p[j];
    };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pairs += two(i, j);
    for (let i = 0; i < n; i++) {
      this.joint[i * n + i] = ((1 - NOTHING) * (1 - (pairs ? TWO_THINGS : 0)) * p[i]) / single;
      for (let j = i + 1; j < n; j++) this.joint[i * n + j] = this.joint[j * n + i] = pairs ? ((1 - NOTHING) * TWO_THINGS * two(i, j)) / pairs : 0;
    }
    for (const a of answers) this.answer(a.card, a.liked);
  }

  /** The interests a card belongs to, by number. */
  private on(c: TasteCard): number[] {
    let have = this.covers.get(c);
    if (!have) {
      have = interestsOf(c).flatMap((i) => this.index.get(i.key) ?? []);
      this.covers.set(c, have);
    }
    return have;
  }
  covered(interest: Interest, c: TasteCard): boolean {
    return interestsOf(c).some((i) => i.key === interest.key);
  }

  answer(card: TasteCard, liked: boolean): void {
    this.answers.push({ card, liked });
    const n = this.interests.length;
    const hit = new Uint8Array(n);
    for (const i of this.on(card)) hit[i] = 1;
    const into = liked ? YES : 1 - YES, not = liked ? SLIP : 1 - SLIP;
    let sum = (this.none *= not);
    for (let i = 0; i < n; i++) {
      for (let j = i; j < n; j++) {
        const v = this.joint[i * n + j] * (hit[i] || hit[j] ? into : not);
        this.joint[i * n + j] = this.joint[j * n + i] = v;
        sum += v;
      }
    }
    this.none /= sum;
    for (let k = 0; k < n * n; k++) this.joint[k] /= sum;
    this.totals = null;
  }

  private totals: Float64Array | null = null;
  /** How likely each interest is, alone or as one of two. */
  belief(): Float64Array {
    if (this.totals) return this.totals;
    const n = this.interests.length;
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out[i] += this.joint[i * n + j];
    return (this.totals = out);
  }
  /** How likely it is that they are into both. */
  both(a: Interest, b: Interest): number {
    const i = this.index.get(a.key), j = this.index.get(b.key);
    return i === undefined || j === undefined || i === j ? 0 : this.joint[i * this.interests.length + j];
  }

  /** How likely it is that one of the things they are into covers this card: 0 to 1. */
  score(c: TasteCard): number {
    const n = this.interests.length;
    const total = this.belief();
    const list = this.on(c);
    let p = 0;
    for (let a = 0; a < list.length; a++) {
      p += total[list[a]];
      for (let b = a + 1; b < list.length; b++) p -= this.joint[list[a] * n + list[b]];
    }
    return Math.min(1, Math.max(0, p));
  }

  /** What an answer about this card is expected to settle, in bits. */
  gain(c: TasteCard): number {
    const p = this.score(c);
    return bits(p * YES + (1 - p) * SLIP) - (p * NOISE_YES + (1 - p) * NOISE_SLIP);
  }

  /**
   * The card to ask about now, or null when there is none left. `enough`: also null when no card would teach much any more. Somebody
   * who has hardly said yes yet always gets the next one: theirs may still come.
   */
  next(cards: readonly TasteCard[], enough = false): TasteCard | null {
    const asked = new Set(this.answers.map((a) => sameDesign(a.card)));
    let best: TasteCard | null = null, most = -1;
    for (const c of cards) {
      if (isProduct(c) || asked.has(sameDesign(c))) continue;
      const g = this.gain(c);
      // The first of equals wins: `cards` come best looking first.
      if (g > most * 1.01 + 1e-9) [best, most] = [c, g];
    }
    return enough && most < ENOUGH && this.answers.filter((a) => a.liked).length > 1 ? null : best;
  }
}

/** Asked at the least and at the most. About a minute. */
export const SHORTEST = 12, LONGEST = 15;
/** Fewer different cards than this and there is nothing to find out. */
export const FEWEST_CARDS = 4;
/** How many to ask at a show with this many different cards. A small room gets a short round, so that there is something left to find. */
export function roundLength(different: number): { least: number; most: number } {
  if (different < FEWEST_CARDS) return { least: 0, most: 0 };
  const most = Math.min(LONGEST, Math.ceil(different * 0.6));
  return { least: Math.min(SHORTEST, most), most };
}

/** Cards sent to the phone. Enough to choose from, small enough for a hall with bad signal. */
export const DECK = 140;
/**
 * The cards of a show to ask about: one of each design, dealt out in turn from every sport or game and era, so a room full of
 * Pokemon still keeps its three hockey cards. Within a pile, names that come up often go first (a taste for one can be told from
 * a single yes), then cards with a photo.
 */
export function dealDeck<T extends TasteCard & { image_url?: string }>(cards: readonly T[], size = DECK): T[] {
  const designs = new Map<string, T>();
  for (const c of cards) {
    if (isProduct(c)) continue;
    const k = sameDesign(c), have = designs.get(k);
    if (!have || (!have.image_url && c.image_url)) designs.set(k, c);
  }
  const all = [...designs.values()];
  const names = new Map<string, number>();
  const who = (c: T) => traitsOf(c).who[0]?.key ?? "";
  for (const c of all) names.set(who(c), (names.get(who(c)) ?? 0) + 1);
  const worth = (c: T) => Math.min(names.get(who(c)) ?? 0, 6) * 2 + (c.image_url ? 3 : 0) + (c.cents ? 1 : 0);
  const piles = new Map<string, T[]>();
  for (const c of all) {
    const t = traitsOf(c), k = `${t.cat[0]?.key}|${t.era[0]?.key}`;
    piles.set(k, [...(piles.get(k) ?? []), c]);
  }
  const order = [...piles.values()].map((p) => p.sort((a, b) => worth(b) - worth(a) || a.id - b.id)).sort((a, b) => b.length - a.length || a[0].id - b[0].id);
  const out: T[] = [];
  for (let turn = 0; out.length < Math.min(size, all.length); turn++) for (const p of order) if (p[turn] && out.length < size) out.push(p[turn]);
  return out;
}
