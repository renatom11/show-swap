"use client";

import { useEffect } from "react";
import { rememberWalkAction } from "./actions";

/** Notes what is on the route each time that changes, and its order. `cards` and `route` only say when. */
export function RememberWalk({ showId, cards, route }: { showId: number; cards: string; route: string }) {
  useEffect(() => {
    // Without it a card that goes is not named, and nothing else breaks.
    if (cards) rememberWalkAction(showId).catch(() => {});
  }, [showId, cards, route]);
  return null;
}

/** Back to the top when the next stop comes up: the button that brought it is at the bottom. */
export function ScrollToStop({ stop }: { stop: number }) {
  useEffect(() => {
    const key = "showswap:walk-stop";
    let before: string | null = null;
    try {
      before = sessionStorage.getItem(key);
      sessionStorage.setItem(key, String(stop));
    } catch {} // storage switched off
    if (before === null || before === String(stop)) return;
    const el = document.getElementById("current-stop");
    if (el && el.getBoundingClientRect().top < 60) el.scrollIntoView({ block: "start" });
  }, [stop]);
  return null;
}
