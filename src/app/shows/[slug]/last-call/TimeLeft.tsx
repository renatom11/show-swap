"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { spanText } from "@/lib/hours";
import { LAST_CALL_MINUTES } from "@/lib/last-call";

/**
 * "35 minutes left", counting down. It runs from the minutes the server gave and not from the phone's clock, which may be wrong
 * or in another time zone. No seconds: nobody should be hurried.
 */
export function TimeLeft({ minutes, closes }: { minutes: number; closes: string }) {
  const [left, setLeft] = useState(minutes);
  const [from, setFrom] = useState(minutes);
  if (from !== minutes) { setFrom(minutes); setLeft(minutes); }
  const router = useRouter();
  useEffect(() => {
    const end = performance.now() + minutes * 60_000;
    let over = false;
    const timer = setInterval(() => {
      const now = Math.ceil((end - performance.now()) / 60_000);
      setLeft(Math.max(0, now));
      if (now <= 0 && !over) { over = true; router.refresh(); }
    }, 5_000);
    return () => clearInterval(timer);
  }, [minutes, router]);
  return (
    <div>
      <p className="type-display text-[min(2.25rem,13vw)] md:text-5xl" role="timer">{left > 0 ? `${spanText(left)} left` : "Closing now"}</p>
      <div className="mt-3 h-2 max-w-md overflow-hidden rounded-full bg-black/25" aria-hidden="true">
        <div className="h-full rounded-full bg-[#ffe23d] transition-[width] duration-1000" style={{ width: `${Math.min(100, (100 * left) / LAST_CALL_MINUTES)}%` }} />
      </div>
      <p className="mt-2 text-on-felt">{closes}</p>
    </div>
  );
}
