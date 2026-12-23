"use client";

import { useActionState, useId } from "react";
import { cx } from "@/components/cx";
import { SubmitButton } from "@/components/ui";
import type { FormState } from "../cards/_lib/options";
import { typeHandoverAction } from "./actions";

/** For whoever would rather type than scan. Spaces, dashes and small letters are all fine. */
export function HandoverCodeForm({ className }: { className?: string }) {
  const [state, action] = useActionState<FormState, FormData>(typeHandoverAction, {});
  const id = useId();
  return (
    <form action={action} className={className}>
      <label htmlFor={id} className="mb-1.5 block font-bold">The eight characters on the vendor’s screen</label>
      <div className="flex gap-2">
        <input
          id={id} name="code" required maxLength={12} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="go"
          placeholder="K7Q4 XM9P" key={state.values?.code} defaultValue={state.values?.code}
          aria-invalid={state.error ? true : undefined} aria-describedby={state.error ? `${id}-e` : undefined}
          className={cx(
            "type-number h-14 w-full min-w-0 max-w-72 rounded-lg border-2 bg-surface px-3 text-xl tracking-[0.04em] text-ink uppercase placeholder:text-muted placeholder:opacity-50 min-[360px]:text-2xl min-[360px]:tracking-[0.12em]",
            state.error ? "border-danger" : "border-line-strong hover:border-ink",
          )}
        />
        <SubmitButton size="lg" pendingLabel="Checking…" className="shrink-0 max-[359px]:px-4!">Next</SubmitButton>
      </div>
      {state.error && <p id={`${id}-e`} role="alert" className="mt-2 rounded-lg bg-sold-bg px-3 py-2 font-semibold text-sold-fg">{state.error}</p>}
    </form>
  );
}
