import { describe, expect, it } from "vitest";
import type { FloorMap } from "@/lib/floormap";
import { Grid } from "@/lib/route/grid";
import { buildScene, type SceneRow } from "./build";
import { exampleScene } from "./example";
import { find, pathLength, sceneMap, type Point } from "./scene";
import { corners, planWalk } from "./walk";

const hall: FloorMap = {
  cols: 12, rows: 6, landmarks: [{ kind: "entrance", x: 0, y: 5, w: 3, h: 1 }],
  booths: [{ label: "A1", x: 2, y: 2 }, { label: "A2", x: 5, y: 2 }, { label: "A3", x: 9, y: 2 }, { label: "A4", x: 10, y: 2 }],
};
const row = (booth: string, name: string, over: Partial<SceneRow> = {}): SceneRow => ({
  booth, vendor: `At ${booth}`, name, set_name: "Base Set", card_number: "", year: 1999, variant: "", grader: "", grade: "", category: name, hidden: false, pc: false, id: 1, ...over,
});
const build = (rows: SceneRow[], map = hall) => buildScene({ show: { slug: "s", name: "S" }, map, rows, complete: true });

/** Every square on the way, from the corners. */
function squares(path: readonly Point[]): Point[] {
  const out: Point[] = [path[0]];
  path.slice(1).forEach(([x, y], i) => {
    let [a, b] = path[i];
    expect(a === x || b === y, "no diagonals").toBe(true);
    while (a !== x || b !== y) { a += Math.sign(x - a); b += Math.sign(y - b); out.push([a, b]); }
  });
  return out;
}

describe("the hall on the home page", () => {
  it("the example has a hall, four picks that are all found, and one walk", () => {
    const s = exampleScene();
    expect(s.show).toBeNull();
    expect(s.picks).toHaveLength(4);
    for (const p of s.picks) expect(find(s, p).length, p).toBeGreaterThan(0);
    expect(find(s, s.picks[0]).length).toBeGreaterThan(1);
    expect(s.walk.stops.flatMap((x) => x.wants).sort()).toEqual([...s.picks].sort());
  });

  it("every line stays on open floor and ends next to its table", () => {
    const s = exampleScene();
    const grid = new Grid(sceneMap(s));
    for (const t of s.tables) {
      const way = squares(t.path);
      for (const [x, y] of way) expect(grid.open(y * s.cols + x), t.label).toBe(true);
      const [x, y] = way[way.length - 1];
      expect(Math.abs(x - t.x) + Math.abs(y - t.y)).toBe(1);
      expect(pathLength(t.path)).toBe(t.far);
    }
  });

  it("finds the nearest table first, and shows a card that could not be seen from the aisle", () => {
    const s = build([row("A3", "Mew"), row("A1", "Mew"), row("A1", "Mew", { hidden: true, id: 7 }), row("A2", "Onix")  , row("A2", "Abra")])!;
    const hits = find(s, "mew");
    expect(hits.map((h) => s.tables[h.at].label)).toEqual(["A1", "A3"]);
    expect(hits[0]).toMatchObject({ card: { id: 7 }, more: 1 });
    expect(find(s, "")).toEqual([]);
    expect(find(s, "?!")).toEqual([]);
    expect(find(s, "missingno")).toEqual([]);
  });

  it("does not claim to be complete when a vendor has no place on the map", () => {
    const rows = [row("A1", "Mew"), row("A2", "Onix"), row("A3", "Abra")];
    expect(build(rows)!.complete).toBe(true);
    const s = build([...rows, row("TBA", "Lapras")])!;
    expect(s.complete).toBe(false);
    expect(find(s, "lapras")).toEqual([]);
  });

  it("is no scene without a door, with too few tables, or behind a wall", () => {
    const rows = [row("A1", "Mew"), row("A2", "Onix"), row("A3", "Abra")];
    expect(build(rows, { ...hall, landmarks: [] })).toBeNull();
    expect(build(rows.slice(0, 2))).toBeNull();
    const wall = Array.from({ length: 6 }, (_, y) => ({ label: `W${y + 1}`, x: 4, y }));
    expect(build(rows, { ...hall, booths: [...hall.booths, ...wall] })).toBeNull();
  });

  it("keeps the point where a walk turns back on itself", () => {
    const line = [[0, 0], [1, 0], [2, 0], [1, 0], [0, 0]].map(([x, y]) => ({ x, y }));
    expect(corners(line)).toEqual([[0, 0], [2, 0], [0, 0]]);
  });

  it("one table does for two cards on a list when it is on the way already", () => {
    const s = build([row("A1", "Onix"), row("A3", "Mew"), row("A3", "Onix"), row("A2", "Abra")])!;
    const walk = planWalk(s, ["Mew", "Onix", "nobody has this"]);
    expect(walk.stops).toEqual([{ at: s.tables.findIndex((t) => t.label === "A3"), wants: ["Mew", "Onix"] }]);
  });
});
