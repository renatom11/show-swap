"use client";

import { useEffect } from "react";

const ROOM_KEY = "showswap:room";
/** Someone who looked at a show this recently is taken to be asking at that show when they search every show. */
const ROOM_MS = 12 * 3600_000;
/** Long enough that a mistyped search corrected at once is not a question. */
const SETTLE_MS = 1500;

export interface AskBeaconProps {
  /** The show the page is about. Left out on the search across all shows. */
  showId?: number;
  /** The search that was run, "" for none. Several: each thing that was asked for in one. */
  q: string | readonly string[];
  /** They asked for exactly this, after something else was shown for it. */
  literal?: boolean;
}
/**
 * Tells the ask log about a search once its results have been on screen for a moment. It runs in the browser and after the
 * page is shown, so a search never waits for it, and prefetches, link previews and crawlers are not counted.
 */
export function AskBeacon({ showId, q: asked, literal }: AskBeaconProps) {
  const all = typeof asked === "string" ? asked : asked.join("\n");
  useEffect(() => {
    try {
      if (showId) localStorage.setItem(ROOM_KEY, JSON.stringify({ id: showId, at: Date.now() }));
    } catch {}
    if (!all) return;
    const timer = setTimeout(async () => {
      for (const q of all.split("\n")) {
        try {
          const room = JSON.parse(localStorage.getItem(ROOM_KEY) ?? "null") as { id: number; at: number } | null;
          const show = showId ?? (room && Date.now() - room.at < ROOM_MS ? room.id : undefined);
          // Searching every show without having looked at one is not a question in any room.
          if (!show) return;
          const once = `showswap:asked:${show}:${q.toLowerCase()}${literal ? ":literal" : ""}`;
          if (sessionStorage.getItem(once)) continue;
          const send = () => fetch("/api/asks", {
            method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ show, q, ...(literal && { literal }) }),
          });
          // 202: this browser has just been given its visit cookie. The question counts with it.
          let res = await send();
          if (res.status === 202) res = await send();
          if (res.status === 204) sessionStorage.setItem(once, "1");
        } catch {
          // Not being counted is never the visitor's problem.
        }
      }
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [showId, all, literal]);
  return null;
}
