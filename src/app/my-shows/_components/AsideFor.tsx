"use client";

import { useState } from "react";
import { ActionForm } from "@/app/cards/_components/ActionForm";
import { AsideFields } from "@/components/AsideFields";
import { Button, SubmitButton } from "@/components/ui";
import { asideLine, type AsideNote } from "@/lib/aside-words";
import { asideAction } from "../actions";

const LINK = "min-h-11 font-bold underline decoration-2 underline-offset-4";
export interface AsideForProps {
  card: number; name: string; notes: readonly AsideNote[];
  /** Aside without a word: how many. */
  rest: number;
  /** The times there are still today. Null: the show is not open, so nobody writes for whom. */
  backs: readonly string[] | null;
  /** It was put aside a moment ago: the line is open. It never has to be filled in. */
  fresh?: boolean;
  /** "Let it go" for those without a word too: where nothing else on the page does it. */
  free?: boolean;
}
/** For whom a card is aside, for the vendor: what is written, and one optional line. */
export function AsideFor({ card, name, notes, rest, backs, fresh, free }: AsideForProps) {
  // The note that is being changed, 0 for a new one.
  const [open, setOpen] = useState<number | null>(null), [shut, setShut] = useState(false);
  const form = (note?: AsideNote) => (
    <ActionForm key={note?.id ?? 0} action={async (prev, data) => { const r = await asideAction(card, "say", note?.id ?? 0, prev, data); if (!r.error) { setOpen(null); setShut(true); } return r; }} className="mt-1 mb-2 max-w-md rounded-lg bg-sunken p-3">
      <AsideFields backs={backs ?? []} note={note} />
      <div className="mt-3 flex flex-wrap gap-2">
        <SubmitButton size="sm" pendingLabel="Saving…">Save</SubmitButton>
        <Button size="sm" variant="secondary" onClick={() => { setOpen(null); setShut(true); }}>{note ? "Leave it" : "Not now"}</Button>
      </div>
    </ActionForm>
  );
  const go = (id: number, whom: string) => (
    <ActionForm action={asideAction.bind(null, card, "go", id)}><button type="submit" className={LINK} aria-label={`Let ${name} go${whom && `, for ${whom}`}`}>Let it go</button></ActionForm>
  );
  return (
    <div className="text-sm" data-aside>
      {notes.map((n) => (
        <div key={n.id}>
          <p className="font-bold wrap-anywhere">{asideLine(n)}</p>
          <div className="flex flex-wrap gap-x-5">
            {go(n.id, n.word)}
            {backs && open !== n.id && <button type="button" className={LINK} onClick={() => setOpen(n.id)} aria-label={`Change for whom ${name} is`}>Change for whom</button>}
          </div>
          {open === n.id && form(n)}
        </div>
      ))}
      {rest > 0 && (
        <div>
          {free && <p className="font-bold">{notes.length || rest > 1 ? `${rest} ${notes.length ? "more " : ""}put aside` : "Put aside"}</p>}
          {backs && (open === 0 || (fresh && !shut)) ? form() : (
            <div className="flex flex-wrap gap-x-5">
              {free && go(0, "")}
              {backs && <button type="button" className={LINK} onClick={() => setOpen(0)} aria-label={`For whom is ${name} aside?`}>For whom?</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
