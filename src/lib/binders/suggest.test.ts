import { describe, expect, it } from "vitest";
import { MOST_EACH, balanceWords, isEven, suggestSwap } from "./suggest";

const cards = (from: number, ...cents: (number | null)[]) => cents.map((c, i) => ({ id: from + i, cents: c }));
const sum = (l: { id: number; cents: number | null }[], ids: number[]) => l.filter((c) => ids.includes(c.id)).reduce((n, c) => n + (c.cents ?? 0), 0);

describe("one swap to start from", () => {
  it("takes the cards that come closest, and more of them rather than fewer", () => {
    expect(suggestSwap(cards(1, 6000, 4500), cards(11, 4200))).toEqual([2, 11]);
    expect(suggestSwap(cards(1, 1000, 2000), cards(11, 3000, 1000))).toEqual([1, 2, 11]);
  });
  it("never counts a card without a value, and says nothing when there is nothing to compare", () => {
    expect(suggestSwap(cards(1, null, 4500), cards(11, null, 4400))).toEqual([2, 12]);
    expect(suggestSwap(cards(1, null), cards(11, 4400))).toBeNull();
    expect(suggestSwap([], cards(11, 4400))).toBeNull();
    expect(suggestSwap([], [])).toBeNull();
  });
  it("suggests nothing rather than something lopsided", () => {
    expect(suggestSwap(cards(1, 500), cards(11, 40000))).toBeNull();
    expect(suggestSwap(cards(1, 5000), cards(11, 4000))).toEqual([1, 11]);
    expect(suggestSwap(cards(1, 5000), cards(11, 3000))).toBeNull();
    // Small change is no difference.
    expect(suggestSwap(cards(1, 150), cards(11, 60))).toEqual([1, 11]);
  });
  it("is the same swap from either side", () => {
    const a = cards(1, 1200, 850, 3999, 210), b = cards(11, 640, 5100, 975);
    expect(suggestSwap(a, b)!.sort()).toEqual(suggestSwap(b, a)!.sort());
  });
  it("finds as good a swap as trying every pair of piles, with twelve cards a side, in no time", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const big = (from: number) => cards(from, ...Array.from({ length: 12 }, () => 100 + rnd(30000)));
    const subsets = (l: ReturnType<typeof cards>) => Array.from({ length: 1 << l.length }, (_, m) => l.filter((_, i) => m & (1 << i))).filter((s) => s.length && s.length <= MOST_EACH);
    for (let i = 0; i < 5; i++) {
      const a = big(1).slice(0, 6), b = big(21).slice(0, 6), ids = suggestSwap(a, b);
      const score = (x: number, y: number, n: number) => Math.min(x, y) - 3 * Math.abs(x - y) - n;
      let best = -Infinity;
      for (const x of subsets(a)) for (const y of subsets(b)) {
        const p = x.reduce((n, c) => n + c.cents!, 0), q = y.reduce((n, c) => n + c.cents!, 0);
        if (Math.abs(p - q) / Math.max(p, q) <= 0.25 || isEven(p, q)) best = Math.max(best, score(p, q, x.length + y.length));
      }
      if (ids) expect(score(sum(a, ids), sum(b, ids), ids.length)).toBe(best);
      else expect(best).toBe(-Infinity);
    }
    const t = performance.now();
    expect(suggestSwap(big(1), big(21))).not.toBeNull();
    expect(performance.now() - t).toBeLessThan(200);
  });
});

describe("how even it is", () => {
  const say = (a: (number | null)[], b: (number | null)[]) => balanceWords(cards(1, ...a), cards(11, ...b), "Dee");
  it("is said without a price or a debt", () => {
    expect(say([4200], [4500])).toEqual({ line: "About even: your $42 against $45", note: "" });
    expect(say([2000], [4500]).line).toBe("Not even: your $20 against $45");
    for (const s of [say([4200], [4500]), say([1], [90000]), say([], [100])]) expect(`${s.line} ${s.note}`).not.toMatch(/owe|pay|cash|price|worth|add/i);
  });
  it("says which cards are not counted", () => {
    expect(say([4200, null], [4500])).toEqual({ line: "About even: your $42 against $45", note: "1 card without a market value is not counted." });
    expect(say([null], [4500, null])).toEqual({ line: "Not enough market values to compare", note: "2 cards without a market value are not counted." });
    expect(say([], [4500]).line).toBe("Only cards of Dee’s so far: $45");
    expect(say([], []).line).toBe("No cards picked yet");
  });
});
