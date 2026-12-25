"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { SayAloud } from "@/components/aloud";
import { SubmitButton } from "@/components/ui";
import type { FormState } from "../../../cards/_lib/options";
import { saveToWalkAction } from "./actions";

let added = 0;
const listeners = new Set<() => void>();
const listen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function put(card: number): void { added = card; for (const l of listeners) l(); }

/** The button is far down the page, and what it changes stands at the top (JustAdded). */
export function PutOnWalk({ card, title }: { card: number; title: string }) {
  const act = async (prev: FormState, form: FormData) => {
    const r = await saveToWalkAction(card, true, prev, form);
    if (r.error) return r;
    put(card);
    return {};
  };
  return <ActionForm action={act}><SubmitButton variant="ghost" size="sm" className="-ml-3 min-h-11!" pendingLabel="Adding…">Put on this walk<span className="sr-only">: {title}</span></SubmitButton></ActionForm>;
}

/** "B18 is on your walk now, stop 2", until they leave the page. */
export function JustAdded({ stops }: { stops: { number: number; booth: string; name: string; cards: number[] }[] }) {
  const card = useSyncExternalStore(listen, () => added, () => 0), stop = card ? stops.find((s) => s.cards.includes(card)) : undefined;
  useEffect(() => () => { added = 0; }, []);
  if (!stop) return null;
  const text = `${stop.booth || stop.name} is on your walk now, stop ${stop.number}`;
  return <div id="just-added" className="mb-4 rounded-lg bg-sale-bg px-4 py-2.5 font-bold text-sale-fg wrap-anywhere" data-just-added><SayAloud text={`${text}.`} at="just-added" /><p>{text}.</p></div>;
}
