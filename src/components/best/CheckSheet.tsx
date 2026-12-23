"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/cx";
import { Button } from "@/components/ui";
import { CLEAN, MAX_NOTE, setMark, type Level, type Look, type Side } from "@/lib/best/look";
import { isMeasured, list, measuredText, sideWords } from "@/lib/best/words";
import { CenterTool } from "./CenterTool";
import type { PhotoSide } from "./kept";
import { usePhoto } from "./usePhoto";
import { ZonePad } from "./Zones";

export interface CheckSheetProps {
  /** "B07" */
  at: string;
  title: string;
  vendor: string;
  /** What is on the label, or the condition the vendor names. */
  label: string;
  slab: boolean;
  look: Look;
  /** For the photos on this phone. */
  who: number; slug: string; id: number;
  /** Noted before: it can be taken back. */
  known: boolean;
  /** `half`: they are about to turn it over. */
  onSave: (look: Look, half: boolean) => void;
  onForget: () => void;
  onClose: () => void;
}

const GUIDE = {
  front: "Corners, edges, then tilt it under the light for the surface. Tap what is not clean.",
  back: "Look for white along the edges and on the corners. Tap what is not clean.",
};
const BY_EYE = ["Looks centered", "A little off", "Clearly off"];
const LOOKS = ["", "Looks great", "Fine", "Not for me"];

/** One copy in one hand, the phone in the other: the whole screen, big places to tap, nothing to type. */
export function CheckSheet(p: CheckSheetProps) {
  const box = useRef<HTMLDialogElement>(null), top = useRef<HTMLHeadingElement>(null);
  const [look, setLook] = useState(p.look);
  const [step, setStep] = useState<PhotoSide>("front");
  const [measuring, setMeasuring] = useState(false);
  useEffect(() => { if (box.current && !box.current.open) box.current.showModal(); }, []);
  useEffect(() => { top.current?.scrollIntoView({ block: "end" }); top.current?.focus({ preventScroll: true }); }, [step, measuring]);
  const photo = usePhoto(p.who, p.slug, p.id, step);

  const side = look[step] ?? CLEAN;
  const change = (s: Side) => setLook((l) => ({ ...l, [step]: s }));
  const turn = () => {
    const next = { ...look, front: look.front ?? CLEAN };
    setLook(next);
    p.onSave(next, true);
    setStep("back");
  };
  const save = (l: Look) => { p.onSave(l, false); p.onClose(); };

  let body: ReactNode, foot: ReactNode;
  if (measuring && photo.url) {
    return (
      <Shell box={box} {...p}>
        <h2 ref={top} tabIndex={-1} className="type-title scroll-mt-4 text-2xl outline-none">Measure the centering</h2>
        <CenterTool url={photo.url} onClose={() => setMeasuring(false)} onDone={(found) => { change({ marks: side.marks, off: side.off, ...found }); setMeasuring(false); }} />
      </Shell>
    );
  }
  const extras = (
    <>
      <PhotoBox photo={photo} side={p.slab ? "slab" : step} onMeasure={p.slab ? undefined : () => setMeasuring(true)} />
      {(p.slab || step === "back") && (
        <label className="block">
          <span className="font-bold">Something to remember</span> <span className="text-sm text-muted">(optional, only you see it)</span>
          <textarea
            value={look.note} onChange={(e) => setLook({ ...look, note: e.target.value })} maxLength={MAX_NOTE} rows={2} placeholder="What the vendor said about it"
            className="mt-1.5 block w-full rounded-lg border-2 border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-muted"
          />
        </label>
      )}
    </>
  );
  if (p.slab) {
    body = (
      <>
        <h2 ref={top} tabIndex={-1} className="type-title scroll-mt-4 text-2xl outline-none">How does it look to you?</h2>
        <p className="leading-snug text-muted">The label says {p.label}. Look at the card in it, and at the slab: scratches, chips, a tilted card.</p>
        <Choice name="How it looks" options={LOOKS.slice(1)} value={look.eye - 1} onPick={(i) => setLook({ ...look, eye: (i + 1) as 1 | 2 | 3 })} tall />
        {extras}
      </>
    );
    foot = <Button size="lg" className="min-w-0 flex-1" disabled={!look.eye} onClick={() => save(look)}>{look.eye ? "Save" : "Pick one first"}</Button>;
  } else {
    const words = sideWords(side);
    body = (
      <>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h2 ref={top} tabIndex={-1} className="type-title scroll-mt-4 text-2xl outline-none">The {step}</h2>
          <p className="type-number text-muted">{step === "front" ? "1 of 2" : "2 of 2"}</p>
        </div>
        <p className="mt-0! leading-snug">{GUIDE[step]}</p>
        <ZonePad side={side} onTap={(zone, level: Level) => change(setMark(side, zone, level))} />
        <p className="min-h-[2.75em] text-center leading-snug" role="status"><b>{words.length ? cap(list(words)) : `Nothing noted on the ${step}`}</b><span className="block text-sm text-muted">Once: a little. Twice: clearly. A third time: clean.</span></p>
        {isMeasured(side) ? (
          <div className="flex flex-wrap items-center gap-x-3 rounded-lg bg-sunken px-4 py-2" data-measured>
            <p className="min-w-0 flex-1 basis-40"><span className="text-sm text-muted">Measured: </span><b>{measuredText(side)}</b></p>
            <Button variant="ghost" size="sm" className="px-1!" onClick={() => change({ marks: side.marks, off: side.off })}>By eye instead</Button>
          </div>
        ) : <Choice name="Centering" options={BY_EYE} value={side.off} onPick={(i) => change({ ...side, off: i as Level })} />}
        {extras}
      </>
    );
    foot = step === "front" ? (
      <Button size="lg" className="min-w-0 flex-1" onClick={turn}>Front done, turn it over</Button>
    ) : (
      <>
        <Button size="lg" className="min-w-0 flex-1 px-3!" onClick={() => save({ ...look, front: look.front ?? CLEAN, back: look.back ?? CLEAN })}>Back done, save</Button>
        <Button variant="ghost" size="lg" className="shrink-0 px-3!" onClick={() => setStep("front")}>Front</Button>
      </>
    );
  }
  return (
    <Shell box={box} {...p}>
      {body}
      <div className="flex flex-wrap gap-x-4 empty:hidden">
        {!p.slab && step === "back" && <Button variant="ghost" size="sm" className="px-0!" onClick={() => save({ ...look, front: look.front ?? CLEAN, back: null })}>I could not see the back</Button>}
        {p.known && <Button variant="ghost" size="sm" className="px-0!" onClick={() => { p.onForget(); p.onClose(); }}>Forget what I noted on this copy</Button>}
      </div>
      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-line bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{foot}</div>
    </Shell>
  );
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

function Shell({ box, at, title, vendor, label, onClose, children }: Pick<CheckSheetProps, "at" | "title" | "vendor" | "label" | "onClose"> & { box: React.RefObject<HTMLDialogElement | null>; children: ReactNode }) {
  return (
    <dialog ref={box} onCancel={(e) => { e.preventDefault(); onClose(); }} aria-label={`Check the copy at ${at}`} className="m-0 h-dvh max-h-none w-full max-w-none overflow-x-hidden overflow-y-auto overscroll-contain bg-surface p-0 text-ink backdrop:bg-black/60 md:mx-auto md:my-[4dvh] md:h-auto md:max-h-[92dvh] md:max-w-lg md:rounded-xl" data-check>
      <div className="felt flex flex-wrap items-center gap-x-3 px-4 py-2">
        <span className="type-number max-w-[45%] shrink-0 rounded-md bg-[#ffe23d] px-2.5 py-1 text-xl leading-tight wrap-anywhere text-[#171500]">{at}</span>
        <p className="min-w-0 flex-1 basis-24 text-sm leading-tight wrap-anywhere"><b className="line-clamp-2">{title}</b><span className="line-clamp-1 text-on-felt-muted">{[label, vendor].filter(Boolean).join(", ")}</span></p>
        <button type="button" onClick={onClose} className="ml-auto min-h-12 shrink-0 px-1 font-bold underline underline-offset-4">Close</button>
      </div>
      <div className="space-y-4 px-4 pt-3">{children}</div>
    </dialog>
  );
}

function Choice({ name, options, value, onPick, tall }: { name: string; options: readonly string[]; value: number; onPick: (i: number) => void; tall?: boolean }) {
  return (
    <div role="group" aria-label={name} className={cx("grid gap-2", tall ? "grid-cols-1" : "grid-cols-[repeat(auto-fit,minmax(6.25rem,1fr))]")}>
      {options.map((o, i) => (
        <button key={o} type="button" aria-pressed={value === i} onClick={() => onPick(i)} className={cx("min-h-14 touch-manipulation rounded-lg border-2 px-2 leading-tight font-bold", value === i ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface")}>{o}</button>
      ))}
    </div>
  );
}

function PhotoBox({ photo, side, onMeasure }: { photo: ReturnType<typeof usePhoto>; side: string; onMeasure?: () => void }) {
  return (
    <div className="rounded-xl border border-line p-3">
      {photo.url ? (
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a photo on this phone */}
          <img src={photo.url} alt={`Your photo of the ${side}`} className="max-h-32 w-20 shrink-0 rounded-md object-cover" />
          <div className="min-w-0 flex-1">
            {onMeasure && <Button variant="secondary" size="sm" className="min-h-12!" onClick={onMeasure}>Measure the centering</Button>}
            <div><Button variant="ghost" size="sm" className="px-0!" onClick={photo.drop}>Delete the photo</Button></div>
          </div>
        </div>
      ) : (
        <label className="flex min-h-12 cursor-pointer items-center justify-center rounded-lg border-2 border-line-strong bg-surface px-4 text-center font-bold has-focus-visible:outline-3 has-focus-visible:outline-focus">
          <span>{photo.busy ? "Reading it…" : `Take a photo of the ${side}`} <span className="font-normal text-muted">(optional)</span></span>
          <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={photo.busy} onChange={(e) => { void photo.take(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      <p className="mt-2 text-sm leading-snug text-muted">Photos stay on this phone. They are never uploaded, and they go when you sign out, or after two weeks.</p>
      {photo.trouble && <p role="alert" className="mt-1 text-sm font-bold text-danger-text">{photo.trouble}</p>}
    </div>
  );
}
