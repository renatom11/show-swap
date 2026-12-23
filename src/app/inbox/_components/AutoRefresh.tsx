"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

export interface AutoRefreshProps {
  /** How often to re-fetch the page while the tab is visible. */
  everyMs?: number;
  /** Also refresh right away each time this turns true (e.g. to clear the unread badge after messages are read). */
  now?: boolean;
}
/** Re-renders the current page on the server from time to time. Typed text and open sections are kept. */
export function AutoRefresh({ everyMs = 10_000, now = false }: AutoRefreshProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (now) router.refresh();
  }, [now, router]);

  // Waits for the last refresh to finish, so a slow connection does not pile them up.
  useEffect(() => {
    if (pending) return;
    const tick = () => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    };
    const timer = setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [pending, everyMs, router]);

  return null;
}
