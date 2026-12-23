"use client";

import { useEffect, useRef } from "react";
import { QrCode } from "@/components/signs/QrCode";

export interface HandOverProps {
  /** What they asked for, small, at the top. */
  about: string;
  /** Drawn as large as the phone allows: the booth. Left out when there is no booth to go to. */
  booth?: string;
  /** Who is there, or in one line what there is to know. */
  title: string;
  /** The way there, in one breath. */
  way?: string;
  note?: string;
  /** A path on this site. The code opens it without an account, and tells nobody that it was read. */
  path: string;
  caption: string;
  /** Whose phone this is: "Tell them Vintage Vault sent you." */
  sender?: string;
  /** The vendor's own two buttons. Without `onSent` there is only one. */
  onSent?: () => void;
  onClose: () => void;
}

/** The phone turned round: one calm screen for somebody who has never seen this site. White in both themes, for the camera. */
export function HandOver({ about, booth, title, way, note, path, caption, sender, onSent, onClose }: HandOverProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // Not a button: with large text the page would open scrolled down to it.
    dialog?.focus();
    dialog?.scrollTo(0, 0);
    let lock: { release(): Promise<void> } | null = null;
    let gone = false;
    navigator.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }, () => {});
    // The page behind must not scroll under a thumb.
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { gone = true; void lock?.release(); document.documentElement.style.overflow = before; };
  }, []);
  return (
    <dialog ref={ref} tabIndex={-1} onClose={onClose} aria-label={booth ? `The way to booth ${booth}` : title} data-hand-over
      className="m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto bg-white p-0 text-[#12211b] outline-none [color-scheme:light]">
      <div className="mx-auto flex min-h-full max-w-lg flex-col px-5 pt-5 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <p className="text-center text-base leading-snug text-[#4a5b52] wrap-anywhere">{about}</p>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-4 text-center">
          {booth && (
            <p>
              <span className="type-title block text-2xl leading-none">Booth</span>
              <span className="type-number block text-[min(30vw,9rem)] leading-[1.05] wrap-anywhere">{booth}</span>
            </p>
          )}
          <p className="type-title text-2xl leading-tight wrap-anywhere">{title}</p>
          {way && <p className="text-xl leading-snug font-bold" data-way>{way}</p>}
          {note && <p className="leading-snug">{note}</p>}
          <QrCode value={`${location.origin}${path}`} label={caption} className="mt-1 w-full max-w-[min(14rem,30dvh)]" />
          <p className="max-w-sm text-base leading-snug">{caption}</p>
          {sender && <p className="text-base font-bold wrap-anywhere">Tell them {sender} sent you.</p>}
        </div>
        <div className="flex flex-wrap gap-2 border-t border-[#cbd4cc] pt-3">
          <button type="button" onClick={onClose} className="min-h-13 flex-1 basis-28 rounded-lg border-2 border-[#75867c] px-4 font-bold">{onSent ? "Back" : "Done"}</button>
          {onSent && <button type="button" onClick={onSent} className="min-h-13 flex-[2] basis-44 rounded-lg bg-[#0f5c42] px-4 font-bold text-white">They’re on their way</button>}
        </div>
      </div>
    </dialog>
  );
}
