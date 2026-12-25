// Turn-by-turn in the words people use on a show floor: rows, sides and the booth you are standing at. Every stretch has its own rough number of
// steps, a turn says which opening it is and the end which booth on that side: somebody who does not see the row letters counts them.
// Short sentences: each is one line on a phone.
import { LANDMARK_LABEL, describeBooth, rowOf, type FloorMap } from "@/lib/floormap";
import { turned, type Approach, type Dir, type Grid } from "./grid";
import { isOrAre, kindOf, spotName, upperFirst } from "./spot";
import { stretch } from "./steps";

/** Where a leg starts, and which way the person is looking there. */
export interface From { kind: "entrance" | "booth"; label: string; facing: Dir }

const ORDINAL = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const nth = (n: number) => ORDINAL[n] ?? `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** How far to the side a row of booths still lines the way you walk. */
const ASIDE = 2;

function side(travel: Dir, target: Dir): "ahead" | "right" | "behind" | "left" {
  return (["ahead", "right", "behind", "left"] as const)[(target - travel + 4) % 4];
}

interface Run { dir: Dir; cells: number[] }
/** The path cut where it turns. Each run has the square it starts from as its first. */
function runsOf(grid: Grid, path: readonly number[]): Run[] {
  const runs: Run[] = [];
  for (let i = 1; i < path.length; i++) {
    const dir = ([0, 1, 2, 3] as Dir[]).find((d) => grid.step(path[i - 1], d) === path[i])!;
    const last = runs[runs.length - 1];
    if (last?.dir === dir) last.cells.push(path[i]);
    else runs.push({ dir, cells: [path[i - 1], path[i]] });
  }
  return runs;
}

/** The first booth or landmark to one side of a square, looking across a wide aisle. */
function beside(grid: Grid, at: number, d: Dir): { booth: string } | { landmark: string } | null {
  let i = at;
  for (let n = 0; n < ASIDE; n++) {
    i = grid.step(i, d);
    if (i < 0) return null;
    if (grid.booth[i]) return { booth: grid.booth[i] };
    const m = grid.landmark[i];
    if (m) return m.kind === "entrance" ? null : { landmark: LANDMARK_LABEL[m.kind].toLowerCase() };
  }
  return null;
}

/** Walking along a row, the booth beside you has a neighbour of its own row ahead or behind. Walking past its end, not. */
function sameRow(grid: Grid, at: number, travel: Dir, d: Dir, row: string): boolean {
  return [travel, turned(travel, 2)].some((way) => {
    const near = grid.step(at, way);
    const other = near < 0 ? null : beside(grid, near, d);
    return Boolean(other && "booth" in other && rowOf(other.booth) === row);
  });
}

const byName = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** "between rows B and C", "past rows H to B", "along row A", or "" when there is nothing to go by. `ends`: where they come from and go to. */
function along(grid: Grid, run: Run, lastRun: boolean, ends: readonly string[]): string {
  // The corners belong to the aisle you leave and the one you come to.
  const inner = run.cells.slice(1, lastRun ? undefined : -1);
  const rows = [new Set<string>(), new Set<string>()];
  const all: string[] = [];
  const booths: string[] = [];
  const marks = new Set<string>();
  let withRow = false;
  for (const at of inner.length ? inner : run.cells) {
    [turned(run.dir, 3), turned(run.dir, 1)].forEach((d, i) => {
      const hit = beside(grid, at, d);
      if (!hit) return;
      if ("landmark" in hit) return void (ends.includes(hit.landmark) || marks.add(hit.landmark));
      booths.push(hit.booth);
      const row = rowOf(hit.booth);
      if (!row) return;
      rows[i].add(row);
      withRow ||= sameRow(grid, at, run.dir, d, row);
      if (!all.includes(row)) all.push(row);
    });
  }
  const [l, r] = rows;
  if (all.length) {
    if (withRow && l.size <= 1 && r.size <= 1) {
      return all.length === 2 ? `between rows ${[...all].sort(byName).join(" and ")}` : `along row ${all[0]}`;
    }
    return all.length > 2 ? `past rows ${all[0]} to ${all[all.length - 1]}` : `past row${all.length === 2 ? "s" : ""} ${all.join(" and ")}`;
  }
  if (booths.length) return `past booth ${booths[0]}`;
  return marks.size ? `past the ${[...marks][0]}` : "";
}

/** Which opening on that side this turn is, counted from the start of the run. 0: there is nothing to count, or it is no plain opening. */
function opening(grid: Grid, run: Run, to: Dir): number {
  const shut = run.cells.map((at) => {
    for (let n = 0, i = at; n < ASIDE; n++) if (!grid.open((i = grid.step(i, to)))) return true;
    return false;
  });
  return shut[shut.length - 1] ? 0 : shut.filter((s, i) => i > 0 && !s && shut[i - 1]).length;
}

/** "Between C02 and C04." */
const neighbours = (map: FloorMap, label: string) => /^(?:Between|Next to) .+?\.(?= Closest landmark: |$)/.exec(describeBooth(map, label))?.[0] ?? "";

/** What to do from `from` along `path` to stand in front of `to`. One entry per turn, in short sentences, and one for the end. */
export function describeLeg(map: FloorMap, grid: Grid, path: readonly number[], from: From, to: Approach): string[] {
  const between = neighbours(map, to.booth), tail = between ? ` ${between}` : "";
  const goal = spotName(to.booth), Goal = upperFirst(goal), is = isOrAre(to.booth), start = spotName(from.label);
  const runs = runsOf(grid, path);
  if (!runs.length) {
    if (from.label === to.booth) return [`You are already at ${goal}.`];
    if (from.kind === "entrance") return [`${Goal} ${is} right at the entrance.`];
    const where = side(from.facing, to.facing);
    return [where === "behind" ? `Turn around: ${goal} ${is} right across from ${start}.` : `Facing ${start}, ${goal} ${is} ${where === "ahead" ? "right in front of you" : `on your ${where}`}.`];
  }
  const ends = [from.label, to.booth].flatMap((l) => (kindOf(l) ? [LANDMARK_LABEL[kindOf(l)!].toLowerCase()] : []));
  const steps = runs.map((run, i) => {
    const way = along(grid, run, i === runs.length - 1, ends);
    const far = ` About ${stretch(run.cells.length - 1)} steps${way ? `, ${way}` : ""}.`;
    const turn = side(i ? runs[i - 1].dir : from.facing, run.dir);
    if (i) {
      const n = opening(grid, runs[i - 1], run.dir);
      return `Turn ${turn}${n ? ` at the ${nth(n)} opening` : ""}.${far}`;
    }
    if (from.kind === "entrance") return `From the entrance, ${turn === "left" || turn === "right" ? `turn ${turn}` : "go straight"}.${far}`;
    if (turn !== "behind") return `Facing ${start}, go ${turn}.${far}`;
    return `${kindOf(from.label) ? `Put your back to ${start}. Go` : `With your back to ${start}, go`} straight.${far}`;
  });
  const last = runs[runs.length - 1];
  const where = side(last.dir, to.facing);
  if (where === "ahead" || where === "behind") steps.push(`${Goal} ${is} straight ahead.${tail}`);
  else {
    // Counting starts after the booth you came from. Past the ends of rows there is nothing to count.
    const row = rowOf(to.booth);
    const count = kindOf(to.booth) || (row && !sameRow(grid, to.at, last.dir, to.facing, row)) ? 0 : last.cells.slice(runs.length === 1 ? 1 : 0).filter((at) => grid.booth[grid.step(at, to.facing)]).length;
    steps.push(`${Goal} ${is} ${count ? `the ${nth(count)} booth ` : ""}on your ${where}.${tail}`);
  }
  return steps;
}
