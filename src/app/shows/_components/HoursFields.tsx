"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui";
import { MAX_HOUR_DAYS, NO_HOURS, hoursField, parseTime, readHoursField, timeValue, type DayHours } from "@/lib/hours";

const DAY_MS = 86_400_000;
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const same = (a: DayHours, b: DayHours) => a.opens === b.opens && a.closes === b.closes;

/** When the doors open and close. One pair of times for the whole show, or one per day. Sent as one field, "hours". */
export function HoursFields({ first, last, initial, error }: { first: string; last: string; initial?: string; error?: string }) {
  const [times, setTimes] = useState<DayHours[]>(() => readHoursField(initial ?? "").days);
  const length = isDate(first) && isDate(last) && last > first ? Math.min(MAX_HOUR_DAYS, Math.round((Date.parse(last) - Date.parse(first)) / DAY_MS) + 1) : 1;
  const [each, setEach] = useState(() => times.some((t) => !same(t, times[0])));
  const perDay = each && length > 1;
  const at = (i: number) => (perDay ? times[i] : times[0]) ?? NO_HOURS;
  const days = Array.from({ length }, (_, i) => at(i));
  const set = (i: number, patch: Partial<DayHours>) => setTimes(days.map((d, k) => (perDay && k !== i ? d : { ...(perDay ? d : at(0)), ...patch })));
  const dayName = (i: number) => new Date(Date.parse(first) + i * DAY_MS).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
  const box = "h-12 w-full min-w-0 rounded-lg border-2 border-line-strong bg-surface px-3 text-base text-ink hover:border-ink";

  return (
    <fieldset aria-describedby={error ? "hours-hint hours-error" : "hours-hint"}>
      <legend className="mb-1.5 font-bold">Door times <span className="font-normal text-muted">(optional)</span></legend>
      <input type="hidden" name="hours" value={hoursField(days)} />
      <div className="space-y-3">
        {(perDay ? days : days.slice(0, 1)).map((d, i) => (
          <div key={i}>
            {perDay && <p className="mb-1 text-sm font-bold">{dayName(i)}</p>}
            <div className="grid grid-cols-2 gap-5">
              {(["opens", "closes"] as const).map((side) => (
                <label key={side} className="min-w-0">
                  <span className="mb-1 block text-sm text-muted">{side === "opens" ? "Open" : "Close"}</span>
                  <input
                    type="time" value={timeValue(d[side])} onChange={(ev) => set(i, { [side]: parseTime(ev.target.value) })} className={box}
                    aria-label={`${side === "opens" ? "Doors open" : "Doors close"}${perDay ? `, ${dayName(i)}` : ""}`} aria-invalid={error ? true : undefined}
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
      {length > 1 && <div className="mt-2"><Checkbox label="Different times on some days" checked={each} onChange={(ev) => setEach(ev.target.checked)} /></div>}
      {error && <p id="hours-error" className="mt-1 text-sm font-bold text-danger-text">{error}</p>}
      <p id="hours-hint" className="mt-1 text-sm text-muted">Attendees see them on the show page, and walks and the last call are planned around them.</p>
    </fieldset>
  );
}
