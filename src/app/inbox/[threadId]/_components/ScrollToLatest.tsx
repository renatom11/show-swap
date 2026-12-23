"use client";

import { useEffect, useRef } from "react";

/**
 * Sits after the last message. Brings it into view when the page opens and when a message arrives,
 * unless the reader has scrolled up to read something older.
 */
export function ScrollToLatest({ lastId, lastIsMine }: { lastId: number; lastIsMine: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const visible = useRef(true);

  useEffect(() => {
    const el = end.current;
    if (!el) return;
    // The margin counts "about one message away from the end" as still being at the end.
    const observer = new IntersectionObserver(([e]) => { visible.current = e.isIntersecting; }, { rootMargin: "0px 0px 160px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!lastId) return;
    if (!opened.current || lastIsMine || visible.current) end.current?.scrollIntoView({ block: "end" });
    opened.current = true;
  }, [lastId, lastIsMine]);

  // Clears the composer, and on a phone the tab bar under it.
  return <div ref={end} className="h-px scroll-mb-56 md:scroll-mb-36" />;
}
