"use client";

import { cx } from "@/components/cx";
import type { Question } from "@/lib/importers";

/** The one question about a file. Without an answer the import can be saved as it stands, but for a question that `must` be answered: there nothing is chosen. */
export function AskOnce({ question, answer, busy, typed, onAnswer }: { question: Question; /** Undefined: not answered. */ answer: string | undefined; typed: boolean; busy: boolean; onAnswer: (id: string, value: string) => void }) {
  return (
    <fieldset className="rounded-xl border-2 border-ink bg-surface p-4" aria-busy={busy}>
      <legend className="type-title float-left mb-1 w-full text-lg wrap-break-word">{question.text}</legend>
      {question.detail && <p className="clear-both text-sm text-muted">{question.detail}</p>}
      {question.pairs && (
        <ul className={cx("clear-both divide-y divide-line wrap-anywhere", question.pairs.length > 5 && "max-h-80 overflow-y-auto")}>
          {question.pairs.map((p, i) => <li key={i} className="py-1.5 leading-snug">{typed ? "You wrote" : "The file says"}: <b>{p.line}</b><br />You have: <b>{p.have}</b></li>)}
        </ul>
      )}
      <div className="clear-both flex flex-wrap gap-2 pt-3">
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
