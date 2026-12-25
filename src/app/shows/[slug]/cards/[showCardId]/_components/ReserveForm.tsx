"use client";

import { useAloud } from "@/components/aloud";
import { Input, Notice, SubmitButton, Textarea } from "@/components/ui";
import { reserveCard, type ReserveState } from "../actions";
import { MAX_ETA_LENGTH, MAX_NOTE_LENGTH } from "../limits";

export interface ReserveFormProps {
  showCardId: number;
  submitLabel: string;
  /** The show is on: they come today. */
  live?: boolean;
  /** The open reservation being changed, if any. */
  current?: { eta: string; note: string };
  /** That vendor has not answered several messages, so no note goes along. */
  noNote?: string;
}
export function ReserveForm({ showCardId, submitLabel, live, current, noNote }: ReserveFormProps) {
  const [state, action] = useAloud<ReserveState, FormData>(reserveCard, {});
  return (
    <form action={action} data-sends="hold" className="space-y-4">
      <input type="hidden" name="showCardId" value={showCardId} />
      <Input
        label="When are you coming?"
        name="eta"
        optional
        maxLength={MAX_ETA_LENGTH}
        placeholder={live ? "In 20 minutes" : "Saturday around 2"}
        autoComplete="off"
        defaultValue={state.eta ?? current?.eta}
        error={state.etaError}
      />
      {noNote ? <><input type="hidden" name="note" value={current?.note ?? ""} /><p className="text-sm text-muted wrap-anywhere">{noNote} has several messages from you and has not answered yet, so a hold goes without a note.</p></> : <Textarea
        label="Note to the vendor"
        name="note"
        optional
        rows={2}
        maxLength={MAX_NOTE_LENGTH}
        defaultValue={state.note ?? current?.note}
        error={state.noteError}
      />}
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {!!state.saved && current && <Notice tone="success" quiet>Saved. The vendor sees the new details.</Notice>}
      <SubmitButton block pendingLabel="Sending…">{submitLabel}</SubmitButton>
    </form>
  );
}
