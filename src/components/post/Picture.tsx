"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { cx } from "@/components/cx";
import { Button } from "@/components/ui";
import { canvasPen, pageFont } from "@/lib/post-art/canvas";
import type { Pen } from "@/lib/post-art/pen";
import { SIZES } from "@/lib/post-art/sheet";

export type PostFormat = "post" | "story";
const NAMES: Record<PostFormat, string> = { post: "Post", story: "Story" };

/** Draws in the shape asked for, and keeps the file ready: a phone only opens its share sheet right after the tap. */
export function usePicture(draw: (pen: Pen, format: PostFormat) => void, format: PostFormat): { canvas: RefObject<HTMLCanvasElement | null>; file: Blob | null; failed: boolean } {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useState<{ draw: typeof draw; format: PostFormat; file: Blob | null } | null>(null);
  useEffect(() => {
    let current = true;
    const finish = (file: Blob | null) => { if (current) setDone({ draw, format, file }); };
    void pageFont().then((family) => {
      const el = canvas.current, ctx = el?.getContext("2d");
      if (!current) return;
      if (!el || !ctx) return finish(null);
      const { width, height } = SIZES[format];
      // Setting the size also wipes it.
      el.width = width; el.height = height;
      draw(canvasPen(ctx, family), format);
      el.toBlob(finish, "image/png");
    }).catch(() => finish(null));
    return () => { current = false; };
  }, [draw, format]);
  const now = done?.draw === draw && done.format === format ? done : null;
  return { canvas, file: now?.file ?? null, failed: Boolean(now && !now.file) };
}

/** The picture itself. `children` lie on top of it, placed in percent. */
export function Picture({ canvas, format, label, children }: { canvas: RefObject<HTMLCanvasElement | null>; format: PostFormat; label: string; children?: ReactNode }) {
  const { width, height } = SIZES[format];
  return (
    <div className={cx("relative mx-auto w-full overflow-hidden rounded-lg bg-sunken shadow-case", format === "story" ? "max-w-xs md:max-w-sm" : "max-w-md")} style={{ aspectRatio: `${width} / ${height}` }}>
      <canvas ref={canvas} width={width} height={height} role="img" aria-label={label} className="block h-full w-full" />
      {children}
    </div>
  );
}

export function FormatChoice({ format, onChange }: { format: PostFormat; onChange: (f: PostFormat) => void }) {
  return (
    <fieldset className="mb-4 flex flex-wrap justify-center gap-2">
      <legend className="sr-only">Shape of the picture</legend>
      {(["post", "story"] as const).map((f) => (
        <label key={f} className="inline-flex min-h-11 cursor-pointer items-center rounded-full border-2 border-line-strong bg-surface px-5 font-bold has-checked:border-ink has-checked:bg-ink has-checked:text-bg has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
          <input type="radio" name="format" className="sr-only" checked={format === f} onChange={() => onChange(f)} />{NAMES[f]}
        </label>
      ))}
    </fieldset>
  );
}

const canShare = (file: File) => typeof navigator !== "undefined" && Boolean(navigator.canShare?.({ files: [file] }));

/** Share, save, copy. `text`: null while there is no link for it yet. `sent` is called when any of it went out. */
export function SendOut({ blob, name, text, sent }: { blob: Blob | null; name: string; text: string | null; sent?: () => void }) {
  const [said, setSaid] = useState("");
  const [byHand, setByHand] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const copy = async (): Promise<boolean> => {
    if (!text) return false;
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  };
  const save = () => {
    const url = URL.createObjectURL(blob!), a = document.createElement("a");
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    sent?.();
    setSaid("Picture saved.");
  };
  const share = async () => {
    const file = new File([blob!], name, { type: "image/png" });
    if (!canShare(file)) return save();
    sent?.();
    // Many apps take the picture and drop the words, so they are on the clipboard too.
    const copied = copy();
    try {
      await navigator.share({ files: [file], ...(text && { text }) });
      setSaid((await copied) ? "The text is copied too, if the app left it out." : "");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setSaid("This phone did not open its share menu. Save the picture instead.");
    }
  };
  const copyText = async () => {
    sent?.();
    if (await copy()) { setSaid("Text copied."); return; }
    setByHand(true);
    requestAnimationFrame(() => box.current?.select());
  };
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" disabled={!blob} onClick={share} className="grow">Share</Button>
        <Button size="lg" variant="secondary" disabled={!blob} onClick={save} className="grow">Save picture</Button>
      </div>
      <div className="mt-5">
        <label htmlFor="post-text" className="font-bold">Text to paste with it</label>
        <textarea id="post-text" ref={box} readOnly value={text ?? ""} placeholder="Getting the link…" rows={6} className="mt-1.5 block w-full rounded-lg border-2 border-line-strong bg-surface p-3 leading-relaxed field-sizing-content" />
        <Button variant="secondary" disabled={!text} onClick={copyText} className="mt-3">Copy text</Button>
      </div>
      <p role="status" className="mt-3 min-h-6 font-semibold">{byHand ? "Select the text and copy it." : said}</p>
    </div>
  );
}
