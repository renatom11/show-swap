// Who sits where in one round. Pure and repeatable: the same people, whatever order they come in, get the same tables.
//
// What it is after, for every person: somebody at the table they have a reason to talk to, whom they did not come with and have not sat
// with yet. One good reason for everybody counts more than three for a few, and whoever had nothing so far counts more than the rest.
// It fills the tables one party at a time and then tries swaps, a fixed number of them. It never puts two people together who are apart.

export interface Sitter {
  id: number;
  /** People with the same number sit together. */
  party: number;
  /** Chairs they take: one, and one for each friend without a phone. */
  size: number;
  /** Stay at this table. 0: anywhere. */
  keep: number;
  /** Rounds they had no chair, and rounds nobody at the table had anything for them. */
  waited: number; dry: number;
}
export interface SeatInput {
  people: readonly Sitter[];
  tables: number;
  seats: number;
  /** How good a reason `me` has to talk to `other`; 0 to 10. */
  value: (me: number, other: number) => number;
  apart: (a: number, b: number) => boolean;
  /** Rounds these two have shared a table. */
  met: (a: number, b: number) => number;
  /** Where somebody sat last: with everything else equal they need not get up. */
  last?: ReadonlyMap<number, number>;
  seed?: number;
}
export interface Seating {
  /** Person -> table. */
  at: Map<number, number>;
  /** No chair this round. Whole parties; they come first in the next one. */
  waiting: number[];
}

const AGAIN = 1.5;
/** Two people who are apart. Nothing makes up for it, and what is left of it at the end is taken off the table. */
const NEVER = 10_000;

interface Unit { ids: number[]; idx: number[]; size: number; keep: number; waited: number; first: number }

/** Numbers that look random and are the same every time. */
export function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** Tables to lay out for this many people: room for a few who come late, and nobody at a table of two if it can be helped. */
export function tablesFor(people: number, tables: number, seats: number): number {
  const needed = Math.ceil(people / seats);
  return Math.max(1, Math.min(tables, Math.max(needed, Math.min(Math.ceil((people * 1.1) / seats), Math.floor(people / 3)))));
}

function scorer(people: readonly Sitter[], { value, apart, met }: Pick<SeatInput, "value" | "apart" | "met">) {
  const n = people.length;
  const worth = new Float64Array(n * n), cost = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j || people[i].party === people[j].party) continue;
    const [a, b] = [people[i].id, people[j].id];
    const m = met(a, b);
    worth[i * n + j] = value(a, b) * 0.25 ** m;
    cost[i * n + j] = m * AGAIN + (j > i && apart(a, b) ? NEVER : 0);
  }
  const need = people.map((p) => 1 + 1.2 * p.dry + 0.6 * p.waited);
  return {
    apart: (i: number, j: number) => cost[i * n + j] >= NEVER || cost[j * n + i] >= NEVER,
    /** What a table is worth to the people at it. */
    table(at: readonly number[]): number {
      let sum = 0;
      for (const i of at) {
        let best = 0, rest = 0, paid = 0;
        for (const j of at) {
          const w = worth[i * n + j];
          if (w > best) { rest += best; best = w; } else rest += w;
          paid += cost[i * n + j];
        }
        sum += need[i] * (best + 0.1 * Math.min(rest, 10)) - paid;
      }
      return sum;
    },
  };
}

export function seat(input: SeatInput): Seating {
  const { tables, seats, last = new Map<number, number>(), seed = 1 } = input;
  const people = [...input.people].sort((a, b) => a.id - b.id);
  const index = new Map(people.map((p, i) => [p.id, i]));
  const score = scorer(people, input);

  // ---- Parties
  const parties = new Map<number, Unit>();
  for (const p of people) {
    const u = parties.get(p.party) ?? { ids: [], idx: [], size: 0, keep: 0, waited: 0, first: p.id };
    u.ids.push(p.id); u.idx.push(index.get(p.id)!); u.size += p.size;
    u.keep ||= p.keep > 0 && p.keep <= tables ? p.keep : 0;
    u.waited = Math.max(u.waited, p.waited);
    parties.set(p.party, u);
  }
  const roll = dice(seed);
  // Shuffled once, so that the first to sign up is not the last to wait every time.
  const lot = new Map([...parties.values()].map((u) => [u, roll()]));
  const units = [...parties.values()].sort((a, b) => Number(b.keep > 0) - Number(a.keep > 0) || b.waited - a.waited || b.size - a.size || lot.get(a)! - lot.get(b)! || a.first - b.first);

  // ---- Who gets a chair, and which tables are laid out
  const room = tables * seats;
  const chosen: Unit[] = [], waiting: Unit[] = [];
  let taken = 0;
  for (const u of units) {
    if (u.size <= seats && taken + u.size <= room) { chosen.push(u); taken += u.size; } else waiting.push(u);
  }
  const kept = new Set(chosen.filter((u) => u.keep).map((u) => u.keep));
  const open = [...kept];
  for (let t = 1; open.length < Math.max(kept.size, tablesFor(taken, tables, seats)); t++) if (!kept.has(t)) open.push(t);
  const spare = Array.from({ length: tables }, (_, i) => i + 1).filter((t) => !open.includes(t));
  let target = taken / open.length;

  const at = open.map((): Unit[] => []);
  const chairs = open.map(() => 0);
  const idx = (us: readonly Unit[]) => us.flatMap((u) => u.idx);
  const worth = (us: readonly Unit[], size: number) => score.table(idx(us)) - 0.7 * (size - target) ** 2;
  const clash = (u: Unit, us: readonly Unit[]) => us.some((v) => v.idx.some((j) => u.idx.some((i) => score.apart(i, j))));
  const put = (u: Unit, t: number) => { at[t].push(u); chairs[t] += u.size; };

  for (const u of chosen) {
    const kt = u.keep ? open.indexOf(u.keep) : -1;
    if (kt >= 0 && chairs[kt] + u.size <= seats && !clash(u, at[kt])) { put(u, kt); continue; }
    u.keep = 0;
    let best = -1, gain = -Infinity;
    for (let t = 0; t < at.length; t++) {
      if (chairs[t] + u.size > seats || clash(u, at[t])) continue;
      const g = worth([...at[t], u], chairs[t] + u.size) - worth(at[t], chairs[t]);
      if (g > gain) [best, gain] = [t, g];
    }
    if (best < 0 && spare.length) {
      // No table takes all of them, or takes them without somebody they must not meet: lay out one more.
      open.push(spare.shift()!); at.push([]); chairs.push(0);
      target = taken / open.length;
      best = at.length - 1;
    }
    if (best < 0) waiting.push(u);
    else put(u, best);
  }

  // ---- Swaps
  if (at.length > 1) {
    const now = at.map((us, t) => worth(us, chairs[t]));
    const seated = at.reduce((n, us) => n + us.length, 0);
    const tries = Math.min(60_000, Math.max(3_000, seated * 300));
    for (let k = 0; k < tries; k++) {
      const a = Math.floor(roll() * at.length);
      let b = Math.floor(roll() * (at.length - 1));
      if (b >= a) b++;
      const i = Math.floor(roll() * at[a].length), j = Math.floor(roll() * (at[b].length + 1));
      const u = at[a][i], v = at[b][j];
      if (!u || u.keep || v?.keep) continue;
      const sa = chairs[a] - u.size + (v?.size ?? 0), sb = chairs[b] + u.size - (v?.size ?? 0);
      if (sa > seats || sb > seats || (sa === 0 && !v)) continue;
      const ra = at[a].filter((x) => x !== u), rb = at[b].filter((x) => x !== v);
      if (clash(u, rb) || (v && clash(v, ra))) continue;
      rb.push(u);
      if (v) ra.push(v);
      const wa = worth(ra, sa), wb = worth(rb, sb);
      // At first also a step down, to get out of a corner; later only up.
      const slack = Math.max(0, 5 * (1 - k / (tries * 0.6)));
      if (wa + wb < now[a] + now[b] + (slack ? -slack * roll() : 1e-9)) continue;
      at[a] = ra; at[b] = rb; chairs[a] = sa; chairs[b] = sb; now[a] = wa; now[b] = wb;
    }
  }

  // ---- Numbers: a group goes to the table where most of it is sitting already
  const number = at.map((us) => us.find((u) => u.keep)?.keep ?? 0);
  const free = new Set(open.filter((t) => !number.includes(t)));
  const stays: [n: number, group: number, table: number][] = [];
  at.forEach((us, g) => {
    if (number[g]) return;
    const count = new Map<number, number>();
    for (const u of us) for (const id of u.ids) { const t = last.get(id); if (t && free.has(t)) count.set(t, (count.get(t) ?? 0) + 1); }
    for (const [t, n] of count) stays.push([n, g, t]);
  });
  for (const [, g, t] of stays.sort((a, b) => b[0] - a[0] || a[2] - b[2] || a[1] - b[1])) if (!number[g] && free.delete(t)) number[g] = t;
  const left = [...free].sort((a, b) => a - b);
  number.forEach((t, g) => { if (!t) number[g] = left.shift()!; });

  const out = new Map<number, number>();
  at.forEach((us, g) => { for (const u of us) for (const id of u.ids) out.set(id, number[g]); });
  return { at: out, waiting: waiting.flatMap((u) => u.ids).sort((a, b) => a - b) };
}

export interface ChairInput extends Pick<SeatInput, "tables" | "seats" | "value" | "apart" | "met"> {
  /** Who is looking for a chair: one party. */
  party: readonly Sitter[];
  /** Everybody who sits already. */
  seated: readonly (Sitter & { table: number })[];
  /** Not there again. */
  not?: readonly number[];
}
/** A table for somebody who comes in the middle of a round, or wants another one. Null: no chair anywhere. */
export function findChairs({ party, seated, tables, seats, not = [], value, apart, met }: ChairInput): number | null {
  const size = party.reduce((n, p) => n + p.size, 0);
  const by = new Map<number, (Sitter & { table: number })[]>();
  for (const s of seated) if (!party.some((p) => p.id === s.id)) by.set(s.table, [...(by.get(s.table) ?? []), s]);
  let best: number | null = null, gain = -Infinity;
  for (const [t, there] of [...by].sort((a, b) => a[0] - b[0])) {
    const used = there.reduce((n, p) => n + p.size, 0);
    if (not.includes(t) || t > tables || used + size > seats || party.some((p) => there.some((o) => apart(p.id, o.id)))) continue;
    const everybody = [...there, ...party];
    const s = scorer(everybody, { value, apart, met });
    const g = s.table(everybody.map((_, i) => i)) - s.table(there.map((_, i) => i)) - 0.3 * used;
    if (g > gain) [best, gain] = [t, g];
  }
  if (best !== null || size > seats) return best;
  for (let t = 1; t <= tables; t++) if (!not.includes(t) && !by.has(t)) return t;
  return null;
}
