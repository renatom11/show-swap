"use client";
// The one place to turn it on and off: the alerts page. What is said here is about this device alone.
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { HomeSteps } from "./Ring";
import { isOn, tryIt, turnOff, turnOn, useWay } from "./phone";

export function RingSwitch({ who, demo }: { who: number; demo: boolean }) {
  const way = useWay(who), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(""), [said, setSaid] = useState("");
  // The server may have let this phone go: then the button is there again.
  useEffect(() => { if (way === "on") void isOn(who); }, [way, who]);
  if (way === "wait") return null;
  const go = async (what: () => Promise<string | void>, then = "") => { setBusy(true); setWrong(""); setSaid(""); const w = await what(); setWrong(w || ""); setSaid(w ? "" : then); setBusy(false); };
  return (
    <section id="ring" aria-labelledby="ring-title" className="mb-6 scroll-mt-24 rounded-xl border border-line bg-surface px-4 py-3 leading-snug" data-ring-switch={way}>
      <h2 id="ring-title" className="type-title text-xl">{way === "on" ? "This phone rings at a show" : "Ring this phone at a show"}</h2>
      <p className="mt-1">Your turn at a table, holds, new messages and where your group meets. Nothing else.</p>
      {demo && (way === "on" || way === "ask") && <p className="mt-1">This is a shared demo account, so it rings for one hour.</p>}
      {way === "on" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" className="min-h-11!" disabled={busy} onClick={() => go(() => tryIt(who), "It rings in about ten seconds. Lock your phone now.")}>Try it</Button>
          <Button size="sm" variant="ghost" className="min-h-11!" disabled={busy} onClick={() => go(() => turnOff(who))}>Turn it off</Button>
        </div>
      ) : way === "ask" ? (
        <Button size="sm" className="mt-3 min-h-11!" disabled={busy} onClick={() => go(() => turnOn(who))}>{busy ? "One moment…" : "Ring my phone"}</Button>
      ) : way === "home" ? <><p className="mt-2 font-bold">On an iPhone or iPad this works from the Home Screen:</p><HomeSteps /></>
        : <p className="mt-2 font-bold">{way === "denied" ? "Your browser does not let ShowSwap ring. You can change that in its settings for this site. A private window can’t ring." : way === "old" ? "This phone needs iOS 16.4 or newer for that." : "This browser can’t do that."}</p>}
      <p role="status" className={said ? "mt-2 font-bold" : ""}>{said}</p>
      {wrong && <p role="alert" className="mt-2 font-bold text-danger-text wrap-anywhere">{wrong}</p>}
      <details className="mt-1">
        <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">When does it ring?</summary>
        <p className="pb-2">When you are next or it is your turn, when somebody asks you for a hold or answers yours, when a hold ends, when the doors are about to close on a card kept for you, when somebody in your group sets or changes where you meet, and for new messages about a show. From the day before a show to its last day, and not at night. The locked screen never shows a name, a card or a value.</p>
      </details>
    </section>
  );
}
