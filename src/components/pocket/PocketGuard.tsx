"use client";

import { useEffect } from "react";
import { ringOnlyFor } from "@/components/ring/phone";
import { dropToldOfOthers } from "@/components/told/kept";
import { flushTicks } from "@/components/walk/ticks";
import { removeEverything, tidy } from "./store";

const HOUR_MS = 3600_000;

/**
 * On every page. What the phone keeps for a person goes when the page is no longer theirs: signed out, session over, or somebody
 * else signed in. Also has a tab that stays open for days look for a new service worker, which is how the kill switch reaches it.
 */
export function PocketGuard({ who, on }: { who: number | null; on: boolean }) {
  useEffect(() => {
    if (!on) dropToldOfOthers(who);
    void (on ? tidy(who) : removeEverything());
    void ringOnlyFor(who, on);
    // Only theirs are left by now. They go out from whatever page is open.
    if (who !== null) return flushTicks();
  }, [who, on]);
  useEffect(() => {
    if (!on || !("serviceWorker" in navigator)) return;
    let last = Date.now();
    const look = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < HOUR_MS) return;
      last = Date.now();
      navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
    };
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [on]);
  return null;
}
