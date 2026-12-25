import { placeVendors, type FloorMap } from "@/lib/floormap";
import type { Away } from "@/components/away/AwayTag";
import type { MapVendor } from "./FloorMapView";

/** Only what the map shows about each vendor goes to the browser. */
export function mapVendors<T extends { id: number; name: string; booth: string; card_count: number; open_count?: number; partial?: number }>(map: FloorMap, vendors: readonly T[], away?: ReadonlyMap<number, Away>, past = false) {
  const awayOf = (id: number) => {
    const a = away?.get(id);
    return a && { away: { about: a.about, until: a.until } };
  };
  const { at, offMap } = placeVendors(map, vendors);
  const byBooth: Record<string, MapVendor[]> = Object.fromEntries(
    Object.entries(at).map(([label, list]) => [label, list.map((v) => ({ id: v.id, name: v.name, cards: past ? v.card_count : v.open_count ?? v.card_count, ...(v.partial && { partial: v.partial }), ...awayOf(v.id) }))]),
  );
  return { byBooth, offMap };
}
