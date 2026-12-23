// Turn-by-turn in the words people use on a show floor: rows, sides and the booth you are standing at.
import { LANDMARK_LABEL, describeBooth, rowOf, type FloorMap } from "@/lib/floormap";
import { turned, type Approach, type Dir, type Grid } from "./grid";

/** Where a leg starts, and which way the person is looking there. */
export interface From { kind: "entrance" | "booth"; label: string; facing: Dir }

const ORDINAL = ["", "first", "second", "third", "fourth", "fifth", "sixth"];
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

/** "down the aisle between rows B and C", "past rows H to B", "along row A", or "" when there is nothing to go by. */
function along(grid: Grid, run: Run, lastRun: boolean): string {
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
      if ("landmark" in hit) return void marks.add(hit.landmark);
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
      return all.length === 2 ? `down the aisle between rows ${[...all].sort(byName).join(" and ")}` : `along row ${all[0]}`;
    }
    return all.length > 2 ? `past rows ${all[0]} to ${all[all.length - 1]}` : `past row${all.length === 2 ? "s" : ""} ${all.join(" and ")}`;
  }
  if (booths.length) return `past booth ${booths[0]}`;
  return marks.size ? `past the ${[...marks].join(" and the ")}` : "";
}

/** "between C02 and C04" */
function neighbours(map: FloorMap, label: string): string {
  const m = /^(Between|Next to) (.+?)\.(?: Closest landmark: .*)?$/.exec(describeBooth(map, label));
  return m ? `${m[1].toLowerCase()} ${m[2]}` : "";
}

/** What to do from `from` along `path` to stand in front of `to`. One sentence per turn. */
export function describeLeg(map: FloorMap, grid: Grid, path: readonly number[], from: From, to: Approach): string[] {
  const between = neighbours(map, to.booth);
  const tail = between ? `, ${between}` : "";
  const runs = runsOf(grid, path);
  if (!runs.length) {
    if (from.label === to.booth) return [`You are already at ${to.booth}.`];
    if (from.kind === "entrance") return [`${to.booth} is right at the entrance.`];
    const where = side(from.facing, to.facing);
    return [where === "behind" ? `Turn around: ${to.booth} is right across from ${from.label}.` : `Facing ${from.label}, ${to.booth} is ${where === "ahead" ? "right in front of you" : `on your ${where}`}.`];
  }
  const steps = runs.map((run, i) => {
    const way = along(grid, run, i === runs.length - 1);
    const go = way ? ` ${way}` : "";
    const turn = side(i ? runs[i - 1].dir : from.facing, run.dir);
    if (i) return `Turn ${turn}${go}.`;
    if (from.kind === "entrance") return turn === "left" || turn === "right" ? `From the entrance, turn ${turn}${go}.` : `From the entrance, go straight ahead${go}.`;
    return turn === "behind" ? `With your back to ${from.label}, go straight ahead${go}.` : `Facing ${from.label}, go ${turn}${go}.`;
  });
  const last = runs[runs.length - 1];
  const where = side(last.dir, to.facing);
  if (where === "ahead" || where === "behind") steps.push(`${to.booth} is straight ahead${tail}.`);
  else {
    // Counting starts after the booth you came from. Past the ends of rows there is nothing to count.
    const row = rowOf(to.booth);
    const nth = row && !sameRow(grid, to.at, last.dir, to.facing, row) ? 0 : last.cells.slice(runs.length === 1 ? 1 : 0).filter((at) => grid.booth[grid.step(at, to.facing)]).length;
    steps.push(ORDINAL[nth] ? `${to.booth} is the ${ORDINAL[nth]} booth on your ${where}${tail}.` : `${to.booth} is on your ${where}${tail}.`);
  }
  return steps;
}
