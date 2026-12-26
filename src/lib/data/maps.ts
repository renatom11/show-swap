import { createHash } from "node:crypto";
import { getDb } from "@/lib/db";
import { boothIndex, matchBooths, parseFloorMap, type FloorMap } from "@/lib/floormap";
import type { Show } from "@/lib/types";
import { countBoothMatches, type ShowSearch } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { nowIso } from "./util";
import { assertActive } from "./standing";

// One row per show in show_maps: the layout as JSON, checked by parseFloorMap on the way in and on the way out.

function read(showId: number): FloorMap | null {
  const row = getDb().prepare("SELECT layout FROM show_maps WHERE show_id = ?").get(showId) as { layout: string } | undefined;
  return row ? parse(row.layout) : null;
}
function parse(layout: string): FloorMap | null {
  try {
    return parseFloorMap(JSON.parse(layout));
  } catch {
    return null; // A layout this version cannot read counts as no map rather than breaking the show's pages.
  }
}

/** Maps as last read, by their text: the ways through a hall are worked out once for everybody (gridOf in src/lib/route/grid.ts). */
const drawn = new Map<string, FloorMap | null>();
const MAX_DRAWN = 4;

/** The show's floor map (public). Null when the organizer has not placed any booths yet. Shared by everyone who asks: never change it. */
export function getShowMap(showId: number): FloorMap | null {
  const layout = (getDb().prepare("SELECT layout FROM show_maps WHERE show_id = ?").get(showId) as { layout: string } | undefined)?.layout;
  if (layout === undefined) return null;
  let map = drawn.get(layout);
  if (map === undefined) map = parse(layout);
  drawn.delete(layout);
  drawn.set(layout, map);
  if (drawn.size > MAX_DRAWN) drawn.delete(drawn.keys().next().value!);
  return map?.booths.length ? map : null;
}

function assertOrganizer(userId: number, showId: number): void {
  const show = getDb().prepare("SELECT organizer_id FROM shows WHERE id = ?").get(showId) as Pick<Show, "organizer_id"> | undefined;
  if (!show) throw new NotFoundError("Show not found");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer can edit this map");
}

/** Organizer only: what is saved, including a map without booths yet. */
export function getMapForEdit(userId: number, showId: number): FloorMap | null {
  assertOrganizer(userId, showId);
  return read(showId);
}

/** Names what is stored right now, so an editor can tell whether it changed under them. "": no map. */
function version(showId: number): string {
  const row = getDb().prepare("SELECT layout FROM show_maps WHERE show_id = ?").get(showId) as { layout: string } | undefined;
  return row ? createHash("sha256").update(row.layout).digest("hex").slice(0, 16) : "";
}
/** Organizer only. Hand it back to saveShowMap as `opened`. */
export function mapVersion(userId: number, showId: number): string {
  assertOrganizer(userId, showId);
  return version(showId);
}

/** The map was saved from somewhere else (another tab, a helper's phone) after this editor opened it. Nothing was written. */
export class MapChangedError extends ValidationError {}

/**
 * Organizer only. `layout` may come straight from the browser. An empty one removes the map. Returns what was stored.
 * With `opened` (mapVersion when the editor loaded) it refuses to write over somebody else's save.
 */
export function saveShowMap(userId: number, showId: number, layout: unknown, opened?: string): FloorMap | null {
  assertActive(userId);
  assertOrganizer(userId, showId);
  const map = parseFloorMap(layout);
  if (opened !== undefined && opened !== version(showId) && JSON.stringify(read(showId)) !== JSON.stringify(map)) {
    throw new MapChangedError("Somebody saved this map from another tab or phone after you opened it, so yours was not saved. Look at theirs first, or put yours in its place.");
  }
  if (!map.booths.length && !map.landmarks.length) {
    getDb().prepare("DELETE FROM show_maps WHERE show_id = ?").run(showId);
    return null;
  }
  getDb()
    .prepare(
      `INSERT INTO show_maps (show_id, layout, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (show_id) DO UPDATE SET layout = excluded.layout, updated_at = excluded.updated_at`,
    )
    .run(showId, JSON.stringify(map), nowIso());
  return map;
}

export interface BoothSearch {
  /** The map's booth label -> cards there that match. */
  booths: Record<string, number>;
  /** Matching cards in cases whose booth is not on the map. */
  elsewhere: number;
}

/**
 * Where on the map the cards a search finds are. Counts only cards you can walk up to: not sold or traded, and at the
 * show (on the floor or behind the case). A vendor with two booths counts at both.
 */
export function searchShowBooths(showId: number, map: FloorMap, filters: ShowSearch): BoothSearch {
  const { booths, elsewhere } = searchShowTables(showId, map, filters);
  return { booths, elsewhere };
}
/** The same, with each of the tables that are not on the map. */
export function searchShowTables(showId: number, map: FloorMap, filters: ShowSearch): BoothSearch & { off: { id: number; booth: string; count: number }[] } {
  const index = boothIndex(map.booths.map((b) => b.label));
  const out: BoothSearch & { off: { id: number; booth: string; count: number }[] } = { booths: {}, elsewhere: 0, off: [] };
  for (const { show_vendor_id: id, booth, count } of countBoothMatches(showId, filters)) {
    const labels = matchBooths(booth, index);
    if (!labels.length) { out.elsewhere += count; out.off.push({ id, booth, count }); }
    for (const label of labels) out.booths[label] = (out.booths[label] ?? 0) + count;
  }
  return out;
}
