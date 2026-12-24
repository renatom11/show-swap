"use client";
import { useEffect } from "react";

/** The screen stays lit while this is on the page, also after somebody looked at another tab. */
export function useAwake(): void {
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null, gone = false;
    const hold = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }, () => {}); };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => { gone = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, []);
}
