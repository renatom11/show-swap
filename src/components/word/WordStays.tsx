"use client";
// Only on a phone whose owner ticked "Also when the organizer writes to everybody" (../ring/WordTick.tsx): when the strip has scrolled away, its words stay
// under the header until "OK", two lines each. "Your turn" stands above them. Together with the header they never take more than half of the screen. On a
// small or much enlarged one only the newest stays (in up to four of the very short lines there), the older one after its "OK"; and where even that
// does not fit, as under a tall "Your turn", the strip only scrolls, as it does for everybody.
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { wordFrom, type Word } from "@/lib/word";
import { useHeight } from "../height";

/** Less room than this: two at once would be two halves of a sentence. */
const LOW = 150, NONE = 3;
export function WordStays({ lines, strip, onOk }: { lines: readonly Word[]; strip: RefObject<HTMLDivElement | null>; onOk: (ids: number[]) => void }) {
  const [gone, setGone] = useState(false), [room, setRoom] = useState(0), [fit, setFit] = useState({ key: "", less: 0 });
  const top = useRef<HTMLElement>(null), bar = useRef<HTMLDivElement>(null);
  const key = `${lines.map((w) => w.id).join()} ${room}`, less = fit.key === key ? fit.less : lines.length > 1 && room < LOW ? 1 : 0, on = gone && room > 0 && less < NONE;
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    // Under the header it can't be read any more.
    const seeing = new IntersectionObserver(([e]) => setGone(!e.isIntersecting && e.boundingClientRect.top < innerHeight / 2), { rootMargin: "-60px 0px 0px 0px" });
    seeing.observe(el);
    return () => seeing.disconnect();
  }, [strip]);
  useEffect(() => {
    // What the bars above leave of the upper half: --call-h comes and goes with "Your turn".
    const look = () => { if (top.current) setRoom(Math.floor(innerHeight / 2 - top.current.getBoundingClientRect().top)); }, moved = new MutationObserver(look);
    look();
    moved.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    addEventListener("resize", look);
    return () => { moved.disconnect(); removeEventListener("resize", look); };
  }, []);
  useLayoutEffect(() => {
    if (on && bar.current && bar.current.offsetHeight > room) setFit({ key, less: less + 1 });
  }, [on, room, key, less]);
  useHeight(bar, "--word-h", on);
  const shown = less ? lines.slice(0, 1) : lines, back = () => { strip.current?.scrollIntoView({ block: "center" }); strip.current?.focus({ preventScroll: true }); };
  return (
    <>
      <i ref={top} aria-hidden="true" className="pointer-events-none fixed top-[calc(var(--top-h)+var(--call-h,0px))] h-0 print:hidden" />
      {on && (
        <div ref={bar} className="fixed inset-x-0 top-[calc(var(--top-h)+var(--call-h,0px))] z-20 border-b-2 border-line-strong bg-sunken text-sm leading-snug print:hidden" data-word-stays={less}>
          <div className="page-x flex items-center gap-x-3 py-1">
            <button type="button" onClick={back} className="min-h-11 min-w-0 flex-1 space-y-1 text-left wrap-anywhere">
              {shown.map((w, i) => <span key={w.id} className={less === 1 ? "line-clamp-2 max-[17rem]:line-clamp-4" : "line-clamp-2"}><b>{i > 0 || less ? "" : "Organizer, "}{wordFrom(w, true, true)}</b> {w.text}</span>)}
              <span className="sr-only"> Show all of it at the top of the page</span>
            </button>
            <button type="button" onClick={() => onOk(shown.map((w) => w.id))} className="min-h-11 min-w-11 shrink-0 font-bold underline decoration-2 underline-offset-4">OK<span className="sr-only">, put away what the organizer wrote</span></button>
          </div>
        </div>
      )}
    </>
  );
}
