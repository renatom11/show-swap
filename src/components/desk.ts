// Where a show has its help desk: what its organizer wrote, or the place on the floor map.
import { getShowMap } from "@/lib/data";
import type { FloorMap } from "@/lib/floormap";

/** The booth closest to the help desk on the map. `drawn` false: the map has no help desk. */
export function deskOnMap(showId: number): { drawn: boolean; booth: string } {
  const map: FloorMap | null = getShowMap(showId), desk = map?.landmarks.find((l) => l.kind === "help");
  if (!map || !desk) return { drawn: false, booth: "" };
  const far = (b: { x: number; y: number }) => Math.max(desk.x - b.x, 0, b.x - (desk.x + desk.w - 1)) + Math.max(desk.y - b.y, 0, b.y - (desk.y + desk.h - 1));
  return { drawn: true, booth: [...map.booths].sort((a, b) => far(a) - far(b))[0]?.label ?? "" };
}
