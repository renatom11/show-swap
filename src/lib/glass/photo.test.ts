import { describe, expect, it } from "vitest";
import { withDots, type Dot, type Spot } from "@/lib/casephoto/spot";
import { firstEnds, homography, layMarks, likeliest, marksAt, rowsOfMarks, type Ends, type Nameable } from "./photo";

const SIZE = { width: 1400, height: 1050 };
/** A flat case through a lens held at an angle: what a homography has to find again. */
const lens = (u: number, v: number): Spot => { const w = 1 + 0.12 * u + 0.35 * (1 - v); return { x: Math.round((900 + 8200 * u + 500 * (1 - v)) / w), y: Math.round((700 + 9000 * v + 300 * u) / w) }; };
const seen = (rows: readonly number[]) => rows.map((n, r) => Array.from({ length: n }, (_, j) => lens(n > 1 ? j / (n - 1) : 0.5, rows.length > 1 ? r / (rows.length - 1) : 0)));
const ends = (row: readonly Spot[]): Ends => [row[0], row[row.length - 1]];
const off = (a: Spot[][], b: Spot[][]) => Math.max(...a.flatMap((row, r) => row.map((p, j) => Math.hypot(p.x - b[r][j].x, p.y - b[r][j].y))));

describe("every card from the four at the corners", () => {
  it("finds each of them in a photo taken at an angle, with rows of different lengths", () => {
    for (const rows of [[8, 8, 8], [9, 9, 10], [5, 12], [7, 1, 3, 9], [20, 20, 20, 20]]) {
      const real = seen(rows), laid = layMarks(rows, rows.map((_, r) => (r === 0 || r === rows.length - 1 ? ends(real[r]) : null)));
      expect(laid.map((r) => r.length)).toEqual(rows);
      expect(off(laid, real), rows.join()).toBeLessThan(6);
    }
  });
  it("maps the corners onto themselves, and does not break while they are dragged past each other", () => {
    const quad = [{ x: 1000, y: 1000 }, { x: 9000, y: 1500 }, { x: 8000, y: 9000 }, { x: 500, y: 8000 }], to = homography(quad);
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const p = to(u, v); expect([Math.round(p.x), Math.round(p.y)]).toEqual([quad[i].x, quad[i].y]); });
    for (const bad of [[quad[1], quad[0], quad[2], quad[3]], [quad[0], quad[0], quad[0], quad[0]], [quad[0], quad[1], { x: 2000, y: 2000 }, quad[3]]]) {
      for (const p of layMarks([4, 4, 4], [[bad[0], bad[1]], null, [bad[3], bad[2]]]).flat()) { expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(10_000); expect(Number.isFinite(p.y)).toBe(true); }
    }
  });
  it("lets a row that lies otherwise have its own ends, and leaves the others alone", () => {
    const rows = [6, 6, 6], real = seen(rows), before = layMarks(rows, [ends(real[0]), null, ends(real[2])]);
    const own: Ends = [{ x: 2500, y: 5600 }, { x: 7000, y: 5900 }], after = layMarks(rows, [ends(real[0]), own, ends(real[2])]);
    expect([after[0], after[2]]).toEqual([before[0], before[2]]);
    expect(ends(after[1])).toEqual(own);
    // All on the line between them, in order.
    for (const [i, p] of after[1].entries()) { expect(Math.abs((p.x - 2500) * 300 - (p.y - 5600) * 4500) / 4500).toBeLessThan(2); if (i) expect(p.x).toBeGreaterThan(after[1][i - 1].x); }
  });
  it("needs two for a single row, and one card is in the middle of its row", () => {
    expect(layMarks([3], [[{ x: 1000, y: 4000 }, { x: 9000, y: 5000 }]])).toEqual([[{ x: 1000, y: 4000 }, { x: 5000, y: 4500 }, { x: 9000, y: 5000 }]]);
    for (const rows of [[1], [4], [8, 8, 8], [3, 3]]) expect(layMarks(rows, firstEnds(rows)).flat()).toHaveLength(rows.reduce((a, b) => a + b));
  });
});

describe("the way back", () => {
  it("tells the rows of a photo that was marked one card at a time, at an angle and by hand", () => {
    for (const rows of [[8, 9, 10], [5, 12], [6]]) {
      let seed = 5;
      const shake = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 160) - 80;
      const real = seen(rows), marks = real.flat().map((p) => ({ x: p.x + shake(), y: p.y + shake() }));
      const mixed = [...marks].sort((a, b) => ((a.x * 7 + a.y) % 13) - ((b.x * 7 + b.y) % 13));
      expect(rowsOfMarks(mixed, SIZE).map((r) => r.length)).toEqual(rows);
      expect(rowsOfMarks(mixed, SIZE).flat()).toEqual(marks);
    }
    expect(rowsOfMarks([], SIZE)).toEqual([]);
  });
  it("knows which mark lies where, each once", () => {
    const places = seen([5]).flat(), marks = [{ id: "a", x: places[1].x + 60, y: places[1].y - 50 }, { id: "far", x: places[4].x, y: places[4].y + 5000 }, { id: "b", ...places[1] }];
    expect(marksAt(places, marks, SIZE).map((m) => m?.id ?? null)).toEqual([null, "b", null, null, null]);
  });
});

it("sets every mark of a photo at once: a card with one copy leaves the other photo, one with two does not", () => {
  const dot = (n: number, x: number): Dot => ({ show_card_id: n, card_id: n, x, y: 5 }), photos = [{ id: 1, dots: [dot(1, 1), dot(2, 2)] }, { id: 2, dots: [dot(9, 9)] }];
  const next = withDots(photos, 2, [dot(1, 3), dot(2, 4)], (id) => (id === 2 ? 2 : 1));
  expect(next.get(1)).toEqual([dot(2, 2)]);
  expect(next.get(2)).toEqual([dot(1, 3), dot(2, 4)]);
  // Put back in one go as well.
  expect(withDots([{ id: 1, dots: next.get(1)! }, { id: 2, dots: next.get(2)! }], 1, photos[0].dots, () => 1).get(1)).toEqual(photos[0].dots);
});

it("offers first what goes with the card beside it, and last what is marked or sold", () => {
  const card = (id: number, name: string, set: string, slab = true, over = {}): Nameable => ({ id, name, set, cat: "Pokemon", slab, many: 1, status: "available", ...over });
  const cards = [card(1, "Mew", "Fossil"), card(2, "Lugia", "Neo Genesis"), card(3, "Abra", "Base Set", false), card(4, "Gengar", "Fossil"), card(5, "Muk", "Fossil", true, { status: "sold" })];
  expect(likeliest(cards, new Map(), []).map((c) => c.id)).toEqual([1, 2, 3, 4, 5]);
  // In a list of the usual length, where the place in the list says little.
  const rest = Array.from({ length: 40 }, (_, i) => card(100 + i, `Other ${i}`, `Set ${i}`)), order = likeliest([...cards, ...rest], new Map([[1, 1]]), [cards[0]]).map((c) => c.id);
  expect(order.slice(0, 2)).toEqual([4, 2]);
  expect(order.slice(-2)).toEqual([1, 5]);
});
