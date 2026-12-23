"use client";

import { useActionState } from "react";
import { Notice, Select, SubmitButton } from "@/components/ui";
import { bringAction, type BringState } from "../bring-actions";

const TIMES = Array.from({ length: 12 }, (_, i) => i + 8).map((h) => ({ value: `${String(h).padStart(2, "0")}:00`, label: `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}` }));

export interface BringFormProps {
  showCardId: number;
  /** The show's days that are still ahead, with their names. */
  days: { value: string; label: string }[];
  current?: { day: string; time: string };
  submitLabel: string;
}
/** One tap is enough: the day and time are there for people who know them. */
export function BringForm({ showCardId, days, current, submitLabel }: BringFormProps) {
  const [state, action] = useActionState<BringState, FormData>(bringAction, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="showCardId" value={showCardId} />
      <div className="flex flex-wrap items-end gap-2">
        {days.length > 1 && (
          <fieldset className="min-w-0 flex-2 basis-48">
            <legend className="mb-1.5 text-sm font-bold">Day <span className="font-normal text-muted">(optional)</span></legend>
            <div className="flex flex-wrap gap-2">
              {days.map((d) => (
                <label key={d.value} className="flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-lg border-2 border-line-strong bg-surface px-3 font-bold has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
                  <input type="radio" name="day" value={d.value} defaultChecked={current?.day === d.value} className="sr-only" />
                  {d.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {days.length === 1 && <input type="hidden" name="day" value={days[0].value} />}
        <Select
          label="Time" optional name="time" defaultValue={current?.time ?? ""} className="flex-1 basis-32"
          options={[{ value: "", label: "Any time" }, ...TIMES]}
        />
      </div>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <SubmitButton block pendingLabel="Sending…">{submitLabel}</SubmitButton>
    </form>
  );
}
export function BringWithdraw({ showCardId, label }: { showCardId: number; label: string }) {
  const [state, action] = useActionState<BringState, FormData>(bringAction, {});
  return (
    <form action={action}>
      <input type="hidden" name="showCardId" value={showCardId} />
      <input type="hidden" name="op" value="withdraw" />
      {state.error && <Notice tone="error" className="mb-2">{state.error}</Notice>}
      <SubmitButton variant="ghost" className="px-0!" pendingLabel="Taking it back…">{label}</SubmitButton>
    </form>
  );
}
