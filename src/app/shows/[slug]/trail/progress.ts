import { getTrail, myStampsAt, type Exhibit, type Stamp } from "@/lib/data";

export interface TrailProgress {
  exhibits: Exhibit[];
  stamps: Stamp[];
  /** Card ids. */
  stamped: Set<number>;
  /** Not seen yet, in trail order. Never the person's own cards. */
  left: Exhibit[];
  own: number;
  total: number;
  finished: boolean;
}
/** Where one person is on a show's trail. A stamp still counts after its card has been put away. */
export function trailProgress(showId: number, userId: number | undefined): TrailProgress {
  const exhibits = getTrail(showId);
  const stamps = userId ? myStampsAt(userId, showId) : [];
  const stamped = new Set(stamps.flatMap((s) => s.card_id ?? []));
  const left = exhibits.filter((e) => e.vendor_id !== userId && !stamped.has(e.id));
  return {
    exhibits, stamps, stamped, left, own: exhibits.filter((e) => e.vendor_id === userId).length,
    total: stamps.length + left.length, finished: stamps.length > 0 && left.length === 0,
  };
}
