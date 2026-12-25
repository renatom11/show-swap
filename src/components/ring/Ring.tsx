"use client";
// One line and one button where it makes sense: after taking a number, after asking for a hold, and for a vendor when somebody waits for an
// answer. Never on its own: the page puts it there only then. Afterwards the same place says how it is. The switch is on the alerts page.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import Link from "@/components/Link";
import { cx } from "../cx";
import { sayNo, turnOn, useSaidNo, useWay } from "./phone";

const SAYS = {
  line: { ask: "Phone in your pocket? It can ring when it is your turn.", on: "Your phone rings when it is your turn, also when it is locked." },
  hold: { ask: "Phone in your pocket? It can ring when they answer.", on: "Your phone rings when they answer, also when it is locked." },
  table: { ask: "Your phone can ring when somebody asks for a hold, writes to you or takes a number.", on: "" },
  inbox: { ask: "At a show, your phone can ring when somebody writes to you.", on: "" },
} as const;
const LOOK = "so look now and then.";

export function Ring({ who, why, className }: { who: number; why: keyof typeof SAYS; className?: string }) {
  const way = useWay(who), no = useSaidNo(), [busy, setBusy] = useState(false), [wrong, setWrong] = useState(""), [asked, setAsked] = useState(false);
  // Where a page says that a turn shows on it, it also has to say that this alone does not ring.
  const say = (text: string) => (why === "line" ? <p className={cx("leading-snug", className)} data-ring={way}>{text}</p> : null);
  if (way === "wait") return null;
  if (way === "on") return SAYS[why].on ? <p role={asked ? "status" : undefined} className={cx("leading-snug", className)} data-ring="on"><b>{SAYS[why].on}</b> Keep the sound on. <Link href="/alerts#ring" className="font-bold underline underline-offset-4">Try it or turn it off</Link></p> : null;
  if (no && !asked) return say(`This phone does not ring by itself, ${LOOK}`);
  if (way === "none") return say(`ShowSwap can’t ring on this phone, ${LOOK}`);
  if (way === "old") return say(`This phone needs iOS 16.4 or newer to ring, ${LOOK}`);
  if (way === "denied") return asked || why === "line" ? <p role={asked ? "status" : undefined} className={cx("leading-snug", className)} data-ring="denied">Your browser does not let ShowSwap ring, {LOOK} You can change that in its settings for this site.</p> : null;
  const never = <Button variant="ghost" size="sm" className="min-h-11!" onClick={sayNo}>No thanks</Button>;
  if (way === "home") {
    return (
      <div className={cx("leading-snug", className)} data-ring="home">
        <p><b>{SAYS[why].ask}</b> On an iPhone or iPad only from the Home Screen:</p>
        <HomeSteps />
        {why === "line" && <p className="mt-1">Until then it does not ring, {LOOK}</p>}
        <div className="mt-1 -ml-3">{never}</div>
      </div>
    );
  }
  const on = async () => { setBusy(true); setAsked(true); setWrong(await turnOn(who)); setBusy(false); };
  return (
    <div className={cx("leading-snug", className)} data-ring="ask">
      <p>{SAYS[why].ask}{why === "line" && " Without that, look now and then."}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" className="min-h-11!" disabled={busy} onClick={on}>{busy ? "One moment…" : "Ring my phone"}</Button>
        {!busy && never}
      </div>
      {wrong && <p role="alert" className="mt-2 font-bold text-danger-text wrap-anywhere">{wrong}</p>}
    </div>
  );
}
/** Safari keeps Share behind the three dots since iOS 26. */
export function HomeSteps() {
  return (
    <ol className="mt-1 list-decimal space-y-1 pl-6">
      <li>Tap Share (it may be behind “…”), then “Add to Home Screen”.</li>
      <li>Open ShowSwap from there, sign in if it asks, and tap “Ring my phone”.</li>
    </ol>
  );
}
