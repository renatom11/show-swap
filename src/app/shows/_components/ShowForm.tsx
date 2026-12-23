"use client";

import { useActionState } from "react";
import { Button, Input, Notice, SubmitButton, Textarea } from "@/components/ui";
import type { ShowField, ShowFormState } from "../actions";

export interface ShowFormProps {
  action: (prev: ShowFormState, form: FormData) => Promise<ShowFormState>;
  initial?: Partial<Record<ShowField, string>>;
  submitLabel: string;
  pendingLabel: string;
  cancelHref: string;
}

/** The organizer's form, for listing a show and for editing it. */
export function ShowForm({ action, initial, submitLabel, pendingLabel, cancelHref }: ShowFormProps) {
  const [state, formAction] = useActionState<ShowFormState, FormData>(action, {});
  const v = state.values ?? initial ?? {};
  const e = state.errors ?? {};
  const hasErrors = Object.keys(e).length > 0;
  return (
    <form action={formAction} className="space-y-5">
      {state.message && <Notice tone="error">{state.message}</Notice>}
      {hasErrors && !state.message && <Notice tone="error">Fix the marked fields and try again.</Notice>}
      <Input label="Show name" name="name" required maxLength={120} defaultValue={v.name} error={e.name} placeholder="Motor City Card Show" />
      <div className="grid grid-cols-1 gap-5 min-[26rem]:grid-cols-2">
        <Input label="First day" name="starts_on" type="date" required defaultValue={v.starts_on} error={e.starts_on} />
        <Input label="Last day" name="ends_on" type="date" optional defaultValue={v.ends_on} error={e.ends_on} hint="Leave empty for a one-day show." />
      </div>
      <Input label="Venue" name="venue" optional maxLength={120} defaultValue={v.venue} error={e.venue} autoComplete="off" />
      <div className="grid grid-cols-[1fr_7rem] gap-5">
        <Input label="City" name="city" optional maxLength={80} defaultValue={v.city} error={e.city} autoComplete="off" />
        <Input label="State" name="region" optional maxLength={40} defaultValue={v.region} error={e.region} autoComplete="off" />
      </div>
      <Textarea
        label="About the show"
        name="description"
        optional
        rows={4}
        maxLength={1000}
        defaultValue={v.description}
        error={e.description}
        hint="Table count, hours, what kind of cards. Attendees see this at the top of the show page."
      />
      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel={pendingLabel}>{submitLabel}</SubmitButton>
        <Button href={cancelHref} variant="ghost">Cancel</Button>
      </div>
    </form>
  );
}
