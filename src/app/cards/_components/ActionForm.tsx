"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useAloud } from "@/components/aloud";
import { SameDay } from "@/components/SameDay";
import { Button, Input, Notice, SubmitButton } from "@/components/ui";
import type { FormState } from "../_lib/options";

export interface ActionFormProps {
  /** A server action with the useActionState signature. Return `values` with an error to keep what was typed. */
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  className?: string;
  children: ReactNode;
  /** How it stands before anything was sent: a question that another way in left open. */
  first?: FormState;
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
export function ActionForm({ action, className, children, first = {} }: ActionFormProps) {
  const [state, formAction] = useAloud(action, first);
  const ref = useRef<HTMLFormElement>(null);
  // The button that was tapped says something too, and the answer to a question is another button.
  const [by, setBy] = useState<{ name: string; value: string } | null>(null);
  // "Saved" is about what was saved: it goes as soon as something is changed after it.
  const [changed, setChanged] = useState<FormState | null>(null);
  useLayoutEffect(() => {
    if (state.error && state.values && ref.current) refill(ref.current, state.values);
    // On a phone the button can be a screen below the message.
    const notice = state.error ? ref.current?.querySelector('[role="alert"]') : null;
    if (notice && notice.getBoundingClientRect().top < 64) notice.scrollIntoView({ block: "center" });
    // And what was done stands under the button that did it, never behind the bar at the bottom of a phone.
    if (state.message && !state.at) ref.current?.querySelector("[data-done]")?.scrollIntoView({ block: "nearest" });
  }, [state]);
  return (
    <form ref={ref} action={formAction} className={className} onSubmit={(e) => { const b = (e.nativeEvent as SubmitEvent).submitter; if (b instanceof HTMLButtonElement && b.name !== "same") setBy(b.name ? { name: b.name, value: b.value } : null); }} onInput={() => { if (state.message) setChanged(state); }}>
      {state.same && <SameDay ask={state.same} className="mb-3" />}
      {state.same && by && <input type="hidden" name={by.name} value={by.value} />}
      {state.error && !state.same && (state.plain ? <div role="alert" className="mb-3 [grid-column:1/-1]"><Notice quiet>{state.error}</Notice></div> : <Notice tone="error" className="mb-3 [grid-column:1/-1]">{state.error}</Notice>)}
      {state.error && [state.way, state.way?.or].map((w) => w && <div key={w.op} className="mb-3 [grid-column:1/-1]"><SubmitButton name="op" value={w.op} variant="secondary" pendingLabel="Saving…">{w.label}</SubmitButton>{w.note && <p className="mt-1 text-sm wrap-anywhere">{w.note}</p>}</div>)}
      {state.error && state.organizer && <Button href={`/inbox/new?organizer=${state.organizer}`} variant="secondary" className="mb-3 [grid-column:1/-1]">Write to the organizer</Button>}
      {state.rename !== undefined && <Input label="Your name or your shop’s" name="name" defaultValue={state.rename} required maxLength={80} autoComplete="off" hint="This becomes your name on ShowSwap. You can change it under Account." />}
      {children}
      {state.message && changed !== state && <div className="w-full pt-3 [grid-column:1/-1]" data-done><Notice tone="success" quiet>{state.message}</Notice></div>}
    </form>
  );
}
