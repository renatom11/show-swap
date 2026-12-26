"use client";
// "Undo", right after cards were taken out. Outside the list of the case: with its last card out there is no list on the page any more.
import { useState, useSyncExternalStore, useTransition } from "react";
import { aloud } from "@/components/aloud";
import { Notice } from "@/components/ui";
import { cx } from "@/components/cx";
import { at } from "../_lib/caseSays";
import { backIntoCaseAction } from "../actions";

/** `cards`: in My cards, what can be put back. None: they are back. `also`: what "Undo" does not bring back. */
interface Taken { showId: number; cards: number[]; /** The card to go on from once it is read. */ near?: number; text: string; also: string; at: number }
const WHILE_MS = 120_000;
let taken: Taken | null = null;
const listeners = new Set<() => void>();
export function setTaken(to: Omit<Taken, "at"> | null): void {
  if (!to && !taken) return;
  taken = to && { ...to, at: Date.now() };
  for (const l of listeners) l();
}
const watch = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Not when they come back to the page later. */
export const useTaken = (showId: number): Taken | null => useSyncExternalStore(watch, () => (taken?.showId === showId && Date.now() - taken.at < WHILE_MS ? taken : null), () => null);

const LINK = "min-h-11 shrink-0 underline decoration-2 underline-offset-4";
export function JustTaken({ showId, className }: { showId: number; className?: string }) {
  const t = useTaken(showId), [pending, start] = useTransition(), [error, setError] = useState("");
  if (!t) return null;
  const undo = () => start(async () => {
    try {
      const r = await backIntoCaseAction(showId, t.cards);
      if (r.ok) setTaken({ showId, cards: [], near: t.cards[0], text: `${r.message}${t.also && ` ${t.also}`}`, also: "" });
      setError(r.ok ? "" : r.message);
      aloud(r.ok ? `${r.message}.`.replace(/\.\.$/, ".") : r.message, r.ok ? at.tick(t.cards[0]) : at.undoTaken);
    } catch { const no = "Could not reach ShowSwap, so nothing was put back. Check your connection and try again."; setError(no); aloud(no, at.undoTaken); }
  });
  return (
    <Notice quiet tone={error ? "error" : "success"} className={cx("pb-1! leading-snug shadow-case", className)}>
      <span className="wrap-anywhere" data-just-taken>{error || t.text}</span>
      <span className="flex flex-wrap items-center gap-x-6">
        {t.cards.length > 0 && <button id={at.undoTaken} type="button" disabled={pending} className={`${LINK} font-bold`} onClick={undo}>{pending ? "One moment…" : "Undo"}</button>}
        <button type="button" className={LINK} onClick={() => { setError(""); setTaken(null); aloud("", at.tick(t.near ?? t.cards[0] ?? 0)); }}>Dismiss</button>
      </span>
    </Notice>
  );
}
