"use client";

import { useState } from "react";
import { cx } from "@/components/cx";
import { QrCode } from "@/components/signs/QrCode";

/** `lines`: one true sentence for each kind of card, the most asked for first. White in both themes, for the camera on the other side. */
export function Knock({ url, show, lines }: { url: string; show: string; lines: { key: string; label: string; text: string }[] }) {
  const [on, setOn] = useState(lines[0].key);
  const line = lines.find((l) => l.key === on) ?? lines[0];
  return (
    <>
      {lines.length > 1 && (
        <div role="group" aria-label="What the table sells" className="mb-3">
          <p className="mb-1 font-bold">What does the table sell?</p>
          <div className="flex flex-wrap gap-2">
            {lines.map((l) => (
              <button key={l.key} type="button" aria-pressed={l.key === line.key} onClick={() => setOn(l.key)} className={cx("min-h-11 rounded-full border-2 px-4 py-1 text-left text-sm font-bold", l.key === line.key ? "border-ink bg-ink text-bg" : "border-line-strong bg-surface hover:border-ink")}>{l.label}</button>
            ))}
          </div>
        </div>
      )}
      <p className="mb-3 text-muted">Turn your phone round and show them this.</p>
      <section aria-label="For the table" className="flex flex-col items-center gap-4 rounded-xl border-2 border-line-strong bg-white px-5 py-6 text-center text-[#12211b] [color-scheme:light]" data-knock-page>
        <p className="type-title text-[1.75rem] leading-tight text-balance wrap-anywhere" aria-live="polite">{line.text}</p>
        <QrCode value={url} label="The way in for a table" className="w-full max-w-56" />
        <p className="text-xl leading-snug font-bold">Got some? Put ten cards up in three minutes. No import.</p>
        <p className="text-sm text-[#4a5b52] wrap-anywhere">{show} · {url.replace(/^https?:\/\//, "")}</p>
      </section>
    </>
  );
}
