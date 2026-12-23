// About how many people are in each stretch of aisle, now and over the next two hours, from the routes people are walking. Pure: the
// database side is src/lib/data/crowd.ts. Nobody's phone is asked where it is. All there is to go by is which stop somebody finished
// last, when, and which stops come next, and that says less and less the longer they have not touched their walk.
import type { Areas } from "./areas";

const MIN = 60_000;
/** The forecast goes in steps of this. */
export const SLOT_MS = 5 * MIN;
/** How far ahead it looks. A walk worked out for later than that is a guess. */
export const AHEAD_MS = 120 * MIN;
/** At a table, with the last steps to it. */
const STAY = 6 * MIN;
/** No use looking for somebody at a table longer than this after their route got there. */
const LINGER = 12 * MIN;
/** After that, how long until a person counts half. */
const HALF_LIFE = 12 * MIN;
/** Below this a person has as good as stopped walking. */
const GONE = 0.15;

export interface Walker {
  id: number;
  /** Labels of the booth they are standing at, and since when. */
  here: { booths: readonly string[]; at: number } | null;
  /** Stops to come, in order, and about when. */
  next: readonly { booths: readonly string[]; at: number }[];
  /** A route somebody has been given and may not have set off on counts for less. */
  weight?: number;
}
interface Part { area: number; slot: number; w: number }

const spread = (areas: Areas, booths: readonly string[]): number[] => booths.flatMap((b) => areas.at.get(b) ?? []);

/** What a person counts for by now: all of it until a while after their route got to the next stop, then less and less. */
function weightAt(w: Walker, now: number): number {
  const heard = Math.max(w.next[0]?.at ?? 0, w.here?.at ?? 0);
  const k = 0.5 ** (Math.max(0, now - heard - LINGER) / HALF_LIFE);
  return k < GONE ? 0 : k * (w.weight ?? 1);
}

export class Ledger {
  private readonly slots = new Map<number, Float64Array>();
  private readonly parts = new Map<number, Part[]>();
  /** Squares of floor in all stretches together. */
  private readonly floor: number;

  constructor(readonly areas: Areas) {
    this.floor = areas.list.reduce((n, a) => n + a.cells.length, 0) || 1;
  }
  get people(): number { return this.parts.size; }

  /** Puts somebody in, in place of what was known about them. */
  set(w: Walker, now: number): void {
    this.drop(w.id);
    const k = weightAt(w, now);
    if (!k) return;
    const parts: Part[] = [];
    const add = (booths: readonly string[], from: number, to: number) => {
      const at = spread(this.areas, booths);
      for (let slot = Math.floor(from / SLOT_MS); slot * SLOT_MS < to; slot++) {
        const share = (Math.min(to, (slot + 1) * SLOT_MS) - Math.max(from, slot * SLOT_MS)) / SLOT_MS;
        for (const area of at) parts.push({ area, slot, w: (k * share) / at.length });
      }
    };
    const first = w.next[0];
    // Their route says they should be further than they have said: everything after moves back.
    const late = first ? Math.max(0, now - (first.at + STAY / 2)) : 0;
    if (w.here) add(w.here.booths, Math.min(w.here.at, now), Math.max(Math.min(first ? first.at : Infinity, w.here.at + STAY), first ? 0 : now));
    w.next.forEach((s, i) => {
      // Somebody who is late is at that stop now.
      const from = i === 0 ? Math.min(s.at, now + AHEAD_MS) : s.at + late;
      if (from < now + AHEAD_MS) add(s.booths, i === 0 && late ? Math.max(from, now - STAY) : from, s.at + late + STAY);
    });
    for (const p of parts) this.row(p.slot)[p.area] += p.w;
    this.parts.set(w.id, parts);
  }
  drop(id: number): void {
    for (const p of this.parts.get(id) ?? []) this.row(p.slot)[p.area] -= p.w;
    this.parts.delete(id);
  }
  private row(slot: number): Float64Array {
    let r = this.slots.get(slot);
    if (!r) this.slots.set(slot, (r = new Float64Array(this.areas.list.length)));
    return r;
  }

  /** People in each stretch about then, without `but`. Times are guesses, so the minutes around it count too. */
  load(at: number, but?: number): Float64Array {
    const slot = Math.floor(at / SLOT_MS);
    const out = new Float64Array(this.areas.list.length);
    for (const [s, w] of [[slot - 1, 0.25], [slot, 0.5], [slot + 1, 0.25]]) {
      const r = this.slots.get(s);
      if (r) for (let i = 0; i < out.length; i++) out[i] += r[i] * w;
    }
    if (but !== undefined) for (const p of this.parts.get(but) ?? []) {
      const d = Math.abs(p.slot - slot);
      if (d < 2) out[p.area] -= p.w * (d ? 0.25 : 0.5);
    }
    return out;
  }
  /** People per square of floor over the whole hall. */
  mean(load: Float64Array): number { return load.reduce((a, b) => a + b, 0) / this.floor; }
}

/** Who is where at this moment: each person at one place. For what is shown to others. */
export function present(areas: Areas, walkers: readonly Walker[], now: number): Float64Array {
  const out = new Float64Array(areas.list.length);
  for (const w of walkers) {
    const k = weightAt(w, now);
    const first = w.next[0];
    const at = first && (!w.here || now >= first.at - MIN) ? (first.at - now > STAY ? null : first) : w.here;
    if (!k || !at) continue;
    const list = spread(areas, at.booths);
    for (const a of list) out[a] += k / list.length;
  }
  return out;
}
