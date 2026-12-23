// One walk past the nearest table for each card on a list. The page loads this only once somebody has looked for a card.
import { planRoute, type Cell } from "@/lib/route";
import { find, sceneMap, type Point, type Scene, type SceneWalk } from "./scene";

/** Only where it turns or goes back, and both ends. */
export function corners(path: readonly Cell[]): Point[] {
  return path
    .filter((p, i) => {
      const [a, b] = [path[i - 1], path[i + 1]];
      return !a || !b || p.x - a.x !== b.x - p.x || p.y - a.y !== b.y - p.y;
    })
    .map((p): Point => [p.x, p.y]);
}

export function planWalk(scene: Omit<Scene, "walk">, wants: readonly string[]): SceneWalk {
  const at = new Map<number, string[]>();
  for (const want of wants) {
    const hits = find(scene as Scene, want);
    // A table that is on the way already does for this one too.
    const table = (hits.find((h) => at.has(h.at)) ?? hits[0])?.at;
    if (table !== undefined) at.set(table, [...(at.get(table) ?? []), want]);
  }
  const plan = planRoute({ map: sceneMap(scene), stops: [...at.keys()].map((id) => ({ id, booths: [scene.tables[id].label] })) });
  return {
    stops: plan.legs.map((l) => ({ at: l.id, wants: at.get(l.id)! })),
    path: corners(plan.legs.flatMap((l, i) => (i ? l.path.slice(1) : l.path))),
  };
}
