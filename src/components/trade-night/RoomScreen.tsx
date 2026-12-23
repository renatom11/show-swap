"use client";

import Link from "@/components/Link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/cx";
import { clockText, useNight, type NightTime } from "./useNight";

export interface RoomScreenProps extends NightTime {
  href: string; back: string; title: string;
  state: "soon" | "early" | "on" | "paused" | "over";
  round: number; rounds: number; waiting: number;
  tables: { no: number; names: string[]; more: number }[];
  /** Where to join, without the https. */
  join: string;
  controls: ReactNode;
}

/** Three strikes of a bell, made on the spot: there is no file to load. */
function strike(ctx: AudioContext): void {
  for (let k = 0; k < 3; k++) {
    const at = ctx.currentTime + 0.05 + k * 0.7;
    for (const [f, loud, long] of [[880, 0.5, 2.2], [1760, 0.22, 1.4], [2637, 0.12, 0.8]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(loud, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, at + long);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + long);
    }
  }
}

export function RoomScreen({ href, back, title, state, round, rounds, waiting, tables, join, controls, ...time }: RoomScreenProps) {
  const { left, offline } = useNight(href, time, { every: 3_000, spread: 0 });
  const audio = useRef<AudioContext | null>(null);
  const [bell, setBell] = useState(false);
  const now = state === "over" ? -1 : round;
  const was = useRef(now);
  useEffect(() => {
    if (was.current !== now && audio.current) { void audio.current.resume(); strike(audio.current); }
    was.current = now;
  }, [now]);
  const toggle = () => {
    if (bell) { void audio.current?.close(); audio.current = null; setBell(false); return; }
    // A browser makes a sound only after somebody has tapped.
    audio.current = new AudioContext();
    strike(audio.current);
    setBell(true);
  };

  // The screen stays lit, also after somebody looked at another tab.
  useEffect(() => {
    let lock: { release(): Promise<void> } | null = null, gone = false;
    const hold = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }, () => {}); };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => { gone = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, []);

  const many = tables.length > 18;
  return (
    <div className="felt fixed inset-0 z-50 flex flex-col overflow-y-auto">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-2 px-5 pt-5 lg:px-10">
        <div className="min-w-0">
          <h1 className="text-lg font-bold wrap-anywhere">{title}</h1>
          <p className="type-display text-4xl lg:text-6xl" aria-live="polite">
            {state === "over" ? "That was the last round" : state === "paused" ? "Paused" : round ? `Round ${round} of ${rounds}` : "Find a chair"}
          </p>
        </div>
        {state !== "over" && (
          <p className="text-right">
            <span role="timer" className="type-number block text-6xl leading-none lg:text-8xl" suppressHydrationWarning>{clockText(left)}</span>
            <span>{round ? "left at this table" : "until round 1"}</span>
          </p>
        )}
      </div>
      {offline && <p role="alert" className="mx-5 mt-3 rounded-lg bg-sold-bg px-4 py-2 font-bold text-sold-fg lg:mx-10">No connection. The time goes on, and new tables come when it is back.</p>}
      <div className="flex-1 px-5 py-5 lg:px-10">
        {state === "over" ? <p className="text-2xl">Thank you for coming. The tables are yours for as long as the hall is open.</p>
          : tables.length ? (
            <ul className={cx("grid gap-3", many ? "grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))]" : "grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))]")}>
              {tables.map((t) => (
                <li key={t.no} className="on-surface min-w-0 rounded-xl bg-surface p-3">
                  <h2 className={cx("type-number leading-none", many ? "text-3xl" : "text-5xl")}><span className="sr-only">Table </span>{t.no}</h2>
                  <p className={cx("mt-1.5 leading-tight font-bold wrap-anywhere", many ? "text-base" : "text-xl")}>{t.names.join(", ")}</p>
                  {t.more > 0 && <p className="text-muted">{t.names.length ? `and ${t.more} more` : `${t.more} ${t.more === 1 ? "person" : "people"}`}</p>}
                </li>
              ))}
            </ul>
          ) : <p className="max-w-2xl text-2xl">{round ? "Nobody is seated yet." : "When round 1 begins, your phone says which table is yours, and this screen does too if you said yes to it."}</p>}
        {state !== "over" && (
          <p className="mt-5 text-lg">
            {waiting > 0 && <b>{waiting} waiting for a chair. </b>}
            {round > 0 && "Your phone has your table, and who to start with. "}
            {join && <>Join at <b className="wrap-anywhere">{join}</b></>}
          </p>
        )}
      </div>
      <div className="on-surface flex flex-wrap items-start gap-3 bg-surface px-5 py-3 lg:px-10">
        <button type="button" onClick={toggle} aria-pressed={bell} className="inline-flex min-h-12 items-center rounded-lg border-2 border-line-strong px-4 font-bold hover:border-ink">{bell ? "Bell is on" : "Turn on the bell"}</button>
        {controls}
        <Link href={back} className="ml-auto inline-flex min-h-12 items-center font-bold underline underline-offset-4">Close this screen</Link>
      </div>
    </div>
  );
}
