// Makes the home page's hall out of a floor map and the cards in it. Runs on the server, once every few minutes (src/lib/data/home.ts).
import { boothIndex, matchBooths, type FloorMap } from "@/lib/floormap";
import { Grid } from "@/lib/route/grid";
import { find, type Point, type Scene, type SceneCard, type SceneTable } from "./scene";
import { corners, planWalk } from "./walk";

export type SceneRow = Omit<SceneCard, "at"> & { booth: string; vendor: string };
export interface SceneInput {
  show: Scene["show"];
  map: FloorMap;
  rows: readonly SceneRow[];
  /** `rows` is every card that is at the show. */
  complete: boolean;
}

const PICKS = 4;
/** More tables than this do not make a name a better example. */
const MANY = 8;
/** A name on a button on a phone. */
const MAX_PICK = 14;

/** Null when the hall would not make a scene: no door, or too few tables or cards to look for. */
export function buildScene({ show, map, rows, complete }: SceneInput): Scene | null {
  const door = map.landmarks.find((m) => m.kind === "entrance");
  if (!door) return null;
  const grid = new Grid(map);
  const start = (door.y + Math.floor((door.h - 1) / 2)) * map.cols + door.x + Math.floor((door.w - 1) / 2);
  const steps = grid.distances(start);
  const index = boothIndex(map.booths.map((b) => b.label));
  const places = new Map(map.booths.map((b) => [b.label, b]));

  const tables: SceneTable[] = [];
  const known = new Map<string, number>();
  const cards: SceneCard[] = [];
  let all = complete;
  for (const { booth, vendor, ...card } of rows) {
    const key = `${booth}\n${vendor}`;
    let at = known.get(key);
    if (at === undefined) {
      const label = matchBooths(booth, index)[0];
      const front = label === undefined ? [] : grid.approaches(label).filter((a) => steps[a.at] >= 0).sort((a, b) => steps[a.at] - steps[b.at]);
      if (!front.length) at = -1;
      else {
        const { x, y } = places.get(label)!;
        const path: Point[] = corners(grid.path(start, front[0].at).map((i) => grid.cell(i)));
        at = tables.push({ label, x, y, vendor, path, far: steps[front[0].at] }) - 1;
      }
      known.set(key, at);
    }
    // Somebody without a place on the map cannot be walked to here. The show's own search has their cards.
    if (at < 0) all = false;
    else cards.push({ ...card, at });
  }
  const taken = new Set(tables.map((t) => t.label));
  const bare = {
    show, cols: map.cols, rows: map.rows, landmarks: map.landmarks,
    plain: map.booths.filter((b) => !taken.has(b.label)).flatMap((b) => [b.x, b.y]),
    tables, cards, complete: all, picks: [] as string[],
  };
  const picks = pick({ ...bare, walk: { stops: [], path: [] } });
  if (tables.length < 3 || picks.length < 3) return null;
  return { ...bare, picks, walk: planWalk(bare, picks) };
}

/**
 * What to offer: first a card that several tables have and the nearest sells, with one of them behind a case; then one that is not for sale but a
 * pleasure to see; then what nobody could see from the aisle. Never two of a kind, so that everybody finds something of theirs.
 */
function pick(scene: Scene): string[] {
  const seen = new Set<string>();
  const options = scene.cards.flatMap((c) => {
    if (seen.has(c.name) || c.name.length > MAX_PICK) return [];
    seen.add(c.name);
    const hits = find(scene, c.name);
    if (!hits.length) return [];
    return [{ name: c.name, kind: c.category, tables: hits.length, hidden: hits.filter((h) => h.card.hidden).length, first: hits[0].card }];
  });
  const out: typeof options = [];
  const take = (score: (o: (typeof options)[number]) => number) => {
    const best = options
      .filter((o) => !out.some((p) => p.name === o.name || p.name.includes(o.name) || o.name.includes(p.name)))
      .map((o) => ({ o, s: score(o) - 10 * out.filter((p) => p.kind === o.kind).length }))
      .sort((a, b) => b.s - a.s)[0];
    if (best) out.push(best.o);
  };
  take((o) => Math.min(o.tables, MANY) * 2 + (o.first.hidden ? 3 : 0) + (o.hidden ? 1 : 0) - (o.first.pc ? 6 : 0));
  take((o) => (o.first.pc ? 12 : 0) + (o.first.hidden ? 3 : 0) + Math.min(o.tables, MANY));
  while (out.length < Math.min(PICKS, options.length)) {
    const before = out.length;
    take((o) => (o.first.hidden ? 3 : 0) + Math.min(o.tables, MANY));
    if (out.length === before) break;
  }
  return out.map((o) => o.name);
}
