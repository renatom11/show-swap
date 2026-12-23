// Makes an order of stops cheaper: reverses stretches and moves runs of up to three stops, taking every change that helps, until
// none does. It tries tens of thousands of orders for a full walk and one server thread does it for everybody, so nothing is built
// for an order that is only tried. order.test.ts holds it to a plain version that adds up every order from the start.

/** What an order costs, one stop after the other. What a stop adds may depend only on the stops before it and on how many come after. */
export interface Tally {
  /** Stops in an order. */
  n: number;
  /** Squares from stop `a` to stop `b`: `dist[a * n + b]`. Row n is where the person starts. */
  dist: Float64Array;
  /** Null: an order costs its squares and nothing else. Otherwise what it costs when all of it is added up (see Step). */
  step: Step | null;
  /** 1 for every stop where it matters when somebody arrives. The others add their squares only. */
  fussy: Uint8Array;
  /** Getting everywhere a minute later saves at most this much waiting, however many stops there are to wait at. */
  saves: number;
  /** Minutes to walk a square. */
  pace: number;
  /** With a Step that adds to `extra`: the least it adds for stop `i` when somebody gets there at `clock` or up to `within` minutes later. */
  least?: { within: number; of(i: number, clock: number): number };
}
/**
 * Goes on from `s` (what the order came to so far) to stop `i`, coming from `at`, with `left` stops still to come after it. False when
 * the order is past a bound of its own and cannot be used.
 */
export type Step = (s: Sum, at: number, i: number, left: number) => boolean;
export interface Sum { /** Never gets smaller on the way. */ total: number; clock: number; /** On top of the total, also never smaller. */ extra: number }

const BETTER = 1e-9;
const PASSES = 30;

/** Works on order[lo..hi) in place and returns what the whole order costs in the end. */
export function improve(order: number[], lo: number, hi: number, tally: Tally): number {
  return tally.step ? improveSteps(order, lo, hi, tally, tally.step) : improveSquares(order, lo, hi, tally);
}

/** Only squares count: a change is the difference of the few legs it touches. They are whole numbers, so nothing is lost by that. */
function improveSquares(order: number[], lo: number, hi: number, { n, dist }: Tally): number {
  const size = order.length;
  const d = (a: number, b: number) => (b < 0 ? 0 : dist[a * n + b]);
  const at = (k: number) => (k < 0 ? n : k < size ? order[k] : -1);
  for (let pass = 0, better = true; better && pass < PASSES; pass++) {
    better = false;
    for (let i = lo; i < hi - 1; i++) {
      for (let j = i + 1; j < hi; j++) {
        const [p, a, b, q] = [at(i - 1), order[i], order[j], at(j + 1)];
        if (d(p, b) + d(a, q) - d(p, a) - d(b, q) >= -BETTER) continue;
        for (let x = i, y = j; x < y; x++, y--) [order[x], order[y]] = [order[y], order[x]];
        better = true;
      }
    }
    for (let len = 1; len <= 3; len++) {
      for (let i = lo; i + len <= hi; i++) {
        for (let to = lo; to + len <= hi; to++) {
          if (to === i) continue;
          const [p, a, b, q] = [at(i - 1), order[i], order[i + len - 1], at(i + len)];
          // Its new neighbours, with the run taken out.
          const before = to < i ? at(to - 1) : at(to + len - 1), after = to < i ? order[to] : at(to + len);
          if (d(p, q) - d(p, a) - d(b, q) + d(before, a) + d(b, after) - d(before, after) >= -BETTER) continue;
          order.splice(to, 0, ...order.splice(i, len));
          better = true;
        }
      }
    }
  }
  let total = 0;
  for (let k = 0; k < size; k++) total += d(at(k - 1), order[k]);
  return total;
}

/**
 * Times or crowds count too, so an order is added up again from the first place where it differs. Most are given up long before the
 * end: what comes after the change stays in its order, and being there later can only save some waiting.
 */
function improveSteps(order: number[], lo: number, hi: number, { n, dist, fussy, saves, pace, least }: Tally, step: Step): number {
  const size = order.length;
  // What `order` came to before each place.
  const sums = Array.from({ length: size + 1 }, (): Sum => ({ total: 0, clock: 0, extra: 0 }));
  // How many of the stops before each place are fussy.
  const minds = new Int32Array(size + 1);
  // What is left of the extra from each place on, at the least, when the rest of the order happens a little later.
  const mild = new Float64Array(size + 1);
  const s: Sum = { total: 0, clock: 0, extra: 0 };
  /** What `next` costs, or Infinity as soon as it cannot be under `limit`. It is `order` with [from, to] put another way. */
  const go = (next: ArrayLike<number>, from: number, to: number, limit: number): number => {
    const end = sums[size];
    if (minds[to + 1] === minds[from]) {
      // Nobody minds the change itself: it is so many squares more or less, and that much later or earlier for the rest.
      let more = 0;
      for (let k = from; k <= to + 1 && k < size; k++) more += dist[(k ? next[k - 1] : n) * n + next[k]] - dist[(k ? order[k - 1] : n) * n + order[k]];
      const kept = least && more * pace < least.within ? mild[to + 1] : 0;
      if (more >= 0 && more * (1 - pace * saves) + kept - (end.extra - sums[to + 1].extra) >= 0) return Infinity;
    }
    s.total = sums[from].total; s.clock = sums[from].clock; s.extra = sums[from].extra;
    for (let k = from; k < size; k++) {
      if (!step(s, k ? next[k - 1] : n, next[k], size - k - 1)) return Infinity;
      if (s.total + s.extra >= limit) return Infinity;
      if (k !== to + 1) continue;
      const late = s.clock - sums[k + 1].clock;
      const kept = least && late < least.within ? mild[k + 1] : 0;
      if (late >= 0 && s.total + s.extra + end.total - sums[k + 1].total - late * saves + kept >= limit) return Infinity;
    }
    return s.total + s.extra;
  };
  const settle = (from: number) => {
    s.total = sums[from].total; s.clock = sums[from].clock; s.extra = sums[from].extra;
    for (let k = from; k < size; k++) {
      step(s, k ? order[k - 1] : n, order[k], size - k - 1);
      sums[k + 1].total = s.total; sums[k + 1].clock = s.clock; sums[k + 1].extra = s.extra;
    }
    if (least) for (let k = size - 1; k >= 0; k--) mild[k] = mild[k + 1] + least.of(order[k], sums[k + 1].clock);
    for (let k = 0; k < size; k++) minds[k + 1] = minds[k] + fussy[order[k]];
  };
  settle(0);
  let best = s.total + s.extra;
  const next = Int32Array.from(order);
  /** `next` differs from `order` only in [from, to]. Afterwards it is the same again. */
  const attempt = (from: number, to: number): boolean => {
    const c = go(next, from, to, best);
    const yes = c < best - BETTER;
    if (yes) {
      best = c;
      for (let k = from; k <= to; k++) order[k] = next[k];
      settle(from);
    } else for (let k = from; k <= to; k++) next[k] = order[k];
    return yes;
  };
  for (let pass = 0, better = true; better && pass < PASSES; pass++) {
    better = false;
    for (let i = lo; i < hi - 1; i++) {
      for (let j = i + 1; j < hi; j++) {
        for (let k = i; k <= j; k++) next[k] = order[i + j - k];
        if (attempt(i, j)) better = true;
      }
    }
    for (let len = 1; len <= 3; len++) {
      for (let i = lo; i + len <= hi; i++) {
        for (let to = lo; to + len <= hi; to++) {
          if (to === i) continue;
          for (let k = 0; k < len; k++) next[to + k] = order[i + k];
          if (to < i) for (let k = to; k < i; k++) next[k + len] = order[k];
          else for (let k = i; k < to; k++) next[k] = order[k + len];
          if (attempt(Math.min(i, to), Math.max(i, to) + len - 1)) better = true;
        }
      }
    }
  }
  return best;
}
