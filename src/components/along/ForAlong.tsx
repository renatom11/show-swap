"use client";
// Under a card that a friend at home is looking for: one tap for what happened, and what came back. For the walk, the saved walk and the
// friend's page. The tap counts at once and is sent when there is signal (./tells).
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { saidOf, type AlongSays, type Carried } from "@/lib/along/words";
import { onSent, tell, tellKey, useTells } from "./tells";

const LATER = "No signal. This goes by itself as soon as there is some.";
const BIG = new Set(["yes", "call", "declined"]);

/** `saved`: under the copy on the phone, which knows nothing of what was sent. Once something gets through there is signal for the real page. */
export function ForAlong({ who, base, card, carried, saved }: { who: number; base: string; card: number; carried: Carried[]; saved?: boolean }) {
  const router = useRouter(), tells = useTells(who);
  useEffect(() => onSent(() => { if (saved) location.reload(); else router.refresh(); }), [router, saved]);
  return carried.map((c) => {
    const key = tellKey({ list: c.list, card, row: c.row }), going = tells.says(key), trouble = tells.trouble(key), { name, state } = c;
    const say = (says: AlongSays, label: string, variant: "primary" | "secondary" | "ghost" = "secondary") => (
      <Button key={says} variant={variant} className={says === "undo" ? "-ml-5" : undefined} onClick={() => tell(who, base, { list: c.list, row: c.row, card, says })}>{label}</Button>
    );
    const said = saidOf(c);
    return (
      <div key={c.list} className="mt-2" data-along={state}>
        {trouble && !going && <p role="alert" className="mb-2 rounded-lg bg-sold-bg px-3 py-2 font-bold text-sold-fg">{trouble}</p>}
        <div role="status">
          {going ? <p className="font-bold">{tells.lost ? `${LATER}${going === "ask" ? " In a hurry? Call or text." : ""}` : going === "ask" ? `Asking ${name}…` : "One moment…"}</p>
            : said && <p className={BIG.has(state) ? "rounded-lg bg-sunken px-3 py-2 text-lg leading-snug font-bold wrap-anywhere" : "font-bold wrap-anywhere"}>{said}</p>}
        </div>
        {going ? <div className="mt-1 flex flex-wrap gap-2">{going !== "undo" && say("undo", "Take it back", "ghost")}{going === "ask" && tells.lost && say("got", `Got it for ${name}`)}</div> : (
          <div className="mt-2 flex flex-wrap gap-2 empty:hidden">
            {state === "look" && <>{say("ask", `Found it, ask ${name}`, "primary")}{say("no", `Not what ${name} wants`)}{say("got", `Got it for ${name}`)}</>}
            {state === "asked" && <>{say("got", `Got it for ${name}`)}{say("no", "Not this one after all", "ghost")}</>}
            {(state === "yes" || state === "call") && <>{say("got", `Got it for ${name}`, "primary")}{say("no", "Did not get it")}</>}
            {(state === "no" || state === "got") && say("undo", "Change", "ghost")}
          </div>
        )}
      </div>
    );
  });
}
