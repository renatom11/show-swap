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
export const WHAT = ["sports", "pokemon", "magic", "other", "mix", "unsure"] as const;
const SPORTS = ["baseball", "football", "basketball", "hockey", "several", "unsure"], OTHERS = ["yugioh", "onepiece", "lorcana", "screen", "none", "unsure"];
/** The year on these games says nothing, or there is only one it can be: Yu-Gi-Oh! prints 1996 on cards of twenty years. */
const NO_YEAR = new Set(["yugioh", "onepiece", "lorcana"]);

export function choices(step: Step, a: Answers): readonly string[] {
  switch (step) {
    case "what": return WHAT;
    case "which": return a.what === "sports" ? SPORTS : OTHERS;
    case "year": return ["old", "mid", "new", "mixed", ...(a.what === "pokemon" ? ["jp"] : []), "unsure"];
    case "cases": return ["yes", "no", "unsure"];
    case "many": return ["few", "box", "lots", "unsure"];
    case "plan": return ["sell", "know", "unsure"];
  }
}
/** The questions for these answers, in order. */
export function stepsFor(a: Answers): Step[] {
  return ["what", ...(a.what === "sports" || a.what === "other" ? ["which" as const] : []), ...(a.what === "other" && NO_YEAR.has(a.which ?? "") ? [] : ["year" as const]), "cases", "many", "plan"];
}
/** Null: everything has been asked. */
export const nextStep = (a: Answers): Step | null => stepsFor(a).find((s) => !a[s]) ?? null;
/** Trading games and sports count their years apart: a game card from 1999 is old, a sports card is not. */
export const isGameYear = (a: Answers) => a.what === "pokemon" || a.what === "magic";

export interface Place { answers: Answers; /** Drawn by the phone, 1 to 999. 0: not yet. */ draw: number; /** The page for the table is open. */ show: boolean }
/** For the first answer. */
export const drawLot = () => 1 + Math.floor(Math.random() * 999);
/** "#412/sports/baseball/old/no/box/sell", and "/show" with the page for the table. Whatever does not fit ends it there. */
export function readPlace(hash: string): Place {
  const [n, ...parts] = hash.replace(/^#/, "").split("/"), draw = /^[1-9]\d{0,2}$/.test(n) ? Number(n) : 0, answers: Answers = {};
  if (!draw) return { answers, draw, show: false };
  for (const p of parts) {
    const step = nextStep(answers);
    if (!step) return { answers, draw, show: p === "show" };
    if (!choices(step, answers).includes(p)) break;
    answers[step] = p;
  }
  return { answers, draw, show: false };
}
export const writePlace = ({ answers, draw, show }: Place): string => !draw ? "" : `#${[draw, ...stepsFor(answers).flatMap((s) => answers[s] ?? []), ...(show ? ["show"] : [])].join("/")}`;

// ---- What the tables are asked for ----

/** "Several, or another sport" is asked as these four too: nobody is sent to a table for fights or races because the answer leaves room for it. */
const MAIN = ["baseball", "football", "basketball", "hockey"];
const GAMES: Record<string, string[]> = { yugioh: ["yu gi oh"], onepiece: ["one piece"], lorcana: ["lorcana"], screen: ["non sport"] };
/** They cannot say what it is, so tables that know many kinds are asked. */
export const isGuess = (a: Answers) => a.what === "unsure" || (a.what === "other" && (a.which === "none" || a.which === "unsure"));

/** The question with the small print is where somebody sees what they cannot read. Tables that buy these want nothing else of Pokemon. */
export const isJapanese = (a: Answers) => a.what === "pokemon" && a.year === "jp";

/** The box as src/lib/sell/match.ts reads it: one entry for each kind it may be, and more for the ones in hard cases and for a whole pile. */
export function thingsOf(a: Answers): Thing[] {
  const sport = (k: string): Pick<Thing, "kinds" | "era"> => ({
    // No year to be found is most of all so on old ones, which often have none.
    kinds: a.year === "old" || a.year === "mixed" || a.year === "unsure" ? [k, "sport:old"] : [k], era: a.year === "old" ? "old" : a.year === "mid" ? "80s" : "",
  });
  const plain = (kinds: string[]) => ({ kinds, era: "" }), pokemon = plain([isJapanese(a) ? "pokemon:jp" : isGameYear(a) && ["old", "mid", "new"].includes(a.year ?? "") ? `pokemon:${a.year}` : "pokemon"]);
  const kinds = a.what === "sports" ? (MAIN.includes(a.which ?? "") ? [a.which!] : MAIN).map(sport)
    : a.what === "pokemon" ? [pokemon] : a.what === "magic" ? [plain(["magic"])]
    : a.what === "other" && GAMES[a.which ?? ""] ? GAMES[a.which!].map((k) => plain(k === "non sport" ? [k, "marvel", "star wars"] : [k]))
    : [...MAIN.map(sport), pokemon, plain(["magic"])];
  const forms: Partial<Thing>[] = [{}, ...(a.cases === "yes" ? [{ slab: true }] : []), ...(a.many === "box" || a.many === "lots" ? [{ bulk: true }] : [])];
  return kinds.flatMap((k, i) => forms.map((f, j): Thing => ({ ...thingOfLine(`l${i * 3 + j + 1}`, "", k.kinds[0]), ...k, ...f })));
}

// ---- The hall, as the server sends it (src/lib/data/found.ts) ----

export interface FoundTable {
  id: number; name: string; booth: string; says: Buying | null; /** Their own sentence, of those who buy Japanese cards: which ones is in it. */ line?: string; full: boolean; total: number; slabs: number; kinds: [string, number][]; eras: [string, number][];
  /** When they buy, when that is not all day. `late`: better at the end of the round. */
  timing: string; late: boolean;
  away: { about: string; until: number; minute: number } | null;
}
export interface FoundHall {
  slug: string; show: string;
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

export const MOST_TABLES = 3;
export interface FoundStop {
  table: FoundTable;
  /** They say so themselves. Otherwise it is only what their cards show. */
  says: boolean;
  /** Kinds (src/lib/sell/kinds.ts) of theirs that the box may be. */
  kinds: string[];
  /** Of what they have, how many are of these kinds. Per kind, the most first. */
  has: [kind: string, n: number][];
  steps: string[]; label: string; path: { x: number; y: number }[];
}
export interface FoundRoute {
  stops: FoundStop[];
  start: ReturnType<typeof planRoute>["start"];
  /** With no table at all: somebody here buys these, but no more today. */
  full: boolean;
}
/**
 * Two things a round must not miss: a table that takes whole boxes for whoever has one, and for cards in hard cases a table that buys those, one that
 * buys nothing else before one that buys both. The least useful of the others makes room.
 */
function withNeeded(chosen: readonly number[], things: readonly Thing[], dealers: readonly Dealer[]): number[] {
  const out = [...chosen], keep = new Set<number>(), open = dealers.filter((d) => !d.full);
  const sum = (d: Dealer, of = things) => of.reduce((n, t) => n + (fit(d, t)?.f ?? 0), 0);
  const need = (of: Thing[], ...tests: ((d: Dealer) => boolean)[]) => {
    const can = open.filter((d) => sum(d, of) > 0), all = tests.map((is) => can.filter(is)).find((l) => l.length);
    if (!all) return;
    let id = out.find((x) => all.some((d) => d.id === x));
    if (id === undefined) {
      id = all.sort((x, y) => sum(y) - sum(x) || x.id - y.id)[0].id;
      if (out.length >= MOST_TABLES) out.splice(out.indexOf(out.filter((x) => !keep.has(x)).sort((x, y) => sum(dealers[x]) - sum(dealers[y]))[0]), 1);
      out.push(id);
    }
    keep.add(id);
  };
  need(things.filter((t) => t.bulk), (d) => d.says?.bulk === true);
  need(things.filter((t) => t.slab), (d) => d.says?.form === "slab", (d) => d.says !== null, (d) => d.slabs > 0);
  return out;
}
export function routeFor(hall: FoundHall, a: Answers, draw: number): FoundRoute {
  const all = thingsOf(a), sorted = [...hall.tables].sort((x, y) => lotOf(x.id, draw) - lotOf(y.id, draw) || x.id - y.id);
  // The matching gives the lower number the first go, so the numbers are the lots.
  const dealers = sorted.map((t, i): Dealer => ({ id: i, name: t.name, booth: t.booth, says: t.says, full: t.full, total: t.total, slabs: t.slabs, kinds: new Map(t.kinds), eras: new Map(t.eras), sets: new Map() }));
  // "Several of these" may have no Magic in it, so a table that buys nothing else is asked only when there is nobody for the rest.
  const most = a.what === "mix" ? all.filter((t) => !t.kinds.includes("magic")) : all, first = chooseTables(most, dealers, MOST_TABLES, fit);
  const things = first.stops.length ? most : all, choice = things === all && most !== all ? chooseTables(all, dealers, MOST_TABLES, fit) : first;
  const chosen = withNeeded(choice.stops.map((s) => s.id), things, dealers).map((id) => sorted[id]);
  const { map } = hall, route = map && chosen.length ? planRoute({
    map, here: null, now: hall.now, last: chosen.filter((t) => t.late).map((t) => t.id), stops: chosen.map((t) => ({ id: t.id, booths: labels(map, t.booth), back: t.away?.minute ?? null })),
  }) : null;
  const legs = new Map(route?.legs.map((l) => [l.id, l])), byBooth = new Intl.Collator("en", { numeric: true }).compare;
  const order = route ? [...route.legs.map((l) => l.id), ...route.unreachable] : [...chosen].sort((x, y) => Number(x.late) - Number(y.late) || Number(!x.booth) - Number(!y.booth) || byBooth(x.booth, y.booth)).map((t) => t.id);
  const box = new Set(things.flatMap((t) => t.kinds)), fits = (k: string) => box.has(k) || (k.startsWith("pokemon:") && k !== "pokemon:jp" && box.has("pokemon"));
  return {
    start: route?.start ?? null, full: choice.none.some((n) => n.full !== null),
    stops: order.map((id): FoundStop => {
      const table = chosen.find((t) => t.id === id)!, leg = legs.get(id);
      return {
        table, says: table.says !== null, kinds: table.says?.kinds.filter(fits) ?? [], has: table.kinds.filter(([k]) => fits(k)).sort((x, y) => y[1] - x[1]),
        steps: leg?.steps ?? [], path: leg?.path ?? [], label: leg?.booth ?? "",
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
