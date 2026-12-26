"use client";
import { useState, useSyncExternalStore } from "react";
import type { MyNumber } from "@/lib/line/words";
import { aloud } from "../aloud";
import { Button } from "../ui/Button";
import { tell, useLine } from "./kept";
import { asksFor, sayNo, setUnheard } from "./unheardDay";

const PLAIN = "min-h-11 text-left font-bold underline decoration-2 underline-offset-4";
/** The other tab of the same phone, where the screen between two people may be open. */
const watch = (l: () => void) => { window.addEventListener("storage", l); return () => window.removeEventListener("storage", l); };
/**
 * One line under their number. Never on by itself, unless they said it at another number today. Whoever said "I do not hear well" on this phone
 * today is asked, once for each number: what the table learns is theirs to say.
 */
export function Unheard({ who, n }: { who: number; n: MyNumber }) {
  const slug = useLine(who).kept?.slug, [wrong, setWrong] = useState(""), [busy, setBusy] = useState(false), on = n.unheard === true, asks = useSyncExternalStore(watch, () => asksFor(n.id), () => false);
  const [no, setNo] = useState(0);
  const send = async () => {
    if (!slug) return;
    setBusy(true);
    setUnheard(who, n.id, !on);
    if (on) sayNo(n.id);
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
        : asks && no !== n.id ? (
          <div role="group" aria-labelledby="unheard-asks" className="border-y border-line py-2" data-unheard-asks>
            <p id="unheard-asks" className="text-lg leading-snug font-bold">Shall the table know that you can’t hear them call?</p>
            <p>They then look for your phone. They see it with your number, never your name.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button disabled={busy} onClick={send}>Yes</Button>
              <Button variant="secondary" disabled={busy} onClick={() => { sayNo(n.id); setNo(n.id); setWrong(""); aloud("The table does not know. You can still say it here.", "unheard"); }}>No</Button>
            </div>
          </div>
        ) : <><button type="button" disabled={busy} onClick={send} className={PLAIN}>I can’t hear you call</button><p className="text-sm">The table then looks for your phone. They see it with your number, never your name.</p></>}
      {wrong && <p role="alert" className="font-bold text-danger-text">{wrong}</p>}
    </div>
  );
}
