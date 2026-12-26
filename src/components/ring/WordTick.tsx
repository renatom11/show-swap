"use client";
// "Also when the organizer writes to everybody": off until somebody ticks it, on this phone alone. It stands under "Ring this phone at a show" and on the help
// page under "You do not hear or speak?". That it is not an alarm is always there to read, never behind a tap.
import { useState } from "react";
import Link from "@/components/Link";
import { RINGS_SHORT } from "@/lib/ring/when";
import { MAX_WORDS } from "@/lib/word";
import { ringWordsToo, turnOn, useWay, useWordRings, wayNow } from "./phone";

/** `alone`: on the help page, without the switch around it. */
export function WordTick({ who, alone }: { who: number; alone?: boolean }) {
  const way = useWay(who), on = useWordRings(), [busy, setBusy] = useState(false), [wrong, setWrong] = useState("");
  if (way === "wait") return null;
  if (way !== "on" && way !== "ask") {
    // The switch says why by itself.
    return alone ? <p data-word-tick={way}>ShowSwap can’t ring in this browser. What the organizer writes to everybody is at the top of each page, and in Alerts. <Link href="/alerts#ring" className="font-bold underline underline-offset-4">What you can do</Link></p> : null;
  }
  const tick = async (to: boolean) => {
    setBusy(true); setWrong("");
    // The browser asks its owner first, from inside this tap.
    const no = to && way === "ask" ? await turnOn(who) : "";
    setWrong(no || (!to || wayNow(who) === "on" ? await ringWordsToo(who, to) : ""));
    setBusy(false);
  };
  return (
    <div className="mt-3 leading-snug" data-word-tick={on ? "on" : "off"}>
      {alone && <p>Your phone can ring at a show. {RINGS_SHORT}</p>}
      <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 font-bold">
        <input type="checkbox" checked={on && way === "on"} disabled={busy} onChange={(e) => void tick(e.target.checked)} className="size-6 shrink-0 accent-primary" />
        Also when the organizer writes to everybody
      </label>
      <p>At most {MAX_WORDS} a day. It can come late or not at all. <b>It is not an alarm:</b> watch for flashing lights and the EXIT signs.</p>
      <p className="mt-1 text-base text-muted">For a show where you tapped “I’m going”, or have a number, a hold or a table. The words then stay on the screen until you tap OK.</p>
      {wrong && <p role="alert" className="mt-2 font-bold text-danger-text wrap-anywhere">{wrong}</p>}
    </div>
  );
}
