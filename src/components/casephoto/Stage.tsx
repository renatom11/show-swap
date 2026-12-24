"use client";
// A photo with marks on it that a thumb can move and make bigger. Every mark is a button for the keyboard, but a finger always touches the
// photo: which card it meant is worked out from the marks around it, so that marks can be small and close together.
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { cx } from "@/components/cx";
import { FULL, type CasePhoto, type Spot } from "@/lib/casephoto/spot";

export type MarkKind = "here" | "held" | "gone" | "ask" | "nfs" | "come";
export interface Mark extends Spot { key: string; kind: MarkKind; label: string }
const MOST = 6, clamp = (z: number) => Math.min(MOST, Math.max(1, z));
/** Told apart by what is drawn in them, not by color alone. */
const LOOK: Record<MarkKind, [string, string]> = {
  here: ["size-[14px] bg-[#ffe23d]", ""], held: ["size-[20px] bg-[#ffd09c] text-[#171500]", "‖"], gone: ["size-[20px] bg-[#551a21] text-white", "✕"],
  ask: ["size-[24px] bg-white text-[#171500]", "?"], nfs: ["size-[20px] bg-white text-[#171500]", "–"], come: ["size-[20px] bg-white text-[#171500]", "!"],
};

export function MarkDot({ kind, className }: { kind: MarkKind; className?: string }) {
  const [look, sign] = LOOK[kind];
  return <span aria-hidden="true" className={cx("grid shrink-0 place-items-center rounded-full border-2 border-[#171500] text-[12px] leading-none font-extrabold shadow-[0_0_0_1.5px_#fff]", look, className)}>{sign}</span>;
}

export interface StageProps {
  photo: Pick<CasePhoto, "src" | "width" | "height">;
  label: string;
  marks: readonly Mark[];
  /** The mark they picked. */
  picked?: string;
  /** Where they tapped and there is none. */
  at?: Spot | null;
  /** `least`: how far from a mark still is on it, in the measure of dotAt(). */
  onTap: (spot: Spot, least: number) => void;
  onMark: (key: string) => void;
  /** Lower on a phone, so that what is to be done with it is on the screen too. */
  low?: boolean;
}
export function Stage({ photo, label, marks, picked, at, onTap, onMark, low }: StageProps) {
  const frame = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1), [aim, setAim] = useState<Spot | null>(null), [stop, setStop] = useState(0);
  /** What stays under the fingers while it grows: a place in the photo, and where on the screen that is. */
  const hold = useRef<{ fx: number; fy: number; px: number; py: number } | null>(null), pinch = useRef<{ far: number; zoom: number } | null>(null);
  const grab = (px: number, py: number) => {
    const f = frame.current!, i = inner.current!;
    hold.current = { px, py, fx: (f.scrollLeft + px) / i.offsetWidth, fy: (f.scrollTop + py) / i.offsetHeight };
  };
  useLayoutEffect(() => {
    const f = frame.current, i = inner.current, h = hold.current;
    if (!f || !i || !h) return;
    f.scrollLeft = h.fx * i.offsetWidth - h.px;
    f.scrollTop = h.fy * i.offsetHeight - h.py;
  }, [zoom]);
  const step = (by: number) => { const f = frame.current!; grab(f.clientWidth / 2, f.clientHeight / 2); setZoom((z) => clamp(z * by)); };
  const fingers = (e: TouchEvent) => {
    const [a, b] = [e.touches[0], e.touches[1]], box = frame.current!.getBoundingClientRect();
    return { far: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), px: (a.clientX + b.clientX) / 2 - box.left, py: (a.clientY + b.clientY) / 2 - box.top };
  };
  const tapAt = (spot: Spot) => { const i = inner.current!; onTap(spot, 22 / Math.max(i.offsetWidth, i.offsetHeight)); };
  const whole = (n: number) => Math.min(FULL, Math.max(0, Math.round(n)));
  const show = (s: Spot) => {
    const f = frame.current!, i = inner.current!;
    f.scrollTo({ left: (s.x / FULL) * i.offsetWidth - f.clientWidth / 2, top: (s.y / FULL) * i.offsetHeight - f.clientHeight / 2 });
  };
  const keys = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const move = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (move) {
      e.preventDefault();
      const by = (e.shiftKey ? 50 : 200) / Math.sqrt(zoom), from = aim ?? at ?? { x: FULL / 2, y: FULL / 2 }, next = { x: whole(from.x + move[0] * by), y: whole(from.y + move[1] * by) };
      setAim(next);
      show(next);
    } else if ((e.key === "Enter" || e.key === " ") && aim) { e.preventDefault(); tapAt(aim); }
  };
  // Left to right, one row after the other.
  const order = [...marks].sort((a, b) => Math.round(a.y / 700) - Math.round(b.y / 700) || a.x - b.x), into = Math.min(stop, order.length - 1);
  const walk = (e: KeyboardEvent, i: number) => {
    const to = e.key === "ArrowRight" || e.key === "ArrowDown" ? i + 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? order.length - 1 : -1;
    if (to < 0 || to >= order.length) return;
    e.preventDefault();
    setStop(to);
    inner.current!.querySelectorAll<HTMLElement>("[data-mark]")[to]?.focus();
  };
  const lay = (s: Spot) => ({ left: `${s.x / 100}%`, top: `${s.y / 100}%` });
  const target = aim ?? at;
  return (
    <div>
      <div
        ref={frame} tabIndex={0} role="group" aria-label={`${label}. Arrow keys move a pointer over the photo, Enter taps there.`} data-stage
        className="relative overflow-auto overscroll-contain rounded-xl border-2 border-line-strong bg-[#0b3728] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ aspectRatio: `${photo.width} / ${photo.height}`, maxHeight: low ? "56svh" : undefined, maxWidth: low ? undefined : `max(18rem, ${Math.round((58 * photo.width) / photo.height)}svh)`, touchAction: "pan-x pan-y" }}
        onKeyDown={keys} onBlur={(e) => { if (e.target === e.currentTarget) setAim(null); }}
        onTouchStart={(e) => { if (e.touches.length === 2) pinch.current = { far: fingers(e).far, zoom }; }}
        onTouchMove={(e) => { if (e.touches.length === 2 && pinch.current) { const f = fingers(e); grab(f.px, f.py); setZoom(clamp((pinch.current.zoom * f.far) / pinch.current.far)); } }}
        onTouchEnd={(e) => { if (e.touches.length < 2) pinch.current = null; }}
      >
        <div
          ref={inner} className="relative cursor-crosshair" style={{ width: `${zoom * 100}%`, aspectRatio: `${photo.width} / ${photo.height}` }}
          onClick={(e) => {
            // Enter on a mark comes as a click too, without a place.
            if ((e.target as HTMLElement).closest("[data-mark]")) return;
            const box = e.currentTarget.getBoundingClientRect();
            setAim(null);
            tapAt({ x: whole(((e.clientX - box.left) / box.width) * FULL), y: whole(((e.clientY - box.top) / box.height) * FULL) });
          }}
        >
          {/* From this site and private: not through the image optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt="" width={photo.width} height={photo.height} draggable={false} className="size-full max-w-none select-none" />
          {order.map((m, i) => (
            <button
              key={m.key} type="button" data-mark={m.kind} tabIndex={i === into ? 0 : -1} aria-label={m.label} aria-pressed={picked === m.key} style={lay(m)}
              className={cx("pointer-events-none absolute grid size-[44px] -translate-1/2 place-items-center rounded-full", picked === m.key && "border-4 border-[#ffe23d] shadow-[0_0_0_2px_#171500,inset_0_0_0_2px_#171500]")}
              onFocus={() => setStop(i)} onKeyDown={(e) => walk(e, i)} onClick={() => onMark(m.key)}
            ><MarkDot kind={m.kind} /></button>
          ))}
          {target && <span aria-hidden="true" data-at className="pointer-events-none absolute size-[44px] -translate-1/2 rounded-full border-4 border-white shadow-[0_0_0_2px_#171500,inset_0_0_0_2px_#171500]" style={lay(target)} />}
        </div>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2">
        {([["Bigger", 1.6, "+"], ["Smaller", 1 / 1.6, "−"]] as const).map(([name, by, sign]) => (
          <button key={name} type="button" onClick={() => step(by)} disabled={by > 1 ? zoom >= MOST : zoom <= 1} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 font-bold hover:bg-sunken disabled:opacity-55"><span aria-hidden="true" className="text-2xl leading-none">{sign}</span>{name}</button>
        ))}
      </div>
    </div>
  );
}
