import { describe, expect, it } from "vitest";
import { carryOn, instantOf, pause, roundsInAll, startNow, tick, type NightClock } from "./clock";
import { talkAmong, type BroughtCard, type Guest } from "./reasons";
import { findChairs, seat, tablesFor, type SeatInput, type Sitter } from "./seating";
import { makeEvening, play, type Played } from "./simulate";
import { startWith } from "./words";

const MIN = 60_000;
const clock = (over: Partial<NightClock> = {}): NightClock => ({ starts_at: 0, ends_at: 120 * MIN, round: 0, round_ends: 0, paused_at: 0, ended_at: 0, ...over });

describe("the clock", () => {
  it("runs in rounds of 25 minutes and lets the last one take what is left", () => {
    expect(tick(clock(), -1)).toMatchObject({ round: 0 });
    expect(tick(clock(), 0)).toMatchObject({ round: 1, round_ends: 25 * MIN });
    expect(tick(clock(), 80 * MIN)).toMatchObject({ round: 4, round_ends: 100 * MIN });
    expect(roundsInAll(clock())).toBe(5);
    // 115 minutes: 25, 25, 25, 40 would be too long, so 25 and then 15.
    expect(roundsInAll(clock({ ends_at: 115 * MIN }))).toBe(5);
    // 105 minutes: the last five go to the fourth round.
    expect(tick(clock({ ends_at: 105 * MIN }), 104 * MIN)).toMatchObject({ round: 4, round_ends: 105 * MIN, ended_at: 0 });
    expect(tick(clock(), 120 * MIN)).toMatchObject({ round: 5, ended_at: 120 * MIN });
  });
  it("comes to the same whether anybody looked in between or not", () => {
    let c = clock({ ends_at: 200 * MIN });
    for (let t = 0; t <= 133; t += 7) c = tick(c, t * MIN);
    expect(c).toEqual(tick(clock({ ends_at: 200 * MIN }), 133 * MIN));
  });
  it("gives a paused round back what it still had, and ends one that was forgotten", () => {
    const p = pause(tick(clock(), 10 * MIN), 10 * MIN);
    expect(tick(p, 60 * MIN)).toBe(p);
    expect(carryOn(p, 60 * MIN)).toMatchObject({ round: 1, round_ends: 75 * MIN, paused_at: 0 });
    expect(tick(p, 241 * MIN).ended_at).toBeGreaterThan(0);
  });
  it("starts early or after waiting", () => {
    expect(startNow(clock(), -20 * MIN)).toMatchObject({ round: 1, round_ends: 5 * MIN });
    const held = pause(clock(), -5 * MIN);
    expect(tick(held, 10 * MIN).round).toBe(0);
    expect(startNow(held, 10 * MIN)).toMatchObject({ round: 1, round_ends: 35 * MIN, paused_at: 0 });
  });
  it("knows the time where the show is, also in the night the clocks change", () => {
    const at = (day: string, m: number, timezone = "America/New_York") => new Date(instantOf({ timezone }, day, m)).toISOString();
    expect(at("2026-07-04", 19 * 60)).toBe("2026-07-04T23:00:00.000Z");
    expect(at("2026-12-26", 25 * 60)).toBe("2026-12-27T06:00:00.000Z");
    expect(at("2026-03-08", 12 * 60)).toBe("2026-03-08T16:00:00.000Z");
    expect(at("2026-07-04", 19 * 60, "Asia/Tokyo")).toBe("2026-07-04T10:00:00.000Z");
  });
});

let nextCard = 0;
const card = (name: string, over: Partial<BroughtCard> = {}): BroughtCard => ({
  card_id: ++nextCard, name, set_name: "", category: "", variant: "", grader: "", grade: "", text: name.toLowerCase(), set_key: "", slot: "", total: null, ...over,
});
const guest = (id: number, cards: BroughtCard[], wants: string[] = [], sets: Guest["sets"] = []): Guest => ({
  id, cards, sets, wants: wants.map((query, i) => ({ id: id * 10 + i, query, form: "any" as const, min_grade: null })),
});

describe("reasons", () => {
  it("finds the trade that works both ways and says it without a pronoun", () => {
    const talk = talkAmong([guest(1, [card("Gengar")], ["umbreon"]), guest(2, [card("Umbreon VMAX")], ["gengar"])]);
    expect(talk.level(1, 2)).toBe(3);
    expect(startWith("Marcus", { mine: talk.gets(1, 2), theirs: talk.gets(2, 1) })).toBe("Start with Marcus, who has the Umbreon you want, and wants your Gengar.");
  });
  it("fills holes, but not with another printing, another set or what they have", () => {
    const set = { key: "pokemon:jungle", name: "Jungle", total: 64, printing: "first" as const, missing: new Set(["7", "8"]) };
    const jungle = { set_key: "pokemon:jungle", total: 64 };
    const talk = talkAmong([
      guest(1, [], [], [set]),
      guest(2, [card("Nidoqueen", { ...jungle, slot: "7", variant: "1st Edition" })]),
      guest(3, [card("Nidoqueen", { ...jungle, slot: "7" }), card("Pidgeot", { ...jungle, slot: "9", variant: "1st Edition" }), card("Pinsir", { ...jungle, slot: "8", variant: "1st Edition", total: 151 })]),
    ]);
    expect(talk.gets(1, 2)?.hole.map((h) => h.card.name)).toEqual(["Nidoqueen"]);
    expect(talk.level(1, 3)).toBe(0);
    // Whoever has the card is told that it is for a set, and not for which.
    expect(startWith("Ana", { theirs: talk.gets(1, 2) })).toBe("Start with Ana, who needs your Nidoqueen for a set.");
  });
  it("falls back to something close, and to what both brought", () => {
    const talk = talkAmong([
      guest(1, [card("Snorlax", { set_name: "Jungle", category: "Pokemon" })], ["michael jordan fleer"]),
      guest(2, [card("Michael Irvin", { category: "Football" }), card("Michael Jordan", { category: "Basketball" })]),
      guest(3, [card("Snorlax VMAX", { category: "Pokemon" })]), guest(4, [card("Pinsir", { category: "Pokemon" })]), guest(5, []),
    ]);
    expect(talk.gets(1, 2)?.near.map((n) => n.card.name)).toEqual(["Michael Jordan"]);
    expect(talk.common(1, 3)).toEqual({ kind: "name", label: "Snorlax" });
    expect(talk.common(1, 4)).toEqual({ kind: "category", label: "Pokemon" });
    expect(talk.level(1, 5)).toBe(0);
    expect(startWith("Bo", {})).toBe("Nothing on your lists matches at this table. Ask Bo to see the binder.");
  });
});

const people = (n: number, over: (id: number) => Partial<Sitter> = () => ({})): Sitter[] =>
  Array.from({ length: n }, (_, i) => ({ id: i + 1, party: i + 1, size: 1, keep: 0, waited: 0, dry: 0, ...over(i + 1) }));
const ask = (list: Sitter[], over: Partial<SeatInput> = {}): SeatInput => ({ people: list, tables: 10, seats: 5, value: () => 0, apart: () => false, met: () => 0, ...over });

describe("the seating", () => {
  it("is the same whatever order people come in", () => {
    const value = (a: number, b: number) => ((a * 7 + b * 13) % 11 === 0 ? 7 : 0);
    const list = people(37);
    const a = seat(ask(list, { value }));
    expect(seat(ask([...list].reverse(), { value })).at).toEqual(a.at);
    expect(seat(ask(list, { value })).at).toEqual(a.at);
  });
  it("seats odd numbers without leaving anybody alone", () => {
    for (let n = 2; n <= 40; n++) {
      const { at, waiting } = seat(ask(people(n)));
      expect(waiting).toEqual([]);
      const sizes = [...Map.groupBy(at.values(), (t) => t).values()].map((x) => x.length);
      expect(Math.min(...sizes), `${n} people`).toBeGreaterThanOrEqual(Math.min(n, 3));
      expect(Math.max(...sizes)).toBeLessThanOrEqual(5);
    }
    expect(seat(ask([])).at.size).toBe(0);
    expect(tablesFor(1, 10, 5)).toBe(1);
  });
  it("keeps friends together, counts chairs of friends without a phone, and leaves the apart apart", () => {
    const list = people(24, (id) => ({ party: id <= 3 ? 1 : id, size: id === 4 ? 3 : 1 }));
    const apart = (a: number, b: number) => (a === 5 && b <= 3) || (b === 5 && a <= 3) || (a % 6 === 0 && b % 6 === 0 && a !== b);
    // Everything pulls the ones who are apart to one table, and it does not happen.
    const { at } = seat(ask(list, { apart, tables: 6, value: (a, b) => (apart(a, b) ? 10 : 0) }));
    expect(at.get(1)).toBe(at.get(2));
    expect(at.get(1)).toBe(at.get(3));
    for (const [a, t] of at) for (const [b, u] of at) if (t === u && a !== b) expect(apart(a, b)).toBe(false);
    for (const at4 of [at.get(4)]) expect([...at.values()].filter((t) => t === at4).length + 2).toBeLessThanOrEqual(5);
  });
  it("leaves whoever keeps a seat at their table and brings others to it", () => {
    const { at } = seat(ask(people(20, (id) => (id === 7 ? { keep: 9 } : {})), { value: (a, b) => (a === 7 || b === 7 ? 10 : 0) }));
    expect(at.get(7)).toBe(9);
    expect([...at.values()].filter((t) => t === 9).length).toBeGreaterThan(2);
  });
  it("with too few chairs, lets those sit first who waited", () => {
    const first = seat(ask(people(13), { tables: 2 }));
    expect(first.waiting).toHaveLength(3);
    const next = seat(ask(people(13, (id) => ({ waited: first.waiting.includes(id) ? 1 : 0 })), { tables: 2, seed: 2 }));
    expect(next.waiting).toHaveLength(3);
    for (const id of first.waiting) expect(next.waiting).not.toContain(id);
  });
  it("finds a chair for somebody late: the table with something for them, else a new table, else none", () => {
    const seated = people(8).map((p) => ({ ...p, table: p.id <= 4 ? 1 : 2 }));
    const late = people(9).slice(8);
    const base = { party: late, seated, tables: 2, seats: 5, met: () => 0, value: (a: number, b: number) => ([a, b].includes(6) ? 7 : 0), apart: () => false };
    expect(findChairs(base)).toBe(2);
    expect(findChairs({ ...base, not: [2] })).toBe(1);
    expect(findChairs({ ...base, apart: (a, b) => a === 6 || b === 6 })).toBe(1);
    expect(findChairs({ ...base, seats: 4 })).toBeNull();
    expect(findChairs({ ...base, seats: 4, tables: 3 })).toBe(3);
  });
});

/** Against seating at random, with the same friends and blocks. Printed with SIMULATE=1; the limits below are what must not get worse. */
describe("whole evenings, against chance", () => {
  const cases = [
    { people: 8, tables: 3, seats: 4, rounds: 3, runs: 30 }, { people: 24, tables: 6, seats: 5, rounds: 5, runs: 20 },
    { people: 60, tables: 15, seats: 6, rounds: 6, runs: 10 }, { people: 200, tables: 40, seats: 6, rounds: 6, runs: 3 },
  ];
  const mean = (all: Played[]) => Object.fromEntries((Object.keys(all[0]) as (keyof Played)[]).map((k) => [k, all.reduce((n, p) => n + p[k], 0) / all.length])) as unknown as Played;
  for (const c of cases) {
    it(`${c.people} people`, () => {
      const run = (blind: boolean) => mean(Array.from({ length: c.runs }, (_, i) => play(makeEvening({ people: c.people, seed: i + 1 }), { ...c, blind, seed: i + 1 })));
      const ours = run(false), chance = run(true);
      if (process.env.SIMULATE) console.log(c, { ours, chance });
      expect(ours.apartBroken).toBe(0);
      expect(ours.waiting).toBe(0);
      expect(ours.trade).toBeGreaterThan(chance.trade * (c.people <= 8 ? 1.2 : 1.6));
      expect(ours.both).toBeGreaterThan(chance.both);
      expect(ours.again).toBeLessThan(chance.again);
      expect(ours.dryTwice).toBeLessThan(chance.dryTwice * (c.people <= 8 ? 0.7 : 0.5));
      // Far above what it takes, so that a slow test machine does not fail it.
      expect(ours.slowest).toBeLessThan(2_000);
    }, 60_000);
  }
});
