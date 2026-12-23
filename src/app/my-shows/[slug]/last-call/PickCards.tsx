"use client";

import Link from "@/components/Link";
import { useMemo, useState, useTransition } from "react";
import { CardFace } from "@/components/CardFace";
import { cx } from "@/components/cx";
import { cardGradeLine, cardSetLine, plural } from "@/components/format";
import { CallTag } from "@/components/last-call/CallTag";
import { Button, Notice } from "@/components/ui";
import type { ActionResult } from "../../../cards/_lib/options";
import { unpackRows, type PackedRows } from "@/lib/rows";
import type { Card } from "@/lib/types";
import { saveLastCallAction } from "./actions";

export type PickRow = Pick<Card, "name" | "category" | "set_name" | "card_number" | "year" | "variant" | "condition" | "grader" | "grade" | "image_url"> & {
  show_card_id: number; reasons: string[]; picked: boolean;
};
export interface PickCardsProps { showId: number; publicHref: string; rows: PackedRows<PickRow>; limit: number; /** Cards on last call now. */ called: number }

const FIRST = 60;
const OFFLINE: ActionResult = { ok: false, message: "Could not reach ShowSwap, so nothing was changed. Your ticks are still here: try again when you have a signal." };

export function PickCards({ showId, publicHref, rows: packed, limit, called }: PickCardsProps) {
  const rows = useMemo(() => unpackRows(packed), [packed]);
  const [ticked, setTicked] = useState(() => new Set(rows.filter((r) => r.picked).map((r) => r.show_card_id)));
  const [answer, setAnswer] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  // A card somebody asked for while this page was open is no longer in `rows`.
  const chosen = rows.filter((r) => ticked.has(r.show_card_id));
  const over = chosen.length > limit;
  const toggle = (id: number) => {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    setTicked(next);
    setAnswer(null);
  };
  const save = (ids: number[]) => start(async () => {
    let r: ActionResult;
    try {
      r = await saveLastCallAction(showId, ids);
    } catch {
      r = OFFLINE;
    }
    setAnswer(r);
    if (r.ok && !ids.length) setTicked(new Set());
  });
  // Rows stay where they were when the page opened, so nothing moves under a thumb.
  const [first] = useState(() => new Set(rows.filter((r) => r.picked).map((r) => r.show_card_id)));
  const ready = rows.filter((r) => first.has(r.show_card_id));
  const others = rows.filter((r) => !first.has(r.show_card_id));
  // The rest of a big case is drawn when somebody opens it, and a part at a time.
  const [open, setOpen] = useState(ready.length === 0);
  const [shown, setShown] = useState(FIRST);
  const list = (items: PickRow[]) => (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {items.map((r) => {
        const on = ticked.has(r.show_card_id);
        const details = [cardGradeLine(r), cardSetLine(r)].filter(Boolean).join(" · ");
        return (
          <li key={r.show_card_id}>
            <label className={cx("flex min-h-18 cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-sunken md:px-4", !on && "text-muted")}>
              <input type="checkbox" checked={on} onChange={() => toggle(r.show_card_id)} className="size-6 shrink-0 accent-primary" />
              <span className={cx("w-11 shrink-0", !on && "opacity-60")}><CardFace card={r} compact /></span>
              <span className="min-w-0 flex-1 leading-snug">
                <span className="block font-bold text-ink wrap-anywhere">{r.name}</span>
                {details && <span className="block text-sm text-muted wrap-anywhere">{details}</span>}
                {r.reasons.length > 0 && <span className="block text-sm">{r.reasons.join(". ")}.</span>}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div>
      {ready.length > 0 && (
        <section aria-labelledby="picked-title">
          <h2 id="picked-title" className="type-title mb-2 text-xl">{called ? "On last call now" : "Picked for you"}</h2>
          {list(ready)}
        </section>
      )}
      {others.length > 0 && (
        <details className="mt-5" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
          <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline decoration-2 underline-offset-4">{ready.length ? `The rest of your case (${others.length})` : "Your case"}</summary>
          {open && (
            <div className="mt-2">
              {list(others.slice(0, shown))}
              {others.length > shown && <Button variant="secondary" block className="mt-3" onClick={() => setShown(shown + 5 * FIRST)}>Show more of the other {(others.length - shown).toLocaleString("en-US")}</Button>}
            </div>
          )}
        </details>
      )}
      <div className="sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-30 mt-6 rounded-xl border-2 border-ink bg-surface p-3 shadow-case md:bottom-4 md:p-4">
        <div role="status">{answer && <Notice tone={answer.ok ? "success" : "error"} className="mb-3">{answer.message} {answer.ok && chosen.length > 0 && <Link href={publicHref} className="underline underline-offset-4">See the last call</Link>}</Notice>}</div>
        <p className="mb-2.5 text-sm">Buyers read <CallTag className="align-middle" />, and nothing else about why.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="lg" className="min-w-0 flex-1" onClick={() => save(chosen.map((r) => r.show_card_id))} disabled={pending || over || !chosen.length} aria-busy={pending}>
            {pending ? "Saving…" : `${called ? "Save" : "Invite people:"} ${plural(chosen.length, "card")}`}
          </Button>
          {called > 0 && <Button size="lg" variant="ghost" onClick={() => save([])} disabled={pending}>Take all off</Button>}
        </div>
        {over && <p className="mt-2 text-sm font-bold text-danger-text">Up to {limit} cards, so it stays an invitation. Take {chosen.length - limit} off.</p>}
      </div>
    </div>
  );
}
