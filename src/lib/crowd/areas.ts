// The hall cut into stretches of aisle, because that is where a crowd stands: not in a row, but between two of them. Pure.
import { rowOf, type Booth, type FloorMap } from "@/lib/floormap";
import type { Cell } from "@/lib/route/grid";

/** Longer aisles are cut in halves or thirds: "the aisle is full" is of no use when it is 24 tables long. */
const STRETCH = 15;
/** Two rows with more open floor than this between them do not share an aisle. */
const WIDE = 4;

export interface Area {
  /** Stays the same while the rows do. */
  key: string;
  /** The rows that face this aisle, one or two, as in rowOf(). Tables without a row in their label: "~", and the booths say where it is. */
  rows: string[];
  /** The squares people stand on. */
  cells: Cell[];
  /** Labels of the booths that open on it, along the aisle. */
  booths: string[];
  /** Stretches this aisle was cut into. */
  parts: number;
}
export interface Areas {
  list: Area[];
  /** Booth label -> the stretches it opens on. A table in an island has an aisle on both sides. */
  at: ReadonlyMap<string, readonly number[]>;
}

type Side = readonly [dx: number, dy: number];
const ACROSS: readonly Side[] = [[0, -1], [0, 1]];
const DOWN: readonly Side[] = [[-1, 0], [1, 0]];

export function areasOf(map: FloorMap): Areas {
  const key = (x: number, y: number) => y * map.cols + x;
  const booth = new Map(map.booths.map((b) => [key(b.x, b.y), b]));
  const shut = new Set(booth.keys());
  for (const m of map.landmarks) {
    if (m.kind === "entrance") continue;
    for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) shut.add(key(x, y));
  }
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < map.cols && y < map.rows && !shut.has(key(x, y));

  /** Which way a table's row runs: by its neighbors of the same row, else by any neighbor. */
  const acrossRow = (b: Booth): boolean => {
    const row = rowOf(b.label);
    const near = (sides: readonly Side[], same: boolean) =>
      sides.filter(([dx, dy]) => { const o = booth.get(key(b.x + dx, b.y + dy)); return o && (!same || rowOf(o.label) === row); }).length;
    const own = near(DOWN, true) - near(ACROSS, true);
    return (own || near(DOWN, false) - near(ACROSS, false)) >= 0;
  };

  interface Aisle { rows: string[]; across: boolean; cells: Map<number, Cell>; booths: Map<string, number> }
  const aisles = new Map<string, Aisle>();
  for (const b of map.booths) {
    const across = acrossRow(b);
    const row = rowOf(b.label) || "~";
    const front = (across ? ACROSS : DOWN).filter(([dx, dy]) => open(b.x + dx, b.y + dy));
    // Boxed in at the front: whatever side is free.
    for (const [dx, dy] of front.length ? front : [...ACROSS, ...DOWN].filter(([ax, ay]) => open(b.x + ax, b.y + ay))) {
      const floor: Cell[] = [];
      let [x, y] = [b.x + dx, b.y + dy];
      while (open(x, y) && floor.length <= WIDE) { floor.push({ x, y }); x += dx; y += dy; }
      const facing = floor.length <= WIDE ? booth.get(key(x, y)) : undefined;
      const rows = facing ? [...new Set([row, rowOf(facing.label) || "~"])].sort((p, q) => p.localeCompare(q, "en", { numeric: true })) : [row];
      // Rows with a name are one aisle all along. Tables without one are told apart by the line they stand on.
      const line = dx ? Math.min(b.x, facing?.x ?? b.x) : Math.min(b.y, facing?.y ?? b.y);
      const id = `${rows.join("|")}${facing ? "" : dx + dy < 0 ? "<" : ">"}${rows.includes("~") ? line : ""}`;
      const aisle = aisles.get(id) ?? { rows, across: dx === 0, cells: new Map(), booths: new Map() };
      aisles.set(id, aisle);
      for (const c of facing ? floor : floor.slice(0, 1)) aisle.cells.set(key(c.x, c.y), c);
      aisle.booths.set(b.label, dx === 0 ? b.x : b.y);
    }
  }

  const list: Area[] = [];
  const at = new Map<string, number[]>();
  for (const [id, a] of [...aisles].sort(([p], [q]) => p.localeCompare(q, "en", { numeric: true }))) {
    const along = [...a.booths.values()];
    const [lo, hi] = [Math.min(...along), Math.max(...along) + 1];
    const parts = Math.max(1, Math.ceil((hi - lo) / STRETCH));
    const part = (v: number) => Math.min(parts - 1, Math.floor(((v - lo) / (hi - lo)) * parts));
    for (let p = 0; p < parts; p++) {
      const booths = [...a.booths].filter(([, v]) => part(v) === p).sort((x, y) => x[1] - y[1]).map(([label]) => label);
      if (!booths.length) continue;
      const cells = [...a.cells.values()].filter((c) => part(a.across ? c.x : c.y) === p);
      for (const label of booths) at.set(label, [...(at.get(label) ?? []), list.length]);
      list.push({ key: parts > 1 ? `${id}#${p}` : id, rows: a.rows, cells, booths, parts });
    }
  }
  return { list, at };
}
