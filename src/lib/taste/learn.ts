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

/** Interests in the order in which they stand for others that cover the same cards: the simpler, more usual one first. */
const RANK = new Map(KINDS.map(([kind], i) => [kind, i]));
const simplest = (a: Interest, b: Interest) => a.traits.length - b.traits.length || RANK.get(a.kind)! - RANK.get(b.kind)! || (a.key < b.key ? -1 : 1);

/** An interest and the cards it covers: how many, and two hashes of which ones, enough to tell whether two cover the same. */
interface Found { interest: Interest; count: number; a: number; b: number }
const cover = (f: Found, at: number) => {
  f.count++;
  f.a = (Math.imul(f.a, 31) + at + 1) | 0;
  f.b = Math.imul(f.b ^ (at + 1), 0x01000193);
};
/** Those that cover more than one card, one for each set of cards. `list` in the order of `simplest`. */
function distinct(list: readonly Found[]): Found[] {
  const seen = new Set<string>();
  return list.filter((f) => { const k = `${f.count}:${f.a}:${f.b}`; return f.count > 1 && !seen.has(k) && Boolean(seen.add(k)); });
}

/** What the cards of a room have in common. Made once, it serves any number of learners; the cards themselves may not change. */
export interface CardIndex {
  /** How many cards the interests were found in. */
  size: number;
  byId: Map<number, TasteCard>;
  found: Found[];
  numbers: Map<string, number>;
  /** Card -> its interests, as numbers in `found`. */
  on: Map<TasteCard, Int32Array>;
  inOrder: Found[];
  kept: Found[];
}
/** `others`: cards that will be asked about but do not count, such as sold ones. */
export function indexCards(cards: readonly TasteCard[], others: readonly TasteCard[] = []): CardIndex {
  const found: Found[] = [], numbers = new Map<string, number>(), on = new Map<TasteCard, Int32Array>();
  cards.forEach((c, at) => {
    on.set(c, Int32Array.from(interestsOf(c), (interest) => {
      let n = numbers.get(interest.key);
      if (n === undefined) { numbers.set(interest.key, (n = found.length)); found.push({ interest, count: 0, a: 7, b: 0x811c9dc5 | 0 }); }
      cover(found[n], at);
      return n;
    }));
  });
  for (const c of others) on.set(c, Int32Array.from(interestsOf(c).flatMap((i) => numbers.get(i.key) ?? [])));
  const inOrder = [...found].sort((a, b) => simplest(a.interest, b.interest));
  return { size: cards.length, byId: new Map(cards.map((c) => [c.id, c])), found, numbers, on, inOrder, kept: distinct(inOrder) };
}

export class Learner {
  readonly interests: Interest[] = [];
  private readonly index = new Map<string, number>();
  private readonly covers = new Map<TasteCard, number[]>();
  private readonly room: CardIndex;
  /** Number in the room's index -> number here, -1 when it was not kept. */
  private readonly mine: Int32Array;
  /** joint[i * n + j]: they are into i and j. The diagonal: into i and nothing else. Symmetric; each pair is stored twice. */
  private readonly joint: Float64Array;
  private none = NOTHING;
  readonly answers: Answer[] = [];

  /** `cards`: what the interests are made from. Answers about cards that are not among them are welcome (from another show). */
  constructor(cards: readonly TasteCard[] | CardIndex, answers: readonly Answer[] = []) {
    // Somebody's answer stands for the card as they saw it.
    const room = (this.room = "found" in cards ? cards : indexCards([...new Map([...cards, ...answers.map((a) => a.card)].map((c) => [c.id, c])).values()]));
    const extra = [...new Map(answers.map((a) => [a.card.id, a.card])).values()].filter((c) => {
      const have = room.byId.get(c.id);
      return !have || (have !== c && sameDesign(have) !== sameDesign(c));
    });
    const total = room.size + extra.length;
    let kept = room.kept;
    const extraOn: string[][] = [];
    if (extra.length) {
      // The room is shared: what these cards add to it is written on copies.
      const more = new Map<string, Found>();
      extra.forEach((c, i) => {
        extraOn.push(interestsOf(c).map((interest) => {
          let f = more.get(interest.key);
          if (!f) {
            const n = room.numbers.get(interest.key);
            more.set(interest.key, (f = n === undefined ? { interest, count: 0, a: 7, b: 0x811c9dc5 | 0 } : { ...room.found[n] }));
          }
          cover(f, room.size + i);
          return interest.key;
        }));
      });
      const all = room.inOrder.map((f) => more.get(f.interest.key) ?? f);
      for (const f of more.values()) if (!room.numbers.has(f.interest.key)) all.push(f);
      kept = distinct(all.sort((a, b) => simplest(a.interest, b.interest)));
    }
    // What many cards share is likelier to be what somebody came for, but not in proportion.
    const share = new Map<string, number>();
    for (const f of kept) share.set(f.interest.kind, (share.get(f.interest.kind) ?? 0) + Math.sqrt(f.count));
    const weight = new Map(KINDS);
    const prior = (f: (typeof kept)[number]) => (weight.get(f.interest.kind)! * Math.sqrt(f.count)) / share.get(f.interest.kind)!;
    if (kept.length > MAX_INTERESTS) {
      const yes = new Set(answers.filter((a) => a.liked).flatMap((a) => interestsOf(a.card).map((i) => i.key)));
      const order = kept.map((f) => ({ f, p: prior(f) + (yes.has(f.interest.key) ? 100 : 0) })).sort((a, b) => b.p - a.p || (a.f.interest.key < b.f.interest.key ? -1 : 1));
      kept = order.slice(0, MAX_INTERESTS).map((o) => o.f);
    }
    kept.forEach((f, i) => { this.interests.push(f.interest); this.index.set(f.interest.key, i); });

    const n = kept.length;
    const p = kept.map(prior);
    const shared = new Uint32Array(n * n);
    this.mine = new Int32Array(room.found.length).fill(-1);
    kept.forEach((f, i) => { const at = room.numbers.get(f.interest.key); if (at !== undefined) this.mine[at] = i; });
    const together = (list: number[]) => { for (const i of list) for (const j of list) shared[i * n + j]++; };
    for (const c of room.byId.values()) together(this.on(c));
    for (const keys of extraOn) together(keys.flatMap((k) => this.index.get(k) ?? []));
    this.joint = new Float64Array(n * n);
    const single = p.reduce((a, b) => a + b, 0) || 1;
    let pairs = 0;
    // "Charizard and vintage Charizard" is one thing, not two.
    // "Graded cards and raw cards" is everybody.
    const two = (i: number, j: number) => {
      const a = kept[i].count, b = kept[j].count, both = shared[i * n + j];
      return both === Math.min(a, b) || (a + b - both > total * 0.9 && total > 10) ? 0 : p[i] * p[j];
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
      const known = this.room.on.get(c);
      if (known) {
        have = [];
        for (const at of known) if (this.mine[at] >= 0) have.push(this.mine[at]);
      } else have = interestsOf(c).flatMap((i) => this.index.get(i.key) ?? []);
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
    const pile = piles.get(k);
    if (pile) pile.push(c); else piles.set(k, [c]);
  }
  const order = [...piles.values()].map((p) => p.sort((a, b) => worth(b) - worth(a) || a.id - b.id)).sort((a, b) => b.length - a.length || a[0].id - b[0].id);
  const out: T[] = [];
  for (let turn = 0; out.length < Math.min(size, all.length); turn++) for (const p of order) if (p[turn] && out.length < size) out.push(p[turn]);
  return out;
}
