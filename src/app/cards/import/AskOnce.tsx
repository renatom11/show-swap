"use client";

import { cx } from "@/components/cx";
import type { Question } from "@/lib/importers";

/** The one question about a file. The first answer, or none, is always safe: the import can be saved as it stands. */
export function AskOnce({ question, answer, busy, onAnswer }: { question: Question; answer: string; busy: boolean; onAnswer: (id: string, value: string) => void }) {
  return (
    <fieldset className="rounded-xl border-2 border-ink bg-surface p-4" aria-busy={busy}>
      <legend className="type-title float-left mb-1 w-full text-lg wrap-break-word">{question.text}</legend>
      <p className="clear-both text-sm text-muted">{question.detail}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {question.options.map((o) => (
          <button
            key={o.value} type="button" aria-pressed={o.value === answer} onClick={() => { if (!busy && o.value !== answer) onAnswer(question.id, o.value); }}
            className={cx(busy && "opacity-60", "min-h-12 max-w-full rounded-lg border-2 px-4 py-2 text-left font-bold wrap-anywhere", o.value === answer ? "border-primary ring-2 ring-primary" : "border-line-strong hover:border-ink")}
          >{o.label}</button>
        ))}
      </div>
    </fieldset>
  );
}
