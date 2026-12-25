"use client";
// What somebody last saw live is what the copy on their phone says without signal. The page has it all in hand, so nothing is asked for again.
import { useEffect } from "react";
import type { PocketMine, WalkCopy } from "@/lib/pocket/format";
import { changeMine, savedShows } from "./store";

/** When this phone got the page that the server made at `at`. A page out of the router's memory is as old as it was. */
const got = new Map<number, number>();
function seenAt(at: number): number {
  if (!got.has(at)) got.set(at, Date.now());
  return got.get(at)!;
}

export function WalkSeen({ who, slug, at, walk }: { who: number; slug: string; at: number; walk: WalkCopy }) {
  useEffect(() => {
    const now = seenAt(at);
    // The holds and the wants stay as old as they are.
    void changeMine(slug, who, (m) => ((m.savedAt ?? 0) > now ? null : { ...m, ...walk, savedAt: now, at: { holds: m.at?.holds ?? m.savedAt, wants: m.at?.wants ?? m.savedAt } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` says that the rest is new
  }, [who, slug, at]);
  return null;
}

/** All that is open, at every show: a show that is not among them has none. */
export function HoldsSeen({ who, at, holds }: { who: number; at: number; holds: Record<string, PocketMine["holds"]> }) {
  useEffect(() => {
    const now = seenAt(at);
    void savedShows().then((shows) => Promise.all(shows.map(({ show }) => changeMine(show.slug, who, (m) => ((m.at?.holds ?? m.savedAt ?? 0) > now ? null : { ...m, holds: holds[show.slug] ?? [], at: { ...m.at, holds: now } })))));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` says that the rest is new
  }, [who, at]);
  return null;
}

/** One card, as its page says it now. The others stay as old as they are. */
export function HoldSeen({ who, slug, at, card, hold }: { who: number; slug: string; at: number; card: number; hold: PocketMine["holds"][number] | null }) {
  useEffect(() => {
    const now = seenAt(at);
    void changeMine(slug, who, (m) => {
      const had = m.holds.find((h) => h.show_card_id === card);
      if ((m.savedAt ?? 0) > now || (hold ? had?.confirmed === hold.confirmed && had.eta === hold.eta && had.asks === hold.asks && had.copies === hold.copies : !had)) return null;
      // What changed last is on top: of those that wait, or of those with a yes, which come after them.
      const rest = m.holds.filter((h) => h !== had), at = hold?.confirmed ? rest.filter((h) => !h.confirmed).length : 0;
      return { ...m, holds: hold ? rest.toSpliced(at, 0, hold) : rest };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` says that the rest is new
  }, [who, slug, at, card]);
  return null;
}
