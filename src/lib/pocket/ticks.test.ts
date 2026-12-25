import { describe, expect, it } from "vitest";
import type { FloorMap } from "@/lib/floormap";
import type { MineStop, PocketMine } from "./format";
import { TICK_FOR_MS, packTicks, readTicks, type Tick } from "./names";
import { withTicks } from "./ticks";

const map: FloorMap = { cols: 9, rows: 5, booths: [{ label: "A1", x: 1, y: 1 }, { label: "A2", x: 4, y: 1 }, { label: "A3", x: 7, y: 1 }], landmarks: [{ kind: "entrance", x: 0, y: 4, w: 1, h: 1 }] } as FloorMap;
const stop = (id: number): MineStop => ({ number: id, show_vendor_id: id, vendor_name: `V${id}`, booth: `A${id}`, items: [], directions: ["old"], path: [] });
const NOW = 1_000_000_000_000;
const mine = (over: Partial<PocketMine> = {}): PocketMine => ({ v: 1, owner: 7, savedAt: NOW - 1000, start: null, stops: [stop(1), stop(2), stop(3)], more: 0, bring: [], holds: [], ...over });
const lay = (m: PocketMine, ...ticks: Partial<Tick>[]) => withTicks(m, map, ticks.map((t) => ({ stop: 1, say: "done", at: NOW, ...t })), NOW + 5);
const left = (m: PocketMine) => m.stops.map((s) => `${s.number}:${s.booth}`).join(" ");

describe("the cookie with what is not sent yet", () => {
  const t = (stop: number) => ({ who: 7, slug: "big-show-2", stop, say: "done", tap: "0123456789abcdef01234567", at: NOW });
  it("says the same after the way, and holds no more than fits", () => {
    expect(readTicks(packTicks([t(1), { ...t(2), say: "skip" }]))).toEqual([t(1), { ...t(2), say: "skip" }]);
    const many = packTicks(Array.from({ length: 50 }, (_, i) => t(i + 1)));
    expect(readTicks(many).map((x) => x.stop)).toEqual(Array.from({ length: 20 }, (_, i) => i + 31)); expect(many.length).toBeLessThan(3000);
  });
  it("skips what is not one", () => {
    for (const bad of ["", "x", "7.a.1.next.0123456789abcdef.1", "7.a.1.done.short.1", "7.A B.1.done.0123456789abcdef.1", "-1.a.1.done.0123456789abcdef.1"]) expect(readTicks(bad)).toEqual([]);
  });
});

describe("the saved walk with the ticks of this phone", () => {
  it("one done, one next, directions from the last stop", () => {
    const w = lay(mine(), { unsent: true });
    expect(left(w)).toBe("2:A2 3:A3");
    expect(w.done).toMatchObject([{ booth: "A1", number: 1, unsent: true }]);
    expect(w.start).toMatchObject({ kind: "booth", label: "A1" });
    expect(w.stops[0].directions.join(" ")).toMatch(/A2/);
    expect(w.stops[0].directions).not.toEqual(["old"]);
  });
  it("put off goes to the end, put back comes first again with all that was in it", () => {
    expect(left(lay(mine(), { say: "skip" }))).toBe("1:A2 2:A3 3:A1");
    const w = lay(mine({ stops: [{ ...stop(1), back: "why" }, stop(2)] }), {}, { say: "reopen" });
    expect([left(w), w.stops[0].back, w.done]).toEqual(["1:A1 2:A2", "why", []]);
    // Done before the copy was made: only its name and booth are known.
    expect(left(lay(mine({ stops: [stop(2)], done: [{ show_vendor_id: 1, vendor_name: "V1", booth: "A1", number: 1 }] }), { say: "reopen" }))).toBe("1:A1 2:A2");
  });
  it("ticks one of a shop's tables and leaves the others", () => {
    const shop = mine({ stops: [{ ...stop(1), stop: 1001 }, { ...stop(1), booth: "A2", stop: 2001 }, stop(3)] }), w = lay(shop, { stop: 1001 });
    expect([left(w), w.done]).toMatchObject(["2:A2 3:A3", [{ show_vendor_id: 1, id: 1001, booth: "A1" }]]);
    expect(left(lay(shop, { stop: 1001 }, { stop: 1001, say: "reopen" }))).toBe("1:A1 2:A2 3:A3");
  });
  it("goes on to the stop the live page had named", () => { expect(left(lay(mine(), {}, { stop: 3, say: "next" }))).toBe("2:A3 3:A2"); });
  it("a copy made after the server heard of it is left alone, one that waits is laid over any copy, and yesterday's over none", () => {
    const m = mine();
    expect(lay(m, { at: NOW - 2000 })).toBe(m);
    expect(left(lay(m, { at: NOW - 2000, unsent: true }))).toBe("2:A2 3:A3");
    expect(lay(m, { at: NOW - TICK_FOR_MS - 10, unsent: true })).toBe(m);
  });
  it("works without a map, and for a stop that is not there any more", () => {
    expect(left(withTicks(mine(), null, [{ stop: 1, say: "done", at: NOW }], NOW))).toBe("2:A2 3:A3");
    expect(left(lay(mine(), { stop: 99 }))).toBe("1:A1 2:A2 3:A3");
  });
});
