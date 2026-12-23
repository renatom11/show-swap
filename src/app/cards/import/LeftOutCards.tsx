"use client";

import { useState, useTransition } from "react";
import { haveItAgainAction } from "@/app/handover/actions";
import { plural } from "@/components/format";
import { Button, Panel } from "@/components/ui";
import type { ImportSaved } from "./types";

/** Cards the file still counts, although they were handed over here. Says why, and lets the vendor say otherwise. */
export function LeftOutCards({ cards, source }: { cards: ImportSaved["leftOut"]; source: string }) {
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [pending, start] = useTransition();
  const app = source === "Any spreadsheet" ? "Your spreadsheet" : source;
  return (
    <Panel title={`${plural(cards.length, "card")} left out: you handed ${cards.length === 1 ? "it" : "them"} over`}>
      <p className="text-sm text-muted">{app} does not know about that, so its file still counts {cards.length === 1 ? "it" : "them"}. Remove {cards.length === 1 ? "it" : "them"} there when you like. Until then, each import leaves {cards.length === 1 ? "it" : "them"} out.</p>
      <ul className="mt-3 divide-y divide-line">
        {cards.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
            <span className="min-w-0 flex-1 basis-56 wrap-anywhere"><strong className="block">{c.title}</strong>{c.where && <span className="text-sm text-muted">Handed over at {c.where}{c.copies > 1 && `, ${c.copies} copies`}</span>}</span>
            {answers[c.id] ? <span role="status" className="text-sm font-bold">{answers[c.id]}</span> : (
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => {
                const r = await haveItAgainAction(c.id).catch(() => null);
                setAnswers((a) => ({ ...a, [c.id]: r?.message ?? "Could not reach ShowSwap. Reload and try again." }));
              })}>I have it again</Button>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
