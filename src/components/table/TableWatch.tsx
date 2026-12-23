"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const ASK_EVERY = 4_000;

/**
 * Asks for the version of a list every few seconds and re-renders the page only when it is not the one on screen. Works the
 * same on every phone signed in to the account, so a helper behind the table sees what the owner sees.
 */
export function TableWatch({ href, version }: { href: string; version: string }) {
  const router = useRouter();
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(href, { cache: "no-store" });
          const { v } = (await r.json()) as { v: string };
          if (!stop && r.ok && v !== version) router.refresh();
        } catch { /* one lost request on a hall's network means nothing */ }
      }
      if (!stop) timer = setTimeout(ask, ASK_EVERY);
    };
    timer = setTimeout(ask, ASK_EVERY);
    const back = () => { if (document.visibilityState === "visible") { clearTimeout(timer); void ask(); } };
    document.addEventListener("visibilitychange", back);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, [href, version, router]);
  return null;
}
