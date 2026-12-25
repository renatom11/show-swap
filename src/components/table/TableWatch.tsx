"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import type { News } from "@/lib/data";
import type { TableLine } from "@/lib/line/words";
import { hearLine } from "@/components/line/heard";
import { hearNews, withNews } from "@/components/line/news";
import { poll } from "@/lib/poll";

/** While two people talk over the list. */
const ASK_EVERY = 4_000;

/**
 * Asks for the version of a list every few seconds and re-renders the page only when it is not the one on screen. Works the
 * same on every phone signed in to the account, so a helper behind the table sees what the owner sees.
 */
export function TableWatch({ href, version, everyMs = ASK_EVERY }: { href: string; version: string; everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    let stop = false;
    const end = poll(async () => {
      const r = await fetch(withNews(href), { cache: "no-store" });
      // The address has gone with an older version of the site: the page itself is still there, and brings the new one.
      if (!stop && r.status === 404) router.refresh();
      const { v, line, news } = (await r.json()) as { v: string; line?: TableLine | null; news?: News | null };
      if (!stop && r.ok) hearNews(news);
      // Who waits in line changes often: that is drawn without the rest of the page.
      if (!stop && r.ok && line !== undefined) hearLine(line);
      if (!stop && r.ok && v !== version) router.refresh();
      return r.ok;
    }, everyMs);
    return () => { stop = true; end(); };
  }, [href, version, everyMs, router]);
  return null;
}
