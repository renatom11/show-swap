"use client";

import { useEffect } from "react";

/** Long enough that a card passed on the way to another is not one they looked at. */
const SETTLE_MS = 1500;

/** Notes that the signed-in visitor looked at this card, from the browser, so prefetches do not count. Private: it only brings the card back to them on last call. */
export function LookBeacon({ showCardId }: { showCardId: number }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      fetch("/api/looks", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ card: showCardId }) }).catch(() => {});
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [showCardId]);
  return null;
}
