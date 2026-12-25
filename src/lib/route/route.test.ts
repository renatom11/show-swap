import { describe, expect, it } from "vitest";
import { EMPTY_MAP, addRows, parseFloorMap, type FloorMap } from "@/lib/floormap";
import { clockText, parseEta, planRoute, type EtaContext, type Leg, type RoutePlan, type RouteStop } from ".";

/** Rows A to H, 24 booths each, back to back in pairs with a cross aisle at x = 13. Entrance at the bottom. */
function hall(extra: FloorMap["landmarks"] = [{ kind: "entrance", x: 11, y: 14, w: 5, h: 1 }]): FloorMap {
  const m = addRows({ ...EMPTY_MAP, cols: 27, rows: 15 }, { from: "A", to: "H", perRow: 24, aisleEvery: 2, gapEvery: 12, twoDigits: true, direction: "across" });
  return parseFloorMap({ ...m, landmarks: extra });
}
const stop = (id: number, booth: string, window?: RouteStop["window"]): RouteStop => ({ id, booths: [booth], window });
const ids = (p: RoutePlan) => p.legs.map((l) => l.id);
const length = (legs: Leg[]) => legs.reduce((n, l) => n + l.path.length - 1, 0);

/** Every path is walkable, joined up and ends beside its booth. */
function check(map: FloorMap, plan: RoutePlan) {
  const shut = new Set(map.booths.map((b) => `${b.x},${b.y}`));
  plan.legs.forEach((leg, i) => {
    leg.path.forEach((c, k) => {
      expect(shut.has(`${c.x},${c.y}`), `${leg.booth} walks through a booth`).toBe(false);
      if (k) expect(Math.abs(c.x - leg.path[k - 1].x) + Math.abs(c.y - leg.path[k - 1].y)).toBe(1);
    });
    if (i) expect(leg.path[0]).toEqual(plan.legs[i - 1].path.at(-1));
    const end = leg.path.at(-1)!;
    const booth = map.booths.find((b) => b.label === leg.booth)!;
    expect(Math.abs(end.x - booth.x) + Math.abs(end.y - booth.y)).toBe(1);
    expect(leg.steps.length).toBeGreaterThan(0);
  });
}

describe("planRoute", () => {
  it("walks from the entrance and says how, by rows and sides", () => {
    const map = hall();
    const plan = planRoute({ map, stops: [stop(1, "C03")] });
    check(map, plan);
    expect(plan.start).toMatchObject({ kind: "entrance" });
    expect(plan.legs[0].path[0]).toEqual({ x: 13, y: 14 });
    expect(plan.legs[0].steps).toEqual([
      "From the entrance, go straight. About 45 steps, past rows H to C.",
      "Turn left at the third opening. About 40 steps, between rows B and C.",
      "C03 is the tenth booth on your left. Between C02 and C04.",
    ]);
  });
  it("starts at the booth they are standing at, and faces it", () => {
    const map = hall();
    const plan = planRoute({ map, here: "C03", stops: [stop(1, "B06"), stop(2, "B03")] });
    check(map, plan);
    expect(plan.start).toMatchObject({ kind: "booth", label: "C03" });
    expect(plan.legs.map((l) => l.steps)).toEqual([
      ["Turn around: B03 is right across from C03."],
      ["Facing B03, go right. About 10 steps, between rows B and C.", "B06 is the third booth on your left. Between B05 and B07."],
    ]);
  });
  it("tells a step along a row from a step past it", () => {
    const steps = planRoute({ map: hall(), here: "G14", stops: [stop(1, "H02")] }).legs[0].steps;
    expect(steps).toEqual([
      "Facing G14, go right. About 10 steps, between rows F and G.",
      "Turn left at the first opening. About 10 steps, past rows G and H.",
      "Turn right at the first opening. About 45 steps, along row H.",
      "H02 is the 11th booth on your right. Between H01 and H03.",
    ]);
  });
  it("does not count row ends as booths", () => {
    expect(planRoute({ map: hall(), here: "E05", stops: [stop(1, "A12")] }).legs[0].steps.at(-1)).toBe("A12 is on your left. Next to A11.");
  });
  it("handles one stop, no stops and being there already", () => {
    const map = hall();
    expect(planRoute({ map, stops: [] })).toMatchObject({ legs: [], unreachable: [], start: { kind: "entrance" } });
    expect(ids(planRoute({ map, stops: [stop(7, "H24")] }))).toEqual([7]);
    expect(planRoute({ map, here: "H24", stops: [stop(7, "H24")] }).legs[0].steps).toEqual(["You are already at H24."]);
    // Two vendors sharing one table.
    expect(planRoute({ map, here: "H24", stops: [stop(7, "H24"), stop(8, "H24")] }).legs).toHaveLength(2);
  });
  it("uses the closer of two entrances", () => {
    const map = hall([{ kind: "entrance", x: 0, y: 14, w: 1, h: 1 }, { kind: "entrance", x: 26, y: 0, w: 1, h: 1 }]);
    const plan = planRoute({ map, stops: [stop(1, "A24"), stop(2, "A20")] });
    check(map, plan);
    expect(plan.start!.at).toEqual({ x: 26, y: 0 });
    expect(ids(plan)).toEqual([1, 2]);
    expect(planRoute({ map, stops: [stop(1, "H01")] }).start!.at).toEqual({ x: 0, y: 14 });
  });
  it("works without an entrance, and with a booth that is no longer on the map", () => {
    const none = hall([]);
    const plan = planRoute({ map: none, stops: [stop(1, "A01"), stop(2, "H24"), stop(3, "A05")] });
    check(none, plan);
    expect(plan.start).toBeNull();
    expect(plan.legs[0].steps).toEqual([`Start at ${plan.legs[0].booth}.`]);
    expect(ids(plan)[1]).toBe(3);
    expect(planRoute({ map: hall(), here: "Z9", stops: [stop(1, "A01")] }).start).toMatchObject({ kind: "entrance" });
  });
  it("sets aside booths that are walled in or not on the map", () => {
    const map = parseFloorMap({
      cols: 10, rows: 8, landmarks: [{ kind: "entrance", x: 0, y: 7, w: 2, h: 1 }],
      booths: [["A1", 4, 2], ["A2", 5, 2], ["A3", 6, 2], ["B1", 4, 3], ["B2", 5, 3], ["B3", 6, 3], ["C1", 4, 4], ["C2", 5, 4], ["C3", 6, 4]].map(([label, x, y]) => ({ label, x, y })),
    });
    const plan = planRoute({ map, stops: [stop(1, "B2"), stop(2, "C1"), stop(3, "Z9"), { id: 4, booths: [] }] });
    check(map, plan);
    expect(ids(plan)).toEqual([2]);
    expect(plan.unreachable).toEqual([1, 3, 4]);
    expect(planRoute({ map, here: "B2", stops: [stop(2, "C1")] }).start).toMatchObject({ kind: "entrance" });
  });
  it("goes round the stage, but through the food rather than give up", () => {
    const booths = [{ label: "A1", x: 8, y: 2 }];
    const entrance = { kind: "entrance" as const, x: 0, y: 2, w: 1, h: 1 };
    const round = parseFloorMap({ cols: 10, rows: 6, booths, landmarks: [entrance, { kind: "stage", x: 4, y: 0, w: 1, h: 5 }] });
    expect(planRoute({ map: round, stops: [stop(1, "A1")] }).legs[0].path.some((c) => c.x === 4 && c.y < 5)).toBe(false);
    const wall = parseFloorMap({ cols: 10, rows: 6, booths, landmarks: [entrance, { kind: "food", x: 4, y: 0, w: 1, h: 6 }] });
    const plan = planRoute({ map: wall, stops: [stop(1, "A1")] });
    expect(ids(plan)).toEqual([1]);
    expect(plan.legs[0].steps.at(-1)).toBe("A1 is straight ahead.");
  });
  it("reaches a vendor with two tables at the handier one", () => {
    const plan = planRoute({ map: hall(), stops: [{ id: 1, booths: ["A01", "H13"] }] });
    expect(plan.legs[0].booth).toBe("H13");
  });
  it("keeps the stop they are walking to, and the ones they put off", () => {
    const map = hall();
    const stops = [stop(1, "H12"), stop(2, "A01"), stop(3, "D05"), stop(4, "E05")];
    expect(ids(planRoute({ map, stops, first: 2 }))[0]).toBe(2);
    expect(ids(planRoute({ map, stops, last: [1, 3] })).slice(2)).toEqual([1, 3]);
    expect(ids(planRoute({ map, stops, first: 1, last: [1, 99] })).at(-1)).toBe(1);
  });

  describe("times", () => {
    const map = hall();
    const others = ["H10", "G08", "F03", "E15", "D20", "C22"].map((b, i) => stop(i + 1, b));
    const at = (h: number, m = 0) => h * 60 + m;
    it("leaves a stop for later when it is early", () => {
      const order = ids(planRoute({ map, now: at(10), stops: [stop(99, "H12", { from: at(14), to: at(14, 30) }), ...others] }));
      expect(order.at(-1)).toBe(99);
    });
    it("does not wander to pass the time", () => {
      const all = ["H02", "B22", "D21", "G14", "G13", "E05", "A03", "C03", "B07"].map((b, i) => stop(i, b));
      const late = planRoute({ map, now: at(9), stops: [...all, stop(99, "A12", { from: at(13, 45), to: at(14, 15) })] });
      expect(length(late.legs)).toBeLessThanOrEqual(length(planRoute({ map, stops: [...all, stop(99, "A12")], last: [99] }).legs) + 2);
    });
    it("goes straight there when the time has come", () => {
      const window = { from: at(13, 45), to: at(14, 15) };
      expect(ids(planRoute({ map, now: at(14, 12), stops: [stop(99, "A01", window), ...others] }))[0]).toBe(99);
      expect(ids(planRoute({ map, now: at(15), stops: [stop(99, "A01", window), ...others] }))[0]).toBe(99);
    });
    it("fits in what it can before the time", () => {
      const order = ids(planRoute({ map, now: at(13, 38), stops: [stop(99, "A01", { from: at(13, 45), to: at(14, 15) }), ...others] }));
      expect(order.indexOf(99)).toBeGreaterThan(1);
      expect(order.indexOf(99)).toBeLessThan(6);
    });
    it("keeps two times in order, whatever the walk", () => {
      const order = ids(planRoute({ map, now: at(12, 50), stops: [stop(1, "H12", { from: at(14, 45), to: at(15, 15) }), stop(2, "A01", { from: at(12, 45), to: at(13, 15) }), stop(3, "H11")] }));
      expect(order.indexOf(2)).toBeLessThan(order.indexOf(1));
    });
    it("knows open-ended times", () => {
      expect(ids(planRoute({ map, now: at(10), stops: [stop(99, "H12", { from: at(14), to: null }), ...others] })).at(-1)).toBe(99);
      expect(ids(planRoute({ map, now: at(13, 57), stops: [stop(99, "A01", { from: null, to: at(14) }), ...others] }))[0]).toBe(99);
    });
  });

  it("is close to the shortest order there is", () => {
    const map = hall();
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 12; round++) {
      const pool = [...map.booths];
      const stops = Array.from({ length: 6 }, (_, i) => stop(i, pool.splice(rnd(pool.length), 1)[0].label));
      const got = planRoute({ map, stops });
      check(map, got);
      let best = Infinity;
      const all = (left: RouteStop[], done: number[]): void => {
        if (!left.length) return void (best = Math.min(best, length(planRoute({ map, stops, last: done }).legs)));
        for (const s of left) all(left.filter((t) => t !== s), [...done, s.id]);
      };
      if (round < 2) {
        all(stops, []);
        expect(length(got.legs)).toBeLessThanOrEqual(best * 1.05);
      }
    }
  });

  it("is quick in the biggest hall with 40 timed and untimed stops", () => {
    let map: FloorMap = { ...EMPTY_MAP, cols: 60, rows: 60 };
    map = addRows(map, { from: "A", to: "L", perRow: 50, aisleEvery: 1, gapEvery: 10, twoDigits: true, direction: "across" });
    map = parseFloorMap({ ...map, landmarks: [{ kind: "entrance", x: 20, y: 59, w: 10, h: 1 }] });
    const stops = Array.from({ length: 40 }, (_, i) => stop(i, map.booths[(i * 149) % 600].label, i % 8 ? null : { from: 600 + i * 5, to: 630 + i * 5 }));
    planRoute({ map, stops, now: 600 });
    const t = performance.now();
    const plan = planRoute({ map, stops, now: 600 });
    const took = performance.now() - t;
    check(map, plan);
    expect(plan.legs).toHaveLength(40);
    expect(took).toBeLessThan(400);
  });
  it("says something sensible in halls without row names, and with rows running down", () => {
    const down = addRows({ ...EMPTY_MAP, landmarks: [{ kind: "entrance", x: 0, y: 0, w: 1, h: 4 }] }, { from: "1", to: "4", perRow: 9, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "down" });
    const plan = planRoute({ map: down, stops: [stop(1, "305")] });
    check(down, plan);
    expect(plan.legs[0].steps.join(" ")).toContain("between rows 2 and 3");
    const odd = parseFloorMap({ cols: 8, rows: 6, landmarks: [{ kind: "entrance", x: 0, y: 5, w: 1, h: 1 }], booths: [{ label: "VIP", x: 3, y: 2 }, { label: "7", x: 6, y: 2 }] });
    expect(planRoute({ map: odd, stops: [stop(1, "7"), stop(2, "VIP")] }).legs.every((l) => l.steps.every((s) => !/undefined|null|\s\.|\s{2}/.test(s)))).toBe(true);
  });
});

describe("parseEta", () => {
  // Friday to Sunday; written the Tuesday before.
  const c: EtaContext = { writtenOn: "2026-12-01", writtenAt: 1200, starts_on: "2026-12-04", ends_on: "2026-12-06" };
  const [fri, sat, sun] = ["2026-12-04", "2026-12-05", "2026-12-06"];
  const around = (h: number, m = 0) => ({ from: h * 60 + m - 15, to: h * 60 + m + 15 });
  it.each<[string, string | null, object | null]>([
    ["Saturday around 2", sat, around(14)],
    ["Saturday ~2pm", sat, around(14)],
    ["sat 2", sat, around(14)],
    ["Sun. at 10", sun, around(10)],
    ["2:30pm Friday", fri, around(14, 30)],
    ["Friday 2:30 p.m.", fri, around(14, 30)],
    ["Saturday 14:30", sat, around(14, 30)],
    ["Saturday 14:00", sat, around(14)],
    ["Saturday 2ish", sat, around(14)],
    ["noon on Sunday", sun, around(12)],
    ["Sunday 11 in the morning", sun, around(11)],
    ["Saturday, 3 o'clock", sat, around(15)],
    ["Saturday after 2pm", sat, { from: 840, to: null }],
    ["not before 2pm on Saturday", sat, { from: 840, to: null }],
    ["by 11 on Saturday", sat, { from: null, to: 660 }],
    ["Saturday 2-3pm", sat, { from: 840, to: 900 }],
    ["Saturday between 2 and 3", sat, { from: 840, to: 900 }],
    ["Saturday 10am to 11am", sat, { from: 600, to: 660 }],
    ["Saturday 10-2pm", sat, { from: 600, to: 840 }],
    // The day is certain, the time is not.
    ["Sunday", sun, null],
    ["Saturday after lunch", sat, null],
    ["Saturday morning", sat, null],
    ["Saturday with 2 friends", sat, null],
    ["Saturday, about 2 hours after doors", sat, null],
    ["Saturday 2 or 3", sat, null],
    ["Can't make Saturday 2pm", sat, null],
    ["Saturday, booth #4", sat, null],
    ["Saturday 25:00", sat, null],
    ["Saturday 2pm, 4pm or 5pm", sat, null],
    ["Saturday the 5th at 2pm", sat, null],
    // Which of three days?
    ["2:30pm", null, null],
    ["around 2", null, null],
    ["Monday at 2pm", null, null],
    ["Friday or Saturday 2pm", null, null],
    ["tomorrow 2pm", null, null],
    ["whenever", null, null],
    ["", null, null],
  ])("%s", (text, day, window) => expect(parseEta(text, c)).toEqual({ day, window }));

  it("counts today, tomorrow and a bare time from when it was written", () => {
    const live = { ...c, writtenOn: fri, writtenAt: 11 * 60 };
    expect(parseEta("Today around 2pm", live)).toEqual({ day: fri, window: around(14) });
    expect(parseEta("Tomorrow morning", live)).toEqual({ day: sat, window: null });
    expect(parseEta("2:30pm", live)).toEqual({ day: fri, window: around(14, 30) });
    expect(parseEta("10am", live)).toEqual({ day: null, window: null });
    expect(parseEta("tomorrow", { ...live, writtenOn: sun })).toEqual({ day: null, window: null });
  });
  it("needs no day at a one-day show", () => {
    expect(parseEta("around 2", { ...c, ends_on: fri })).toEqual({ day: fri, window: around(14) });
  });
  it("stays quick on hostile text", () => {
    const t = performance.now();
    for (const s of ["1".repeat(9999), "at ".repeat(5000), "2-".repeat(5000), " ".repeat(9999) + "2"]) parseEta(s, c);
    expect(performance.now() - t).toBeLessThan(500);
  });
});

it("writes a time the way it is read", () => {
  expect([0, 570, 720, 870].map(clockText)).toEqual(["12:00 AM", "9:30 AM", "12:00 PM", "2:30 PM"]);
});
