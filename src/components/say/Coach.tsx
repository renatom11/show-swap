"use client";
// What somebody can say about one card at one table, large enough to read on the way there. Nothing in it is sent, kept or counted.
import { useEffect, useId, useRef, useState, type ComponentType } from "react";
import { MANNERS, WORDS, coach } from "@/lib/say/coach";
import type { SayCard } from "@/lib/say/card";
import { useAwake } from "../awake";
import { useLate } from "../over";
import { Button } from "../ui";
import type { PracticeProps } from "./Practice";

export interface CoachProps {
  card: SayCard | null;
  live: boolean;
  slug: string;
  /** From the saved copy of a show. Otherwise it is fetched. */
  practice?: ComponentType<PracticeProps>;
  onClose: () => void;
}
const load = () => import("@/components/say/Practice").then((m) => m.Practice as ComponentType<PracticeProps>);

export function Coach({ card, live, slug, practice, onClose }: CoachProps) {
  const box = useRef<HTMLDialogElement>(null), top = useRef<HTMLHeadingElement>(null), id = useId();
  const [trying, setTrying] = useState(false);
  const { got, lost } = useLate(trying && !practice, slug, load), Practice = practice ?? got;
  // A tap ahead of whoever wants to try it.
  useEffect(() => { if (!practice) load().catch(() => {}); }, [practice]);
  useAwake();
  useEffect(() => {
    // Closed, a keyboard is back on the link it came from.
    const from = document.activeElement, d = box.current;
    if (d && !d.open) d.showModal();
    return () => { d?.close(); if (from instanceof HTMLElement && from.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => { document.documentElement.dataset.quiet = ""; return () => { delete document.documentElement.dataset.quiet; }; }, []);
  useEffect(() => { if (!trying) { box.current?.scrollTo(0, 0); top.current?.focus({ preventScroll: true }); } }, [trying]);
  const said = coach(card, live);
  return (
    <dialog
      ref={box} aria-labelledby={`${id}t`} onCancel={(e) => { e.preventDefault(); if (trying) setTrying(false); else onClose(); }}
      className="on-surface mx-auto my-0 h-dvh max-h-none w-full max-w-none overflow-x-hidden overflow-y-auto overscroll-contain bg-surface p-0 backdrop:bg-black/70 md:my-auto md:h-auto md:max-h-[92dvh] md:max-w-xl md:rounded-xl" data-say={trying ? "practice" : "coach"}
    >
      <div className="flex min-h-full flex-col">
        <div className="felt sticky top-0 z-10 flex flex-wrap items-center gap-x-3 px-4 pt-[max(0.25rem,env(safe-area-inset-top))] pb-1">
          <h2 ref={top} id={`${id}t`} tabIndex={-1} className="type-title min-w-0 flex-1 basis-[min-content] text-xl wrap-break-word leading-tight outline-none">{trying ? "Just practice" : "What do I say?"}</h2>
          <button type="button" onClick={() => (trying ? setTrying(false) : onClose())} className="min-h-12 shrink-0 px-1 font-bold underline underline-offset-4">{trying ? "Back" : "Close"}</button>
        </div>
        {trying && Practice ? <Practice onDone={() => setTrying(false)} /> : (
          <>
            <div className="flex-1 px-4 pt-2 pb-3">
              {!said ? <p className="text-lg font-bold">This card is no longer available.</p> : (
                <>
                  {said.first.map((f) => <p key={f} className="mt-1 mb-2 rounded-lg bg-sunken px-3 py-2 leading-snug font-bold">{f}</p>)}
                  <ol className="divide-y divide-line">
                    {said.lines.map((l) => (
                      <li key={l.when} className="py-2">
                        <h3 className="text-sm leading-tight font-bold text-muted">{l.when}</h3>
                        <p className="text-lg leading-snug font-bold wrap-anywhere">“{l.say}”</p>
                        {l.note && <p className="mt-0.5 text-sm leading-snug text-muted">{l.note}</p>}
                      </li>
                    ))}
                  </ol>
                  <p className="border-t border-line pt-2 text-sm leading-snug text-muted">{MANNERS}</p>
                  {said.words.length > 0 && (
                    <details className="group mt-1" onToggle={(e) => { if (e.currentTarget.open) box.current?.scrollTo(0, box.current.scrollHeight); }} data-say-words>
                      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 leading-snug [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0"><b>Words you may hear:</b> {said.words.map((w) => WORDS[w][0]).join(", ")}</span>
                        <span aria-hidden="true" className="text-xl leading-none transition-transform group-open:rotate-180 motion-reduce:transition-none">⌄</span>
                      </summary>
                      <dl className="space-y-1.5 pb-2 leading-snug">{said.words.map((w) => <div key={w}><dt className="mr-1 inline-block font-bold first-letter:uppercase">{WORDS[w][0]}:</dt><dd className="inline">{WORDS[w][1]}</dd></div>)}</dl>
                    </details>
                  )}
                </>
              )}
            </div>
            <div className="sticky bottom-0 border-t border-line bg-surface px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              <Button size="lg" block onClick={() => setTrying(true)}>Try it once first</Button>
              {trying && <p role="status" className="mt-1 text-center text-sm font-bold">{lost ? "This needs signal the first time. Try again in a moment." : "Opening…"}</p>}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
