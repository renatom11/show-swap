"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useAloud } from "@/components/aloud";
import { Button, Input, Notice, SubmitButton } from "@/components/ui";
import type { FormState } from "../_lib/options";

export interface ActionFormProps {
  /** A server action with the useActionState signature. Return `values` with an error to keep what was typed. */
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  className?: string;
  children: ReactNode;
}

/** Puts the submitted values back into the form's own fields. */
function refill(form: HTMLFormElement, values: Record<string, string>) {
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) continue;
    if (!el.name || !(el.name in values)) continue;
    const value = values[el.name];
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      el.checked = value.split(",").includes(el.value);
    } else if (el instanceof HTMLInputElement && (el.type === "file" || el.type === "hidden")) {
      continue;
    } else {
      el.value = value;
    }
  }
}

/**
 * A form that shows the error or confirmation its server action returns. Put a SubmitButton inside.
 * React resets a form once its action has run. The fields are server-rendered children, so after an error the values
 * the action sends back are written into them again before the browser paints: nothing has to be typed twice.
 */
export function ActionForm({ action, className, children }: ActionFormProps) {
  const [state, formAction] = useAloud(action, {});
  const ref = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (state.error && state.values && ref.current) refill(ref.current, state.values);
    // On a phone the button can be a screen below the message.
    const notice = state.error ? ref.current?.querySelector('[role="alert"]') : null;
    if (notice && notice.getBoundingClientRect().top < 64) notice.scrollIntoView({ block: "center" });
  }, [state]);
  return (
    <form ref={ref} action={formAction} className={className}>
      {state.error && <Notice tone="error" className="mb-3 [grid-column:1/-1]">{state.error}</Notice>}
      {state.error && state.way && <div className="mb-3 [grid-column:1/-1]"><SubmitButton name="op" value={state.way.op} variant="secondary" pendingLabel="Saving…">{state.way.label}</SubmitButton><p className="mt-1 text-sm wrap-anywhere">{state.way.note}</p></div>}
      {state.error && state.organizer && <Button href={`/inbox/new?organizer=${state.organizer}`} variant="secondary" className="mb-3 [grid-column:1/-1]">Write to the organizer</Button>}
      {state.message && <Notice tone="success" quiet className="mb-3 [grid-column:1/-1]">{state.message}</Notice>}
      {state.rename !== undefined && <Input label="Your name or your shop’s" name="name" defaultValue={state.rename} required maxLength={80} autoComplete="off" hint="This becomes your name on ShowSwap. You can change it under Account." />}
      {children}
    </form>
  );
}
