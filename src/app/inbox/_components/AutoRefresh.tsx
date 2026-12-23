"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { poll } from "@/lib/poll";

export interface AutoRefreshProps {
  /** How often to re-fetch the page while the tab is visible and somebody is there (src/lib/poll.ts). */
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

  // Not while the last refresh is still on its way, so a slow connection does not pile them up.
  const waiting = useRef(false);
  useEffect(() => { waiting.current = pending; }, [pending]);
  useEffect(() => poll(() => { if (!waiting.current) startTransition(() => router.refresh()); }, everyMs), [everyMs, router]);

  return null;
}
