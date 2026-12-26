"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { Button, Input, Notice, Select, SubmitButton, Textarea } from "@/components/ui";
import { COMMON_TIMEZONES, DEFAULT_TIMEZONE, formatDateRange } from "@/lib/format";
import { daysText } from "@/lib/post/words";
import type { ShowField, ShowFormState } from "../actions";
import { HoursFields } from "./HoursFields";

export interface ShowFormProps {
  action: (prev: ShowFormState, form: FormData) => Promise<ShowFormState>;
  initial?: Partial<Record<ShowField, string>>;
  submitLabel: string;
  pendingLabel: string;
  cancelHref: string;
}

const DAY_MS = 86_400_000;
/** More days than this are more often a slip than a show. */
const LONG = 7;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
/** How many days from the first to the last. 1 without a last day. */
const days = (first: string, last: string) => (isDate(first) && isDate(last) && last > first ? Math.round((Date.parse(last) - Date.parse(first)) / DAY_MS) + 1 : 1);
/** The last day after the first one was moved. */
const shifted = (from: string, last: string, to: string) => (isDate(last) && last > "1999" && isDate(from) ? new Date(Date.parse(last) + Date.parse(to) - Date.parse(from)).toISOString().slice(0, 10) : last);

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
  // A one-day show has no last day in the form, so moving it leaves it one day.
  const [dates, setDates] = useState(() => { const first = v.starts_on ?? "", last = v.ends_on === v.starts_on ? "" : v.ends_on ?? ""; return { first, last, from: first, touched: false }; });
  // The last day goes along, so the show stays as long as it was. `from`: the last real first day; a year is typed one figure at a time.
  const moveFirst = (first: string) => setDates((d) => (isDate(first) && first > "1999" ? { first, last: shifted(d.from, d.last, first), from: first, touched: true } : { ...d, first, touched: true }));
  const length = days(dates.first, dates.last);
  const [picked, setPicked] = useState<string | null>(null);
  const timezone = picked ?? (v.timezone || detected || DEFAULT_TIMEZONE);
  const zones = [...COMMON_TIMEZONES];
  for (const z of [timezone, detected]) {
    if (z && !zones.some((o) => o.value === z)) zones.push({ value: z, label: z.split("/").at(-1)!.replace(/_/g, " ") });
  }
  return (
    <form action={formAction} className="space-y-5">
      {hasErrors && !state.message && <Notice tone="error">Fix the marked fields and try again.</Notice>}
      <Input label="Show name" name="name" required maxLength={120} defaultValue={v.name} error={e.name} placeholder="Motor City Card Show" />
      <div className="grid grid-cols-1 gap-5 min-[26rem]:grid-cols-2">
        <Input label="First day" name="starts_on" type="date" required defaultValue={v.starts_on} error={e.starts_on} onChange={(ev) => moveFirst(ev.target.value)} />
        <Input label="Last day" name="ends_on" type="date" optional value={dates.last} error={e.ends_on} onChange={(ev) => setDates({ ...dates, last: ev.target.value, touched: true })} hint="Leave empty for a one-day show." />
      </div>
      <input type="hidden" name="dates_seen" value={dates.touched ? "1" : ""} />
      {length > 1 && <p role="status" className={length > LONG ? "font-bold text-danger-text" : "text-sm text-muted"}>{length > LONG ? `That is ${length} days in a row. Is that right?` : `${length} days: ${daysText(dates.first, dates.last)}.`}</p>}
      <Input label="Venue" name="venue" optional maxLength={120} defaultValue={v.venue} error={e.venue} autoComplete="off" />
      {initial && <Input label="Street address" name="address" optional maxLength={120} defaultValue={v.address} error={e.address} autoComplete="off" />}
      <div className="grid grid-cols-[1fr_7rem] gap-5 max-[15rem]:grid-cols-1">
        <Input label="City" name="city" optional maxLength={80} defaultValue={v.city} error={e.city} autoComplete="off" />
        <Input label="State" name="region" optional maxLength={40} defaultValue={v.region} error={e.region} autoComplete="off" />
      </div>
      <Input
        label="Number of tables" name="tables" optional inputMode="numeric" maxLength={6} defaultValue={v.tables} error={e.tables} autoComplete="off" className="max-w-xs"
        hint="About how many. While only some are on ShowSwap, a search that finds nothing says so."
      />
      {/* A new show needs none of this to be on the calendar. What is wrong in here has to be seen. */}
      <details open={Boolean(initial) || Boolean(e.hours || e.timezone || e.description || e.entry || e.entry_child || e.parking || e.help_desk || e.address) || undefined} className="rounded-lg border border-line-strong px-4">
        <summary className="py-3 leading-snug font-bold">Door times, entry and more <span className="font-normal text-muted">(can come later)</span></summary>
        <div className="space-y-5 pt-1 pb-4">
          <HoursFields first={dates.first} last={dates.last} initial={v.hours} error={e.hours} />
          <div className="grid grid-cols-1 gap-5 min-[26rem]:grid-cols-2">
            <Input label="Entry" name="entry" optional maxLength={40} defaultValue={v.entry} error={e.entry} autoComplete="off" placeholder="$5" hint="What the door costs, or “free”." />
            <Input label="Entry for children" name="entry_child" optional maxLength={40} defaultValue={v.entry_child} error={e.entry_child} autoComplete="off" placeholder="Free under 12" />
          </div>
          <Input label="Parking" name="parking" optional maxLength={80} defaultValue={v.parking} error={e.parking} autoComplete="off" placeholder="Free, enter by the north gate" />
          <Input label="Where is your help desk?" name="help_desk" optional maxLength={100} defaultValue={v.help_desk} error={e.help_desk} autoComplete="off" placeholder="Beside the entrance" hint="For somebody who lost something, or has a problem." />
          {!initial && <Input label="Street address" name="address" optional maxLength={120} defaultValue={v.address} error={e.address} autoComplete="off" />}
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
      {!initial && <p className="text-sm text-muted">Time zone: {zones.find((z) => z.value === timezone)?.label ?? timezone}{!picked && !v.timezone && detected && ", as on this device"}. Not right? Change it under “Door times, entry and more”.</p>}
      {/* Beside the button that was tapped: the top of the form is two screens up on a phone. */}
      {state.message && <Notice tone="error">{state.message}.</Notice>}
      {state.asked && (
        <Notice>
          <p>Is it one of these?</p>
          <ul>
            {state.asked.map((s) => (
              <li key={s.id} className="mt-2 font-normal wrap-anywhere">
                <b>{s.name}</b>, {[formatDateRange(s.starts_on, s.ends_on), s.city, s.tables ? `${s.tables} ${s.tables === 1 ? "table" : "tables"}` : "no tables yet"].filter(Boolean).join(", ")}.{" "}
                <a href={`/shows/${s.slug}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">Yes, open it</a>
              </li>
            ))}
          </ul>
          <SubmitButton name="op" value="mine" variant="secondary" className="mt-2" pendingLabel={pendingLabel}>{initial ? "No, save mine" : "No, list mine"}</SubmitButton>
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel={pendingLabel}>{submitLabel}</SubmitButton>
        <Button href={cancelHref} variant="ghost">Cancel</Button>
      </div>
    </form>
  );
}
