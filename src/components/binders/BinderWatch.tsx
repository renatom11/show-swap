"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { poll } from "@/lib/poll";

const ASK_EVERY = 4_000;

/** Follows the other phone: asks for a version, and draws the page again only when it has moved. Says so when nobody answers. */
export function BinderWatch({ href, version }: { href: string; version: string }) {
  const router = useRouter();
  const [lost, setLost] = useState(false);
  useEffect(() => {
    let stop = false;
    const end = poll(async () => {
      try {
        const r = await fetch(href, { cache: "no-store" });
        if (!stop && r.status === 404) router.refresh(); // see TableWatch
        const { v } = (await r.json()) as { v: string };
        if (stop) return true;
        setLost(!r.ok);
        if (r.ok && v !== version) router.refresh();
        return r.ok;
      } catch {
        if (!stop) setLost(true);
        return false;
      }
    }, ASK_EVERY);
    return () => { stop = true; end(); };
  }, [href, version, router]);
  return lost ? <p role="status" className="mt-4 rounded-lg bg-sold-bg px-4 py-3 font-bold text-sold-fg">No connection. What you see may be a moment old, and it goes on by itself when the signal is back.</p> : null;
}
