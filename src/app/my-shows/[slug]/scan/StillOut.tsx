"use client";
import { useState } from "react";
import { cardGradeLine, plural } from "@/components/format";
import { Button } from "@/components/ui";
import type { LastKnown, PackDo } from "@/lib/data";
import type { OutSlab } from "./out";

export interface StillOutProps {
  slabs: OutSlab[];
  last: Record<number, LastKnown>;
  slug: string;
  onDo: (cardId: number, what: PackDo) => void;
  /** Opens the camera. Left out where it is open already. */
  onLook?: () => void;
}
/** Before they leave the hall: which slabs, when each was last known to be there, and what can be done about it. */
export function StillOut({ slabs, last, slug, onDo, onLook }: StillOutProps) {
  const [offline, setOffline] = useState(false);
  if (!slabs.length) return null;
  return (
    <section id="still-out" aria-labelledby="still-out-title" className="mt-7 scroll-mt-24 rounded-xl border-2 border-ink bg-surface">
      <div className="p-3">
        <h2 id="still-out-title" className="type-title text-xl">{plural(slabs.length, "slab")} from your case {slabs.length === 1 ? "is" : "are"} not back in the box yet</h2>
        <p className="mt-1 text-sm text-muted">Look before you leave the hall: under the table cloth, behind the case, in the bag.</p>
        {onLook && <Button variant="secondary" size="sm" className="mt-2" onClick={onLook}>Look again with the camera</Button>}
      </div>
      <ul className="divide-y-2 divide-line border-t-2 border-line">
        {slabs.map((c) => (
          <li key={c.card_id} className="p-3">
            <p className="leading-tight font-bold wrap-anywhere">{c.name} <span className="type-number text-muted">{cardGradeLine(c)}</span></p>
            {last[c.card_id] && <p className="mt-0.5 leading-snug">Last known {last[c.card_id].words}</p>}
            {c.promised.length > 0 && <p className="mt-0.5 text-sm font-bold wrap-anywhere">Promised to {c.promised.join(" and ")}. Did they come by?</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button size="sm" className="min-h-12!" onClick={() => onDo(c.card_id, "back")}>In the box<span className="sr-only">: {c.name}</span></Button>
              <Button size="sm" variant="secondary" className="min-h-12!" onClick={() => onDo(c.card_id, "sold")}>Sold<span className="sr-only">: {c.name}</span></Button>
              {c.cert && (
                <a
                  href={`/cards/${c.card_id}/missing?show=${slug}`} onClick={(e) => { if (!navigator.onLine) { e.preventDefault(); setOffline(true); } }}
                  className="inline-flex min-h-12 items-center px-2 font-bold underline decoration-2 underline-offset-4"
                >
                  I can’t find it<span className="sr-only">: {c.name}</span>
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      {offline && <p role="status" className="border-t-2 border-line p-3 text-sm font-bold">No signal. A notice goes up when this phone is online again: open the card in My cards then.</p>}
    </section>
  );
}
