"use client";

import { useState, useTransition } from "react";
import { noteAction } from "../actions";

/** Under the vendor's own answer: one tap, and everybody who opens the card reads it too. */
export function NoteLine({ id, on }: { id: number; on: boolean }) {
  const [error, setError] = useState(""), [pending, start] = useTransition();
  return (
    <div className="max-w-[85%] px-1 text-right text-sm" data-note={on ? "in" : "out"}>
      {on && <span>In the note buyers see. </span>}
      <button
        type="button" disabled={pending} className="min-h-11 text-right font-bold underline decoration-2 underline-offset-4 disabled:opacity-55"
        onClick={() => start(async () => { try { setError((await noteAction(id, !on)).error ?? ""); } catch { setError("Could not reach ShowSwap. Try again."); } })}
      >
        {on ? "Take it out" : "Put this in the note buyers see"}
      </button>
      {error && <p role="alert" className="font-bold text-danger-text">{error}</p>}
    </div>
  );
}
