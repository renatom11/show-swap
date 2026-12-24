"use client";

import { useEffect } from "react";
import { isQuiet } from "@/lib/poll";
import { syncMine, syncShow, syncedAt } from "./store";

/** After the page has had the network to itself. */
const FIRST_MS = 1200;
const EVERY_MS = 5 * 60_000;
/** Coming back to the tab refreshes a copy older than this. Opening one page after another does not ask again before: each time is two requests. */
const STALE_MS = 2 * 60_000;

/** On the pages of a show that is on or about to start: quietly keeps this phone's copy of it, and the way to open it without signal. */
export function PocketKeeper({ slug, who }: { slug: string; who: number | null }) {
  useEffect(() => {
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData) return;
    let last = 0, stop = false;
    let later: ReturnType<typeof setTimeout> | undefined;
    const sync = async () => {
      if (isQuiet()) return;
      last = Date.now();
      await syncShow(slug);
      if (who !== null) await syncMine(slug, who);
    };
    const start = setTimeout(async () => {
      // Browsers without it, or private windows that refuse, still get the instant answers.
      navigator.serviceWorker?.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
      const ago = Date.now() - (await syncedAt(slug, who));
      if (!stop) later = setTimeout(() => void sync(), ago < 0 ? 0 : Math.max(0, STALE_MS - ago));
    }, FIRST_MS);
    // Phones that opened the page together should not ask together.
    const every = setInterval(() => { if (document.visibilityState === "visible") void sync(); }, EVERY_MS * (0.8 + Math.random() * 0.4));
    const back = () => { if (last && document.visibilityState === "visible" && Date.now() - last > STALE_MS) void sync(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      stop = true;
      clearTimeout(start);
      clearTimeout(later);
      clearInterval(every);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
    };
  }, [slug, who]);
  return null;
}
