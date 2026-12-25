"use client";

import { useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { askEyesAction } from "@/app/eyes/actions";
import { Input, SubmitButton } from "@/components/ui";
import { ITEMS, MAX_ITEMS, MAX_QUESTION, type EyesItem } from "@/lib/eyes/items";

/** Up to three things and one short question. */
export function AskForm({ showCardId, items, words }: { showCardId: number; items: EyesItem[]; /** The vendor reads a question, and may take none from new people. */ words: boolean }) {
  const [picked, setPicked] = useState<EyesItem[]>([]);
  const full = picked.length >= MAX_ITEMS;
  return (
    <ActionForm action={askEyesAction.bind(null, showCardId)} className="space-y-6">
      <fieldset>
        <legend className="type-title text-lg">What matters to you?</legend>
        <p className="mb-3 text-muted" aria-live="polite">{full ? "That’s three. Take one off to pick another." : `Pick up to ${MAX_ITEMS}.`}</p>
        <div className="grid grid-cols-2 gap-2">
          {items.map((i) => {
            const on = picked.includes(i);
            return (
              <label key={i} className="flex min-h-13 cursor-pointer items-center justify-center rounded-lg border-2 border-line-strong bg-surface px-2 text-center leading-tight font-bold hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-disabled:cursor-not-allowed has-disabled:opacity-55 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
                <input type="checkbox" name="item" value={i} checked={on} disabled={full && !on} className="sr-only" onChange={() => setPicked((p) => (on ? p.filter((x) => x !== i) : [...p, i]))} />
                {ITEMS[i].label}
              </label>
            );
          })}
        </div>
      </fieldset>
      {words && <Input name="question" label="One short question" optional maxLength={MAX_QUESTION} placeholder="Is the holo cloudy?" autoComplete="off" />}
      <SubmitButton size="lg" block pendingLabel="Asking…">Ask for a look</SubmitButton>
    </ActionForm>
  );
}
