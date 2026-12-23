import { placeVendors, type FloorMap } from "@/lib/floormap";
import type { MapVendor } from "./FloorMapView";

/** Only what the map shows about each vendor goes to the browser. */
export function mapVendors<T extends { id: number; name: string; booth: string; card_count: number }>(map: FloorMap, vendors: readonly T[]) {
  const { at, offMap } = placeVendors(map, vendors);
  const byBooth: Record<string, MapVendor[]> = Object.fromEntries(
    Object.entries(at).map(([label, list]) => [label, list.map((v) => ({ id: v.id, name: v.name, cards: v.card_count }))]),
  );
  return { byBooth, offMap };
}
