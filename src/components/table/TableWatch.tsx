"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { poll } from "@/lib/poll";

const ASK_EVERY = 4_000;

/**
 * Asks for the version of a list every few seconds and re-renders the page only when it is not the one on screen. Works the
 * same on every phone signed in to the account, so a helper behind the table sees what the owner sees.
 */
export function TableWatch({ href, version }: { href: string; version: string }) {
  const router = useRouter();
  useEffect(() => {
    let stop = false;
    const end = poll(async () => {
      const r = await fetch(href, { cache: "no-store" });
      const { v } = (await r.json()) as { v: string };
      if (!stop && r.ok && v !== version) router.refresh();
      return r.ok;
    }, ASK_EVERY);
    return () => { stop = true; end(); };
  }, [href, version, router]);
  return null;
}
