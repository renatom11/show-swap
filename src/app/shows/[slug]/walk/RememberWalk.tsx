"use client";

import { useEffect } from "react";
import { rememberWalkAction } from "./actions";

/** Notes what is on the route each time that changes. `cards` only says when. */
export function RememberWalk({ showId, cards }: { showId: number; cards: string }) {
  useEffect(() => {
    // Without it a card that goes is not named, and nothing else breaks.
    if (cards) rememberWalkAction(showId).catch(() => {});
  }, [showId, cards]);
  return null;
}

/** Back to the top when the next stop comes up: the button that brought it is at the bottom. */
export function ScrollToStop({ stop }: { stop: number }) {
  useEffect(() => {
    const key = "showswap:walk-stop";
    const before = sessionStorage.getItem(key);
    sessionStorage.setItem(key, String(stop));
    if (before === null || before === String(stop)) return;
    const el = document.getElementById("current-stop");
    if (el && el.getBoundingClientRect().top < 60) el.scrollIntoView({ block: "start" });
  }, [stop]);
  return null;
}
