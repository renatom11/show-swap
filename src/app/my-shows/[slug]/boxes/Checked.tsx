"use client";
// "Found it", "It wasn't there": how a box learns that it is out of order.
import { useState } from "react";
import Link from "@/components/Link";
import { Button } from "@/components/ui";
import { outOfOrder } from "@/lib/boxes/layout";
import type { Box } from "@/lib/boxes/types";
import { newId, type useBoxes } from "./outbox";

type Say = ReturnType<typeof useBoxes>["say"];
export const unsorted = (b: Box): Box => ({ ...b, was: b.sort === "none" ? b.was : b.sort, sort: "none" });
export const sortedAgain = (b: Box): Box => ({ ...b, sort: b.was ?? b.sort, was: null });

/** The box was wrong several times: an offer, once, where it was noticed. */
export function OutOfOrder({ box, say }: { box: Box; say: Say }) {
  return (
    <div role="group" aria-label={`${box.name} may be out of order`} className="mt-2 rounded-lg bg-reserved-bg p-3 text-reserved-fg" data-shaky>
      <p className="font-bold">Several cards were not where they should be. {box.name} is probably out of order.</p>
      <div className="mt-2 flex flex-wrap gap-2 text-ink">
        <Button size="sm" variant="secondary" onClick={() => say?.({ op: "save", box: unsorted(box) })}>Treat it as not sorted</Button>
        <Button size="sm" variant="secondary" onClick={() => say?.({ op: "save", box, fresh: true })}>It is in order</Button>
      </div>
    </div>
  );
}

/** Two buttons, and then one line. `card` is the card's own id: the same card at the next show is the same card. */
export function Checked({ box, card, name, slab, say, latest, onTold }: { box: Box; card: number; name: string; /** A slab has a number, so others can look out for it. */ slab: boolean; say: Say; /** The last one that was answered: the offer to sort it out stands there, and only there. */ latest: boolean; onTold: () => void }) {
  const [told, setTold] = useState<boolean | null>(null);
  const tell = (ok: boolean) => { setTold(ok); onTold(); say?.({ op: "check", key: box.key, check: { id: newId(), card, ok } }); };
  if (told === null) {
    return (
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" className="min-h-11!" onClick={() => tell(true)}>Found it<span className="sr-only">: {name}</span></Button>
        <Button size="sm" variant="ghost" className="min-h-11!" onClick={() => tell(false)}>It wasn’t there<span className="sr-only">: {name}</span></Button>
      </div>
    );
  }
  return (
    <div aria-live="polite">
      <p className="mt-2 text-sm">{told ? "Good." : box.sort === "none" ? "Noted. It may have sold without being marked." : "Try ten cards either way: most cards that went back wrong are close. Or it sold and nobody marked it."}</p>
      {!told && slab && <p><Link href={`/cards/${card}/missing`} prefetch={false} className="inline-flex min-h-11 items-center text-sm font-bold underline decoration-2 underline-offset-4">Still can’t find this slab?</Link></p>}
      {!told && latest && outOfOrder(box) && <OutOfOrder box={box} say={say} />}
    </div>
  );
}
