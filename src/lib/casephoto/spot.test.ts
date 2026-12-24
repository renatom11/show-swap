import { describe, expect, it } from "vitest";
import { FULL, apart, cropAt, dotAt, pitch, sameSpot, withDot, type Dot, type Spot } from "./spot";

const SIZE = { width: 1400, height: 1050 };
/** Nine across and three down, as in a full case. */
const GRID = Array.from({ length: 27 }, (_, i): Spot => ({ x: 600 + (i % 9) * 1100, y: 2000 + Math.floor(i / 9) * 3000 }));
/** On a phone the photo is 354 pixels wide: a finger's 22 pixels, as a part of it. */
const THUMB = 22 / 354;

describe("which card a finger means", () => {
  it("is the nearest dot, and every dot is 44 pixels wide without taking the next card", () => {
    for (const d of GRID) {
      expect(dotAt(GRID, d, SIZE, THUMB)).toBe(d);
      expect(dotAt(GRID, { x: d.x + 500, y: d.y }, SIZE, THUMB)).toBe(d);
      expect(dotAt(GRID, { x: d.x, y: d.y - 600 }, SIZE, THUMB)).toBe(d);
    }
  });
  it("is none for a card without a dot, also between two that have one", () => {
    const hole = GRID[13], rest = GRID.filter((d) => d !== hole);
    for (const [dx, dy] of [[0, 0], [250, 0], [-250, 0], [0, 900], [0, -900]]) expect(dotAt(rest, { x: hole.x + dx, y: hole.y + dy }, SIZE, THUMB), `${dx} ${dy}`).toBeNull();
    expect(dotAt([], hole, SIZE, THUMB)).toBeNull();
  });
  it("stays the same when they look closer: a big dot is as easy to hit as a small one", () => {
    expect(dotAt(GRID, { x: GRID[0].x + 300, y: GRID[0].y }, SIZE, THUMB / 6)).toBe(GRID[0]);
  });
  it("knows the same spot from the next card, however few dots there are", () => {
    const a = GRID[4];
    expect(sameSpot(a, { x: a.x + 300, y: a.y + 500 }, GRID, SIZE)).toBe(true);
    expect(sameSpot(a, GRID[5], GRID, SIZE)).toBe(false);
    expect(pitch([], SIZE)).toBe(pitch(GRID.slice(0, 2), SIZE));
    expect(sameSpot(a, { x: a.x + 2500, y: a.y }, [], SIZE)).toBe(false);
    // Up and down counts for less: a card is taller than wide.
    expect(apart({ x: 0, y: 0 }, { x: 0, y: 1000 }, { width: 1, height: 1 })).toBeLessThan(apart({ x: 0, y: 0 }, { x: 1000, y: 0 }, { width: 1, height: 1 }));
  });
});
describe("a dot that is put on", () => {
  const dot = (card: number, x: number): Dot => ({ show_card_id: card, card_id: card, x, y: 1 });
  it("takes the place of another only when there are no more copies", () => {
    const photos = [{ id: 1, dots: [dot(5, 1), dot(6, 2)] }, { id: 2, dots: [dot(7, 3)] }];
    expect([...withDot(photos, 2, dot(5, 9))]).toEqual([[1, [dot(6, 2)]], [2, [dot(7, 3), dot(5, 9)]]]);
    expect([...withDot(photos, 2, dot(5, 9), 2)]).toEqual([[2, [dot(7, 3), dot(5, 9)]]]);
  });
});
describe("the part of the photo around a card", () => {
  it("fills its frame, with the card in it, also in a corner", () => {
    for (const ratio of [1, 1.6]) for (const s of [...GRID, { x: 0, y: 0 }, { x: FULL, y: FULL }]) {
      const c = cropAt(s, SIZE, ratio, GRID), high = (c.scale * ratio * SIZE.height) / SIZE.width;
      expect(c.left).toBeLessThanOrEqual(0); expect(c.top).toBeLessThanOrEqual(0);
      expect(c.left + c.scale).toBeGreaterThanOrEqual(99.99); expect(c.top + high).toBeGreaterThanOrEqual(99.99);
      const at = [c.left + (s.x / FULL) * c.scale, c.top + (s.y / FULL) * high];
      for (const n of at) { expect(n).toBeGreaterThanOrEqual(-0.01); expect(n).toBeLessThanOrEqual(100.01); }
    }
  });
});
