"use client";

import Link from "@/components/Link";
import { useState, useTransition } from "react";
import { SportAsk, sportCount, type SportLine } from "@/components/SportAsk";
import { Button, Notice } from "@/components/ui";
import { saySportsAction } from "./actions";

/** `lines`: by cards.id. What the site takes from other cards is saved with the same tap: it stands there in numbers, and card by card below. */
export function SayAll({ lines, back }: { lines: SportLine[]; back: string }) {
  const [busy, start] = useTransition(), [told, setTold] = useState<{ ok: boolean; message: string } | null>(null);
  const say = (said: Record<string, string>) => start(async () => {
    const now = lines.map((l) => ({ ...l, sport: said[l.key] ?? l.sport })).filter((l) => l.sport);
    setTold(now.length ? await saySportsAction(now.map((l) => [Number(l.key), l.sport] as [number, string])).catch(() => ({ ok: false, message: "Could not reach ShowSwap. Check your connection and try again." })) : { ok: true, message: "Nothing is changed." });
  });
  return (
    <div className="space-y-5">
      {told && <Notice tone={told.ok ? "success" : "error"}>{told.message}</Notice>}
      {(told?.ok || !lines.length) && <Button size="lg" href={back}>Back to my case</Button>}
      {lines.length > 0 && !told?.ok && (
        <>
          <div className="rounded-xl border-2 border-ink bg-surface p-4" aria-busy={busy}><SportAsk lines={lines} busy={busy} onSay={say} /></div>
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-4" aria-label={sportCount(lines)}>
            {lines.map((l) => <li key={l.key} className="flex flex-wrap justify-between gap-x-3 py-2 wrap-anywhere"><Link href={`/cards/${l.key}`} className="font-bold underline underline-offset-4">{l.label}</Link><span className="text-muted">{l.sport || "We don’t know"}</span></li>)}
          </ul>
        </>
      )}
    </div>
  );
}
