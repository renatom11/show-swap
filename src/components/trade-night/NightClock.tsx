"use client";

import { useEffect, useRef } from "react";
import { keepTable, type KeptTable } from "./kept";
import { clockText, useNight, type NightTime } from "./useNight";

export interface NightClockProps extends NightTime {
  href: string;
  /** Before the number: "left in this round", "until round 1". */
  label: string;
  /** "" while nobody is seated. */
  seat: string;
  kept: Omit<KeptTable, "until"> | null;
}
/** On a person's own phone: the time, whether there is signal, and a short buzz when there is a new table. */
export function NightClock({ href, label, seat, kept, ...time }: NightClockProps) {
  const { left, offline } = useNight(href, time, { every: 8_000, spread: 3_000 });
  const was = useRef(seat);
  useEffect(() => {
    if (was.current !== seat && seat) navigator.vibrate?.([200, 100, 200]);
    was.current = seat;
  }, [seat]);
  const { path, who, table, round, start } = kept ?? {};
  useEffect(() => {
    keepTable(path && who && table ? { path, who, table, round: round!, start: start!, until: Date.now() + time.left } : null);
  }, [path, who, table, round, start, time.left]);
  return (
    <>
      <p className="mt-1">
        <span role="timer" className="type-number text-2xl" suppressHydrationWarning>{clockText(left)}</span> {label}
      </p>
      {offline && <p role="status" className="mt-2 rounded-lg bg-sold-bg px-3 py-2 font-bold text-sold-fg">No signal. Your table stays the same until the round is over. If this phone still shows it then, ask the organizer or look at the big screen.</p>}
    </>
  );
}
