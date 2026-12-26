"use client";

import { useEffect, useState } from "react";
import { cx } from "@/components/cx";
import { backWords } from "@/lib/away";

/** Nobody is at this table right now. A BoothBreak from the data layer fits. */
export interface Away { /** "2:15", or NOT_TODAY */ about: string; /** The same in ms. */ until: number }

/** True once this moment has passed, on a page that has been open since before it. */
export function usePast(until: number): boolean {
  const [past, setPast] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setPast(until), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);
  return past === until;
}

/** The only wording there is for it on a booth: "Back about 2:15", or "Not at the table today". It goes by itself when the time is up. */
export function AwayTag({ away, className }: { away: Away | null | undefined; className?: string }) {
  return away ? <Tag away={away} className={className} /> : null;
}
function Tag({ away, className }: { away: Away; className?: string }) {
  if (usePast(away.until)) return null;
  return <span className={cx("inline-block w-fit rounded bg-reserved-bg px-1.5 py-0.5 text-xs leading-4 font-bold text-reserved-fg", className)}>{backWords(away.about)}</span>;
}

/** The same as a line of its own, before the way to the table. `name`: "" when it can only be this one. */
export function AwayLine({ away, name }: { away: Away; name: string }) {
  if (usePast(away.until)) return null;
  return <p className="mt-3 mb-2 rounded-lg bg-reserved-bg px-4 py-3 text-lg leading-snug font-bold text-reserved-fg wrap-anywhere" data-away-first>{name && `${name}: `}{backWords(away.about)}</p>;
}

/** "Back in about 6 minutes", counting down. `now`: when the server wrote it. */
export function BackIn({ until, now }: { until: number; now: number }) {
  const [clock, setClock] = useState(now);
  useEffect(() => {
    const timer = setInterval(() => setClock(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);
  const left = Math.ceil((until - Math.max(clock, now)) / 60_000);
  return <>{left <= 1 ? "Back any minute now" : `Back in about ${left} minutes`}</>;
}
