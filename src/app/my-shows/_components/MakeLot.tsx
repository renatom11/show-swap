"use client";

import { useState, useTransition } from "react";
import { makeLotAction } from "@/app/shows/[slug]/lots/actions";
import { plural } from "@/components/format";
import { Button, Input, Notice, Select } from "@/components/ui";

export interface MakeLotProps {
  showId: number;
  /** The ticked cards that can go in a lot. */
  ids: number[];
  /** How many ticked cards cannot: held, gone, or in a lot already. */
  left: number;
  lots: { id: number; name: string; size: number }[];
  onBack: () => void;
  onMade: (message: string) => void;
}

/** In the bar for ticked cards: a name, one line if there is something to say, done. */
export function MakeLot({ showId, ids, left, lots, onBack, onMade }: MakeLotProps) {
  // With one loose card there is no new lot to make, only one to join.
  const [lotId, setLotId] = useState(ids.length < 2 ? (lots[0]?.id ?? 0) : 0);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    try {
      const r = await makeLotAction(showId, ids, { name, note, lotId });
      if (r.ok) onMade(r.message); else setError(r.message);
    } catch {
      setError("Could not reach ShowSwap, so the lot was not made. Check your connection and try again.");
    }
  });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
      {error && <Notice tone="error">{error}</Notice>}
      {lots.length > 0 && (
        <Select label="Which lot" value={lotId} onChange={(e) => setLotId(Number(e.target.value))}>
          {ids.length > 1 && <option value={0}>A new lot</option>}
          {lots.map((l) => <option key={l.id} value={l.id}>{l.name} ({plural(l.size, "card")})</option>)}
        </Select>
      )}
      {lotId === 0 ? (
        <>
          <Input label="Name of the lot" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="Base set commons, near mint" autoComplete="off" />
          <Input label="One line about it" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} optional hint="No price: people ask at the table." autoComplete="off" />
        </>
      ) : <p className="text-sm">If a group has formed for that lot, it ends: they agreed on the lot as it was.</p>}
      {left > 0 && <p className="text-sm text-muted">{plural(left, "ticked card")} {left === 1 ? "stays" : "stay"} out: held, sold or in a lot already.</p>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={pending || !ids.length}>{pending ? "Saving…" : lotId ? `Add ${plural(ids.length, "card")}` : `Make a lot of ${ids.length}`}</Button>
        <Button variant="secondary" onClick={onBack}>Back</Button>
      </div>
    </form>
  );
}
