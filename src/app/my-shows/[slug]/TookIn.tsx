"use client";

import { useId, useState, useTransition } from "react";
import { aloud } from "@/components/aloud";
import { Button } from "@/components/ui";
import { tookInAction } from "../actions";

/** After "Traded": the card that came for it, in one line, or Skip. */
export function TookIn({ id, name, onSkip }: { id: number; name: string; onSkip: () => void }) {
  const field = useId(), [line, setLine] = useState(""), [error, setError] = useState(""), [pending, start] = useTransition();
  return (
    <form
      className="w-full rounded-lg bg-sunken p-3" data-took-in
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          let r: Awaited<ReturnType<typeof tookInAction>>;
          try { r = await tookInAction(id, line); } catch { r = { ok: false, message: "Could not reach ShowSwap, so that was not saved. Try again." }; }
          setError(r.ok ? "" : r.message);
          if (r.ok) aloud(`${r.message}.`);
        });
      }}
    >
      <label htmlFor={field} className="font-bold">What did you get? <span className="font-normal text-muted">(optional)</span></label>
      <input
        id={field} value={line} onChange={(e) => setLine(e.target.value)} maxLength={120} autoComplete="off" autoCapitalize="words" enterKeyHint="done" placeholder="Koufax 1955 Topps PSA 5"
        aria-describedby={`${field}-hint`} className="mt-1 h-12 w-full rounded-lg border-2 border-line-strong bg-surface px-3 text-base text-ink placeholder:text-muted hover:border-ink"
      />
      <p id={`${field}-hint`} className="mt-1 text-sm text-muted">It goes in this case and in My cards.</p>
      {error && <p role="alert" className="mt-1 text-sm font-bold text-danger-text">{error}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="submit" size="sm" className="min-h-11!" disabled={pending || !line.trim()}>{pending ? "Adding…" : "Add it"}</Button>
        <Button size="sm" variant="secondary" className="min-h-11!" aria-label={`Skip: what you got for ${name}`} onClick={onSkip}>Skip</Button>
      </div>
    </form>
  );
}
