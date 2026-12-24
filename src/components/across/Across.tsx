"use client";
// "Across the table": one phone does the talking for two people who stand opposite each other. This part is all a page carries: it opens the
// screen (./Screen.tsx) over the page for every link to #across or #ask-a-customer, so that a list of links can hold one like any other and
// the phone's back button closes it. The screen and its phrases come in when somebody opens it.
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import type { AcrossCard, Names } from "@/lib/across/card";
import type { Side } from "@/lib/across/talk";
import { liveUrl, showUrl } from "@/lib/pocket/names";
import { AcrossIcon } from "../icons";
import type { ScreenProps } from "./Screen";

const HASH: Record<Side, string> = { visitor: "#across", vendor: "#ask-a-customer" };
const sideOf = (hash: string | null): Side | null => (hash === HASH.visitor ? "visitor" : hash === HASH.vendor ? "vendor" : null);
const moved = "across:moved";
function subscribe(f: () => void) {
  const on = ["popstate", "hashchange", moved];
  for (const e of on) window.addEventListener(e, f);
  return () => { for (const e of on) window.removeEventListener(e, f); };
}
/** Longer than this, and the copy on the phone is quicker. */
const PATIENCE = 6000;

export interface AcrossProps {
  slug: string;
  card?: AcrossCard | null;
  /** Draws the line that opens it, for this side. Without it something else on the page has the link. */
  line?: Side;
  /** The saved copy of a show (src/app/pocket) brings everything along: it cannot fetch. */
  parts?: { Screen: ComponentType<ScreenProps>; names: () => Names };
}

export function Across({ slug, card = null, line, parts }: AcrossProps) {
  const side = useSyncExternalStore(subscribe, () => sideOf(location.hash), () => null);
  const [got, setGot] = useState<ComponentType<ScreenProps> | null>(null);
  const [lost, setLost] = useState(false);
  const mine = useRef(false);
  const Screen = parts?.Screen ?? got;

  useEffect(() => {
    const click = (e: MouseEvent) => {
      const to = e.target instanceof Element ? sideOf(e.target.closest("a")?.getAttribute("href") ?? null) : null;
      if (!to || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      setLost(false);
      history.pushState(null, "", location.pathname + location.search + HASH[to]);
      mine.current = true;
      dispatchEvent(new Event(moved));
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);

  const close = () => {
    // Back to where they were; the page behind it has not moved.
    if (mine.current) { mine.current = false; history.back(); return; }
    // The screen was opened from the copy on this phone, for want of signal. Closed, they are back on the page itself; without signal that is the copy again.
    if (parts && new URLSearchParams(location.search).has("saved")) { location.replace(liveUrl(location)); return; }
    history.replaceState(null, "", location.pathname + location.search);
    dispatchEvent(new Event(moved));
  };

  const waiting = side !== null && !Screen;
  useEffect(() => {
    if (!waiting) return;
    let gone = false;
    const other = async () => {
      if (gone) return;
      gone = true;
      const saved = navigator.serviceWorker?.controller && await caches.match(showUrl(slug)).catch(() => undefined);
      if (saved) location.replace(`${location.pathname.startsWith("/shows/") ? location.pathname : `/shows/${slug}`}?saved=1${location.hash}`);
      else setLost(true);
    };
    const timer = setTimeout(other, PATIENCE);
    import("@/components/across/Screen").then((m) => { clearTimeout(timer); if (!gone) setGot(() => m.Screen); }, other);
    return () => { gone = true; clearTimeout(timer); };
  }, [waiting, slug]);

  return (
    <>
      {line && <AcrossLine side={line} />}
      {waiting && (
        <p role="status" className="fixed inset-x-4 bottom-[calc(var(--tabs-h)+1rem)] z-50 mx-auto max-w-sm rounded-xl bg-ink px-4 py-3 text-center font-bold text-bg shadow-case">
          {lost ? "This needs signal the first time. Try again in a moment." : "Opening…"}
        </p>
      )}
      {side && Screen && <Screen side={side} card={card} names={parts?.names} onClose={close} />}
    </>
  );
}

/** The line on a card's page. */
export function AcrossLine({ side }: { side: Side }) {
  return (
    <p>
      <a href={HASH[side]} className="inline-flex min-h-11 items-center gap-2 leading-snug font-bold underline decoration-2 underline-offset-4" data-across-line>
        <AcrossIcon className="shrink-0 text-muted" />{side === "visitor" ? "Loud, or no shared language? Show it" : "Ask a customer on the screen"}
      </a>
    </p>
  );
}
