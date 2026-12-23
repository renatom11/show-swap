import { describe, expect, it } from "vitest";
import { findSplit, MAX_LOT_CARDS, shareOut, type Split } from "./split";

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ids = (s: Split | null) => s?.shares.map((x) => x.id);
const sizes = (s: Split | null) => s?.shares.map((x) => x.cards.length);

describe("findSplit", () => {
  it("covers the most, says who gets what and what is left", () => {
    const s = findSplit(range(1, 14), [{ id: 1, cards: range(1, 5) }, { id: 2, cards: range(6, 8) }, { id: 3, cards: range(9, 11) }, { id: 4, cards: [1, 2] }]);
    expect(ids(s)).toEqual([1, 2, 3]);
    expect(sizes(s)).toEqual([5, 3, 3]);
    expect(s!.left).toEqual([12, 13, 14]);
  });
  it("takes the smallest group that covers the same", () => {
    expect(ids(findSplit(range(1, 6), [{ id: 1, cards: [1, 2] }, { id: 2, cards: [3, 4] }, { id: 3, cards: [5, 6] }, { id: 4, cards: [1, 2, 3] }, { id: 5, cards: [4, 5, 6] }]))).toEqual([4, 5]);
  });
  it("prefers even shares between groups that cover the same", () => {
    // 1 and 2 would be one card against five.
    const s = findSplit(range(1, 6), [{ id: 1, cards: [1] }, { id: 2, cards: range(2, 6) }, { id: 3, cards: [1, 2, 3] }]);
    expect(ids(s)).toEqual([2, 3]);
    expect(sizes(s)).toEqual([3, 3]);
  });
  it("puts somebody who asked first, once enough is covered", () => {
    const people = [{ id: 1, cards: range(1, 5) }, { id: 2, cards: range(6, 10) }, { id: 3, cards: [1, 2, 3], asked: true }];
    expect(ids(findSplit(range(1, 10), people))).toEqual([1, 2, 3]);
    expect(ids(findSplit(range(1, 10), people.slice(1)))).toEqual([2, 3]);
  });
  it("finds nothing for one person, too little of the lot, or two people after one card", () => {
    expect(findSplit(range(1, 4), [{ id: 1, cards: range(1, 4) }])).toBeNull();
    expect(findSplit(range(1, 10), [{ id: 1, cards: [1, 2] }, { id: 2, cards: [3, 4] }])).toBeNull();
    expect(findSplit([1, 2], [{ id: 1, cards: [1] }, { id: 2, cards: [1] }])).toBeNull();
    expect(findSplit([1], [{ id: 1, cards: [1] }, { id: 2, cards: [1] }])).toBeNull();
    expect(findSplit([], [])).toBeNull();
  });
  it("ignores cards that are not in the lot, and one person listed twice", () => {
    expect(findSplit([1, 2, 3], [{ id: 1, cards: [1, 99] }, { id: 1, cards: [2, 3] }])).toBeNull();
    expect(ids(findSplit([1, 2], [{ id: 1, cards: [1, 99, 1] }, { id: 2, cards: [2] }]))).toEqual([1, 2]);
  });
  it("does not depend on the order people come in", () => {
    const people = range(1, 12).map((id) => ({ id, cards: range(id, id + 4) }));
    expect(findSplit(range(1, 14), [...people].reverse())).toEqual(findSplit(range(1, 14), people));
  });
  it("never goes wrong on random lots: every card once, only to people who want it, and as good as trying everything", () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let round = 0; round < 60; round++) {
      const lot = range(1, 4 + rnd(10));
      const people = range(1, 2 + rnd(7)).map((id) => ({ id, cards: lot.filter(() => rnd(4) === 0) }));
      const s = findSplit(lot, people);
      let most = 0;
      for (let mask = 0; mask < 1 << people.length; mask++) {
        const g = people.filter((_, i) => mask & (1 << i));
        if (g.length < 2 || g.length > 4 || shareOut(g, lot).shares.some((x) => !x.cards.length)) continue;
        most = Math.max(most, new Set(g.flatMap((p) => p.cards)).size);
      }
      if (!s) { expect(most).toBeLessThan(Math.max(2, Math.ceil(lot.length / 2))); continue; }
      expect([...s.shares.flatMap((x) => x.cards), ...s.left].sort((a, b) => a - b)).toEqual(lot);
      for (const x of s.shares) for (const c of x.cards) expect(people.find((p) => p.id === x.id)!.cards).toContain(c);
      expect(lot.length - s.left.length).toBe(most);
    }
  });
  it("is quick with a full lot and a full hall", () => {
    const lot = range(1, MAX_LOT_CARDS);
    const people = range(1, 400).map((id) => ({ id, cards: lot.filter((c) => (c * id) % 7 < 3), asked: id % 50 === 0 }));
    const from = performance.now();
    expect(findSplit(lot, people)).not.toBeNull();
    expect(performance.now() - from).toBeLessThan(1500);
  });
});

describe("shareOut", () => {
  it("evens out contested cards, also through a third person", () => {
    // 1 could keep everything; 2 wants two of them; 3 only wants what 2 has.
    const s = shareOut([{ id: 1, cards: [1, 2, 3, 4, 5, 6] }, { id: 2, cards: [5, 6, 7] }, { id: 3, cards: [7] }], range(1, 8));
    expect(sizes(s)!.sort()).toEqual([1, 2, 4]);
    expect(s.left).toEqual([8]);
    expect(sizes(shareOut([{ id: 1, cards: range(1, 6) }, { id: 2, cards: range(1, 6) }, { id: 3, cards: range(1, 6) }], range(1, 6)))).toEqual([2, 2, 2]);
  });
});
