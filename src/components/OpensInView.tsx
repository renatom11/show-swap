"use client";

import { useEffect, useRef, type ReactNode } from "react";

const show = (el: Element | null | undefined) => el?.scrollIntoView({ block: "nearest" });

/** A <details> whose last line, the button that does it, is on the screen once it is open. */
export function OpensInView({ className, children }: { className?: string; children: ReactNode }) {
  return <details className={className} onToggle={(e) => { if (e.target === e.currentTarget && e.currentTarget.open) show(e.currentTarget.lastElementChild); }}>{children}</details>;
}

/** For folded parts of a page: a link to one, /page#part, finds it open and on the screen. The browser does so only when it loads the page itself. */
export function OpensAtHash() {
  useEffect(() => {
    const go = () => {
      const part = document.getElementById(location.hash.slice(1))?.closest("details");
      if (part) { part.open = true; part.scrollIntoView(); }
    };
    go();
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);
  return null;
}

/** Something that a tap has just put on the page: it comes into view by itself. */
export function InView({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => { show(ref.current); }, []);
  return <section ref={ref} aria-label={label} className={className}>{children}</section>;
}
