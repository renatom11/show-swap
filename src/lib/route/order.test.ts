import { describe, expect, it } from "vitest";
import { improve, type Step, type Tally } from "./order";

/** Always the same numbers for the same seed. */
function dice(seed: number) {
  let a = seed * 7919 + 1;
  return (n: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

/** The same search without any shortcut: every order that is tried is added up from the start. */
function plainly(order: number[], lo: number, hi: number, { n, dist, step }: Tally): number {
  const cost = (o: readonly number[]) => {
    const s = { total: 0, clock: 0, extra: 0 };
    for (let k = 0; k < o.length; k++) {
      const at = k ? o[k - 1] : n;
      if (!step) s.total += dist[at * n + o[k]];
      else if (!step(s, at, o[k], o.length - k - 1)) return Infinity;
    }
    return s.total + s.extra;
  };
  let best = cost(order);
  const attempt = (next: number[]) => {
    const c = cost(next);
    if (!(c < best - 1e-9)) return false;
    best = c;
    order.splice(0, order.length, ...next);
    return true;
  };
  for (let pass = 0, better = true; better && pass < 30; pass++) {
    better = false;
    for (let i = lo; i < hi - 1; i++) for (let j = i + 1; j < hi; j++) {
      if (attempt([...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)])) better = true;
    }
    for (let len = 1; len <= 3; len++) for (let i = lo; i + len <= hi; i++) for (let to = lo; to + len <= hi; to++) {
      if (to === i) continue;
      const rest = [...order.slice(0, i), ...order.slice(i + len)];
      if (attempt([...rest.slice(0, to), ...order.slice(i, i + len), ...rest.slice(to)])) better = true;
    }
  }
  return best;
}

type Kind = "squares" | "times" | "breaks" | "crowds" | "all";
/** Booths in a hall with the kinds of trouble a route has: the figures are those of planRoute. */
function hall(seed: number, kind: Kind) {
  const pick = dice(seed), n = 2 + pick(13), now = 600, pace = 0.05, slot = 15;
  const spots = Array.from({ length: n + 1 }, () => [pick(60), pick(40)]);
  const dist = new Float64Array((n + 1) * n);
  for (let a = 0; a <= n; a++) for (let b = 0; b < n; b++) dist[a * n + b] = Math.abs(spots[a][0] - spots[b][0]) + Math.abs(spots[a][1] - spots[b][1]);
  const some = (yes: boolean, none: number, value: () => number) => Array.from({ length: n }, () => (yes && pick(3) === 0 ? value() : none));
  const back = some(kind === "breaks" || kind === "all", -Infinity, () => now + pick(60));
  const opens = some(kind === "times" || kind === "all", -Infinity, () => now + pick(90));
  const ends = opens.map((o) => (o === -Infinity ? Infinity : o + pick(30)));
  const crowd = Array.from({ length: n }, () => (kind === "crowds" || kind === "all") && pick(2) ? Array.from({ length: 6 }, () => pick(4) * 7.5) : []);
  const away = back.some((b) => b !== -Infinity), crowded = (i: number, minute: number) => crowd[i][Math.floor((minute - now) / slot)] ?? 0;
  let most = Infinity;
  const step: Step = (s, at, i, left) => {
    const waiting = away ? 5 + 2 * Math.min(5, left) : 5;
    let clock = at === n ? now : s.clock + 5;
    s.total += dist[at * n + i];
    clock += dist[at * n + i] * pace;
    for (const from of [back[i], opens[i]]) if (clock < from) { s.total += (from - clock) * waiting; clock = from; }
    if (clock > ends[i]) s.total += (clock - ends[i]) * 60;
    s.clock = clock;
    s.extra += crowded(i, clock);
    return s.total <= most;
  };
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = pick(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const tally: Tally = {
    n, dist, step: kind === "squares" ? null : step, saves: away ? 15 : 5, pace,
    fussy: Uint8Array.from(order, (_, i) => Number(back[i] !== -Infinity || opens[i] !== -Infinity || ends[i] !== Infinity || crowd[i].some((v) => v > 0))),
  };
  if (crowd.some((c) => c.length)) {
    const s = { total: 0, clock: 0, extra: 0 };
    order.forEach((i, k) => step(s, k ? order[k - 1] : n, i, n - k - 1));
    most = s.total + pick(25);
    tally.least = { within: slot, of: (i, clock) => Math.min(crowded(i, clock - 1e-6), crowded(i, clock), crowded(i, clock + slot), crowded(i, clock + slot + 1e-6)) };
  }
  const lo = pick(Math.min(3, n)), hi = Math.max(lo, n - pick(3));
  return { order, lo, hi, tally };
}

describe("improving an order", () => {
  it.each<Kind>(["squares", "times", "breaks", "crowds", "all"])("ends with the same order as adding every order up from the start: %s", (kind) => {
    for (let seed = 1; seed <= 120; seed++) {
      const { order, lo, hi, tally } = hall(seed, kind);
      const plain = [...order], fast = [...order];
      const [want, got] = [plainly(plain, lo, hi, tally), improve(fast, lo, hi, tally)];
      expect(fast, `hall ${seed}`).toEqual(plain);
      expect(got, `hall ${seed}`).toBeCloseTo(want, 6);
    }
  });
});
