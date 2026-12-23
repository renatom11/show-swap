// "Trade up": from the cards somebody would part with to the one they dream of, in one to three trades, each with one table and each
// worth doing on its own. Pure. What counts as a table wanting a card is decided outside (src/lib/data/trade-up.ts).
//
// It is worked from both ends, so that it stays small at a big show: what the ticked cards could get at once (at most REACH cards), and
// what the last table looks for (at most LAST cards of each grade). A path of three joins one of the first to one of the second. It
// stops after MAX_TRIES comparisons whatever happens.

/** How well it is known that a table wants a card. 2: they ask for it by name. 1: they say they buy its kind. 0: nothing says so. */
export type Grade = 0 | 1 | 2;
export interface Item {
  key: string;
  /** Two copies of one card have the same face. Nobody walks across a hall to get what they gave. */
  face: string;
  cents: number | null;
}
export interface Offer extends Item { table: number }
export interface Step { table: number; give: Item[]; get: Offer; grade: Grade }
export interface Path {
  steps: Step[];
  /** The weakest step. */
  grade: Grade;
  /** 0: every trade is about even. 1: at least one is not. 2: a card has no value, so nobody can say. */
  band: 0 | 1 | 2;
  /** What they are short in all, by reference value. */
  short: number;
  walk: number | null;
}
export interface FindInput {
  /** What they would part with. At most MAX_HAVE are looked at. */
  have: readonly Item[];
  dream: Offer;
  /** Cards open to trade that can be had now, the dream left out. One without a value is passed over: nobody could say if it is a step up. */
  offers: readonly Offer[];
  wants: (table: number, item: Item) => Grade;
  /** How far it is past these tables in this order. Null: the map cannot say. */
  walk?: (tables: readonly number[]) => number | null;
  /** What a table has said no to: refusalOf(). */
  no?: ReadonlySet<string>;
}

export const MAX_HAVE = 12, MAX_GIVE = 4, MAX_STEPS = 3;
/** Cards of theirs one table is offered combinations of: 8 of them, up to 4 at a time, are 162. */
const PER_TABLE = 8;
export const REACH = 500, LAST = 60, MAX_TRIES = 30_000;
/** Paths that are equally good by everything else: the walk is measured for these. */
const TO_WALK = 24;
/** Below this share of the value nobody would call it a trade; this much over, it is a gift. */
export const MIN_SHARE = 0.6, MAX_SHARE = 1.25;
/** Within this much it is "about even". */
export const EVEN = 0.1;
/** What they are short on the whole way, as a share of what the dream is worth. */
export const MAX_SHORT = 0.4;

/** A table that said no: not asked again on the way, and by the table with the dream only for other cards. */
export const refusalOf = (step: Pick<Step, "table" | "give" | "get">, dream: string) =>
  step.get.key === dream ? `${dream}<${step.give.map((g) => g.key).sort().join("+")}` : `t${step.table}`;

interface Set1 { mask: number; n: number; sum: number | null; grade: Grade }
interface Best { mask: number; grade: Grade; band: 0 | 1 | 2; short: number }

export function findPath({ have: all, dream, offers, wants: ask, walk, no = new Set() }: FindInput): Path | null {
  const have = all.slice(0, MAX_HAVE), full = (1 << have.length) - 1;
  const memo = new Map<number, Map<string, Grade>>();
  const wants = (table: number, item: Item): Grade => {
    let m = memo.get(table);
    if (!m) memo.set(table, (m = new Map()));
    let g = m.get(item.key);
    if (g === undefined) m.set(item.key, (g = ask(table, item)));
    return g;
  };
  const min = (a: Grade, b: Grade) => (a < b ? a : b);

  /** Every combination of the ticked cards this table looks for. The first is nothing at all: for a trade with the card won before. */
  const sets = new Map<number, Set1[]>();
  const setsFor = (table: number): Set1[] => {
    let out = sets.get(table);
    if (out) return out;
    const looked = have.map((h, i) => ({ i, cents: h.cents, grade: wants(table, h) })).filter((h) => h.grade > 0)
      .sort((a, b) => b.grade - a.grade || (b.cents ?? 0) - (a.cents ?? 0) || a.i - b.i).slice(0, PER_TABLE);
    out = [{ mask: 0, n: 0, sum: 0, grade: 2 }];
    for (const h of looked) {
      for (const s of [...out]) if (s.n < MAX_GIVE) out.push({ mask: s.mask | (1 << h.i), n: s.n + 1, sum: s.sum === null || h.cents === null ? null : s.sum + h.cents, grade: min(s.grade, h.grade) });
    }
    sets.set(table, out);
    return out;
  };
  const refused = (mask: number, carry: Item | null) =>
    no.size > 0 && no.has(refusalOf({ table: dream.table, get: dream, give: [...(carry ? [carry] : []), ...have.filter((_, i) => mask & (1 << i))] }, dream.key));
  /** The best thing to give for this card: `carry` (won on the way) and any of the cards in `free`. */
  const best = (get: Offer, carry: Item | null, free: number): Best | null => {
    const last = get.key === dream.key, by = carry ? wants(get.table, carry) : 2;
    if (!by || carry?.face === get.face) return null;
    if (!last && no.has(`t${get.table}`)) return null;
    let out: (Best & { n: number; off: number }) | null = null;
    for (const s of setsFor(get.table)) {
      if (s.mask & ~free || s.n + (carry ? 1 : 0) > MAX_GIVE || (!carry && !s.n)) continue;
      const gives = s.sum === null || (carry && carry.cents === null) ? null : s.sum + (carry?.cents ?? 0), grade = min(s.grade, by);
      let band: Best["band"] = 2, short = 0, off = 0;
      if (gives === null || !get.cents) {
        // Nobody can say if that would be a step up, so it is only ever a trade straight for the card they came for.
        if (!last || carry) continue;
      } else {
        const share = gives / get.cents;
        if (share < MIN_SHARE || share > MAX_SHARE) continue;
        short = Math.max(0, get.cents - gives);
        band = Math.abs(share - 1) > EVEN ? 1 : 0;
        off = Math.abs(get.cents - gives);
      }
      if (out && (Number(band === 2) - Number(out.band === 2) || out.grade - grade || band - out.band || s.n - out.n || off - out.off) >= 0) continue;
      if (have.some((h, i) => s.mask & (1 << i) && h.face === get.face) || (last && refused(s.mask, carry))) continue;
      out = { mask: s.mask, grade, band, short, n: s.n, off };
    }
    return out;
  };

  let found: Path[] = [], tries = 0;
  const cards = (mask: number): Item[] => have.filter((_, i) => mask & (1 << i));
  const keep = (steps: { get: Offer; carry: Item | null; b: Best }[]) => {
    const short = steps.reduce((sum, s) => sum + s.b.short, 0);
    if (dream.cents && short > dream.cents * MAX_SHORT) return;
    found.push({
      steps: steps.map((s) => ({ table: s.get.table, get: s.get, give: [...(s.carry ? [s.carry] : []), ...cards(s.b.mask)], grade: s.b.grade })),
      grade: steps.reduce<Grade>((g, s) => min(g, s.b.grade), 2), band: Math.max(...steps.map((s) => s.b.band)) as Path["band"], short, walk: null,
    });
  };
  const sure = () => found.some((p) => p.grade === 2 && p.band < 2);

  const one = best(dream, null, full);
  if (one) keep([{ get: dream, carry: null, b: one }]);
  // Without a value for the dream nobody can say if a card on the way gets them nearer to it.
  if (!sure() && dream.cents !== null) {
    const goal = dream.cents;
    // ---- From the front: what the ticked cards could get at once ----
    const seen = offers.filter((o) => o.key !== dream.key && o.table !== dream.table && o.cents !== null && o.face !== dream.face && setsFor(o.table).length > 1);
    const first: { o: Offer; b: Best }[] = [];
    for (const o of seen) { const b = best(o, null, full); if (b) first.push({ o, b }); }
    first.sort((a, b) => b.b.grade - a.b.grade || b.o.cents! - a.o.cents! || (a.o.key < b.o.key ? -1 : 1));
    first.splice(REACH);
    // ---- From the back: what the table with the dream looks for, nearest to its value first ----
    const spare = setsFor(dream.table).reduce((max, s) => Math.max(max, s.sum ?? 0), 0);
    const near = offers.filter((o) => o.key !== dream.key && o.table !== dream.table && o.cents !== null && o.face !== dream.face
      && o.cents <= goal * MAX_SHARE && o.cents + spare >= goal * MIN_SHARE)
      .sort((a, b) => Math.abs(a.cents! - goal) - Math.abs(b.cents! - goal) || (a.key < b.key ? -1 : 1));
    const back: Offer[] = [], count = [0, 0, 0];
    for (const o of near) {
      if (count[1] >= LAST && count[2] >= LAST) break;
      const g = wants(dream.table, o);
      if (g && count[g] < LAST) { count[g]++; back.push(o); }
    }
    const reached = new Map(first.map((f) => [f.o.key, f]));
    for (const o of back) {
      const f = reached.get(o.key), end = f && best(dream, o, full & ~f.b.mask);
      if (end) keep([{ get: o, carry: null, b: f.b }, { get: dream, carry: o, b: end }]);
    }
    if (!sure()) {
      search: for (const o of back) for (const f of first) {
        if (f.o.table === o.table || f.o.key === o.key) continue;
        if (++tries > MAX_TRIES) break search;
        // The card won first has to be most of what the second is worth, or the ticked cards have to make up for it.
        if (f.o.cents! > o.cents! * MAX_SHARE || !wants(o.table, f.o)) continue;
        const mid = best(o, f.o, full & ~f.b.mask), end = mid && best(dream, o, full & ~f.b.mask & ~mid.mask);
        if (end) keep([{ get: f.o, carry: null, b: f.b }, { get: o, carry: f.o, b: mid }, { get: dream, carry: o, b: end }]);
      }
    }
  }
  if (!found.length) return null;
  // One that nobody can compare comes after all that can be.
  const order = (a: Path, b: Path) => Number(a.band === 2) - Number(b.band === 2) || b.grade - a.grade || a.steps.length - b.steps.length || a.band - b.band;
  const cardsIn = (p: Path) => p.steps.reduce((n, s) => n + s.give.length, 0);
  found = found.sort((a, b) => order(a, b) || a.short - b.short || cardsIn(a) - cardsIn(b));
  const equal = found.filter((p) => order(p, found[0]) === 0).slice(0, TO_WALK);
  if (walk && equal.length > 1) for (const p of equal) p.walk = walk(p.steps.map((s) => s.table));
  else if (walk) equal[0].walk = walk(equal[0].steps.map((s) => s.table));
  return equal.map((p, i) => ({ p, i })).sort((a, b) => (a.p.walk ?? 1e9) - (b.p.walk ?? 1e9) || a.i - b.i)[0].p;
}
