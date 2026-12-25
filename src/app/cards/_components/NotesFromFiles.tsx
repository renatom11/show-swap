"use client";

import { useState, useTransition } from "react";
import { plural } from "@/components/format";
import { Button, Notice } from "@/components/ui";
import { settleNotesAction } from "../actions";

/** Told once: these notes came along with a file and are public. The answer ends it. */
export function NotesFromFiles({ notes, count }: { notes: { name: string; note: string }[]; count: number }) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const answer = (stay: boolean) => start(async () => {
    const r = await settleNotesAction(stay).catch(() => null);
    if (!r?.ok) setError(r?.message ?? "Could not reach ShowSwap. Try again.");
  });
  return (
    <Notice className="mb-4">
      <p><b>Buyers can read {count === 1 ? "a note" : `${count.toLocaleString("en-US")} notes`} from your imported files.</b> Is that all right?</p>
      <details className="mt-1">
        <summary className="flex min-h-11 w-fit cursor-pointer items-center font-bold underline underline-offset-4">Read {count === 1 ? "it" : "them"}</summary>
        <ul className="max-h-80 list-disc space-y-1 overflow-y-auto pl-5 text-sm wrap-anywhere">
          {notes.map((n, i) => <li key={i}><b>{n.name}:</b> {n.note}</li>)}
          {count > notes.length && <li>…and {plural(count - notes.length, "more note")}.</li>}
        </ul>
      </details>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => answer(true)}>Yes, leave {count === 1 ? "it" : "them"}</Button>
        <Button size="sm" variant="secondary" disabled={pending} onClick={() => answer(false)}>No, only for me</Button>
      </div>
      {error && <p role="alert" className="mt-2 font-bold">{error}</p>}
    </Notice>
  );
}
