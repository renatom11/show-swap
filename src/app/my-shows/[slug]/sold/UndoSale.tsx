"use client";

import { useState, useTransition } from "react";
import { setCardAction } from "../../actions";

/** It counts as available again, and leaves the list. Of several copies, the last one. */
export function UndoSale({ id, title, several }: { id: number; title: string; several: boolean }) {
  const [pending, start] = useTransition(), [error, setError] = useState("");
  return (
    <>
      <button
        type="button" disabled={pending} aria-label={`Undo: ${title}`} className="min-h-11 font-bold underline decoration-2 underline-offset-4"
        onClick={() => start(async () => { const r = await setCardAction(id, { status: "available" }).catch(() => ({ ok: false, message: "Could not reach ShowSwap. Check your connection and try again." })); setError(r.ok ? "" : r.message); })}
      >{pending ? "One moment…" : several ? "Undo one" : "Undo"}</button>
      {error && <span role="alert" className="basis-full font-bold text-danger-text">{error}</span>}
    </>
  );
}
