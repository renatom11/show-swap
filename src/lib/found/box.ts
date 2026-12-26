// "I found a box": somebody with cards from an attic and no word for any of them. A few questions that can be answered by looking at the
// box, and from the answers the few tables at a show to walk to. The easy door into "Sell my cards": which table wants what is
// src/lib/sell/match.ts, the way there is src/lib/route. Pure, and run on the phone: the answers are in the part of the address behind
// the #, which a browser sends to nobody.
//
// NOBODY CAN BUY A PLACE. What counts is what a table says it buys, or else what is in its case, in coarse steps. Between tables that
// fit as well a number decides that the phone drew with the first answer: neither who joined first nor who listed a few cards more.
import { labels } from "@/lib/best/round";
import type { FloorMap } from "@/lib/floormap";
import { planRoute } from "@/lib/route";
import { thingOfLine, type Buying, type Thing } from "@/lib/sell/kinds";
import { chooseTables, fitOf, type Dealer, type Fit } from "@/lib/sell/match";

// ---- The questions ----

export type Step = "what" | "which" | "year" | "cases" | "many" | "plan";
/** Every step has "unsure". Left out: not asked yet, or not asked for such cards. */
export type Answers = Partial<Record<Step, string>>;
/** What can be ticked, in this order on the page and in the address. "sport" and "game" are any other one. */
export const TICKS = ["baseball", "football", "basketball", "hockey", "sport", "pokemon", "magic", "game", "screen"] as const;
export type Tick = (typeof TICKS)[number];
const GAMES_NAMED = ["yugioh", "onepiece", "lorcana", "none", "unsure"];
/** The year on these games says nothing, or there is only one it can be: Yu-Gi-Oh! prints 1996 on cards of twenty years. */
const NO_YEAR = new Set(["yugioh", "onepiece", "lorcana"]);
/** What was ticked. Empty: they could not say. */
export const ticked = (a: Answers): Tick[] => TICKS.filter((t) => (a.what ?? "").split("+").includes(t));
/** One more or one less. "I'm not sure" stands alone. */
export const toggled = (on: readonly string[], key: string): string[] => (on.includes(key) ? on.filter((k) => k !== key) : key === "unsure" ? [key] : TICKS.filter((t) => t === key || on.includes(t)));
const isWhat = (p: string) => p === "unsure" || (p !== "" && ticked({ what: p }).join("+") === p);

export function choices(step: Step, a: Answers): readonly string[] {
  switch (step) {
    case "what": return [...TICKS, "unsure"];
    case "which": return GAMES_NAMED;
    case "year": return ["old", "mid", "new", "mixed", ...(a.what === "pokemon" ? ["jp"] : []), "unsure"];
    case "cases": return ["yes", "no", "unsure"];
    case "many": return ["few", "box", "lots", "unsure"];
    case "plan": return ["sell", "know", "unsure"];
  }
}
/** The questions for these answers, in order. */
export function stepsFor(a: Answers): Step[] {
  return ["what", ...(ticked(a).includes("game") ? ["which" as const] : []), ...(a.what === "game" && NO_YEAR.has(a.which ?? "") ? [] : ["year" as const]), "cases", "many", "plan"];
}
/** Null: everything has been asked. */
export const nextStep = (a: Answers): Step | null => stepsFor(a).find((s) => !a[s]) ?? null;
/** Trading games and sports count their years apart: a game card from 1999 is old, a sports card is not. With both in the box it is asked as for sports. */
export const isGameYear = (a: Answers) => { const t = ticked(a); return (t.includes("pokemon") || t.includes("magic")) && t.every((k) => k === "pokemon" || k === "magic" || k === "game"); };

export interface Place { answers: Answers; /** Drawn by the phone, 1 to 999. 0: not yet. */ draw: number; /** The page for the table is open. */ show: boolean; /** Ticked, and "Next" not pressed yet. */ ticks?: string[] }
/** For the first answer. */
export const drawLot = () => 1 + Math.floor(Math.random() * 999);
/** "#412/baseball+pokemon/old/no/box/sell", and "/show" with the page for the table. "#412/~baseball" while they tick. Whatever does not fit ends it there. */
export function readPlace(hash: string): Place {
  const [n, ...parts] = hash.replace(/^#/, "").split("/"), draw = /^[1-9]\d{0,2}$/.test(n) ? Number(n) : 0, answers: Answers = {};
  if (!draw) return { answers, draw, show: false };
  if (parts[0]?.startsWith("~") && isWhat(parts[0].slice(1))) return { answers, draw, show: false, ticks: parts[0].slice(1).split("+") };
  for (const p of parts) {
    const step = nextStep(answers);
    if (!step) return { answers, draw, show: p === "show" };
    if (!(step === "what" ? isWhat(p) : choices(step, answers).includes(p))) break;
    answers[step] = p;
  }
  return { answers, draw, show: false };
}
export const writePlace = ({ answers, draw, show, ticks }: Place): string => !draw ? "" : `#${[draw, ...(ticks?.length && !answers.what ? [`~${ticks.join("+")}`] : []), ...stepsFor(answers).flatMap((s) => answers[s] ?? []), ...(show ? ["show"] : [])].join("/")}`;

// ---- What the tables are asked for ----

const MAIN = ["baseball", "football", "basketball", "hockey"];
const GAMES: Record<string, string> = { yugioh: "yu gi oh", onepiece: "one piece", lorcana: "lorcana" };
/** They cannot say what it is, so tables that know many kinds are asked. */
export const isGuess = (a: Answers) => a.what === "unsure" || (a.what === "game" && !GAMES[a.which ?? ""]);

/** The question with the small print is where somebody sees what they cannot read. Tables that buy these want nothing else of Pokemon. */
export const isJapanese = (a: Answers) => a.what === "pokemon" && a.year === "jp";

/** The box as src/lib/sell/match.ts reads it: one entry for each kind in it, and more for the ones in hard cases and for a whole pile. `of`: only what this tick stands for. */
export function thingsOf(a: Answers, of?: Tick): Thing[] {
  const sport = (k: string): Pick<Thing, "kinds" | "era"> => ({
    // No year to be found is most of all so on old ones, which often have none.
    kinds: a.year === "old" || a.year === "mixed" || a.year === "unsure" ? [k, "sport:old"] : [k], era: a.year === "old" ? "old" : a.year === "mid" ? "80s" : "",
  });
  const plain = (...kinds: string[]) => ({ kinds, era: "" }), pokemon = plain(isJapanese(a) ? "pokemon:jp" : isGameYear(a) && ["old", "mid", "new"].includes(a.year ?? "") ? `pokemon:${a.year}` : "pokemon");
  const kindsOf = (t: Tick): Pick<Thing, "kinds" | "era">[] => {
    switch (t) {
      case "sport": return ["soccer", "racing", "wrestling", "ufc"].map(sport);
      case "pokemon": return [pokemon];
      case "magic": return [plain("magic")];
      case "game": return GAMES[a.which ?? ""] ? [plain(GAMES[a.which!])] : [];
      case "screen": return [plain("non sport", "marvel", "star wars")];
      default: return [sport(t)];
    }
  };
  const kinds = isGuess(a) ? [...MAIN.map(sport), pokemon, plain("magic")] : (of ? [of] : ticked(a)).flatMap(kindsOf);
  const forms: Partial<Thing>[] = [{}, ...(a.cases === "yes" ? [{ slab: true }] : []), ...(a.many === "box" || a.many === "lots" ? [{ bulk: true }] : [])];
  return kinds.flatMap((k, i) => forms.map((f, j): Thing => ({ ...thingOfLine(`l${i * 3 + j + 1}`, "", k.kinds[0]), ...k, ...f })));
}

// ---- The hall, as the server sends it (src/lib/data/found.ts) ----

export interface FoundTable {
  id: number; name: string; booth: string; /** Whom to write to. Left out where a first message of this person would not be taken. */ to?: number; says: Buying | null; /** Their own sentence, of those who buy Japanese cards (which ones is in it), and where it makes a kind smaller. */ line?: string; /** Those kinds: src/lib/found/narrow.ts. */ narrow?: string[]; full: boolean; total: number; slabs: number; kinds: [string, number][]; eras: [string, number][];
  /** When they buy, when that is not all day. `late`: better at the end of the round. */
  timing: string; late: boolean;
  away: { about: string; until: number; minute: number } | null;
}
export interface FoundHall {
  id: number; slug: string; show: string;
  /** Why nobody can walk there now, in words. "" while the doors are open. */
  wait: string;
  /** Minutes after midnight, while it is on. */
  now: number | null;
  map: FloorMap | null;
  /** On ShowSwap, and in the hall as far as anybody said (0: nobody did). */
  joined: number; hall: number;
  tables: FoundTable[];
}

/** Coarse steps: a few cards more or less in a case do not put one table before another. */
function fit(d: Dealer, t: Thing): Fit | null {
  // "Pokemon", year unknown, is no reason to send anybody to a table that buys Japanese ones alone.
  if (t.kinds.includes("pokemon") && d.says?.kinds.includes("pokemon:jp") && !d.says.kinds.some((k) => k.startsWith("pokemon") && k !== "pokemon:jp")) return null;
  const f = fitOf(d, t);
  return f && { ...f, f: Math.max(0.25, Math.round(f.f * 4) / 4) };
}
/** The same for the same table and number whoever else is there, and even over all numbers. */
export function lotOf(id: number, draw: number): number {
  let x = Math.imul(id, 0x9e3779b1) ^ Math.imul(draw, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return (x ^ (x >>> 15)) >>> 0;
}

/** Three tables, and with more kinds in the box room for two that take each of them. */
export const MOST_TABLES = 6;
export const mostFor = (a: Answers) => Math.min(MOST_TABLES, Math.max(3, ticked(a).length + 2));
export interface FoundStop {
  table: FoundTable;
  /** They say so themselves. Otherwise it is only what their cards show. */
  says: boolean;
  /** Kinds (src/lib/sell/kinds.ts) of theirs that the box may be. */
  kinds: string[];
  /** Of what they have, how many are of these kinds. Per kind, the most first. */
  has: [kind: string, n: number][];
  /** What of the box is for this table, when there is more than one kind in it. */
  bring: Tick[];
  /** Of these, what no other table here takes. `today`: another one does, but no more today. */
  only: { tick: Tick; today: boolean }[];
  /** Their own words make smaller what they buy, and nobody else is there to ask: the words are shown. */
  narrow: boolean;
  steps: string[]; label: string; path: { x: number; y: number }[];
}
export interface FoundRoute {
  stops: FoundStop[];
  start: ReturnType<typeof planRoute>["start"];
  /** With no table at all: somebody here buys these, but no more today. */
  full: boolean;
  /** In the box, and no table that asks for them. `full`: one does, but no more today. */
  none: { tick: Tick; full: boolean }[];
  /** In the box, and at a table that found no room on the round. `second`: one on the round takes it too. */
  more: { tick: Tick; table: FoundTable; second: boolean }[];
}
type FitIn = (d: Dealer, t: Thing) => Fit | null;
/**
 * Two things a round must not miss: a table that takes whole boxes for whoever has one, and for cards in hard cases a table that buys those, one that
 * buys nothing else before one that buys both.
 */
function needs(things: readonly Thing[], dealers: readonly Dealer[], fit: FitIn): ReadonlySet<number>[] {
  const need = (of: Thing[], ...tests: ((d: Dealer) => boolean)[]) => {
    const can = dealers.filter((d) => !d.full && of.some((t) => fit(d, t))), all = tests.map((is) => can.filter(is)).find((l) => l.length);
    return all ? [new Set(all.map((d) => d.id))] : [];
  };
  return [...need(things.filter((t) => t.bulk), (d) => d.says?.bulk === true), ...need(things.filter((t) => t.slab), (d) => d.says?.form === "slab", (d) => d.says !== null, (d) => d.slabs > 0)];
}
/** For one kind: the least useful of the others makes room. */
function withNeeded(chosen: readonly number[], needed: readonly ReadonlySet<number>[], sum: (id: number) => number, most: number): number[] {
  const out = [...chosen], keep = new Set<number>();
  for (const all of needed) {
    let id = out.find((x) => all.has(x));
    if (id === undefined) {
      id = [...all].sort((x, y) => sum(y) - sum(x) || x - y)[0];
      if (out.length >= most) out.splice(out.indexOf(out.filter((x) => !keep.has(x)).sort((x, y) => sum(x) - sum(y))[0]), 1);
      out.push(id);
    }
    keep.add(id);
  }
  return out;
}
/**
 * For several kinds: each at one table, then each at two, and no more tables than that takes (three opinions there are in any case). So one that takes
 * several of the kinds comes first. `each`: who takes which kind. `apt`: whose words name the years of the box, who comes before a table for all years, and before the
 * second for another kind, which the page then names below the round. `game`: with sports in the box, the second for a game makes room first. One table after the other, then changed for another for as long as that is better.
 */
function roundFor(each: readonly ReadonlySet<number>[], apt: readonly ReadonlySet<number>[], game: readonly boolean[], needed: readonly ReadonlySet<number>[], says: (id: number) => boolean, sum: (id: number) => number, most: number): number[] {
  const some = [...new Set(each.flatMap((e) => [...e]))].sort((x, y) => x - y);
  const worth = (ids: readonly number[]) => {
    let n = -10 * Math.max(0, ids.length - 3);
    for (const all of needed) if (ids.some((id) => all.has(id))) n += 200;
    for (const [i, e] of each.entries()) {
      const at = ids.filter((id) => e.has(id)), say = at.filter(says).length;
      // Of two who take it, those who say so themselves are worth one more stop.
      n += (at.length ? 100 : 0) + (at.length > 1 ? (game[i] ? 36 : 40) : 0) + 12 * Math.min(2, say) + (at.some((id) => apt[i].has(id)) ? 60 : 0);
    }
    return n + ids.reduce((m, id) => m + sum(id), 0);
  };
  const best = (tries: number[][], than: number) => { let got: number[] | null = null; for (const t of tries) { const w = worth(t); if (w > than + 0.001) { than = w; got = t; } } return got; };
  let ids: number[] = [];
  for (let round = 0; round < 40; round++) {
    const others = some.filter((id) => !ids.includes(id)), add = ids.length < most ? best(others.map((id) => [...ids, id]), worth(ids)) : null;
    const next: number[] | null = add ?? best(ids.flatMap((x) => { const rest = ids.filter((y) => y !== x); return [rest, ...others.map((id) => [...rest, id])]; }), worth(ids));
    if (!next) break;
    ids = next;
  }
  return ids;
}
export function routeFor(hall: FoundHall, a: Answers, draw: number): FoundRoute {
  const things = thingsOf(a), sorted = [...hall.tables].sort((x, y) => lotOf(x.id, draw) - lotOf(y.id, draw) || x.id - y.id), most = mostFor(a);
  // The matching gives the lower number the first go, so the numbers are the lots.
  const dealers = sorted.map((t, i): Dealer => ({ id: i, name: t.name, booth: t.booth, says: t.says, full: t.full, total: t.total, slabs: t.slabs, kinds: new Map(t.kinds), eras: new Map(t.eras), sets: new Map() }));
  // Whose own words make a kind smaller, "Women’s basketball", is asked about it only as far as there are not two others.
  const main = (t: Thing) => (t.kinds[0].startsWith("pokemon") ? "pokemon" : t.kinds[0]), year = ["old", "mid", "new"].includes(a.year ?? "") ? `/${a.year}` : "";
  // Asked for again and again below, and in one box a kind and its form are the whole of it.
  const known = new Map<string, Fit | null>();
  const fitWords: FitIn = (d, t) => {
    const key = `${d.id}/${t.kinds[0]}/${t.slab}/${t.bulk}`;
    let f = known.get(key);
    if (f === undefined) known.set(key, (f = sorted[d.id].narrow?.includes(`!${main(t)}`) ? null : fit(d, t)));
    return f;
  };
  const small = (d: Dealer, t: Thing) => sorted[d.id].narrow?.includes(main(t) + year) === true, spare = new Map<string, Set<number>>();
  // With sports in the box the year is asked as for sports, and "before 2000" is old for Pokemon. Here are tables that take only newer ones.
  const early = !isGameYear(a) && (a.year === "old" || a.year === "mid"), later = (d: Dealer, t: Thing) => early && t.kinds[0] === "pokemon" && !(d.says ? d.says.kinds.some((k) => k === "pokemon:old" || k === "pokemon") : d.kinds.has("pokemon:old") || d.kinds.has("pokemon"));
  /** Not for these years, by their own words or by what they have. */
  const wrongYear = (d: Dealer, t: Thing) => later(d, t) || (year !== "" && small(d, t) && sorted[d.id].narrow!.filter((k) => k.startsWith(`${main(t)}/`)).length < 3);
  /** "Football before 2000", and the box is from before 2000. */
  const itsYears = (d: Dealer, t: Thing) => year !== "" && sorted[d.id].narrow?.includes(main(t)) === true && !small(d, t);
  for (const kind of new Set(things.map(main))) {
    const of = things.filter((t) => main(t) === kind), [few, wide] = [true, false].map((is) => dealers.filter((d) => !d.full && (small(d, of[0]) || later(d, of[0])) === is && of.some((t) => fitWords(d, t))));
    // "Detroit baseball" may be in a box from the nineties, "2018 and up" is not. In a box of all years it is the other way round.
    const right = year ? few.filter((d) => !wrongYear(d, of[0])) : few, others = right.length + wide.length;
    const byYear = (d: Dealer) => sorted[d.id].narrow!.filter((k) => k.startsWith(`${kind}/`)).length < 3;
    spare.set(kind, new Set((others ? right : few).sort((x, y) => (Number(byYear(x)) - Number(byYear(y))) * (year ? 1 : -1) || x.id - y.id).slice(0, Math.max(0, 2 - wide.length)).map((d) => d.id)));
  }
  const fitHere: FitIn = (d, t) => { const f = fitWords(d, t); return !f || !(small(d, t) || later(d, t)) ? f && itsYears(d, t) ? { ...f, f: f.f + 0.5 } : f : spare.get(main(t))!.has(d.id) || d.full ? { ...f, f: 0.5 } : null; };
  const ticks = isGuess(a) ? [] : ticked(a), several = ticks.length > 1, choice = several ? null : chooseTables(things, dealers, most, fitHere);
  /** Who takes each kind, those who are full for today included. */
  const takers = ticks.map((t) => { const of = thingsOf(a, t); return dealers.filter((d) => of.some((x) => fitHere(d, x))); }), each = takers.map((l) => new Set(l.filter((d) => !d.full).map((d) => d.id)));
  const sums = dealers.map((d) => things.reduce((n, t) => n + (fitHere(d, t)?.f ?? 0), 0)), sum = (id: number) => sums[id], needed = needs(things, dealers, fitHere);
  // What it takes well decides only between rounds that are the same otherwise.
  const ids = choice ? withNeeded(choice.stops.map((s) => s.id), needed, sum, most) : roundFor(each, takers.map((l, i) => new Set(l.filter((d) => itsYears(d, thingsOf(a, ticks[i])[0])).map((d) => d.id))), ticks.map((t) => t === "pokemon" || t === "magic" || t === "game"), needed, (id) => dealers[id].says !== null, (id) => sum(id) / things.length, most), chosen = ids.map((id) => sorted[id]);
  const { map } = hall, route = map && chosen.length ? planRoute({
    map, here: null, now: hall.now, last: chosen.filter((t) => t.late).map((t) => t.id), stops: chosen.map((t) => ({ id: t.id, booths: labels(map, t.booth), back: t.away?.minute ?? null })),
  }) : null;
  const legs = new Map(route?.legs.map((l) => [l.id, l])), byBooth = new Intl.Collator("en", { numeric: true }).compare;
  const order = route ? [...route.legs.map((l) => l.id), ...route.unreachable] : [...chosen].sort((x, y) => Number(x.late) - Number(y.late) || Number(!x.booth) - Number(!y.booth) || byBooth(x.booth, y.booth)).map((t) => t.id);
  const box = new Set(things.flatMap((t) => t.kinds)), fits = (k: string) => box.has(k) || (k.startsWith("pokemon:") && k !== "pokemon:jp" && box.has("pokemon"));
  return {
    start: route?.start ?? null, full: choice ? choice.none.some((n) => n.full !== null) : !ids.length && takers.some((l) => l.length > 0),
    none: ticks.flatMap((tick, i) => (each[i].size ? [] : [{ tick, full: takers[i].length > 0 }])),
    more: several ? ticks.flatMap((tick, i) => {
      const at = ids.filter((id) => each[i].has(id)).length, [next] = [...each[i]].filter((id) => !ids.includes(id)).sort((x, y) => Number(dealers[y].says !== null) - Number(dealers[x].says !== null) || sum(y) - sum(x) || x - y);
      return at > 1 || next === undefined ? [] : [{ tick, table: sorted[next], second: at > 0 }];
    }) : [],
    stops: order.map((id): FoundStop => {
      const table = chosen.find((t) => t.id === id)!, leg = legs.get(id), at = sorted.indexOf(table);
      return {
        table, says: table.says !== null, kinds: table.says?.kinds.filter(fits) ?? [], has: table.kinds.filter(([k]) => fits(k)).sort((x, y) => y[1] - x[1]),
        bring: several ? ticks.filter((_, i) => each[i].has(at)) : [], only: several ? ticks.flatMap((tick, i) => (each[i].has(at) && each[i].size === 1 ? [{ tick, today: takers[i].length > 1 }] : [])) : [],
        narrow: table.says !== null && things.some((t) => small(dealers[at], t) && fitHere(dealers[at], t)), steps: leg?.steps ?? [], path: leg?.path ?? [], label: leg?.booth ?? "",
      };
    }),
  };
}

/**
 * One more table, outside the round. "jp": the cards are old Pokemon by their year, and may be Japanese all the same: both answers are true then.
 * "second": only one table asks for Japanese ones, and one that buys old Pokemon cards is somebody else to ask before selling.
 */
export function alsoAsk(hall: FoundHall, a: Answers, stops: readonly FoundStop[], draw: number): { table: FoundTable; why: "jp" | "second" } | null {
  const why = isJapanese(a) ? stops.length === 1 ? "second" : null : a.what === "pokemon" && a.year === "old" ? "jp" : null;
  if (!why) return null;
  const buys = why === "jp" ? "pokemon:jp" : "pokemon:old";
  const [table] = hall.tables.filter((t) => !t.full && t.says?.kinds.includes(buys) && (t.says.form !== "slab" || a.cases === "yes") && (why === "jp" || t.id !== stops[0].table.id)).sort((x, y) => lotOf(x.id, draw) - lotOf(y.id, draw) || x.id - y.id);
  return table ? { table, why } : null;
}
