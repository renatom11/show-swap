"use client";

import { useState, type ReactNode } from "react";

/** On a phone the map waits for a tap, so the cards that were found are near the top. A wide screen has room for both. */
export function MapFold({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 font-bold underline decoration-2 underline-offset-4 md:hidden">
        {open ? "Hide the map" : "See them on the map"}
      </button>
      {/* The key starts the map again when it opens: only then can it measure itself and centre on a match. */}
      <div key={String(open)} className={open ? undefined : "hidden md:block"}>{children}</div>
    </>
  );
}
