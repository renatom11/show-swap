"use client";

import { useState } from "react";
import { useAloud } from "@/components/aloud";
import { cx } from "@/components/cx";
import { HowMany } from "@/components/HowMany";
import { Input, Notice, SubmitButton, Textarea } from "@/components/ui";
import { shortTime } from "@/lib/hours";
import { afterClosing, tapWords, type TapHours } from "@/lib/route/tap-hours";
import { NO_NOTE } from "@/lib/strangers";
import { reserveCard, type ReserveState } from "../actions";
import { MAX_ETA_LENGTH, MAX_NOTE_LENGTH, TIME_GONE } from "../limits";

export interface ReserveFormProps {
  showCardId: number;
  submitLabel: string;
  /** The show is on: they come today. */
  live?: boolean;
  /** The open reservation being changed, if any. */
  current?: { eta: string; note: string };
  /** That vendor has not answered several messages, so no note goes along. */
  noNote?: string;
  /** They take no words from new people: only the time goes along. */
  quiet?: boolean;
  /** Null when the organizer has given no door times. */
  hours?: TapHours | null;
  /** "How many?" is asked, and starts with this. Left out: it is about one, and nothing is asked. */
  many?: number;
}
export function ReserveForm({ showCardId, submitLabel, live, current, noNote, quiet, hours, many }: ReserveFormProps) {
  const [state, action] = useAloud<ReserveState, FormData>(reserveCard, {});
  const [eta, setEta] = useState(current?.eta ?? ""), late = hours && afterClosing(eta, hours);
  /** A time that the vendor still reads, and that is empty here. */
  const gone = !eta.trim() && Boolean(current?.eta);
  return (
    <form action={action} data-sends="hold" className="space-y-4">
      <input type="hidden" name="showCardId" value={showCardId} />
      {many !== undefined && <HowMany name="copies" defaultValue={String(many)} key={many} />}
      <div className="space-y-2">
      <Input
        label="When are you coming?"
        name="eta"
        optional
        maxLength={MAX_ETA_LENGTH}
        placeholder={live ? "In 20 minutes" : "Saturday around 2"}
        autoComplete="off"
        value={eta}
        onChange={(e) => setEta(e.target.value)}
        error={state.etaError}
      />
      {hours?.days.map((d) => d.hours.length > 0 && (
        <div key={d.day} role="group" aria-label={d.word} className="flex items-center gap-2" data-tap-hours>
          {(hours.days.length > 1 || d.day !== hours.writtenOn) && <span className="shrink-0 text-sm font-bold">{d.word}</span>}
          <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1">
            {d.hours.map((h) => { const words = tapWords(d, h), on = eta === words; return <button key={h} type="button" aria-pressed={on} onClick={() => setEta(words)} className={cx("min-h-11 shrink-0 rounded-full border-2 px-3 text-sm font-bold whitespace-nowrap", on ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface")}>{shortTime(h)}</button>; })}
          </div>
        </div>
      ))}
      {eta.trim() !== "" && <button type="button" onClick={() => setEta("")} className="inline-flex min-h-11 items-center text-sm font-bold underline decoration-2 underline-offset-4">Take the time away</button>}
      <p role="status" className="text-sm font-semibold text-reserved-fg empty:hidden">{gone ? `No time now. The vendor still reads “${current!.eta}” until you save.` : late && `The doors close at ${shortTime(late.closes!)} ${late.word === "Today" ? "today" : `on ${late.word}`}. You can still send it.`}</p>
      </div>
      {quiet ? <p className="text-sm text-muted">{NO_NOTE}</p> : noNote ? <><input type="hidden" name="note" value={current?.note ?? ""} /><p className="text-sm text-muted wrap-anywhere">{noNote} has several messages from you and has not answered yet, so a hold goes without a note.</p></> : <Textarea
        label="Note to the vendor"
        name="note"
        optional
        rows={2}
        maxLength={MAX_NOTE_LENGTH}
        defaultValue={state.note ?? current?.note}
        error={state.noteError}
      />}
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {!!state.saved && current && !gone && <Notice tone="success" quiet>{state.timeGone ? TIME_GONE : "Saved. The vendor sees the new details."}</Notice>}
      <SubmitButton block pendingLabel="Sending…">{submitLabel}</SubmitButton>
    </form>
  );
}
