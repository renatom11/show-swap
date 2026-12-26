// Puts a hunt together: a few tables close to each other, one or two things to spot at each, and a table that is glad to see kids at the end.
// Pure: the same numbers from `rand` make the same hunt.
import { labels } from "@/lib/best/round";
import { rowOf, type FloorMap } from "@/lib/floormap";
import { planRoute } from "@/lib/route";
import { gridOf } from "@/lib/route/grid";
import { againOffer, look, offersOf, pokemonOn, type Group, type HuntItem, type Offer } from "./tasks";
import type { HuntStop, HuntTask, Length, Level } from "./types";

export interface HuntTable {
  id: number; name: string; booth: string;
  /** What it says to kids. "": nothing. */
  kids: string;
  /** On the table, to be seen. */
  cards: readonly HuntItem[];
}
export interface MakeInput {
  tables: readonly HuntTable[];
  map: FloorMap | null;
  /** Squares of aisle where it is full, and how full: 2 busy, 3 packed. */
  busy?: ReadonlyMap<string, number>;
  level: Level; minutes: Length;
  /** This year, where the show is. */
  year: number;
  rand: () => number;
  /** "Mostly Pokémon". */
  pokemon?: boolean;
}
export type Picked = Omit<HuntTask, "card"> & { card: number };
export interface Made { stops: HuntStop[]; tasks: Picked[]; start: ReturnType<typeof planRoute>["start"] }

/** Things to spot, and tables to walk to. */
const SIZE: Record<Length, { tasks: number; tables: number }> = { 30: { tasks: 5, tables: 3 }, 60: { tasks: 8, tables: 4 } };
export const FEWEST_TASKS = 5;
/** Of one kind in a hunt. */
const MOST: Record<Group, number> = { see: 5, color: 1, letter: 1, slab: 2, number: 1, old: 2, words: 3, other: 1 };
/** So many of a table's cards, or so many in all, make a thing easy enough to find: a table can have 350 of them. */
const EASY_ENOUGH: Record<Level, { n: number; share: number; plenty: number }> = { 1: { n: 3, share: 0.02, plenty: 8 }, 2: { n: 2, share: 0.01, plenty: 4 }, 3: { n: 2, share: 0, plenty: 2 } };
/** Squares of walking that a table glad to see kids is worth, and what a busy aisle costs. */
const WELCOME = 14, BUSY = 25;

/** In a hunt that is mostly Pokémon: so many other things, when there are not enough without. Never one about a time before Pokémon, or a team. */
const MOST_OTHER = 1, NOT_FOR_FANS = ["before", "lions"];

interface Table extends HuntTable { labels: string[]; offers: Offer[]; others: Offer[]; pokemon: Map<number, HuntItem>; full: number }

const kept = new WeakMap<readonly HuntItem[], { year: number; offers: Offer[]; pokemon: Map<number, HuntItem> }>();
/** Going through a case takes longest, and it is the same until something in it changes. */
function read(cards: readonly HuntItem[], year: number) {
  let k = kept.get(cards);
  if (k?.year !== year) kept.set(cards, (k = { year, offers: offersOf(cards, year), pokemon: pokemonOn(cards) }));
  return k;
}
const fans = new WeakMap<readonly HuntItem[], HuntItem[]>();
function pokemonOf(cards: readonly HuntItem[]): HuntItem[] {
  let p = fans.get(cards);
  if (!p) fans.set(cards, (p = cards.filter((c) => look(c).game === "pokemon")));
  return p;
}
const good = (o: Offer, level: Level, strict: boolean) => {
  const e = EASY_ENOUGH[level];
  // With little on the tables, what is easy for somebody older will do as well.
  return (o.task.levels.includes(level) || (!strict && level === 3 && o.task.levels.includes(2) && o.task.key !== "born")) && o.n > 1 && (o.share <= (o.task.most ?? 0.5) || (!strict && o.n <= 3)) && (!strict || (o.n >= e.n && (o.share >= e.share || o.n >= e.plenty)));
};

/** Null: there is not enough on the tables for a fair one. */
export function makeHunt(input: MakeInput): Made | null {
  if (!input.pokemon) return build(input, true) ?? build(input, false);
  // The same hunt, as if nothing else lay on the tables.
  const only = { ...input, tables: input.tables.map((t) => ({ ...t, cards: pokemonOf(t.cards) })) };
  return build(only, true) ?? build(only, false) ?? build(only, false, new Map(input.tables.map((t) => [t.id, t.cards])));
}
function build({ tables, map, busy, level, minutes, year, rand }: MakeInput, strict: boolean, /** Everything on each table, for the one thing that is no Pokémon. */ all?: ReadonlyMap<number, readonly HuntItem[]>): Made | null {
  const grid = map && gridOf(map), { tasks: want, tables: most } = SIZE[minutes];
  const some = tables.flatMap((t): Table[] => {
    const { offers, pokemon } = read(t.cards, year), mine = offers.filter((o) => good(o, level, strict)), have = new Set(mine.map((o) => o.task.key));
    const others = all ? read(all.get(t.id)!, year).offers.filter((o) => good(o, level, strict) && !have.has(o.task.key) && !NOT_FOR_FANS.includes(o.task.key)) : [];
    if (!mine.length && !others.length) return [];
    const at = map ? labels(map, t.booth).filter((l) => grid!.approaches(l).length) : [];
    const full = Math.min(...at.map((l) => Math.max(0, ...grid!.approaches(l).map((a) => { const c = grid!.cell(a.at); return busy?.get(`${c.x},${c.y}`) ?? 0; }))), 3);
    return [{ ...t, labels: at, offers: mine, others, pokemon, full: at.length ? full : 0 }];
  });
  // A table nobody can find is only gone to when the others are not enough.
  const placed = map ? some.filter((t) => t.labels.length) : some.filter((t) => t.booth.trim());
  const pool = placed.length >= Math.min(most, some.length) ? placed : some, calm = pool.filter((t) => t.full < 3), from = calm.length >= 2 ? calm : pool;
  if (!from.length) return null;

  const kind = from.filter((t) => t.kids), ends = kind.length ? kind : from;
  const end = ends[Math.floor(rand() * ends.length)];
  const inOrder = [...from].sort((a, b) => a.booth.localeCompare(b.booth, "en", { numeric: true })), place = new Map(inOrder.map((t, i) => [t.id, i]));
  const far = (t: Table): number => {
    if (!grid || !t.labels.length || !end.labels.length) return Math.abs(place.get(t.id)! - place.get(end.id)!) * 3;
    let min = Infinity;
    for (const a of grid.approaches(end.labels[0])) { const d = grid.distances(a.at); for (const l of t.labels) for (const b of grid.approaches(l)) if (d[b.at] >= 0) min = Math.min(min, d[b.at]); }
    return min === Infinity ? 200 : min;
  };
  // Close by comes first, and chance has a say, so that the next hunt is another one.
  const others = from.filter((t) => t !== end).map((t) => ({ t, cost: far(t) * (0.6 + rand() * 0.9) - (t.kids ? WELCOME * rand() : 0) + (t.full === 2 ? BUSY : 0) - Math.min(6, t.offers.length) + rand() * 8 }))
    .sort((a, b) => a.cost - b.cost).map((x) => x.t);

  for (let n = Math.min(most, from.length); n <= from.length; n++) {
    const chosen = [...others.slice(0, n - 1), end];
    const plan = map ? planRoute({ map, stops: chosen.map((t) => ({ id: t.id, booths: t.labels })), last: [end.id] }) : null;
    const order = plan
      ? [...plan.legs.map((l) => l.id).filter((id) => id !== end.id), ...plan.unreachable.filter((id) => id !== end.id), end.id].map((id) => chosen.find((t) => t.id === id)!)
      : [...chosen.slice(0, -1).sort((a, b) => far(b) - far(a)), end];
    const picked = pick(order, want, level, strict, rand);
    if (picked.flat().length < want && n < from.length && n < most + 3) continue;
    if (picked.flat().length < FEWEST_TASKS) { if (n < from.length) continue; return null; }
    const stops = order.map((t, i): { stop: HuntStop; tasks: Offer[] } => {
      const leg = plan?.legs.find((l) => l.id === t.id), label = leg?.booth ?? "";
      return { stop: { id: t.id, name: t.name, booth: t.booth, row: rowOf(label || t.booth.trim().toUpperCase()), label, path: leg?.path ?? [], kids: t.kids }, tasks: picked[i] };
    }).filter((s) => s.tasks.length);
    // A path belongs to the table before it. When that one had nothing, the way starts somewhere else.
    if (map && stops.length < order.length) {
      const again = planRoute({ map, stops: stops.map((s) => ({ id: s.stop.id, booths: chosen.find((t) => t.id === s.stop.id)!.labels })), last: stops.map((s) => s.stop.id) });
      for (const s of stops) { const leg = again.legs.find((l) => l.id === s.stop.id); s.stop.path = leg?.path ?? []; }
    }
    return { start: plan?.start ?? null, stops: stops.map((s) => s.stop), tasks: stops.flatMap((s, i) => s.tasks.map((o) => write(o, i, level, rand))) };
  }
  return null;
}

/** One or two for each table, no two alike. */
function pick(order: readonly Table[], want: number, level: Level, strict: boolean, rand: () => number): Offer[][] {
  const out = order.map((): Offer[] => []), used = new Set<string>(), groups = new Map<Group, number>();
  const each = Math.max(2, Math.ceil(want / order.length));
  let other = 0;
  const open = (i: number): Offer[] => {
    const t = order[i], again = level > 1 && i > 0 ? againOffer(t.pokemon, order.slice(0, i).map((x) => x.pokemon)) : null;
    const fits = (o: Offer) => !used.has(o.task.key) && (groups.get(o.task.group) ?? 0) < MOST[o.task.group] + (!strict && o.task.group === "letter" ? 2 : 0)
      && !(out[i].some((x) => x.task.group === o.task.group && o.task.group !== "see" && (strict || o.task.group !== "letter")))
      // Charizard after a dragon, or a mouse after Pikachu, is the same find twice.
      && ![...used].some((k) => ALIKE.some((set) => set.includes(k) && set.includes(o.task.key)));
    const mine = [...t.offers, ...(again && good(again, level, false) ? [again] : [])].filter(fits);
    return mine.length || other >= MOST_OTHER ? mine : t.others.filter(fits);
  };
  const take = (i: number): boolean => {
    const from = open(i);
    if (!from.length) return false;
    // A table has a name for most letters of the alphabet: together they count as one thing to spot, not as twenty.
    const letters = from.filter((o) => o.task.group === "letter").length;
    const weight = (o: Offer) => o.task.fun ** 2 / (1 + (groups.get(o.task.group) ?? 0)) / (o.task.group === "letter" ? letters : 1);
    let at = rand() * from.reduce((n, o) => n + weight(o), 0), chosen = from[from.length - 1];
    for (const o of from) { at -= weight(o); if (at <= 0) { chosen = o; break; } }
    if (order[i].others.includes(chosen)) other++;
    out[i].push(chosen); used.add(chosen.task.key); groups.set(chosen.task.group, (groups.get(chosen.task.group) ?? 0) + 1);
    return true;
  };
  for (let round = 0, n = 0; round < each && n < want; round++) {
    // The table with the least to choose from goes first.
    const turn = order.map((_, i) => i).sort((a, b) => open(a).length - open(b).length || a - b);
    for (const i of turn) if (n < want && take(i)) n++;
  }
  return out;
}
const ALIKE = [["dragon", "charizard", "dragonword"], ["mouse", "pikachu", "color-yellow"], ["first", "small"], ["grownup", "before"], ["ten", "low", "other"], ["disney", "stitch"], ["luffy", "chopper"], ["flag", "greenframe"], ["letter-Z", "z"]];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
function write({ task, answers }: Offer, stop: number, level: Level, rand: () => number): Picked {
  // From anywhere among them, so that the hint is not always the first card of the case.
  const from = task.key === "born" ? 0 : Math.floor(rand() * answers.length), turned = [...answers.slice(from), ...answers.slice(0, from)];
  const like = turned.filter((a, i) => turned.findIndex((b) => same(a.name, b.name)) === i).slice(0, task.key === "born" ? 5 : 3);
  return {
    key: task.key, stop, say: typeof task.say === "function" ? task.say(level) : task.say, what: task.what, sign: task.sign ?? "", fact: task.fact,
    check: task.check ? { ...task.check } : null, like: like.map((a) => a.name), card: like[0].id,
  };
}
