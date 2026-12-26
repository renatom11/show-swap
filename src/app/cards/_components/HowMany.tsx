"use client";

import { useState, useTransition } from "react";
import { plural } from "@/components/format";
import { Button } from "@/components/ui";
import { quickEditCard } from "../actions";
import { MAX_COUNT, type ActionResult } from "../_lib/options";

const OFFLINE: ActionResult = { ok: false, message: "Could not reach ShowSwap. Check your connection and try again." };

/** The right quantity, typed where it says that the file's could not be read. */
export function HowMany({ card, least, onDone }: { card: { id: number; name: string; quantity: number }; /** 0 where none may be left. */ least: 0 | 1; onDone: (r: ActionResult) => void }) {
  const [n, setN] = useState(String(card.quantity)), [pending, start] = useTransition();
  return (
    <form
      className="flex min-w-0 basis-full flex-wrap items-center gap-2 pb-2 text-ink"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await quickEditCard(card.id, { quantity: Number(n) }).catch(() => OFFLINE);
          onDone(r.ok ? { ok: true, message: `${card.name}: ${plural(Number(n), "copy", "copies")}` } : r);
        });
      }}
    >
      <label className="flex min-w-0 flex-wrap items-center gap-2 font-bold">How many?
        <input type="number" inputMode="numeric" min={least} max={MAX_COUNT} step={1} required value={n} onChange={(e) => setN(e.target.value)} onFocus={(e) => e.target.select()} className="h-11 w-24 max-w-full rounded-lg border-2 border-line-strong bg-surface px-3 text-base" aria-label={`How many of ${card.name}?`} />
      </label>
      <Button type="submit" size="sm" variant="secondary" className="min-h-11!" disabled={pending} aria-label={`Save how many of ${card.name}`}>Save</Button>
    </form>
  );
}
