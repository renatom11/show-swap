"use client";

import { clockAt } from "@/lib/clock";
import { Button, Panel } from "@/components/ui";
import type { KeptTable as Kept } from "./kept";

/** Without signal, instead of the page that needs it. */
export function KeptTable({ t }: { t: Kept }) {
  return (
    <Panel className="mt-6 mb-8">
      <h1 className="font-bold">Trade night, round {t.round}</h1>
      <p className="type-display text-[min(3rem,14vw)]">Table {t.table}</p>
      {t.start && <p className="mt-3 text-lg">{t.start}</p>}
      <p role="status" className="mt-3 text-muted">No signal. This was your table when the phone last had some, until about {clockAt(t.until)}. After that, ask the organizer or look at the big screen.</p>
      <Button className="mt-4" onClick={() => location.reload()}>Try again</Button>
    </Panel>
  );
}
