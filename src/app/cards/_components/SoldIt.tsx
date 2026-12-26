"use client";

import { useState, useTransition } from "react";
import { noteSold, notSold, type Bought } from "@/components/told/Got";
import { Button, Input } from "@/components/ui";
import type { Went } from "@/lib/data";
import { oneFewerAction, soldItAction, undoSoldAction, type SoldAsk } from "../actions";
import type { ActionResult } from "../_lib/options";

const OFFLINE: ActionResult = { ok: false, message: "Could not reach ShowSwap. Check your connection and try again." };

/** Inside "Change": it was sold, between two shows or at one. Who has it and for how much is asked nowhere. */
export function SoldIt({ card, who, onDone }: { card: { id: number; name: string; quantity: number; went?: Went; bought?: Bought }; who: number; onDone: (r: ActionResult) => void }) {
  const [n, setN] = useState("1");
  const [ask, setAsk] = useState<SoldAsk | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const gone = Boolean(card.went?.as), several = card.quantity > 1;
  const sell = (sure: boolean, hold?: number) => start(async () => {
    const r = await soldItAction(card.id, several ? Number(n) : 1, card.quantity, sure, hold).catch(() => OFFLINE as Awaited<ReturnType<typeof soldItAction>>);
    setAsk(r.ask ?? null);
    setError(r.ok || r.ask ? "" : r.message);
    if (!r.ok) return;
    // Out of a case it is a vendor's sale, and those are asked nothing: `ask` was the question about the case.
    const { bought } = card, at = bought && !ask ? noteSold(who, bought, r.sold!.n) : null;
    onDone({ ...r, message: `${card.name}: ${r.message.toLowerCase()}`, ...(bought && at && { again: { tap: bought.tap, slug: bought.slug, at } }) });
  });
  const fewer = () => start(async () => {
    const r = await oneFewerAction(card.id, card.quantity).catch(() => OFFLINE);
    if (r.ok) onDone({ ...r, message: `${card.name}: ${r.message}` }); else setError(r.message);
  });
  return (
    <div className="border-t border-line pt-3 md:col-span-3">
      {!gone && !ask && (
        <div className="flex flex-wrap items-end gap-2">
          {several && <Input label="How many?" type="number" inputMode="numeric" min={1} max={card.quantity} value={n} onChange={(e) => setN(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); sell(false); } }} className="w-28" />}
          <Button variant="secondary" disabled={pending} onClick={() => sell(false)}>{pending ? "One moment…" : "Sold it"}</Button>
          {several && <Button variant="secondary" className="h-auto! min-h-11 whitespace-normal" disabled={pending} onClick={fewer}>One fewer, not sold here</Button>}
        </div>
      )}
      {ask && (
        <div role="group" aria-label={ask.question}>
          <p className="font-bold wrap-anywhere">{ask.question}</p>
          {ask.effect && <p className="mt-1 text-sm">{ask.effect}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {ask.who.map((w) => <Button key={w.id} size="sm" className="wrap-anywhere" disabled={pending} onClick={() => sell(true, w.id)}>{w.name}</Button>)}
            <Button size="sm" variant={ask.who.length ? "secondary" : "primary"} disabled={pending} onClick={() => sell(true)}>{ask.who.length ? "Somebody else" : "Yes, sold"}</Button>
            <Button size="sm" variant="secondary" autoFocus onClick={() => setAsk(null)}>Not sold</Button>
          </div>
        </div>
      )}
      {Boolean(card.went?.sold) && !ask && <p className="flex flex-wrap items-center gap-x-3">{gone ? "You marked it sold." : "Was one not sold after all?"} <UndoSold id={card.id} n={1} onDone={(r) => { if (r.ok && card.bought) notSold(who, card.bought, (card.went?.sold ?? 1) - 1); onDone(r); }} /></p>}
      {error && <p role="alert" className="mt-2 font-bold text-danger-text">{error}</p>}
    </div>
  );
}

export function UndoSold({ id, n, onDone }: { id: number; n: number; onDone: (r: ActionResult) => void }) {
  const [pending, start] = useTransition();
  return <button type="button" disabled={pending} className="min-h-11 shrink-0 font-bold underline decoration-2 underline-offset-4" onClick={() => start(async () => onDone(await undoSoldAction(id, n).catch(() => OFFLINE)))}>Undo</button>;
}
