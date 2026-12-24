// "Lay out my case": which of a vendor's cards go under the glass, and where. Pure, and it runs on the phone: a swap or the next best card
// needs no signal. What a card has going for it is worked out in src/lib/data/glass.ts, and how strongly it draws people in ../post/choose.
//
// How a case is put together: slabs lie with slabs and raw cards with raw ones, a row belongs together (a set, a time, a Pokemon, a sport),
// and what draws people lies where eyes land first: in the middle, a little towards the front. No card twice, whatever its grade.
import { ERAS, gameKey, isSport, placeOfSet } from "@/lib/boxes/sets";
import { normalizeText } from "@/lib/db/text";
import { stopping, type PostCard } from "@/lib/post/choose";

/** "": can go in. behind, see: only when the vendor puts it there. asked, lot: stays where it lies, but is not proposed. The others cannot be in the glass. */
export type Can = "" | "behind" | "see" | "asked" | "held" | "sold" | "home" | "lot" | "missing";
export interface GlassCard extends PostCard {
  card_id: number;
  image_url: string;
  can: Can;
  /** At least three of the people who look for it need it for a set they build. */
  fills: boolean;
}
/** The rows of one case from the back to the front: how many places each has. */
export type Rows = readonly number[];
export interface GlassPlan {
  cases: number[][];
  /** Show card ids, place by place, row by row, case by case. 0: empty. */
  at: number[];
  /** They keep their place when the rest is chosen again. */
  pins: number[];
  /** Taken out by the vendor: not proposed again. */
  not: number[];
  /** What lay in the glass when the vendor last said so. A card that has left the list since is -1. */
  laid: number[] | null;
}
export const MAX_CASES = 4, MAX_ROWS = 8, MAX_IN_ROW = 20, MAX_PLACES = 200, MAX_NOT = 100;

export const canPropose = (c: Pick<GlassCard, "can">) => c.can === "";
/** The vendor may put it in by hand. */
export const canPut = (c: Pick<GlassCard, "can">) => c.can === "" || c.can === "behind" || c.can === "see" || c.can === "asked";
/** What lies in the glass already may stay there: a lot that is laid out together, too. */
export const canStay = (c: Pick<GlassCard, "can">) => canPut(c) || c.can === "lot";

export interface Spot { i: number; box: number; row: number; rows: number; n: number; of: number; /** Where eyes land, 0 to 1. */ eye: number }
/** Every place of the glass in order. */
export function spots(cases: readonly Rows[]): Spot[] {
  const out: Spot[] = [];
  cases.forEach((rows, box) => rows.forEach((of, row) => {
    const deep = rows.length > 1 ? row / (rows.length - 1) : 0.6;
    for (let n = 0; n < of; n++) out.push({ i: out.length, box, row, rows: rows.length, n, of, eye: 1 - 0.55 * Math.abs(deep - 0.6) - 0.4 * Math.abs((n + 0.5) / of - 0.5) - 0.12 * box });
  }));
  return out;
}
export const size = (cases: readonly Rows[]) => cases.reduce((n, rows) => n + rows.reduce((m, x) => m + x, 0), 0);

/** What tells how cards go together. */
interface Known { c: GlassCard; same: string; game: string; line: string; set: string; who: string; slab: boolean; draw: number }
const SUFFIX = /\b(?:v|vmax|vstar|v union|ex|gx|break|lv x|star|prime|legend|tag team|holo|sp|\d+)$/;
function subject(name: string, sport: boolean): string {
  let n = normalizeText(name);
  if (sport) return n;
  for (let was = ""; was !== n; ) { was = n; n = n.replace(SUFFIX, "").trim() || n; }
  // "Dark Charizard", "Blaine's Charizard" and "Charizard" are one Pokemon.
  return n.split(" ").at(-1) ?? n;
}
const sportTime = (year: number | null) => (year === null ? "" : year < 1980 ? "old" : year < 2005 ? "mid" : "new");
const kept = new WeakMap<readonly GlassCard[], Map<number, Known>>();
function know(cards: readonly GlassCard[]): Map<number, Known> {
  let by = kept.get(cards);
  if (!by) {
    kept.set(cards, (by = new Map()));
    const places = new Map<string, ReturnType<typeof placeOfSet>>();
    for (const c of cards) {
      const k = `${c.category}|${c.set_name}|${c.year}`, sport = isSport(c.category), place = places.get(k) ?? placeOfSet(c);
      places.set(k, place);
      const game = place.key.startsWith("pokemon:") ? "pokemon" : gameKey(c.category), who = subject(c.name, sport);
      const set = normalizeText(c.set_name) && !place.promo ? place.key : "";
      by.set(c.id, {
        c, game, set, who: who ? `${game}:${who}` : "", line: `${game}:${game === "pokemon" ? place.era : sport ? sportTime(place.year) : ""}`, slab: c.grader !== "",
        same: [c.name, c.set_name, c.card_number, c.variant].map(normalizeText).join("|"), draw: stopping(c) + (c.fills ? 0.3 : 0),
      });
    }
  }
  return by;
}
const byDraw = (a: Known, b: Known) => b.draw - a.draw || a.c.id - b.c.id;

/** What the n-th card of a set, of one Pokemon or player, and of one time adds: a few make a group, a dozen make a dull case. */
const SET = [0, 0.6, 0.8, 0.8, 0.65, 0.45, 0.25, 0.05, -0.2, -0.5], WHO = [0, 0.45, 0.4, 0.2, -0.1, -0.5, -0.9], LINE = [0, 0.3, 0.45, 0.5];
const step = (by: readonly number[], n: number) => by[Math.min(n, by.length - 1)];
const tally = (m: Map<string, number>, k: string) => { if (k) m.set(k, (m.get(k) ?? 0) + 1); };

/** The best `room.slab` slabs and `room.raw` other cards together, or `room.any` of both. */
function pick(from: readonly Known[], had: readonly Known[], room: { slab: number; raw: number; any: number }): Known[] {
  const sets = new Map<string, number>(), whos = new Map<string, number>(), lines = new Map<string, number>(), same = new Set<string>(), out: Known[] = [], left = { ...room };
  const take = (k: Known) => { tally(sets, k.set); tally(whos, k.who); tally(lines, k.line); same.add(k.same); };
  had.forEach(take);
  const pool = [...from].sort(byDraw), used = new Set<Known>();
  while (left.slab + left.raw + left.any > 0) {
    let best: Known | undefined, most = -Infinity;
    for (const k of pool) {
      // The best that could still be added to it is not enough: nothing further down is either.
      if (k.draw + 1.75 < most) break;
      if (used.has(k) || same.has(k.same) || !(left.any || (k.slab ? left.slab : left.raw))) continue;
      const s = k.draw + step(SET, sets.get(k.set) ?? 0) + step(WHO, whos.get(k.who) ?? 0) + step(LINE, lines.get(k.line) ?? 0);
      if (s > most) { best = k; most = s; }
    }
    if (!best) break;
    used.add(best);
    out.push(best);
    take(best);
    const kind = best.slab ? "slab" : "raw";
    if (left[kind]) left[kind]--; else left.any--;
  }
  return out;
}

interface Group { cards: Known[]; line: string; game: string }
/** Cards that lie together, as large as they come: three of one Pokemon, two of a set, the rest by their time. */
function groups(cards: readonly Known[]): Group[] {
  const out: Group[] = [];
  let rest = [...cards].sort(byDraw);
  const gather = (key: (k: Known) => string, least: number) => {
    const by = new Map<string, Known[]>();
    for (const k of rest) { const g = by.get(key(k)); if (g) g.push(k); else by.set(key(k), [k]); }
    for (const [name, g] of [...by].sort((a, b) => b[1].length - a[1].length)) {
      if (!name || g.length < least) continue;
      out.push({ cards: g, line: g.every((k) => k.line === g[0].line) ? g[0].line : "", game: g[0].game });
      rest = rest.filter((k) => !g.includes(k));
    }
  };
  gather((k) => k.set, 4); gather((k) => k.who, 3); gather((k) => k.set, 2); gather((k) => k.line, 1);
  return out;
}
const pull = (g: Group) => g.cards.reduce((n, k) => n + Math.max(0.1, k.draw), 0);

/** Fills these rows, the one that eyes land on first, first. */
function deal(cards: readonly Known[], rows: readonly { free: Spot[] }[]): [Spot, Known][] {
  let left = groups(cards);
  const out: [Spot, Known][] = [];
  for (const { free } of rows) {
    const here: Group[] = [];
    let room = free.length;
    while (room > 0 && left.length) {
      const near = (g: Group) => (!here.length ? 0 : here.some((h) => h.line !== "" && h.line === g.line) ? 2 : here.some((h) => h.game === g.game) ? 1 : 0);
      const g = [...left].sort((a, b) => near(b) - near(a) || Number(b.cards.length <= room) - Number(a.cards.length <= room) || (here.length ? b.cards.length - a.cards.length : pull(b) - pull(a)) || a.cards[0].c.id - b.cards[0].c.id)[0];
      left = left.filter((x) => x !== g);
      here.push({ ...g, cards: g.cards.slice(0, room) });
      if (g.cards.length > room) left.push({ ...g, cards: g.cards.slice(room) });
      room -= here.at(-1)!.cards.length;
    }
    // The strongest group in the middle, the others on either side of it.
    const order: Group[] = [];
    here.sort((a, b) => pull(b) - pull(a)).forEach((g, i) => (i % 2 ? order.unshift(g) : order.push(g)));
    let from = 0;
    for (const g of order) {
      const own = free.slice(from, from + g.cards.length).sort((a, b) => b.eye - a.eye || a.i - b.i);
      [...g.cards].sort(byDraw).forEach((k, i) => out.push([own[i], k]));
      from += g.cards.length;
    }
  }
  return out;
}

/** The whole glass. `fixed`: what stays where it is. */
export function arrange(cards: readonly GlassCard[], cases: readonly Rows[], fixed: ReadonlyMap<number, number> = new Map(), not: readonly number[] = []): number[] {
  const by = know(cards), at = new Array<number>(size(cases)).fill(0), had: Known[] = [], out = new Set(not);
  for (const [i, id] of fixed) { const k = by.get(id); if (k && i < at.length && canStay(k.c)) { at[i] = id; had.push(k); } }
  const from = [...by.values()].filter((k) => canPropose(k.c) && !out.has(k.c.id) && !had.some((h) => h.c.id === k.c.id));
  const rows = [...Map.groupBy(spots(cases), (s) => `${s.box}:${s.row}`).values()].map((all) => ({ all, free: all.filter((s) => !at[s.i]) })).filter((r) => r.free.length);
  const open = rows.reduce((n, r) => n + r.free.length, 0);
  // Which rows are for slabs: they take more room, so the rows with fewer places, and of two alike the one further back.
  const first = pick(from, had, { slab: 0, raw: 0, any: open }), want = first.filter((k) => k.slab).length;
  const names = new Set(from.map((k) => `${k.slab}|${k.same}`)), slabs = [...names].filter((n) => n.startsWith("true")).length, raws = names.size - slabs;
  const slabFirst = [...rows].sort((a, b) => a.all.length - b.all.length || a.all[0].i - b.all[0].i);
  let forSlabs = 0, best = -Infinity;
  for (let n = 0, room = 0; n <= rows.length; room += slabFirst[n]?.free.length ?? 0, n++) {
    const s = 3 * (Math.min(room, slabs) + Math.min(open - room, raws)) - Math.abs(room - want);
    if (s > best) { best = s; forSlabs = n; }
  }
  const kinds = [slabFirst.slice(0, forSlabs), slabFirst.slice(forSlabs)], rooms = kinds.map((rs) => rs.reduce((n, r) => n + r.free.length, 0));
  const chosen = pick(from, had, { slab: rooms[0], raw: rooms[1], any: 0 });
  const eye = (r: { free: Spot[] }) => Math.max(...r.free.map((s) => s.eye));
  kinds.forEach((rs, i) => { for (const [s, k] of deal(chosen.filter((k) => k.slab === (i === 0)), [...rs].sort((a, b) => eye(b) - eye(a)))) at[s.i] = k.c.id; });
  // Not enough of one kind: whatever else there is.
  return chosen.length < open ? fill(cards, cases, at, not) : at;
}

/** How well a card would do at a place, next to what lies there. */
function suits(k: Known, spot: Spot, row: readonly (readonly [Spot, Known])[]): number {
  let s = k.draw * (0.5 + 0.5 * spot.eye), slabs = 0;
  for (const [o, x] of row) {
    const far = Math.abs(o.n - spot.n);
    slabs += x.slab ? 1 : -1;
    s += ((k.set && k.set === x.set ? 1.1 : 0) + (k.who && k.who === x.who ? 0.5 : 0) + (k.line === x.line ? 0.6 : 0) + (k.game === x.game ? 0.4 : 0)) / (far + 0.5) / 2;
  }
  return s - ((slabs > 0 && !k.slab) || (slabs < 0 && k.slab) ? 2.5 : 0);
}
const rowAt = (by: ReadonlyMap<number, Known>, all: readonly Spot[], at: readonly number[], spot: Spot) =>
  all.filter((o) => o.box === spot.box && o.row === spot.row && o.i !== spot.i).flatMap((o) => { const x = by.get(at[o.i]); return x ? [[o, x] as const] : []; });

/** Cards for one place, the best first. `all`: also what only the vendor may put in. */
export function nextFor(cards: readonly GlassCard[], cases: readonly Rows[], at: readonly number[], i: number, not: readonly number[] = [], all = false): GlassCard[] {
  const by = know(cards), every = spots(cases), spot = every[i], row = rowAt(by, every, at, spot), out = new Set(not);
  const used = new Set(at.flatMap((id, j) => (j === i ? [] : by.get(id)?.same ?? [])));
  return [...by.values()].filter((k) => (all ? canPut(k.c) : canPropose(k.c) && !out.has(k.c.id)) && !used.has(k.same) && k.c.id !== at[i])
    .map((k) => ({ k, s: suits(k, spot, row) - (canPropose(k.c) ? 0 : 20) - (out.has(k.c.id) ? 10 : 0) })).sort((a, b) => b.s - a.s || a.k.c.id - b.k.c.id).map(({ k }) => k.c);
}
/** Only the empty places, those that eyes land on first. Everything else stays. */
export function fill(cards: readonly GlassCard[], cases: readonly Rows[], at: readonly number[], not: readonly number[] = []): number[] {
  const now = [...at];
  for (const s of spots(cases).filter((x) => !now[x.i]).sort((a, b) => b.eye - a.eye || a.i - b.i)) {
    const [c] = nextFor(cards, cases, now, s.i, not);
    if (!c) break;
    now[s.i] = c.id;
  }
  return now;
}
/** Places whose card cannot be there any more are empty. */
export function settled(cards: readonly GlassCard[], at: readonly number[]): number[] {
  const by = know(cards), seen = new Set<number>();
  return at.map((id) => { const k = by.get(id); if (!k || !canStay(k.c) || seen.has(id)) return 0; seen.add(id); return id; });
}

/** Rows to start with: three, of eight slabs or ten raw cards each, and fewer for somebody who brings few. */
export function usualRows(cards: readonly GlassCard[]): number[] {
  const by = know(cards), from = [...by.values()].filter((k) => canPropose(k.c)), best = pick(from, [], { slab: 0, raw: 0, any: 28 });
  if (best.length < 28) {
    const n = Math.max(1, best.length), rows = n <= 6 ? 1 : n <= 14 ? 2 : 3;
    return Array.from({ length: rows }, (_, r) => Math.floor((n + r) / rows));
  }
  const slabRows = Math.min(3, Math.round(best.filter((k) => k.slab).length / 8));
  return Array.from({ length: 3 }, (_, r) => (r < slabRows ? 8 : 10));
}

// ---- Words ----

export const rowWords = (row: number, rows: number) => (rows === 1 ? "The row" : row === 0 ? "Back row" : row === rows - 1 ? "Front row" : rows === 3 ? "Middle row" : `Row ${row + 1} from the back`);
const TH = ["", "1st", "2nd", "3rd"];
const nth = (n: number) => TH[n] ?? (n > 20 && n % 10 && n % 10 < 4 ? `${n - (n % 10)}`.slice(0, -1) + TH[n % 10] : `${n}th`);
/** "Back row, 3rd from the left". */
export const placeWords = (s: Spot, cases: number) => `${cases > 1 ? `Case ${s.box + 1}, ${rowWords(s.row, s.rows).toLowerCase()}` : rowWords(s.row, s.rows)}, ${nth(s.n + 1)} from the left`;

/** Of a sport there is one every year. */
const setWords = (c: GlassCard) => (isSport(c.category) && c.year && !c.set_name.includes(String(c.year)) ? `${c.year} ${c.set_name}` : c.set_name);
const GAMES: Record<string, string> = { pokemon: "Pokémon", "yu gi oh": "Yu-Gi-Oh!", yugioh: "Yu-Gi-Oh!", mtg: "Magic", nba: "NBA", nfl: "NFL", mlb: "MLB", nhl: "NHL", ufc: "UFC", wwe: "WWE" };
const gameWords = (g: string) => GAMES[g] ?? (g ? g[0].toUpperCase() + g.slice(1) : "");
function lineWords(k: Known): string {
  const [game, time] = k.line.split(":"), era = game === "pokemon" ? ERAS.find((e) => e.key === time)?.name : "";
  return era ? `Pokémon, ${era}` : time === "old" ? `${gameWords(game)} before 1980` : gameWords(game);
}
/** What a row is about, or "" when that would be saying too much. */
export function rowTheme(cards: readonly GlassCard[], ids: readonly number[]): string {
  const by = know(cards), row = ids.flatMap((id) => by.get(id) ?? []);
  if (row.length < 3) return "";
  const most = (key: (k: Known) => string) => { const m = new Map<string, Known[]>(); for (const k of row) if (key(k)) m.set(key(k), [...(m.get(key(k)) ?? []), k]); return [...m.values()].sort((a, b) => b.length - a.length); };
  const who = most((k) => k.who)[0], sets = most((k) => k.set), lines = most((k) => k.line);
  if (who && who.length * 2 > row.length) return [...who].sort((a, b) => a.c.name.length - b.c.name.length)[0].c.name;
  if (sets[0]?.length * 10 >= row.length * 7) return setWords(sets[0][0].c);
  if (sets[1]?.length > 1 && (sets[0].length + sets[1].length) * 10 >= row.length * 8) return `${setWords(sets[0][0].c)} and ${setWords(sets[1][0].c)}`;
  if (lines[0]?.length * 10 >= row.length * 8) return lineWords(lines[0][0]);
  const games = most((k) => k.game);
  return games[0]?.length === row.length ? gameWords(row[0].game) : "";
}
/** Why a card is in its place, for the vendor alone. The strongest reason first, two at most, and none that is not so. */
export function reasons(cards: readonly GlassCard[], cases: readonly Rows[], at: readonly number[], i: number): string[] {
  const by = know(cards), k = by.get(at[i]);
  if (!k) return [];
  const every = spots(cases), row = rowAt(by, every, at, every[i]).map(([, x]) => x), out: string[] = [];
  if (k.c.can === "asked") out.push("Somebody asked for it");
  if (k.c.can === "lot") out.push("Part of a lot");
  if (k.c.can === "behind") out.push("You put it here from behind the case");
  if (k.c.toSee) out.push("Just to see, not to have");
  if (k.c.wanted) out.push(`${k.c.wanted} people look for it at this show${k.c.fills ? ", and it is missing from sets they build" : ""}`);
  const inSet = row.filter((x) => k.set && x.set === k.set).length, who = row.filter((x) => k.who && x.who === k.who), inLine = row.filter((x) => x.line === k.line).length;
  if (inSet) out.push(`With ${inSet} more from ${setWords(k.c)}`);
  else if (who.length) out.push(`Next to ${who.length === 1 ? who[0].c.name : `${who.length} more like it`}`);
  else if (inLine > 1) out.push("Goes with its neighbours");
  if (k.c.alone && !k.c.toSee) out.push("No other case at the show lists one");
  if (!out.length) out.push(k.c.standing >= 0.8 ? "One of your strongest cards" : "Something different in this row");
  return out.slice(0, 2);
}
