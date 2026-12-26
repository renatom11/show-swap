import { useEffect, type RefObject } from "react";

/** How much a bar takes that stays under the header, for what stands or stops below it (globals.css). Nothing once it is gone. */
export function useHeight(bar: RefObject<HTMLElement | null>, name: "--notes-h" | "--call-h" | "--word-h", shown: boolean): void {
  useEffect(() => {
    const el = bar.current, root = document.documentElement.style;
    if (!shown || !el) return;
    const seeing = new ResizeObserver(() => root.setProperty(name, `${el.offsetHeight}px`));
    seeing.observe(el);
    return () => { seeing.disconnect(); root.removeProperty(name); };
  }, [bar, name, shown]);
}
