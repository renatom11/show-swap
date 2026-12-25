// The way from one table to another in one breath: "Turn around: two rows back, about 5 tables to the left."
//
// Said to somebody who stands in front of the first table and looks at it, so left and right are theirs. It names what a person can count
// from there, rows and tables, and not the turns on the way: those are in ./directions. Where the hall is no plain pattern of rows
// (rows that run different ways, booths without a row) it falls back to them, rather than saying something that is nearly right.
import { boothIndex, matchBooths, rowOf, type Booth, type FloorMap, type LandmarkKind } from "@/lib/floormap";
import { Grid } from "./grid";
import { planRoute, type Leg, type RoutePlan } from "./index";
import { stepsFrom } from "./steps";

export interface Way {
  /** One sentence to say out loud. */
  say: string;
  /** Turn by turn, for somebody with the phone in their hand. */
  steps: string[];
  /** On foot, rounded to tens. */
  paces: number | null;
}

const PLACE: Partial<Record<LandmarkKind, string>> = { food: "the food", grading: "the grading table", restrooms: "the restrooms", stage: "the stage", help: "the help desk" };
const NUMBER = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const tables = (n: number) => (n === 1 ? "one table" : n <= 5 ? `${NUMBER[n]} tables` : `about ${Math.round(n / 5) * 5} tables`);

/** Does this booth's row run across the map or up it? Null: it has no row to speak of. */
function runs(map: FloorMap, b: Booth): "across" | "up" | null {
  const row = rowOf(b.label);
  const mates = row ? map.booths.filter((o) => o !== b && rowOf(o.label) === row) : [];
  const across = mates.filter((o) => o.y === b.y).length, up = mates.filter((o) => o.x === b.x).length;
  return across === up ? null : across > up ? "across" : "up";
}

/** `at`: what the first table is called in the sentence: "this table" when the phone is on it, "booth A12" further away. */
function inOneBreath(map: FloorMap, grid: Grid, mine: Booth, theirs: Booth, at: string): string | null {
  const way = runs(map, mine);
  if (!way || runs(map, theirs) !== way) return null;
  // u runs along the rows, v from row to row.
  const flat = (c: { x: number; y: number }) => (way === "across" ? { u: c.x, v: c.y } : { u: c.y, v: c.x });
  const [m, t] = [mine, theirs].map(flat);
  // People stand on the long side of a row, also at the last table of it.
  const fronts = (label: string, u: number) => grid.approaches(label).map((a) => flat(grid.cell(a.at))).filter((c) => c.u === u);
  const stand = fronts(mine.label, m.u);
  if (!stand.length) return null;
  const facing = Math.sign(m.v - stand[0].v);
  const deep = t.v - m.v;
  // The same row, but open to the other side only: there is a corner to go round.
  if (deep === 0 && !fronts(theirs.label, t.u).some((c) => c.v === stand[0].v)) return null;
  const behind = Math.sign(deep) === -facing;
  const looking = behind ? -facing : facing;
  // Looking down the map (or, for rows that run up it, to its right) what has the smaller number is on the right (on the left).
  const toLeft = way === "across" ? (looking > 0 ? 1 : -1) : (looking > 0 ? -1 : 1);
  const over = t.u - m.u;
  const side = Math.sign(over) === toLeft ? "left" : "right";
  const lines = new Map<number, Set<number>>();
  for (const b of map.booths) {
    if (runs(map, b) !== way) continue;
    const c = flat(b);
    lines.set(c.v, (lines.get(c.v) ?? new Set()).add(c.u));
  }
  const between = (a: number, b: number, x: number) => x > Math.min(a, b) && x < Math.max(a, b);
  // Tables, not squares: the gap in the middle of a row is not one.
  const along = [...lines.get(t.v)!].filter((u) => between(m.u, t.u, u)).length + 1;
  const last = [...lines.get(t.v)!].every((u) => (over > 0 ? u <= t.u : u >= t.u));
  const sideways = over === 0 ? "" : last && along > 5 ? `at the far ${side} end` : `${tables(along)} to the ${side}`;
  if (deep === 0) return `Along this row, ${over && last && along > 5 ? sideways : `${tables(along)} to your ${side}`}.`;
  const rows = [...lines.keys()].filter((v) => between(m.v, t.v, v)).length + 1;
  const place = map.landmarks.find((l) => PLACE[l.kind] && Math.max(l.x - theirs.x, theirs.x - (l.x + l.w - 1), 0) <= 1 && Math.max(l.y - theirs.y, theirs.y - (l.y + l.h - 1), 0) <= 2);
  const by = place ? `, by ${PLACE[place.kind]}` : "";
  if (behind) return `Turn around: ${rows === 1 ? "the next row" : `${NUMBER[rows] ?? rows} rows back`}, ${sideways || "straight ahead"}${by}.`;
  return `Behind ${at}: ${rows === 1 ? "the next row" : `${NUMBER[rows] ?? rows} rows on`}, ${sideways || "straight through"}${by}.`;
}

/** From a table to each of these booths (as vendors typed them). Null for one the map does not know. */
export function waysFrom(map: FloorMap, from: string, to: readonly string[], at = "this table"): (Way | null)[] {
  const index = boothIndex(map.booths.map((b) => b.label));
  const here = matchBooths(from, index)[0] ?? null;
  const place = new Map(map.booths.map((b) => [b.label, b]));
  const grid = new Grid(map);
  const paces = stepsFrom(map, here ? [here] : null);
  return to.map((booth) => {
    const booths = matchBooths(booth, index);
    if (!booths.length) return null;
    if (here && booths.includes(here)) return { say: "Right here, at the same table.", steps: [], paces: null };
    const plan = planRoute({ map, here, stops: [{ id: 1, booths }] });
    const leg = plan.legs[0];
    if (!leg || !plan.start) return null;
    const say = here && plan.start.kind === "booth" ? inOneBreath(map, grid, place.get(here)!, place.get(leg.booth)!, at) : null;
    return { say: say ?? leg.steps.join(" "), steps: leg.steps, paces: paces(booths) };
  });
}

/** Turn by turn from one place to another, each a booth's label or a place as in ./spot. `from` "": the entrance. Null: the map shows no way. */
export function wayTo(map: FloorMap, from: string, to: string): { steps: string[]; paces: number | null; /** For the drawing. */ path: Leg["path"]; start: NonNullable<RoutePlan["start"]> } | null {
  const plan = planRoute({ map, here: from || null, stops: [{ id: 1, booths: [to] }] }), leg = plan.legs[0];
  // Somebody who is walled in, on the map, is not at the entrance.
  if (!leg || !plan.start || (from && plan.start.kind === "entrance")) return null;
  return { steps: leg.steps, paces: stepsFrom(map, from ? [from] : null)([to]), path: leg.path, start: plan.start };
}
