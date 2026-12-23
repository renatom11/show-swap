import { describe, expect, it } from "vitest";
import { planRoute, type RouteCrowd } from "@/lib/route";
import { bigHall } from "./simulate";

const map = bigHall();
/** A round: either way is about as long. */
const booths = ["E03", "A03", "A18", "E18"];
const stops = booths.map((b, id) => ({ id, booths: [b] }));
const plain = planRoute({ map, stops, now: 600 });
const ids = (p: typeof plain) => p.legs.map((l) => l.id);
const walked = (p: typeof plain) => p.legs.reduce((n, l) => n + l.path.length - 1, 0);
/** The first stop of the shortest route is full for the first ten minutes. */
const full = (more: Partial<RouteCrowd> = {}, cost = 60): RouteCrowd => ({ slot: 5, costs: new Map([[ids(plain)[0], [cost, cost]]]), ...more });

describe("a route round full aisles", () => {
  it("puts a full stop off for at most 25 squares more", () => {
    const p = planRoute({ map, stops, now: 600, crowd: full() });
    expect(p.plain).toEqual(ids(plain));
    expect(ids(p)[0]).not.toBe(ids(plain)[0]);
    expect([...ids(p)].sort()).toEqual([...ids(plain)].sort());
    expect(walked(p)).toBeLessThanOrEqual(walked(plain) + 25);
  });
  it("is the shortest one when nothing is full, or nothing true can be said about the change", () => {
    expect(planRoute({ map, stops, now: 600, crowd: { slot: 5, costs: new Map() } })).toEqual(plain);
    expect(planRoute({ map, stops, now: 600, crowd: full({ accept: () => false }) })).toEqual(plain);
  });
  it("leaves the stop somebody is walking to where it is", () => {
    const first = ids(plain)[0];
    expect(ids(planRoute({ map, stops, now: 600, first, crowd: full() }))[0]).toBe(first);
  });
  it("keeps an order somebody has when another is only a little better", () => {
    const given = ids(planRoute({ map, stops, now: 600, crowd: full() }));
    expect(ids(planRoute({ map, stops, now: 600, crowd: { slot: 5, costs: new Map(), keep: given } }))).toEqual(given);
  });
  it("does not make anybody late", () => {
    const first = ids(plain)[0];
    const timed = stops.map((s) => (s.id === first ? { ...s, window: { from: null, to: 604 } } : s));
    expect(ids(planRoute({ map, stops: timed, now: 600, crowd: full() }))[0]).toBe(first);
  });
  it("copes with a long list", () => {
    const many = map.booths.filter((_, i) => i % 5 === 0).map((b, id) => ({ id, booths: [b.label] }));
    expect(many).toHaveLength(40);
    const crowd = { slot: 5, costs: new Map(many.map((s) => [s.id, Array.from({ length: 24 }, (_, k) => ((s.id * 7 + k) % 5) * 12)])) };
    const began = performance.now();
    const p = planRoute({ map, stops: many, now: 600, crowd });
    expect(p.legs).toHaveLength(40);
    expect(performance.now() - began).toBeLessThan(2000);
  });
});
