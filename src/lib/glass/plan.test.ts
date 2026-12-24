import { describe, expect, it } from "vitest";
import { addCase, addRow, again, changes, comesOut, firstPlan, goOn, gone, pin, put, setRow, swap, takeOut } from "./edit";
import { arrange, fill, nextFor, reasons, rowTheme, settled, size, spots, usualRows, type GlassCard, type GlassPlan } from "./plan";

let n = 0;
const card = (over: Partial<GlassCard> = {}): GlassCard => ({
  id: ++n, card_id: 1000 + n, name: `Card ${n}`, set_name: "Base Set", card_number: `${n}`, year: 1999, variant: "", grader: "", grade: "", category: "Pokemon", behind: false, toSee: false, standing: 0.35, wanted: 0,
  alone: false, aloneByName: false, asked: false, image_url: "", can: "", fills: false, ...over,
});
const slab = (over: Partial<GlassCard> = {}) => card({ grader: "PSA", grade: "9", ...over });
const SETS = ["Base Set", "Jungle", "Fossil", "Neo Genesis", "Evolving Skies", "151", "Prismatic Evolutions", "Surging Sparks"], WHO = ["Charizard", "Pikachu", "Mew", "Umbreon", "Gengar", "Lugia", "Eevee", "Rayquaza", "Dragonite", "Snorlax", "Blastoise"];
/** A vendor's case, the same every time. `wanted`: whether anybody looks for anything. */
function many(count: number, wanted = false): GlassCard[] {
  let seed = 11;
  const next = (k: number) => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % k;
  return Array.from({ length: count }, () => (next(3) ? card : slab)({ name: WHO[next(WHO.length)], set_name: SETS[next(SETS.length)], card_number: `${next(400)}`, standing: next(100) / 100, wanted: wanted && !next(20) ? 3 + next(9) : 0 }));
}
const by = (cards: readonly GlassCard[]) => new Map(cards.map((c) => [c.id, c]));
const inRow = (p: Pick<GlassPlan, "cases" | "at">, box: number, row: number) => spots(p.cases).filter((s) => s.box === box && s.row === row).map((s) => p.at[s.i]);
const same = (c: GlassCard) => [c.name, c.set_name, c.card_number, c.variant].join("|").toLowerCase();

describe("which cards, and where", () => {
  it("is the same for the same cards, in any order, and quick for 1,500 of them", () => {
    const cards = many(1500, true), rows = [[8, 9, 10], [10, 10, 10]], first = arrange(cards, rows);
    expect(first.every(Boolean)).toBe(true);
    expect(arrange([...cards].reverse(), rows)).toEqual(first);
    const times = Array.from({ length: 7 }, () => { const fresh = [...cards], from = performance.now(); usualRows(fresh); arrange(fresh, rows); return performance.now() - from; }).sort((a, b) => a - b);
    // Under 50 ms by itself; the tests of all files run at once.
    expect(times[0]).toBeLessThan(50);
  });
  it("never puts the same card in twice, whatever its grade, nor one that cannot or should not be there", () => {
    const cards = [...many(80), ...(["held", "sold", "home", "lot", "missing", "asked", "behind", "see"] as const).map((can) => slab({ name: `No ${can}`, can, standing: 1, wanted: 12 })), slab({ name: "Lugia", card_number: "9", standing: 1 }), slab({ name: "Lugia", card_number: "9", grade: "7", standing: 0.99 }), card({ name: "LUGIA", card_number: "9", standing: 0.98 })];
    const at = arrange(cards, [[10, 10, 10]]), of = by(cards), put = at.map((id) => of.get(id)!);
    expect(new Set(put.map(same)).size).toBe(30);
    expect(put.filter((c) => c.can)).toEqual([]);
    expect(put.filter((c) => c.name.toLowerCase() === "lugia" && c.card_number === "9")).toHaveLength(1);
    // Those the vendor may put in by hand are offered last, and the others not at all.
    const offered = nextFor(cards, [[10, 10, 10]], at, 0, [], true).map((c) => c.can);
    expect(offered.slice(-3).sort()).toEqual(["asked", "behind", "see"]);
    expect(new Set(offered)).toEqual(new Set(["", "asked", "behind", "see"]));
  });
  it("puts what people look for in, and where eyes land first", () => {
    const cards = many(200), hit = card({ name: "Wanted One", set_name: "Hidden Fates", year: 2019, wanted: 9, standing: 0.5 }), at = arrange([...cards, hit], [[9, 9, 9]]), s = spots([[9, 9, 9]])[at.indexOf(hit.id)];
    expect(s.eye).toBeGreaterThan(0.6);
  });
  it("lays slabs with slabs in the shorter rows, and cards that belong together side by side", () => {
    const cards = many(300), rows = [[10, 7, 10]], at = arrange(cards, rows), of = by(cards), p = { cases: rows, at };
    for (let r = 0; r < 3; r++) expect(new Set(inRow(p, 0, r).map((id) => of.get(id)!.grader !== "")).size, `row ${r}`).toBe(1);
    expect(of.get(inRow(p, 0, 1)[0])!.grader).toBe("PSA");
    const pairs = [0, 1, 2].flatMap((r) => { const row = inRow(p, 0, r).map((id) => of.get(id)!); return row.slice(1).map((c, i) => Number(c.set_name === row[i].set_name || c.name === row[i].name)); });
    expect(pairs.reduce((a, b) => a + b) / pairs.length).toBeGreaterThan(0.5);
  });
  it("still makes a good case when nobody looks for anything: several sets, no dozen of one, every place taken", () => {
    const cards = many(120), of = by(cards), at = firstPlan(cards, null).at, sets = Map.groupBy(at, (id) => of.get(id)!.set_name);
    expect(at.every(Boolean)).toBe(true);
    expect(sets.size).toBeGreaterThan(3);
    expect(Math.max(...[...sets.values()].map((s) => s.length))).toBeLessThanOrEqual(10);
  });
  it("starts with fewer rows for somebody who brings few, and leaves places empty when there is nothing to put in", () => {
    for (const [count, rows] of [[1, 1], [5, 1], [12, 2], [20, 3]] as const) { const cards = many(count).map((c, i) => ({ ...c, card_number: `x${i}` })), r = usualRows(cards); expect([r.length, size([r])]).toEqual([rows, count]); }
    expect(arrange([card(), card()], [[3]]).filter(Boolean)).toHaveLength(2);
    expect(arrange([], [[3]])).toEqual([0, 0, 0]);
  });
});

describe("why", () => {
  it("claims nothing that is not so", () => {
    const cards = many(150), p = firstPlan(cards, null);
    const all = p.at.flatMap((_, i) => reasons(cards, p.cases, p.at, i));
    expect(all.length).toBeGreaterThanOrEqual(p.at.length);
    expect(all.join("\n")).not.toMatch(/people|look for|missing|lists one/);
    expect(p.at.every((_, i) => { const r = reasons(cards, p.cases, p.at, i); return r.length > 0 && r.length < 3; })).toBe(true);
  });
  it("says the strongest first, in words that name nobody and no price", () => {
    const a = card({ name: "Mew", set_name: "Fossil", wanted: 4, fills: true, alone: true }), b = card({ name: "Abra", set_name: "Fossil" }), c = card({ name: "Muk", set_name: "Fossil", alone: true }), cards = [a, b, c];
    expect(reasons(cards, [[3]], [a.id, b.id, c.id], 0)).toEqual(["4 people look for it at this show, and it is missing from sets they build", "With 2 more from Fossil"]);
    expect(reasons(cards, [[3]], [a.id, b.id, c.id], 2)).toEqual(["With 2 more from Fossil", "No other case at the show lists one"]);
    expect(rowTheme(cards, [a.id, b.id, c.id])).toBe("Fossil");
  });
});

describe("what the vendor changes", () => {
  const cards = many(200), p = firstPlan(cards, [[8, 9, 10]]);
  it("swaps two, and takes one out for the next best without moving another", () => {
    const s = swap(p, 0, 20);
    expect([s.at[0], s.at[20]]).toEqual([p.at[20], p.at[0]]);
    const out = takeOut(cards, p, 4);
    expect(out.at.map((id, i) => (id === p.at[i] ? -1 : i)).filter((i) => i >= 0)).toEqual([4]);
    expect(out.not).toEqual([p.at[4]]);
    // It is not proposed again, until the vendor puts it back.
    expect(again(cards, out).at).not.toContain(p.at[4]);
    expect(put(out, 4, p.at[4])).toMatchObject({ not: [], at: p.at });
  });
  it("keeps a pinned card where it is when all the others are chosen again", () => {
    const odd = swap(p, 0, 26), pinned = pin(odd, odd.at[0]);
    expect(again(cards, pinned).at[0]).toBe(odd.at[0]);
    expect(pin(pinned, odd.at[0]).pins).toEqual([]);
  });
  it("makes a row longer or shorter, adds one, takes one away, and lays a second case", () => {
    const more = setRow(cards, p, 0, 1, 11);
    expect([more.cases, more.at.length]).toEqual([[[8, 11, 10]], 29]);
    expect([more.at.slice(0, 17), more.at.slice(19)]).toEqual([p.at.slice(0, 17), p.at.slice(17)]);
    const last = pin(p, p.at[7]), less = setRow(cards, last, 0, 0, 7);
    expect(less.at.slice(0, 7)).toEqual([...p.at.slice(0, 6), p.at[7]]);
    expect(setRow(cards, p, 0, 0, 0).cases).toEqual([[9, 10]]);
    expect(addRow(cards, p, 0)).toMatchObject({ cases: [[8, 9, 10, 10]] });
    const two = addCase(cards, p);
    expect([two.cases, two.at.slice(0, 27), new Set(two.at).size]).toEqual([[[8, 9, 10], [8, 9, 10]], p.at, 54]);
    const one = firstPlan(cards, [[1]]);
    expect(setRow(cards, one, 0, 0, 0)).toBe(one);
  });
});

describe("the morning after", () => {
  const cards = many(200), laid = firstPlan(cards, [[8, 9, 10]]), p: GlassPlan = { ...laid, laid: [...laid.at] };
  const sold = [2, 11, 26], now = cards.map((c) => (sold.includes(laid.at.indexOf(c.id)) ? { ...c, can: laid.at.indexOf(c.id) === 11 ? "held" as const : "sold" as const } : c));
  it("fills the places that sold, and everything else stays where it is", () => {
    const next = goOn(now, p);
    expect(changes(next).map((c) => c.i)).toEqual(sold);
    expect(next.at.every(Boolean)).toBe(true);
    expect(gone(now, next)).toMatchObject({ n: 3 });
    expect(comesOut(now, next)).toEqual([]);
    expect(goOn(now, next)).toEqual(next);
    // One that left the list altogether has no name any more.
    expect(gone(now, { ...next, laid: [-1, ...p.laid!.slice(1)] }).n).toBe(4);
  });
  it("says nothing on a morning when nothing sold, and leaves a lot that lies there", () => {
    expect(changes(goOn(cards, p))).toEqual([]);
    const lot = cards.map((c) => (c.id === p.at[0] ? { ...c, can: "lot" as const } : c));
    expect(goOn(lot, p).at).toEqual(p.at);
    expect(settled(lot, [p.at[0], p.at[0], 999])).toEqual([p.at[0], 0, 0]);
  });
  it("leaves a place empty when no card is left for it", () => {
    const few = [card(), card({ can: "sold" })];
    expect(fill(few, [[2]], settled(few, few.map((c) => c.id)))).toEqual([few[0].id, 0]);
  });
});
