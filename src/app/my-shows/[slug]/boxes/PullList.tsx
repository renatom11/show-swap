"use client";
// Several cards for one person: in the order in which they lie, so that one pass through the boxes is enough.
import { useState } from "react";
import { cx } from "@/components/cx";
import { PlaceText } from "@/components/boxes/PlaceText";
import type { BoxPull } from "@/lib/data";
import { newId, useBoxes, type Plan } from "./outbox";

export function PullList({ pull, plan, slug, title, className }: { pull: BoxPull; plan: Plan; slug: string; title?: string; className?: string }) {
  const { say } = useBoxes(plan, slug);
  const [out, setOut] = useState<ReadonlyMap<number, boolean>>(new Map());
  const { items, rest } = pull;
  const mark = (id: number, ok: boolean, box: string) => {
    const next = new Map(out);
    // A second tap takes back what it looks like here; the box has learned from the first.
    if (out.has(id)) next.delete(id);
    else { next.set(id, ok); say?.({ op: "check", key: box, check: { id: newId(), card: id, ok } }); }
    setOut(next);
  };
  const several = items.length > 1;
  // Fourteen cards of one set lie between the same two others: the place is said once.
  const spots: { place: BoxPull["items"][number]["place"]; cards: BoxPull["items"] }[] = [];
  for (const i of items) {
    const last = spots.at(-1), a = last?.place, p = i.place;
    if (last && a && a.box === p.box && a.row === p.row && a.after === p.after && a.before === p.before && a.part === p.part) last.cards.push(i);
    else spots.push({ place: p, cards: [i] });
  }
  return (
    <section aria-label="Where they are" className={cx("overflow-hidden rounded-xl border-2 border-line-strong bg-surface", className)} data-pull>
      <h2 className="type-title border-b border-line px-3 py-2.5 text-lg md:px-4">{title ?? (several ? `Pull these ${items.length} in one pass` : "Where it is")}</h2>
      <ol className="divide-y divide-line">
        {spots.map(({ place, cards }) => (
          <li key={cards[0].card_id} className="px-3 py-2.5 md:px-4">
            <PlaceText place={place} />
            <ul className="mt-1">
              {cards.map(({ card_id, title: name }) => {
                const got = out.get(card_id);
                return (
                  <li key={card_id} className="flex items-center gap-2" data-pull-card>
                    <button type="button" role="checkbox" aria-checked={got === true} aria-label={`Got it: ${name}`} onClick={() => mark(card_id, true, place.box)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left">
                      <span aria-hidden="true" className={cx("flex size-7 shrink-0 items-center justify-center rounded border-2 text-lg leading-none font-bold", got ? "border-primary bg-primary text-on-primary" : "border-line-strong")}>{got && "✓"}</span>
                      <span className={cx("min-w-0 leading-snug wrap-anywhere", got !== undefined && "opacity-60")}>{name}{got === false && ". Noted: it wasn’t there"}</span>
                    </button>
                    {got === undefined && <button type="button" onClick={() => mark(card_id, false, place.box)} className="min-h-12 max-w-20 shrink-0 text-right text-sm leading-tight font-bold underline decoration-line-strong decoration-2 underline-offset-4">Not there<span className="sr-only">: {name}</span></button>}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      {rest.length > 0 && <p className="border-t border-line px-3 py-2.5 text-sm leading-snug wrap-anywhere md:px-4">{rest.map((r) => `${r.title}: ${r.why.charAt(0).toLowerCase()}${r.why.slice(1)}`).join(". ")}.</p>}
    </section>
  );
}
