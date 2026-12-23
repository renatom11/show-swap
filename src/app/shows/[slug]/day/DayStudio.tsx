"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { cx } from "@/components/cx";
import { Button, Checkbox, Input, Notice } from "@/components/ui";
import { POSTER, PREVIEW } from "@/lib/day-art/size";
import type { Choices } from "@/lib/day/facts";
import { drawAction, shareAction, stopAction, type Which } from "./actions";
import type { Drawing } from "./draw";
import { posterPng, previewJpeg, svgUrl } from "./picture";

export interface Tick { /** A group or one thing (Choices.off), or "me". */ id: string; label: string; hint?: string }
export interface TickGroup { title: string; ticks: Tick[] }
interface Props {
  which: Which;
  first: Drawing;
  choices: Choices;
  groups: TickGroup[];
  /** The address of the public page, or null while it is private. */
  link: string | null;
  takenDown: boolean;
  fileName: string;
}

const OFFLINE = "That did not go through. Check your connection and try again: nothing has changed.";

/** The picture, what is on it, and who can see it. */
export function DayStudio({ which, first, choices: saved, groups, link: linkNow, takenDown, fileName }: Props) {
  const [choices, setChoices] = useState(saved);
  const [drawing, setDrawing] = useState(first);
  const [link, setLink] = useState(linkNow);
  const [png, setPng] = useState<{ svg: string; file: File; url: string } | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [drawing_, startDraw] = useTransition();
  const [sending, startSend] = useTransition();
  const asked = useRef(0);

  // Made before anybody asks for it: a phone only opens its share sheet straight after a tap, not after a second of drawing.
  const { poster } = drawing;
  useEffect(() => {
    if (!poster) return;
    let url = "", over = false;
    posterPng(poster).then((blob) => {
      if (over) return;
      const file = new File([blob], fileName, { type: "image/png" });
      url = URL.createObjectURL(file);
      setPng({ svg: poster, file, url });
      setCanShare(typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }));
    }).catch(() => { if (!over) setNote({ tone: "error", text: "This browser could not make a picture file. A screenshot works too." }); });
    return () => { over = true; if (url) URL.revokeObjectURL(url); };
  }, [poster, fileName]);
  const ready = png && png.svg === poster ? png : null;

  function change(id: string, on: boolean) {
    const next: Choices = id === "me" ? { ...choices, me: on } : { ...choices, off: on ? choices.off.filter((x) => x !== id) : [...choices.off, id] };
    setChoices(next);
    setNote(null);
    const mine = ++asked.current;
    startDraw(async () => {
      try {
        const r = await drawAction(which, next);
        // Only the last tap counts.
        if (mine !== asked.current) return;
        if (r.ok) setDrawing(r.drawing);
        else setNote({ tone: "error", text: r.message });
      } catch {
        if (mine !== asked.current) return;
        setChoices(choices);
        setNote({ tone: "error", text: OFFLINE });
      }
    });
  }

  async function share() {
    if (!ready) return;
    try {
      await navigator.share({ files: [ready.file] });
    } catch (e) {
      // Closing the sheet is not an error.
      if ((e as Error).name !== "AbortError") setNote({ tone: "error", text: "Your phone did not open its share sheet. Save the picture instead." });
    }
  }

  function publish() {
    if (!drawing.preview) return;
    const preview = drawing.preview;
    setNote(null);
    startSend(async () => {
      try {
        const form = new FormData();
        form.set("choices", JSON.stringify(choices));
        const picture = await previewJpeg(preview, PREVIEW.width, PREVIEW.height);
        if (picture) form.set("preview", picture, "preview.jpg");
        const r = await shareAction(which, form);
        if (!r.ok) return setNote({ tone: "error", text: r.message });
        setNote(link ? { tone: "success", text: "The page shows this picture now." } : null);
        setLink(new URL(r.path, window.location.href).href);
        setDrawing((d) => ({ ...d, onPage: true }));
      } catch {
        setNote({ tone: "error", text: OFFLINE });
      }
    });
  }
  function stop() {
    setNote(null);
    startSend(async () => {
      try {
        const r = await stopAction(which);
        if (!r.ok) return setNote({ tone: "error", text: r.message });
        setLink(null);
        setDrawing((d) => ({ ...d, onPage: false }));
        setNote({ tone: "success", text: "The link is off. Whoever opens it finds nothing there." });
      } catch {
        setNote({ tone: "error", text: OFFLINE });
      }
    });
  }
  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setNote({ tone: "success", text: "Copied." });
    } catch {
      setNote({ tone: "error", text: "Your browser does not let us copy. Press and hold the address instead." });
    }
  }
  const hasSheet = canShare;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] lg:gap-10">
      <div className="lg:sticky lg:top-4 lg:self-start">
        <div className={cx("transition-opacity", drawing_ && "opacity-60")} aria-busy={drawing_}>
          {poster ? (
            // The finished file as soon as there is one, so that pressing and holding it on a phone saves the real picture.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={ready?.url ?? svgUrl(poster)} width={POSTER.width} height={POSTER.height} alt={drawing.alt} className="block h-auto w-full rounded-lg shadow-case" />
          ) : (
            <div className="flex aspect-3/4 items-center justify-center rounded-lg border-2 border-dashed border-line-strong p-8 text-center text-muted">Nothing is ticked, so there is nothing to draw.</div>
          )}
        </div>
        <div className="mt-4 flex gap-3">
          {hasSheet && <Button onClick={share} disabled={!ready} size="lg" className="flex-1">Share picture</Button>}
          {ready ? (
            <a href={ready.url} download={fileName} className={cx("inline-flex min-h-14 flex-1 items-center justify-center rounded-lg px-6 text-center text-lg leading-tight font-bold", hasSheet ? "border-2 border-line-strong bg-surface text-ink hover:border-ink" : "bg-primary text-on-primary hover:bg-primary-hover")}>Save picture</a>
          ) : (
            <Button disabled size="lg" variant={hasSheet ? "secondary" : "primary"} className="flex-1">Save picture</Button>
          )}
        </div>
      </div>

      <div className="min-w-0 space-y-8">
        {note && <Notice tone={note.tone}>{note.text}</Notice>}
        <section aria-labelledby="who">
          <h2 id="who" className="type-title text-xl">{link ? "Anybody with the link can see it" : "Only you can see it"}</h2>
          {takenDown ? (
            <p className="mt-1 text-muted">Your link to this day was taken down by the people who run ShowSwap. The picture is still yours to save.</p>
          ) : link ? (
            <div className="mt-3 space-y-3">
              <Input label="The address of your page" value={link} readOnly onFocus={(e) => e.currentTarget.select()} />
              <div className="flex flex-wrap gap-3">
                <Button onClick={copy}>Copy the link</Button>
                <Button href={link} variant="secondary">See the page</Button>
                <Button onClick={stop} disabled={sending} variant="ghost">Switch it off</Button>
              </div>
              {!drawing.onPage && poster && (
                <div className="rounded-lg bg-sunken p-4">
                  <p className="mb-3">The page still shows the picture as it was when you put it there.</p>
                  <Button onClick={publish} disabled={sending || drawing_} variant="secondary">{sending ? "One moment…" : "Put this one there"}</Button>
                </div>
              )}
              <p className="text-sm text-muted">The page has the picture and one line about the show, and nothing else of yours. Switched off, the address is gone for good. Previews that a chat has shown already stay in that chat.</p>
            </div>
          ) : (
            <>
              <p className="mt-1 mb-4 text-muted">Tick what may be on it, then make a page for it. The page has the picture and one line about the show, and nothing else of yours. You can switch it off again.</p>
              <Button onClick={publish} disabled={!poster || sending || drawing_} variant="secondary">{sending ? "One moment…" : "Get a link to share"}</Button>
            </>
          )}
        </section>

        <section aria-labelledby="what">
          <h2 id="what" className="type-title text-xl">What is on it</h2>
          <div className="mt-2 divide-y divide-line border-y border-line">
            {groups.map((g) => (
              <fieldset key={g.title} className="py-3">
                <legend className="float-left mb-1 w-full text-sm font-bold text-muted">{g.title}</legend>
                <div className="clear-both">
                  {g.ticks.map((t) => (
                    <Checkbox key={t.id} label={t.label} hint={t.hint} className="wrap-anywhere" checked={t.id === "me" ? choices.me : !choices.off.includes(t.id)} onChange={(e) => change(t.id, e.currentTarget.checked)} />
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
