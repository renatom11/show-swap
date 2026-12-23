// Test helper (not used by the app): a few hundred made-up walkers in one hall, with and without the crowd in their routes. Same people,
// same stops, same time at each table; only the order differs. No database.
import { EMPTY_MAP, addRows, parseFloorMap, type FloorMap } from "@/lib/floormap";
import { planRoute } from "@/lib/route";
import { Ledger, areasOf, costsFor, type Areas } from ".";

export function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 200 booths in ten rows of twenty, back to back in pairs, with a cross aisle and the doors in the middle of one side. */
export function bigHall(): FloorMap {
  const m = addRows({ ...EMPTY_MAP, cols: 23, rows: 6 }, { from: "A", to: "J", perRow: 20, aisleEvery: 2, gapEvery: 10, twoDigits: true, direction: "across" });
  return parseFloorMap({ ...m, rows: m.rows + 1, landmarks: [{ kind: "entrance", x: 9, y: m.rows, w: 5, h: 1 }] });
}

export interface SimInput {
  map: FloorMap; walkers: number; seed: number;
  /** Minutes over which they come in, most of them in the middle. */
  over: number;
  /** false: shortest routes. true: keeping out of crowds. */
  crowd: boolean;
  /** One in how many people use a time given for one of their stops. 0: nobody. */
  timed?: number;
}
export interface SimResult {
  /** The most people in one stretch of aisle at any minute, and the average over the hour of each minute's fullest stretch. */
  peak: number; busiest: number;
  /** Person-minutes spent in a stretch at least twice as full as the hall, as a share of all. */
  crammed: number;
  /** Squares walked per person, on average. */
  walked: number;
  /** Peak of each stretch, by its key. */
  peaks: Record<string, number>;
  changed: number; routes: number;
  /** Times the order behind the stop they are walking to (which the app pins) was another one on the next look, a minute later. */
  jumps: number;
  /** Timed stops reached more than five minutes late. */
  late: number; timedStops: number;
  /** Milliseconds per route: average and the slowest one in a hundred. */
  ms: number; slow: number;
}

const MIN = 60_000;
export function simulate(input: SimInput): SimResult {
  const { map, crowd } = input;
  const areas: Areas = areasOf(map);
  const roll = random(input.seed);
  // Which booths people want: a few that everybody has heard of, most of them in rows B and C.
  const pull = map.booths.map((b) => (/^[BC]/.test(b.label) ? 2.5 : 1) * (0.3 + roll() ** 3 * 3));
  const total = pull.reduce((a, b) => a + b, 0);
  const pick = () => { let r = roll() * total; return map.booths[Math.max(0, pull.findIndex((p) => (r -= p) < 0))].label; };
  interface Person { id: number; at: number; stops: { id: number; booth: string; stay: number; window: { from: number; to: number } | null }[]; here: string | null; order: number[]; next: number | null; walked: number }
  const people = Array.from({ length: input.walkers }, (_, id): Person => {
    const booths = new Set<string>();
    const n = 5 + Math.floor(roll() * 6);
    while (booths.size < n) booths.add(pick());
    const at = ((roll() + roll()) / 2) * input.over;
    const timed = input.timed ? roll() < 1 / input.timed : false;
    const when = Math.round(at + 15 + roll() * 40);
    return { id: id + 1, at, here: null, order: [], next: null, walked: 0, stops: [...booths].map((booth, i) => ({ id: i + 1, booth, stay: 3 + roll() * 6, window: timed && i === 0 ? { from: when - 10, to: when + 10 } : null })) };
  });

  const ledger = new Ledger(areas);
  const spans: { area: number; from: number; to: number; w: number }[] = [];
  const times: number[] = [];
  const out = { changed: 0, routes: 0, jumps: 0, late: 0, timedStops: 0 };
  const route = (p: Person, now: number, first: number | null) => {
    const t = performance.now();
    const stops = p.stops.map((s) => ({ id: s.id, booths: [s.booth], window: s.window }));
    const plan = planRoute({
      map, stops, here: p.here, now, first,
      crowd: crowd ? { ...((c) => ({ costs: c.costs, slot: c.slotMs / MIN }))(costsFor(ledger, stops, p.id, now * MIN)), keep: p.order } : null,
    });
    times.push(performance.now() - t);
    out.routes++;
    if (plan.plain) out.changed++;
    return plan;
  };
  const events = people.map((p) => ({ p, t: p.at }));
  while (events.length) {
    events.sort((a, b) => b.t - a.t);
    const { p, t } = events.pop()!;
    if (!p.stops.length) { ledger.drop(p.id); continue; }
    const plan = route(p, t, null);
    p.order = plan.legs.map((l) => l.id);
    const leg = plan.legs[0];
    let clock = t;
    ledger.set({
      id: p.id, here: p.here ? { booths: [p.here], at: t * MIN } : null,
      next: plan.legs.map((l) => { clock += ((l.path.length - 1) * 4) / 60; const s = { booths: [l.booth], at: clock * MIN }; clock += 5; return s; }),
    }, t * MIN);
    // The page looks again while they walk. What it says must not move under their feet.
    if (crowd) {
      const again = route(p, t + 1, leg.id).legs.map((l) => l.id);
      if (again.join() !== p.order.join()) out.jumps++;
    }
    const stop = p.stops.find((s) => s.id === leg.id)!;
    const arrive = Math.max(t + ((leg.path.length - 1) * 4) / 60, stop.window?.from ?? 0);
    if (stop.window) { out.timedStops++; if (arrive > stop.window.to + 5) out.late++; }
    p.walked += leg.path.length - 1;
    const at = areas.at.get(stop.booth)!;
    for (const area of at) spans.push({ area, from: arrive, to: arrive + stop.stay, w: 1 / at.length });
    p.here = stop.booth;
    p.stops = p.stops.filter((s) => s !== stop);
    events.push({ p, t: arrive + stop.stay });
  }

  const end = Math.max(...spans.map((s) => s.to));
  const peaks = new Float64Array(areas.list.length);
  const floor = areas.list.reduce((n, a) => n + a.cells.length, 0);
  let [busiest, crammed, all, minutes] = [0, 0, 0, 0];
  for (let m = 0; m < end; m++) {
    const load = new Float64Array(areas.list.length);
    for (const s of spans) if (s.from <= m && m < s.to) load[s.area] += s.w;
    load.forEach((n, i) => { peaks[i] = Math.max(peaks[i], n); all += n; });
    const mean = load.reduce((a, b) => a + b, 0) / floor;
    load.forEach((n, i) => { if (n >= 5 && n > 2 * mean * areas.list[i].cells.length) crammed += n; });
    // The busy hour: the middle of the time in which people come in, and a little after.
    if (m >= input.over / 2 && m < input.over / 2 + 60) { busiest += Math.max(...load); minutes++; }
  }
  times.sort((a, b) => a - b);
  return {
    peak: Math.max(...peaks), busiest: busiest / minutes, crammed: crammed / all, walked: people.reduce((n, p) => n + p.walked, 0) / people.length,
    peaks: Object.fromEntries(areas.list.map((a, i) => [a.key, peaks[i]])), ...out,
    ms: times.reduce((a, b) => a + b, 0) / times.length, slow: times[Math.floor(times.length * 0.99)],
  };
}
