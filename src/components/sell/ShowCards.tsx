"use client";
// The screen that is turned round to a vendor. It has the cards meant for that table and nothing else: no list, no totals, no other table.
// Turned back, it asks the one thing that matters: which of them were sold.
import { useEffect, useRef, useState } from "react";
import { CardFace } from "@/components/CardFace";
import { cardGradeLine, cardSetLine, formatPrice, plural } from "@/components/format";
import { Button } from "@/components/ui";
import { figureSays } from "@/lib/pricing/types";
import { ON_TOP, type SellCard } from "@/lib/sell/plan";

export interface ShowCardsProps {
  vendor: string;
  cards: SellCard[];
  /** Those they may see at once. None: they said nothing about any of them, and the best are on top. */
  first?: readonly string[];
  /** Back to the round. Nothing was sold, or nothing is said about it. */
  onClose: () => void;
  onSold: (things: { key: string; n: number }[]) => void;
  /** They were there and sold nothing. */
  onNothing: () => void;
}
export function ShowCards({ vendor, cards, first = [], onClose, onSold, onNothing }: ShowCardsProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [part, setPart] = useState<"show" | "sold">("show");
  const [all, setAll] = useState(false);
  const [took, setTook] = useState<ReadonlyMap<string, number>>(new Map());
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); return () => d?.close(); }, []);
  useEffect(() => { ref.current?.scrollTo(0, 0); }, [part]);
  const chosen = cards.filter((c) => first.includes(c.key)), some = chosen.length ? chosen : cards.slice(0, ON_TOP);
  // What was shown first stays on top.
  const shown = all ? [...some, ...cards.filter((c) => !some.includes(c))] : some;
  const tick = (c: SellCard) => setTook((t) => { const n = new Map(t); if (!n.delete(c.key)) n.set(c.key, c.count); return n; });
  const n = [...took.values()].reduce((a, b) => a + b, 0);
  return (
    <dialog ref={ref} aria-label={part === "show" ? `Cards for ${vendor}` : "What did they buy?"} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-bg p-0 text-ink" data-sell-screen={part}>
      {part === "show" ? (
        <div className="mx-auto flex min-h-full max-w-3xl flex-col px-4 pt-5 md:px-6">
          <h2 className="type-display text-2xl wrap-anywhere md:text-3xl">For {vendor}</h2>
          <ul className="mt-4 divide-y-2 divide-line border-y-2 border-line">
            {shown.map((c) => (
              <li key={c.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                {c.face && <div className="w-20 shrink-0 md:w-28"><CardFace card={c.face} compact /></div>}
                <div className="min-w-0 flex-1 basis-40">
                  <p className="type-title text-2xl leading-tight wrap-anywhere md:text-3xl">{c.count > 1 && `${c.count} × `}{c.name}</p>
                  {c.face && cardSetLine(c.face) && <p className="mt-1 text-lg leading-snug wrap-anywhere">{cardSetLine(c.face)}</p>}
                  {c.face && cardGradeLine(c.face) && <p className="type-number mt-1 text-xl">{cardGradeLine(c.face)}</p>}
                  {c.face && (c.value
                    ? <p className="mt-1.5 text-lg leading-snug"><b className="type-number text-2xl">{formatPrice(c.value.cents)}</b> {figureSays(c.value)}</p>
                    : <p className="mt-1.5 text-muted">No market value yet</p>)}
                </div>
              </li>
            ))}
          </ul>
          {cards.length > shown.length && <Button variant="secondary" className="mt-4 self-start" onClick={() => setAll(true)}>{chosen.length ? `Show the other${cards.length - shown.length === 1 ? "" : "s"} too` : `${cards.length - shown.length} more`}</Button>}
          <p className="mt-4 text-sm text-muted">These values are a reference, not an asking price. Agree a price between you.</p>
          <div className="sticky bottom-0 mt-auto -mx-4 border-t border-line bg-bg px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:-mx-6 md:px-6">
            <Button block size="lg" onClick={() => setPart("sold")}>Done</Button>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex min-h-full max-w-2xl flex-col px-4 pt-5 md:px-6">
          <h2 className="type-display text-2xl wrap-anywhere md:text-3xl">What did they buy?</h2>
          <p className="mt-2">Tick what you sold. It leaves My cards, and you can undo that.</p>
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {cards.map((c) => (
              <li key={c.key} className="px-4">
                <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                  <input type="checkbox" className="size-6 shrink-0 accent-primary" checked={took.has(c.key)} onChange={() => tick(c)} />
                  <span className="min-w-0 leading-snug wrap-anywhere"><b>{c.name}</b>{c.face && cardGradeLine(c.face) && ` ${cardGradeLine(c.face)}`}{c.face && <span className="block text-sm text-muted">{cardSetLine(c.face)}</span>}</span>
                </label>
                {c.count > 1 && took.has(c.key) && (
                  <label className="mb-3 flex flex-wrap items-center gap-2 pl-9">How many?
                    <select className="h-11 rounded-lg border-2 border-line-strong bg-surface px-2 text-base" value={took.get(c.key)} onChange={(e) => setTook(new Map(took).set(c.key, Number(e.target.value)))}>
                      {Array.from({ length: Math.min(c.count, 200) }, (_, i) => <option key={i} value={i + 1}>{i + 1 === c.count ? `All ${c.count}` : i + 1}</option>)}
                    </select>
                  </label>
                )}
              </li>
            ))}
          </ul>
          <div className="sticky bottom-0 mt-auto -mx-4 space-y-2 border-t border-line bg-bg px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:-mx-6 md:px-6">
            {n > 0 ? <Button block size="lg" onClick={() => onSold([...took].map(([key, m]) => ({ key, n: m })))}>I sold {n === 1 ? "this one" : `these ${n}`}</Button>
              : <Button block size="lg" onClick={onNothing}>They bought nothing</Button>}
            <div className="flex flex-wrap justify-between gap-x-4">
              <Button variant="ghost" size="sm" className="min-h-11!" onClick={() => setPart("show")}>Show {plural(shown.length, "card")} again</Button>
              <Button variant="ghost" size="sm" className="min-h-11!" onClick={onClose}>Back to my round</Button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
