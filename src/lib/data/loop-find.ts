// Finding trade loops: A gives to B, B gives to C, C gives to A. Pure, no database, so it can be tested and timed alone.
// People are the points of a graph and "you have something I want" are its lines. Only loops through one person are looked
// for, so the work depends on who wants what they have and who has what they want, not on the size of the show.
import type { Want } from "@/lib/types";
import { wantMatcher, type MatchableCard } from "./want-match";

export interface LoopCard extends MatchableCard {
  card_id: number;
  /** Null for an attendee's own card. */
  show_card_id: number | null;
}
/** legs[i].giver gives legs[i].card to legs[i + 1].giver, and the last one gives to the first. The first is the viewer. */
export interface FoundLoop { key: string; cards: LoopCard[]; values: (number | null)[]; score: number }

/** Give or get less than this share of the other side and it is not a trade any more. */
export const MIN_SHARE = 0.5;
/** From here on two cards count as about even. */
export const EVEN_SHARE = 0.8;
/** At most this many of one person's cards are tried against another's. */
const PER_PAIR = 12;
/** Combinations looked at in one search. Reached only by somebody whose cards half the show wants. */
export const MAX_TRIES = 30_000;
/** How many different loops may offer the same card, coming or going, so the list has some choice in it. */
const PER_CARD = 2;

/** The cards in giving order, turned so that the smallest id comes first: the same loop has the same key for everyone in it. */
export function loopKey(cardIds: readonly number[]): string {
  const at = cardIds.indexOf(Math.min(...cardIds));
  return [...cardIds.slice(at), ...cardIds.slice(0, at)].join(".");
}
export function parseLoopKey(key: string): number[] | null {
  if (!/^\d{1,15}(\.\d{1,15}){1,2}$/.test(key)) return null;
  const ids = key.split(".").map(Number);
  return new Set(ids).size === ids.length && loopKey(ids) === key ? ids : null;
}
export const passKey = (userId: number, give: number, get: number) => `${userId}:${give}:${get}`;

/** What one side gives next to what it gets: 1 = the same, null = one of them has no value. */
export function share(give: number | null, get: number | null): number | null {
  return give === null || get === null ? null : Math.min(give, get) / Math.max(give, get, 1);
}

/** 0 or less: not worth showing. Fairness for whoever does worst counts most, then a shorter loop, then bigger cards. */
export function scoreLoop(values: readonly (number | null)[]): number {
  const shares = values.map((v, i) => share(v, values[(i + values.length - 1) % values.length]));
  if (shares.some((s) => s !== null && s < MIN_SHARE)) return 0;
  // Not knowing is worse than about even and better than plainly lopsided.
  const known = shares.map((s) => s ?? 0.5);
  const worst = Math.min(...known);
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  const size = values.reduce<number>((n, v) => n + (v ?? 0), 0) / values.length;
  return worst * 100 + mean * 20 + (values.length === 2 ? 8 : 0) + Math.log10(size / 100 + 1) * 4;
}

interface Valued { card: LoopCard; cents: number | null }
/** Cheapest first, cards without a value last. */
const byValue = (a: Valued, b: Valued) => (a.cents ?? Infinity) - (b.cents ?? Infinity) || a.card.card_id - b.card.card_id;

/** The k cards closest in value to `target`; when nothing is known, the first ones. */
function nearest(sorted: readonly Valued[], target: number | null, k: number): Valued[] {
  let n = sorted.length;
  while (n > 0 && sorted[n - 1].cents === null) n--;
  if (target === null || n === 0) return sorted.slice(0, k);
  let hi = 0;
  for (let end = n; hi < end; ) {
    const mid = (hi + end) >> 1;
    if (sorted[mid].cents! < target) hi = mid + 1;
    else end = mid;
  }
  let lo = hi - 1;
  const out: Valued[] = [];
  while (out.length < k && (lo >= 0 || hi < n)) {
    if (hi >= n || (lo >= 0 && target - sorted[lo].cents! <= sorted[hi].cents! - target)) out.push(sorted[lo--]);
    else out.push(sorted[hi++]);
  }
  return out;
}
/** Up to PER_PAIR cards from the whole range of values. */
function spread(sorted: readonly Valued[]): readonly Valued[] {
  if (sorted.length <= PER_PAIR) return sorted;
  return Array.from({ length: PER_PAIR }, (_, i) => sorted[Math.floor((i * (sorted.length - 1)) / (PER_PAIR - 1))]);
}

const group = (cards: readonly LoopCard[], into: Map<number, Set<LoopCard>>) => {
  for (const c of cards) {
    const s = into.get(c.owner_id);
    if (s) s.add(c);
    else into.set(c.owner_id, new Set([c]));
  }
};

export interface FindInput {
  viewer: number;
  /** What the viewer would give. */
  gives: readonly LoopCard[];
  /** What everybody else at the show would give. The viewer's own cards in it are left alone. */
  pool: readonly LoopCard[];
  /** Active wants of everybody taking part, the viewer included. */
  wants: readonly Want[];
  /** Cards of the pool that the viewer is missing from a set they build. Those count like a want. */
  holes?: readonly LoopCard[];
  /** People with a booth. A loop needs one: that is where it meets. */
  vendors: ReadonlySet<number>;
  /** passKey() of every swap somebody said no to. */
  passes: ReadonlySet<string>;
  /** Keys of loops not to show. */
  hidden: ReadonlySet<string>;
  /** Market values for these card ids. Called once, only for cards that could be in a loop. */
  /** Whether this card came from that person at this show: it does not go back there. */
  back?: (cardId: number, person: number) => boolean;
  values: (cardIds: readonly number[]) => Record<number, { cents: number } | null>;
  limit?: number;
}

/** The best loops through the viewer, best first. */
export function findLoops(input: FindInput): FoundLoop[] {
  const { viewer, gives, pool, wants, vendors, passes, hidden, holes = [], limit = 6, back = () => false } = input;
  if (!gives.length || !pool.length) return [];
  const byUser = new Map<number, Want[]>();
  for (const w of wants) byUser.set(w.user_id, [...(byUser.get(w.user_id) ?? []), w]);
  if (!byUser.has(viewer) && !holes.length) return [];

  const inPool = wantMatcher(pool);
  /** Everything this person wants, by who has it. */
  const wantedBy = (user: number) => {
    const out = new Map<number, Set<LoopCard>>();
    for (const w of byUser.get(user) ?? []) group(inPool(w).filter((c) => !back(c.card_id, user)), out);
    return out;
  };
  const iWant = wantedBy(viewer);
  group(holes.filter((c) => c.owner_id !== viewer && !back(c.card_id, viewer)), iWant);
  if (!iWant.size) return [];
  // Who wants what the viewer has.
  const inGives = wantMatcher(gives);
  const wantMine = new Map<number, Set<LoopCard>>();
  for (const w of wants) {
    if (w.user_id === viewer) continue;
    for (const c of inGives(w)) if (!back(c.card_id, w.user_id)) wantMine.set(w.user_id, (wantMine.get(w.user_id) ?? new Set()).add(c));
  }
  if (!wantMine.size) return [];

  // Pairs of people first, cards after: q takes the viewer's card, r has the card for the viewer.
  const routes: { q: number; r: number; between: Set<LoopCard> | null }[] = [];
  const used = new Set<LoopCard>();
  const note = (cards: Iterable<LoopCard>) => { for (const c of cards) used.add(c); };
  for (const [r, theirs] of iWant) {
    if (wantMine.has(r) && (vendors.has(viewer) || vendors.has(r))) {
      routes.push({ q: r, r, between: null });
      note(theirs);
      note(wantMine.get(r)!);
    }
    for (const [q, between] of wantedBy(r)) {
      if (q === viewer || q === r || !wantMine.has(q) || !(vendors.has(viewer) || vendors.has(q) || vendors.has(r))) continue;
      routes.push({ q, r, between });
      note(theirs);
      note(between);
      note(wantMine.get(q)!);
    }
  }
  if (!routes.length) return [];

  const values = input.values([...used].map((c) => c.card_id));
  const cents = (c: LoopCard) => values[c.card_id]?.cents ?? null;
  const cache = new Map<Set<LoopCard>, Valued[]>();
  const sorted = (cards: Set<LoopCard>): Valued[] => {
    let out = cache.get(cards);
    if (!out) cache.set(cards, (out = [...cards].map((card) => ({ card, cents: cents(card) })).sort(byValue)));
    return out;
  };

  // One loop per swap as the viewer sees it, "this for that": the best way round to it.
  const best = new Map<string, FoundLoop>();
  let tries = 0;
  const consider = (chain: Valued[]) => {
    tries++;
    const cards = chain.map((v) => v.card);
    // Everybody gives cards[i] and gets the card before it.
    if (cards.some((c, i) => passes.has(passKey(c.owner_id, c.card_id, cards[(i + cards.length - 1) % cards.length].card_id)))) return;
    const vals = chain.map((v) => v.cents);
    const score = scoreLoop(vals);
    if (score <= 0) return;
    const swap = `${cards[0].card_id}:${cards[cards.length - 1].card_id}`;
    if ((best.get(swap)?.score ?? 0) >= score) return;
    const key = loopKey(cards.map((c) => c.card_id));
    if (hidden.has(key)) return;
    best.set(swap, { key, cards, values: vals, score });
  };
  for (const { q, r, between } of routes) {
    if (tries >= MAX_TRIES) break;
    const theirs = sorted(iWant.get(r)!);
    for (const g of spread(sorted(wantMine.get(q)!))) {
      for (const d of nearest(theirs, g.cents, 3)) {
        if (!between) consider([g, d]);
        else {
          const middle = g.cents === null || d.cents === null ? (g.cents ?? d.cents) : Math.sqrt(g.cents * d.cents);
          for (const c of nearest(sorted(between), middle, 2)) consider([g, c, d]);
        }
      }
    }
  }

  const out: FoundLoop[] = [];
  const shown = new Map<number, number>();
  for (const l of [...best.values()].sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1))) {
    const ends = [l.cards[0].card_id, l.cards[l.cards.length - 1].card_id];
    if (ends.some((id) => (shown.get(id) ?? 0) >= PER_CARD)) continue;
    for (const id of ends) shown.set(id, (shown.get(id) ?? 0) + 1);
    out.push(l);
    if (out.length >= limit) break;
  }
  return out;
}
