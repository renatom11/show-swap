import { describe, expect, it } from "vitest";
import type { MineItem, MineStop, PocketMine } from "./format";
import type { Tick } from "./names";
import { withTicks } from "./ticks";

const NOW = 1_800_000_000_000;
const item = (card: number, name: string, wants?: number[]) => ({ show_card_id: card, title: name, ...(wants && { wants, just: true }) }) as unknown as MineItem;
const stop = (id: number, booth: string, items: MineItem[]) => ({ show_vendor_id: id, vendor_name: `V${id}`, booth, items, path: [] }) as unknown as MineStop;
const mine = (over: Partial<PocketMine> = {}) => ({
  owner: 1, savedAt: NOW - 60_000, more: 0, bring: [], done: [], start: null,
  stops: [stop(1, "A1", [item(10, "Sylveon", [5]), item(11, "Lugia", [6])]), stop(2, "B2", [item(20, "Sylveon", [5])]), stop(3, "C3", [item(30, "Sylveon")])],
  wants: [{ id: 5, query: "sylveon", detail: "", copies: 1, on: true }, { id: 6, query: "lugia", detail: "", copies: 1, on: true }], ...over,
}) as unknown as PocketMine;
const tick = (stop: number, say: Tick["say"], more: Partial<Tick> = {}): Tick => ({ stop, say, at: NOW, unsent: true, ...more });
const look = (m: PocketMine, ...ticks: Tick[]) => { const w = withTicks(m, null, ticks, NOW + 1000); return { stops: w.stops.map((s) => `${s.booth}: ${s.items.map((i) => i.title).join(", ")}`), done: (w.done ?? []).map((d) => d.booth), wants: w.wants?.map((x) => `${x.copies}x ${x.query}`) }; };

describe("bought without signal", () => {
  it("is gone from later stops, and the other card at that table stays open", () => {
    // C3 has it for another reason than that want: it stays.
    expect(look(mine(), tick(10, "bought", { buy: "x", want: 5 }))).toEqual({ stops: ["A1: Lugia", "C3: Sylveon"], done: [], wants: ["1x lugia"] });
  });
  it("puts the table behind them with the last card they wanted there", () => {
    expect(look(mine(), tick(10, "bought", { buy: "x", want: 5 }), tick(11, "bought", { buy: "y", want: 6 }))).toEqual({ stops: ["C3: Sylveon"], done: ["A1"], wants: [] });
  });
  it("counts down, is undone, and goes on with another", () => {
    const two = mine({ wants: [{ id: 5, query: "sylveon", detail: "", copies: 2, on: true }] });
    expect(look(two, tick(10, "bought", { buy: "x", want: 5 }))).toMatchObject({ stops: ["A1: Lugia", "B2: Sylveon", "C3: Sylveon"], wants: ["1x sylveon"] });
    expect(look(mine(), tick(10, "bought", { buy: "x", want: 5 }), tick(10, "unbought", { buy: "x" }))).toEqual(look(mine()));
    expect(look(mine(), tick(10, "bought", { buy: "x", want: 5 }), tick(10, "another", { buy: "x" }))).toMatchObject({ stops: ["A1: Lugia", "B2: Sylveon", "C3: Sylveon"], wants: ["1x sylveon", "1x lugia"] });
  });
  it("four in one go end a want for four, and two of them leave two", () => {
    const four = mine({ wants: [{ id: 5, query: "sylveon", detail: "", copies: 4, on: true }, { id: 6, query: "lugia", detail: "", copies: 1, on: true }] });
    expect(look(four, tick(10, "bought", { buy: "x", want: 5, n: 2 })).wants).toEqual(["2x sylveon", "1x lugia"]);
    expect(look(four, tick(10, "bought", { buy: "x", want: 5, n: 4 }))).toMatchObject({ stops: ["A1: Lugia", "C3: Sylveon"], wants: ["1x lugia"] });
  });
  it("takes the hold on that copy with it", () => {
    const holds = (...ticks: Tick[]) => withTicks(mine({ holds: [{ show_card_id: 10, confirmed: true, eta: "" }, { show_card_id: 20, confirmed: false, eta: "" }] }), null, ticks, NOW + 1000).holds.map((h) => h.show_card_id);
    expect(holds(tick(10, "bought", { buy: "x" }))).toEqual([20]);
    expect(holds(tick(10, "bought", { buy: "x" }), tick(10, "unbought", { buy: "x" }))).toEqual([10, 20]);
  });
  it("fewer than are held: the hold stays for the rest", () => {
    const hold = (...ticks: Tick[]) => withTicks(mine({ holds: [{ show_card_id: 10, confirmed: true, eta: "", asks: 4, copies: 4 }] }), null, ticks, NOW + 1000).holds.map((h) => [h.asks, h.copies]);
    expect(hold(tick(10, "bought", { buy: "x", n: 1 }))).toEqual([[3, 3]]);
    expect(hold(tick(10, "bought", { buy: "x", n: 1 }), tick(10, "bought", { buy: "y", n: 3 }))).toEqual([]);
    expect(hold(tick(10, "bought", { buy: "x", n: 1 }), tick(10, "unbought", { buy: "x" }))).toEqual([[4, 4]]);
  });
  it("still counts the day after", () => {
    expect(look(mine(), tick(10, "bought", { buy: "x", want: 5, at: NOW - 20 * 3600_000 }))).toMatchObject({ wants: ["1x lugia"] });
  });
});
