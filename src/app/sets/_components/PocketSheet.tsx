"use client";

import Link from "@/components/Link";
import { useRef, useState, useTransition, type MouseEvent, type ReactNode } from "react";
import { aloud } from "@/components/aloud";
import { Button, Notice } from "@/components/ui";
import { slotLabel } from "@/lib/sets/checklist";
import type { FormState } from "../../cards/_lib/options";
import { tickAction, walkHolesAction } from "../actions";

export interface PocketOffer { id: number; vendor: string; booth: string; detail: string; value: string; away: boolean }
export interface PocketInfo {
  name: string;
  /** card: in the collection. tick: filled by hand. */
  state: "card" | "tick" | "hole";
  /** What they have there, or why what they have does not count. */
  detail: string;
  offers: PocketOffer[];
}
export interface PocketSheetProps {
  setId: number;
  setName: string;
  pockets: Record<string, PocketInfo>;
  show: { id: number; slug: string; name: string } | null;
  /** Show card ids that are on the walk. */
  onWalk: number[];
  children: ReactNode;
}

/** The binder's pockets, and the panel a tap on one opens. */
export function PocketSheet({ setId, setName, pockets, show, onWalk, children }: PocketSheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();
  const p = slot === null ? undefined : pockets[slot];

  const open = (e: MouseEvent) => {
    const at = (e.target as Element).closest<HTMLElement>("[data-slot]")?.dataset.slot;
    if (!at || !pockets[at]) return;
    setSlot(at);
    setError("");
    ref.current?.showModal();
  };
  const act = (run: () => Promise<FormState>, close: boolean) => start(async () => {
    const { error: failed, said } = await run();
    setError(failed ?? "");
    if (!failed && close) ref.current?.close();
    if (!failed) aloud(said ?? "");
  });

  return (
    <>
      <div onClick={open}>{children}</div>
      <dialog
        ref={ref} aria-labelledby="pocket-title" onClick={(e) => e.target === ref.current && ref.current?.close()}
        className="mx-auto mt-auto mb-0 w-full max-w-lg rounded-t-2xl bg-surface p-0 text-ink backdrop:bg-black/60 max-sm:max-w-none sm:mb-auto sm:rounded-2xl"
      >
        {p && slot !== null && (
          <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="pocket-title" className="type-title text-2xl wrap-anywhere"><span className="type-number">{slotLabel(slot)}</span> {p.name}</h2>
                <p className="text-muted">{setName}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => ref.current?.close()}>Close</Button>
            </div>
            {error && <Notice tone="error">{error}</Notice>}
            <p className="font-bold">{p.state === "hole" ? "Missing." : "In your binder."}{p.detail && <span className="font-normal"> {p.detail}</span>}</p>
            {show && p.offers.length > 0 && (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {p.offers.map((o) => (
                  <li key={o.id} className="space-y-1 p-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="min-w-0 font-bold wrap-anywhere">{o.booth ? `Booth ${o.booth}, ` : ""}{o.vendor}</p>
                      <p className="type-number shrink-0">{o.value}</p>
                    </div>
                    <p className="text-sm text-muted">{o.detail}</p>
                    <div className="flex flex-wrap items-center gap-x-4">
                      <Link href={`/shows/${show.slug}/cards/${o.id}`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">{o.away ? "Ask them to bring it" : "See the card"}</Link>
                      {!o.away && (onWalk.includes(o.id) ? (
                        <Link href={`/shows/${show.slug}/walk`} className="inline-flex min-h-11 items-center font-bold underline decoration-2 underline-offset-4">On my walk</Link>
                      ) : (
                        <Button size="sm" disabled={busy} onClick={() => act(() => walkHolesAction(show.id, [o.id]), false)}>Add to my walk</Button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {p.state === "hole" && (
              <div className="flex flex-wrap gap-3">
                <Button variant={p.offers.length ? "secondary" : "primary"} disabled={busy} onClick={() => act(() => tickAction(setId, slot, true, null), true)}>I have it</Button>
                <Button href={`/wants?q=${encodeURIComponent([p.name, setName, slotLabel(slot)].filter(Boolean).join(" "))}`} variant="secondary">Put it on my want list</Button>
              </div>
            )}
            {p.state === "tick" && <Button variant="secondary" disabled={busy} onClick={() => act(() => tickAction(setId, slot, false, null), true)}>Empty this pocket</Button>}
          </div>
        )}
      </dialog>
    </>
  );
}
