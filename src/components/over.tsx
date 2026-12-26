"use client";
// Something that opens over a page for a link like #across or #say, so that a list of links can hold one like any other and the phone's back
// button closes it. What is in it comes to the phone at the tap (src/components/across, src/components/say).
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { POCKET_PATH, liveUrl, showUrl } from "@/lib/pocket/names";

const moved = "over:moved";
function subscribe(f: () => void) {
  const on = ["popstate", "hashchange", moved];
  for (const e of on) window.addEventListener(e, f);
  return () => { for (const e of on) window.removeEventListener(e, f); };
}

/** `read` says what a hash opens, or null when it is not one of its own. It must not change. `saved`: this is the copy of the show on the phone. */
export function useOver<T extends string>(read: (hash: string | null) => T | null, saved: boolean): { at: T | null; close: () => void } {
  const at = useSyncExternalStore(subscribe, () => read(location.hash), () => null);
  const mine = useRef(false);
  useEffect(() => {
    // Another part of this page typed into the address line. Next.js does not hear of it, and would put the address from before back after the next save.
    const typed = () => { if (history.state !== null) return; mine.current = false; history.replaceState(null, "", location.href); };
    addEventListener("hashchange", typed);
    return () => removeEventListener("hashchange", typed);
  }, []);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      const hash = e.target instanceof Element ? e.target.closest("a")?.getAttribute("href") ?? null : null;
      if (!read(hash) || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      history.pushState(null, "", location.pathname + location.search + hash);
      mine.current = true;
      dispatchEvent(new Event(moved));
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, [read]);
  const close = () => {
    // Back to where they were; the page behind it has not moved.
    if (mine.current) { mine.current = false; history.back(); return; }
    // Opened from the copy on this phone, for want of signal. Closed, they are back on the page itself; without signal that is the copy again.
    if (saved && new URLSearchParams(location.search).has("saved")) { location.replace(liveUrl(location)); return; }
    history.replaceState(null, "", location.pathname + location.search);
    dispatchEvent(new Event(moved));
  };
  return { at, close };
}

/** Longer than this, and the copy on the phone is quicker. */
const PATIENCE = 6000;
/** Fetches what is to be shown once it is `wanted`. Without signal the saved copy of the show opens in its place, which has it. `load` must not change. */
export function useLate<T>(wanted: boolean, slug: string, load: () => Promise<T>): { got: T | null; lost: boolean } {
  const [got, setGot] = useState<{ it: T } | null>(null);
  const [lost, setLost] = useState(false);
  const waiting = wanted && !got;
  useEffect(() => {
    if (!waiting) return;
    let gone = false;
    const other = async () => {
      if (gone) return;
      gone = true;
      const saved = navigator.serviceWorker?.controller && await caches.match(showUrl(slug)).catch(() => undefined);
      if (saved) location.replace(`${POCKET_PATH.test(location.pathname) ? location.pathname : `/shows/${slug}`}?saved=1${location.hash}`);
      else setLost(true);
    };
    const timer = setTimeout(other, PATIENCE);
    load().then((it) => { clearTimeout(timer); if (!gone) setGot({ it }); }, other);
    // Closed and opened again, it starts afresh.
    return () => { gone = true; clearTimeout(timer); setLost(false); };
  }, [waiting, slug, load]);
  return { got: got && got.it, lost };
}

export function Late({ lost }: { lost: boolean }) {
  return (
    <p role="status" className="fixed inset-x-4 bottom-[calc(var(--tabs-h)+1rem)] z-50 mx-auto max-w-sm rounded-xl bg-ink px-4 py-3 text-center font-bold text-bg shadow-case">
      {lost ? "This needs signal the first time. Try again in a moment." : "Opening…"}
    </p>
  );
}
