"use client";

import { useEffect, useState } from "react";
import { fetchFor } from "@/lib/search/load";

/** Somebody has stopped typing. */
const SETTLED_MS = 400;

/**
 * Fetches the names and words a search on the phone needs and does not have yet (src/lib/search/load.ts). Returns a number that changes
 * when they are there: have the search depend on it. `nothing`: the search found no card as typed.
 */
export function useWords(q: string, nothing: boolean): number {
  const [arrived, setArrived] = useState(0);
  useEffect(() => {
    if (!q) return;
    let here = true;
    const timer = setTimeout(() => {
      // Without signal the search goes on without them.
      fetchFor(q, nothing)?.then(() => { if (here) setArrived((n) => n + 1); }, () => {});
    }, SETTLED_MS);
    return () => { here = false; clearTimeout(timer); };
  }, [q, nothing]);
  return arrived;
}
