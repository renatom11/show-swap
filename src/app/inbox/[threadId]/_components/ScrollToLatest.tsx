"use client";

import { useEffect, useRef } from "react";

/** With large text the field to write in is not fixed (see the page): then the last message has the whole screen, from its first line on. */
function toEnd(end: HTMLElement | null): void {
  const last = end?.parentElement?.querySelector("ol > li:last-child"), field = end?.parentElement?.nextElementSibling;
  if (!last || !field || getComputedStyle(field).position !== "static") return end?.scrollIntoView({ block: "end" });
  // How much the site's own bars cover, as this marker's margins have it.
  const { scrollMarginTop, scrollMarginBottom } = getComputedStyle(end!), box = last.getBoundingClientRect();
  const top = parseFloat(scrollMarginTop) + 8, bottom = window.innerHeight - parseFloat(scrollMarginBottom) - 8;
  window.scrollBy({ top: box.height > bottom - top ? box.top - top : box.bottom - bottom, behavior: "instant" });
}

/** Its first line under whatever stands above: the site's bar, and that of the conversation, which is as high as its words. */
function toTrade(card: HTMLElement): void {
  const bar = document.querySelector("#main header, main header"), style = bar && getComputedStyle(bar);
  const top = style?.position === "sticky" ? (parseFloat(style.top) || 0) + bar!.getBoundingClientRect().height : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  window.scrollBy({ top: card.getBoundingClientRect().top - top - 8, behavior: "instant" });
}

/**
 * Sits after the last message. Brings it into view when the page opens and when a message arrives,
 * unless the reader has scrolled up to read something older.
 */
export function ScrollToLatest({ lastId, lastIsMine, trade = 0 }: { lastId: number; lastIsMine: boolean; /** The newest message is a step of this trade, which says what to do now. */ trade?: number }) {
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
    // A link to a trade leads to that trade, and an answer that does not fit to what both can do now.
    const at = !opened.current && /^#trade-\d+$/.test(location.hash) ? location.hash.slice(1) : `trade-${trade}`;
    const card = document.getElementById(at);
    if (!opened.current || lastIsMine || visible.current) { if (card) toTrade(card); else toEnd(end.current); }
    opened.current = true;
  }, [lastId, lastIsMine, trade]);

  // The page's own scroll padding (globals.css) clears the composer and the tab bar already: with more, a short conversation went out of sight.
  return <div ref={end} className="h-px scroll-mb-2 @max-[17rem]:scroll-mt-(--header-h) @max-[17rem]:scroll-mb-(--tabs-h)" />;
}
