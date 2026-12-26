"use client";
import { useState } from "react";
import type { MyNumber } from "@/lib/line/words";
import { aloud } from "../aloud";
import { tell, useLine } from "./kept";
import { setUnheard } from "./unheardDay";

const PLAIN = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";
/** One line under their number. Never on by itself, unless they said it at another number today. */
export function Unheard({ who, n }: { who: number; n: MyNumber }) {
  const slug = useLine(who).kept?.slug, [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false), on = n.unheard === true;
  const send = async () => {
    if (!slug) return;
    setBusy(true);
    setUnheard(who, n.id, !on);
    const w = await tell(who, slug, n.id, "unheard", on ? 0 : 1);
    // It is as it was, on the phone as well.
    if (w) setUnheard(who, n.id, on);
    setWrong(w);
    setBusy(false);
    aloud(w ? "" : on ? "Taken off. The table calls your number." : "The table knows that you can’t hear them call.", "unheard");
  };
  return (
    <div id="unheard" className="mt-2 leading-snug" data-unheard={on ? "on" : "off"}>
      {on
        ? <p className="flex flex-wrap items-center gap-x-4"><span>The table knows that you can’t hear them call.</span><button type="button" disabled={busy} onClick={send} className={PLAIN}>Take it off</button></p>
        : <><button type="button" disabled={busy} onClick={send} className={PLAIN}>I can’t hear you call</button><p className="text-sm">The table then looks for your phone. They see it with your number, never your name.</p></>}
      {wrong && <p role="alert" className="font-bold text-danger-text">{wrong}</p>}
    </div>
  );
}
