"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { Button, Input, Notice, Select, SubmitButton, Textarea } from "@/components/ui";
import { COMMON_TIMEZONES, DEFAULT_TIMEZONE } from "@/lib/format";
import type { ShowField, ShowFormState } from "../actions";
import { HoursFields } from "./HoursFields";

export interface ShowFormProps {
  action: (prev: ShowFormState, form: FormData) => Promise<ShowFormState>;
  initial?: Partial<Record<ShowField, string>>;
  submitLabel: string;
  pendingLabel: string;
  cancelHref: string;
}

const noSubscription = () => () => {};
/** The visitor's own zone, known only in the browser (null while rendering on the server). */
function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** The organizer's form, for listing a show and for editing it. */
export function ShowForm({ action, initial, submitLabel, pendingLabel, cancelHref }: ShowFormProps) {
  const [state, formAction] = useActionState<ShowFormState, FormData>(action, {});
  const v = state.values ?? initial ?? {};
  const e = state.errors ?? {};
  const hasErrors = Object.keys(e).length > 0;
  // Time zone: what the organizer picked, else what the show has, else the browser's zone for a new show.
  const detected = useSyncExternalStore(noSubscription, browserTimeZone, () => null);
  const [dates, setDates] = useState({ first: v.starts_on ?? "", last: v.ends_on ?? "" });
  const [picked, setPicked] = useState<string | null>(null);
  const timezone = picked ?? (v.timezone || detected || DEFAULT_TIMEZONE);
  const zones = [...COMMON_TIMEZONES];
  for (const z of [timezone, detected]) {
    if (z && !zones.some((o) => o.value === z)) zones.push({ value: z, label: z.split("/").at(-1)!.replace(/_/g, " ") });
  }
  return (
    <form action={formAction} className="space-y-5">
      {state.message && <Notice tone="error">{state.message}</Notice>}
      {hasErrors && !state.message && <Notice tone="error">Fix the marked fields and try again.</Notice>}
      <Input label="Show name" name="name" required maxLength={120} defaultValue={v.name} error={e.name} placeholder="Motor City Card Show" />
      <div className="grid grid-cols-1 gap-5 min-[26rem]:grid-cols-2">
        <Input label="First day" name="starts_on" type="date" required defaultValue={v.starts_on} error={e.starts_on} onChange={(ev) => setDates({ ...dates, first: ev.target.value })} />
        <Input label="Last day" name="ends_on" type="date" optional defaultValue={v.ends_on} error={e.ends_on} onChange={(ev) => setDates({ ...dates, last: ev.target.value })} hint="Leave empty for a one-day show." />
      </div>
      <Input label="Venue" name="venue" optional maxLength={120} defaultValue={v.venue} error={e.venue} autoComplete="off" />
      <div className="grid grid-cols-[1fr_7rem] gap-5">
        <Input label="City" name="city" optional maxLength={80} defaultValue={v.city} error={e.city} autoComplete="off" />
        <Input label="State" name="region" optional maxLength={40} defaultValue={v.region} error={e.region} autoComplete="off" />
      </div>
      <Input
        label="Number of tables" name="tables" optional inputMode="numeric" maxLength={6} defaultValue={v.tables} error={e.tables} autoComplete="off" className="max-w-xs"
        hint="About how many. While only some are on ShowSwap, a search that finds nothing says so."
      />
      {/* A new show needs none of this to be on the calendar. What is wrong in here has to be seen. */}
      <details open={Boolean(initial) || Boolean(e.hours || e.timezone || e.description) || undefined} className="rounded-lg border border-line-strong px-4">
        <summary className="py-3 leading-snug font-bold">Door times and more <span className="font-normal text-muted">(can come later)</span></summary>
        <div className="space-y-5 pt-1 pb-4">
          <HoursFields first={dates.first} last={dates.last} initial={v.hours} error={e.hours} />
          <Select
            label="Time zone"
            name="timezone"
            options={zones}
            value={timezone}
            onChange={(ev) => setPicked(ev.target.value)}
            error={e.timezone}
            hint="Where the show is held. The show stays open here until the end of its last day in this time zone."
          />
          <Textarea
            label="About the show"
            name="description"
            optional
            rows={4}
            maxLength={1000}
            defaultValue={v.description}
            error={e.description}
            hint="What kind of cards, what else is on. Visitors see this at the top of the show page."
          />
        </div>
      </details>
      {!initial && <p className="text-sm text-muted">Time zone: {zones.find((z) => z.value === timezone)?.label ?? timezone}{!picked && !v.timezone && detected && ", as on this device"}. Not right? Change it under “Door times and more”.</p>}
      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel={pendingLabel}>{submitLabel}</SubmitButton>
        <Button href={cancelHref} variant="ghost">Cancel</Button>
      </div>
    </form>
  );
}
