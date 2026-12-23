"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/** Shorter than this and the page itself is the answer. */
const PATIENCE = 250;
const GIVE_UP = 30_000;

/**
 * Says that a tap was heard while the next page is on its way: on hall Wi-Fi that takes seconds, and without a sign people tap
 * again. It listens to links and search forms, so no page has to know about it.
 */
export function GoingBar() {
  const path = usePathname(), query = useSearchParams().toString();
  const here = `${path}?${query}`;
  // The page the wait began on: arriving anywhere else ends it.
  const [from, setFrom] = useState<string | null>(null);
  if (from !== null && from !== here) setFrom(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, end: ReturnType<typeof setTimeout> | undefined;
    const go = (to: URL) => {
      if (to.origin !== location.origin || (to.pathname === location.pathname && to.search === location.search)) return;
      const at = `${location.pathname}${location.search}`;
      clearTimeout(timer);
      clearTimeout(end);
      timer = setTimeout(() => {
        if (`${location.pathname}${location.search}` === at) setFrom(here);
      }, PATIENCE);
      end = setTimeout(() => setFrom(null), GIVE_UP);
    };
    const onClick = (e: MouseEvent) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (a && !a.hasAttribute("download") && (!a.target || a.target === "_self")) go(new URL(a.href));
    };
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      // Forms that save say so on their own button.
      if (form.method !== "get" || !form.getAttribute("action")) return;
      const to = new URL(form.action);
      to.search = new URLSearchParams([...new FormData(form)].map(([k, v]) => [k, String(v)])).toString();
      go(to);
    };
    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    return () => {
      clearTimeout(timer);
      clearTimeout(end);
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit);
    };
  }, [here]);

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-(--header-h) z-50 flex justify-center">
      {from !== null && <span className="mt-2 rounded-full bg-ink px-4 py-1.5 font-bold text-bg shadow-case">Loading…</span>}
    </div>
  );
}
