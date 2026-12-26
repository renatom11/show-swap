"use client";
// "Come to B12 now": the booth is typed, everything else is chosen already. Another place and another time are one choice each.
import { useState } from "react";
import { ActionForm, type ActionFormProps } from "@/app/cards/_components/ActionForm";
import { Input, Radio, Select, SubmitButton } from "@/components/ui";

const WHEN = [["0", "Now"], ["15", "In 15 minutes"], ["30", "In 30 minutes"], ["time", "At a time"]] as const;
const two = (n: number) => String(n).padStart(2, "0");

export interface MeetFormProps {
  action: ActionFormProps["action"];
  /** On the map of this show. A booth stands before them, and need not be on it. */
  places: { value: string; label: string }[];
  /** Before the first day there is no "now". */
  live: boolean;
  /** The meeting that is to be changed. `minute`: null when it was "now". */
  set: { where: string; booth: string; minute: number | null } | null;
}
export function MeetForm({ action, places, live, set }: MeetFormProps) {
  const [where, setWhere] = useState(set?.where ?? "booth"), [when, setWhen] = useState(!live || set?.minute != null ? "time" : "0");
  const [booth, setBooth] = useState(set?.booth ?? ""), [time, setTime] = useState(set?.minute != null ? `${two(Math.floor(set.minute / 60))}:${two(set.minute % 60)}` : "");
  return (
    <ActionForm action={action} className="space-y-3">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3">
        <Select name="where" label="Where" value={where} onChange={(e) => setWhere(e.target.value)} options={[{ value: "booth", label: "A booth" }, ...places]} />
        {where === "booth" && <Input name="booth" label="Booth number" value={booth} onChange={(e) => setBooth(e.target.value)} placeholder="B12" maxLength={20} autoComplete="off" autoCapitalize="characters" enterKeyHint="send" />}
      </div>
      {live && (
        <fieldset>
          <legend className="text-sm font-bold">When</legend>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-x-3">
            {WHEN.map(([value, label]) => <Radio key={value} name="when" value={value} checked={when === value} onChange={() => setWhen(value)} label={label} />)}
          </div>
        </fieldset>
      )}
      {when === "time" && <Input name="time" type="time" label={live ? "What time" : "When"} value={time} onChange={(e) => setTime(e.target.value)} />}
      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel="Telling them…">Tell the others</SubmitButton>
        {set && <SubmitButton name="op" value="off" variant="ghost" pendingLabel="One moment…">No meeting</SubmitButton>}
      </div>
    </ActionForm>
  );
}
