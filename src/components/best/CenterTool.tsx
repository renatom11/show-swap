"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cx } from "@/components/cx";
import { Button } from "@/components/ui";
import { START, moveLine, ratioText, shareOf, type Lines } from "@/lib/best/center";

const NAMES = { x: ["Left edge of the card", "Left edge of the picture", "Right edge of the picture", "Right edge of the card"], y: ["Top edge of the card", "Top edge of the picture", "Bottom edge of the picture", "Bottom edge of the card"] };
/** Where the handles sit along their lines: two lines that nearly touch still have handles apart. */
const ALONG = [0.28, 0.72, 0.72, 0.28];
const ZOOM = 5;

/** Lines over somebody's own photo, and what they come to. Nothing is recognized or sent: the phone only divides two distances. */
export function CenterTool({ url, onDone, onClose }: { url: string; onDone: (found: { lr?: number; tb?: number }) => void; onClose: () => void }) {
  const [axis, setAxis] = useState<"x" | "y">("x");
  const [lines, setLines] = useState<{ x: Lines; y: Lines }>({ x: START, y: START });
  const [touched, setTouched] = useState({ x: false, y: false });
  const [held, setHeld] = useState<number | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  /** How large the photo is on the screen, when a finger went down on it. */
  const [shown, setShown] = useState({ w: 0, h: 0 });
  const box = useRef<HTMLDivElement>(null);
  const grip = useRef({ from: 0, was: 0 });
  const mine = lines[axis];
  const share = { x: shareOf(lines.x), y: shareOf(lines.y) };
  const found = { ...(touched.x && share.x !== null && { lr: share.x }), ...(touched.y && share.y !== null && { tb: share.y }) };

  const move = (i: number, to: number) => {
    setLines((l) => ({ ...l, [axis]: moveLine(l[axis], i, to) }));
    setTouched((t) => (t[axis] ? t : { ...t, [axis]: true }));
  };
  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return axis === "x" ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
  };
  const down = (e: PointerEvent<HTMLButtonElement>, i: number) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    grip.current = { from: at(e), was: mine[i] };
    setShown({ w: box.current!.clientWidth, h: box.current!.clientHeight });
    setHeld(i);
  };
  const key = (e: KeyboardEvent, i: number) => {
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    if (!by) return;
    e.preventDefault();
    move(i, mine[i] + by * (e.shiftKey ? 0.02 : 0.002));
  };
  const text = (s: number | null) => (s === null ? "no border" : ratioText(s));

  return (
    <div className="space-y-4" data-center-tool>
      <p className="leading-snug">Put the two outer lines on the edges of the card, and the two inner ones where its border ends.</p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Which way to measure">
        {(["x", "y"] as const).map((a) => (
          <button
            key={a} type="button" aria-pressed={axis === a} onClick={() => { setAxis(a); setHeld(null); }}
            className={cx("min-h-14 rounded-lg border-2 px-2 py-1.5 leading-tight font-bold", axis === a ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface")}
          >
            {a === "x" ? "Left and right" : "Top and bottom"}
            <span className="type-number block text-lg" data-share={a}>{touched[a] ? text(share[a]) : "–"}</span>
          </button>
        ))}
      </div>
      <div className="flex justify-center">
        <div ref={box} className="relative touch-none overflow-hidden rounded-lg bg-sunken select-none" style={size ? { aspectRatio: `${size.w} / ${size.h}`, width: `min(100%, calc(62dvh * ${size.w / size.h}))` } : { width: "100%" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a photo on this phone */}
          <img src={url} alt="Your photo of the card" draggable={false} className="pointer-events-none block h-auto w-full" onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
          {mine.map((p, i) => {
            const outer = i === 0 || i === 3;
            return (
              <span key={i} aria-hidden="true" className={cx("pointer-events-none absolute", axis === "x" ? "inset-y-0 w-0.5 -translate-x-1/2" : "inset-x-0 h-0.5 -translate-y-1/2", outer ? "bg-[#ffe23d]" : "bg-[#38e1ff]", "shadow-[0_0_0_1px_rgb(0_0_0/0.65)]")} style={{ [axis === "x" ? "left" : "top"]: `${p * 100}%` }} />
            );
          })}
          {mine.map((p, i) => {
            const outer = i === 0 || i === 3;
            // Kept inside the picture, so that a line at its very edge can still be held.
            const across = Math.min(Math.max(p, 0.07), 0.93), along = ALONG[i];
            return (
              <button
                key={i} type="button" role="slider" aria-label={NAMES[axis][i]} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 1000) / 10} aria-valuetext={`${Math.round(p * 1000) / 10}%, ${axis === "x" ? "left and right" : "top and bottom"} ${text(share[axis])}`}
                onPointerDown={(e) => down(e, i)} onPointerMove={(e) => { if (held === i) move(i, grip.current.was + at(e) - grip.current.from); }}
                onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)} onKeyDown={(e) => key(e, i)}
                className={cx("absolute grid size-[52px] -translate-1/2 touch-none place-items-center rounded-full border-2 border-black/70 text-[#171500]", outer ? "bg-[#ffe23d]/85" : "bg-[#38e1ff]/85", held === i && "opacity-40")}
                style={axis === "x" ? { left: `${across * 100}%`, top: `${along * 100}%` } : { top: `${across * 100}%`, left: `${along * 100}%` }}
              >
                <svg viewBox="0 0 24 24" className={cx("size-6", axis === "y" && "rotate-90")} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5" /></svg>
              </button>
            );
          })}
          {held !== null && <Loupe url={url} axis={axis} p={mine[held]} along={ALONG[held]} w={shown.w} h={shown.h} />}
        </div>
      </div>
      <p className="text-sm text-muted">Hold the phone flat above the card for the photo: a slanted one gives a wrong figure. A card without a border can only be judged by eye.</p>
      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-line bg-surface p-3">
        <Button size="lg" className="min-w-0 flex-1 px-3!" disabled={!Object.keys(found).length} onClick={() => onDone(found)}>
          {Object.keys(found).length ? `Keep ${[found.lr, found.tb].flatMap((s) => (s === undefined ? [] : [ratioText(s)])).join(" and ")}` : "Move the lines first"}
        </Button>
        <Button variant="ghost" size="lg" className="shrink-0 px-3!" onClick={onClose}>Back</Button>
      </div>
    </div>
  );
}

/** What is under the finger, larger, in the corner away from it. */
function Loupe({ url, axis, p, along, w, h }: { url: string; axis: "x" | "y"; p: number; along: number; w: number; h: number }) {
  const side = Math.min(132, w * 0.42), x = (axis === "x" ? p : along) * w, y = (axis === "x" ? along : p) * h;
  return (
    <div
      aria-hidden="true" className="pointer-events-none absolute overflow-hidden rounded-full border-4 border-white bg-no-repeat shadow-lg"
      style={{
        width: side, height: side, [x > w / 2 ? "left" : "right"]: 8, [y > h / 2 ? "top" : "bottom"]: 8,
        backgroundImage: `url(${url})`, backgroundSize: `${w * ZOOM}px ${h * ZOOM}px`, backgroundPosition: `${side / 2 - 4 - x * ZOOM}px ${side / 2 - 4 - y * ZOOM}px`,
      }}
    >
      <span className={cx("absolute bg-[#ff2d55]", axis === "x" ? "inset-y-0 left-1/2 w-px" : "inset-x-0 top-1/2 h-px")} />
    </div>
  );
}
