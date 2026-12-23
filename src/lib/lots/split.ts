// Who should split a lot: the group of two to four people whose wishes together cover as much of it as possible, and who gets
// which card. Pure and small on purpose: no database, no names, no reasons, and the same answer for the same input every time.

export interface Wisher {
  id: number;
  /** The cards of the lot they would take. Anything that is not in the lot is ignored. */
  cards: readonly number[];
  /** They asked to be matched themselves. With enough of the lot covered, a group with one of them goes first. */
  asked?: boolean;
}
export interface Split {
  /** In the order of their ids. Everybody has at least one card. */
  shares: { id: number; cards: number[] }[];
  /** Cards nobody in the group wants. */
  left: number[];
}

export const MIN_GROUP = 2;
export const MAX_GROUP = 4;
/** People looked at for one lot. Four out of 24 are 10,626 groups, 12,926 with the smaller ones: a few milliseconds. */
export const MAX_WISHERS = 24;
export const MAX_LOT_CARDS = 60;
/** A group that leaves more than this part of the lot unclaimed is no help to anybody at the table. */
export const MIN_COVERED = 0.5;

// A set of up to 60 cards as two numbers of 30 bits.
type Bits = readonly [number, number];
const count = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };
const size = ([a, b]: Bits) => count(a) + count(b);

/**
 * Give every wanted card to somebody who wants it, as evenly as the wishes allow. Cards go to whoever has the fewest so far; then
 * one is passed along a chain of people who want each other's as long as that takes from somebody who has two more than another.
 */
export function shareOut(people: readonly Wisher[], cards: readonly number[]): Split {
  const wants = people.map((p) => new Set(p.cards));
  const shares: number[][] = people.map(() => []);
  const left: number[] = [];
  const fans = (card: number) => wants.flatMap((w, i) => (w.has(card) ? [i] : []));
  // What only one person wants is theirs; the contested cards then even things out.
  const order = cards.map((card, at) => ({ card, at, who: fans(card) })).sort((a, b) => a.who.length - b.who.length || a.at - b.at);
  for (const { card, who } of order) {
    if (!who.length) { left.push(card); continue; }
    shares[who.reduce((best, i) => (shares[i].length < shares[best].length ? i : best))].push(card);
  }
  for (let moved = true; moved;) {
    moved = false;
    const rich = shares.map((_, i) => i).sort((a, b) => shares[b].length - shares[a].length || a - b);
    for (const from of rich) {
      // Who can be reached by handing cards on, and over whom.
      const via = new Map<number, { prev: number; card: number }>();
      const queue = [from];
      let to = -1;
      for (const i of queue) {
        if (shares[from].length - shares[i].length >= 2) { to = i; break; }
        for (const card of shares[i]) for (const j of fans(card)) if (j !== from && !via.has(j)) { via.set(j, { prev: i, card }); queue.push(j); }
      }
      if (to < 0) continue;
      for (let i = to; i !== from;) {
        const { prev, card } = via.get(i)!;
        shares[prev].splice(shares[prev].indexOf(card), 1);
        shares[i].push(card);
        i = prev;
      }
      moved = true;
      break;
    }
  }
  const place = new Map(cards.map((c, i) => [c, i]));
  const sorted = (list: number[]) => list.sort((a, b) => place.get(a)! - place.get(b)!);
  return { shares: people.map((p, i) => ({ id: p.id, cards: sorted(shares[i]) })), left: sorted(left) };
}

const spread = (s: Split) => {
  const n = s.shares.map((x) => x.cards.length);
  return Math.max(...n) - Math.min(...n);
};

/** At most MAX_WISHERS people: whoever asked, then for each card, rarest first, the person who wants the most besides it, then the rest. */
function shortlist(people: readonly Wisher[], cards: readonly number[]): Wisher[] {
  const byWish = [...people].sort((a, b) => Number(Boolean(b.asked)) - Number(Boolean(a.asked)) || b.cards.length - a.cards.length || a.id - b.id);
  if (byWish.length <= MAX_WISHERS) return byWish;
  const fans = cards.map((card) => byWish.filter((p) => p.cards.includes(card))).filter((f) => f.length).sort((a, b) => a.length - b.length);
  const picked = new Set(byWish.filter((p) => p.asked).slice(0, MAX_WISHERS / 2));
  for (const f of fans) if (picked.size < MAX_WISHERS && !f.some((p) => picked.has(p))) picked.add(f[0]);
  for (const p of byWish) if (picked.size < MAX_WISHERS) picked.add(p);
  return [...picked];
}

/**
 * The best group for this lot, or null when no two to four people cover enough of it. In this order: somebody in it asked for a
 * partner, it covers the most cards, it is the smallest, more of them asked, the shares are the most even, the lowest ids.
 */
export function findSplit(lot: readonly number[], wishers: readonly Wisher[]): Split | null {
  const cards = [...new Set(lot)].slice(0, MAX_LOT_CARDS);
  if (cards.length < MIN_GROUP) return null;
  const at = new Map(cards.map((c, i) => [c, i]));
  const seen = new Set<number>();
  const people = shortlist(
    wishers.flatMap((w) => {
      const mine = [...new Set(w.cards)].filter((c) => at.has(c));
      if (!mine.length || seen.has(w.id)) return [];
      seen.add(w.id);
      return [{ ...w, cards: mine }];
    }),
    cards,
  ).sort((a, b) => a.id - b.id);
  const bits: Bits[] = people.map((p) => {
    const b: [number, number] = [0, 0];
    for (const c of p.cards) { const i = at.get(c)!; b[i < 30 ? 0 : 1] |= 1 << (i % 30); }
    return b;
  });

  const enough = Math.max(MIN_GROUP, Math.ceil(cards.length * MIN_COVERED));
  let best: { rank: number[]; split: Split } | null = null;
  const beats = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return false; };
  const look = (group: number[], covered: Bits, asked: number) => {
    if (group.length >= MIN_GROUP) {
      const n = size(covered);
      if (n >= enough) {
        const rank = [asked ? 1 : 0, n, -group.length, asked];
        if (!best || !beats(best.rank.slice(0, 4), rank)) {
          const split = shareOut(group.map((i) => people[i]), cards);
          const full = [...rank, -spread(split)];
          // Two people who want the same single card cannot split anything.
          if (split.shares.every((s) => s.cards.length) && (!best || beats(full, best.rank))) best = { rank: full, split };
        }
      }
    }
    if (group.length === MAX_GROUP) return;
    for (let i = (group.at(-1) ?? -1) + 1; i < people.length; i++) {
      look([...group, i], [covered[0] | bits[i][0], covered[1] | bits[i][1]], asked + (people[i].asked ? 1 : 0));
    }
  };
  look([], [0, 0], 0);
  return (best as { split: Split } | null)?.split ?? null;
}
