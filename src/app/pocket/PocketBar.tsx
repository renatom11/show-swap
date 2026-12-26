"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/cx";
import { useHeight, useRoom } from "@/components/height";

/** In place of the header, on every page of the saved copy. With large letters it would be half of the screen: then it scrolls with the page (@/lib/strips). */
export function PocketBar({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null), { room } = useRoom("--pocket-h"), [high, setHigh] = useState(0), stays = high > 0 && high <= room;
  useLayoutEffect(() => {
    const el = bar.current!, look = () => setHigh(el.offsetHeight), seeing = new ResizeObserver(look);
    look();
    seeing.observe(el);
    return () => seeing.disconnect();
  }, []);
  useHeight(bar, "--pocket-h", stays);
  return <div ref={bar} className={cx("z-40 border-b border-line bg-surface", stays && "sticky top-(--notes-h,0px)")} data-pocket-bar={stays ? "stays" : ""}>{children}</div>;
}
