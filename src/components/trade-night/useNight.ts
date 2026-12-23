"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { nextAsk } from "@/lib/poll";

export interface NightTime { v: string; /** ms, when the page was made. */ left: number; running: boolean }

/** "24:09" */
export const clockText = (ms: number) => {
  const s = Math.ceil(Math.max(0, ms) / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The countdown, and the question whether anything has changed. The time left comes from the server with every answer, so a phone with
 * a wrong clock, or one that slept through half a round, is right again with the first one. When the round is over everybody asks at once;
 * `spread` keeps 200 phones from doing it in the same second. The page is made again only after an answer came through, so without
 * signal it stays as it is.
 */
export function useNight(href: string, { v, left, running }: NightTime, { every, spread }: { every: number; spread: number }): { left: number; offline: boolean } {
  const router = useRouter();
  const [now, setNow] = useState(left);
  const [offline, setOffline] = useState(false);
  const end = useRef(0);

  useEffect(() => {
    end.current = Date.now() + left;
    let stop = false, misses = 0, asked = false;
    let timer: ReturnType<typeof setTimeout>;
    const show = () => setNow(running ? Math.max(0, end.current - Date.now()) : left);
    show();
    const ask = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(href, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
          const got = (await r.json()) as { v: string; left: number };
          if (stop) return;
          if (r.ok) {
            misses = 0;
            setOffline(false);
            if (running) end.current = Date.now() + got.left;
            asked = false;
            show();
            if (got.v !== v) router.refresh();
          } else misses++;
        } catch {
          if (++misses > 1 && !stop) setOffline(true);
        }
      }
      // It may be a big screen that nobody ever touches, so only missing answers make it slower.
      if (!stop) timer = setTimeout(ask, nextAsk(every, 0, misses));
    };
    timer = setTimeout(ask, every);
    const tick = setInterval(() => {
      show();
      // Once per round end, a little after it.
      if (running && !asked && Date.now() >= end.current) {
        asked = true;
        clearTimeout(timer);
        timer = setTimeout(ask, 300 + Math.random() * spread);
      }
    }, 500);
    const back = () => { if (document.visibilityState === "visible") void ask(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => { stop = true; clearTimeout(timer); clearInterval(tick); document.removeEventListener("visibilitychange", back); window.removeEventListener("online", back); };
  }, [href, v, left, running, every, spread, router]);

  return { left: now, offline };
}
