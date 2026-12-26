import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { roomFor, type Strip } from "@/lib/strips";

/** How much a bar takes that stays under the header, for what stands or stops below it (globals.css). Nothing once it is gone. */
export function useHeight(bar: RefObject<HTMLElement | null>, name: Strip | "--header-h", shown: boolean): void {
  useEffect(() => {
    const el = bar.current, root = document.documentElement.style;
    if (!shown || !el) return;
    const seeing = new ResizeObserver(() => root.setProperty(name, `${el.offsetHeight}px`));
    seeing.observe(el);
    return () => { seeing.disconnect(); root.removeProperty(name); };
  }, [bar, name, shown]);
}

/** What a strip may take now (src/lib/strips.ts), and how wide the screen is. 0 wide: not known yet. */
export function useRoom(strip: Strip): { room: number; wide: number } {
  const [now, setNow] = useState({ room: 0, wide: 0 });
  useLayoutEffect(() => {
    const root = document.documentElement, look = () => {
      const room = roomFor(strip, innerHeight, (s) => parseFloat(root.style.getPropertyValue(s)) || 0), wide = innerWidth;
      setNow((was) => (was.room === room && was.wide === wide ? was : { room, wide }));
    };
    // The others come and go.
    const moved = new MutationObserver(look);
    look();
    moved.observe(root, { attributes: true, attributeFilter: ["style"] });
    addEventListener("resize", look);
    return () => { moved.disconnect(); removeEventListener("resize", look); };
  }, [strip]);
  return now;
}
