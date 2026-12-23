"use client";
// The vendor's boxes: proposed from the cards they have, saved with two taps, corrected when a box looks different.
import { useMemo, useState } from "react";
import { plural } from "@/components/format";
import { Button, Notice } from "@/components/ui";
import { layOut, outOfOrder, type BoxSummary } from "@/lib/boxes/layout";
import { MAX_BOXES, SORTS, plainBox, propose, ruleWords, sortWords } from "@/lib/boxes/plan";
import type { Box, BoxCard } from "@/lib/boxes/types";
import { unpackRows, type PackedRows } from "@/lib/rows";
import { BoxForm } from "./BoxForm";
import { OutOfOrder, sortedAgain } from "./Checked";
import { newId, useBoxes, type Plan } from "./outbox";

/** The way to see at a glance whether ShowSwap has understood the box. */
export function Ends({ of: b }: { of: BoxSummary }) {
  if (!b.front) return null;
  return (
    <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm leading-snug" data-ends>
      {([["Front", b.front], ["Halfway", b.half], ["Back", b.back]] as const).map(([k, v]) => v && <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="font-semibold wrap-anywhere">{v}</dd></div>)}
    </dl>
  );
}
const shape = (b: Box) => (b.kind === "binder" ? `Binder, ${b.pockets} pockets a page` : b.kind === "case" ? (b.rows > 1 ? `Case, ${b.rows} shelves` : "Case") : b.rows > 1 ? `Box, ${b.rows} rows` : "Box, 1 row");

export function BoxDesk({ cards: packed, plan, slug }: { cards: PackedRows<BoxCard>; plan: Plan; slug: string }) {
  const cards = useMemo(() => unpackRows(packed), [packed]);
  const { boxes, say, waiting, offline, trouble } = useBoxes(plan, slug);
  const [draft, setDraft] = useState<Box | null>(null);
  const [saved, setSaved] = useState("");
  const layout = useMemo(() => layOut(boxes, cards), [boxes, cards]);
  // The keys are only drawn when a proposal is taken.
  const proposals = useMemo(() => { let n = 0; return propose(cards, boxes, layout, () => `new${n++}`); }, [cards, boxes, layout]);
  const loose = layout.loose.filter((c) => c.location === "on_floor").reduce((n, c) => n + Math.max(1, c.quantity), 0);
  const open = (b: Box) => { setSaved(""); setDraft(b); window.scrollTo({ top: 0 }); };
  const close = (note = "") => { setSaved(note); setDraft(null); window.scrollTo({ top: 0 }); };

  if (draft) {
    return (
      <BoxForm
        key={draft.key} start={draft} boxes={boxes} cards={cards} isNew={!boxes.some((b) => b.key === draft.key)} onCancel={() => close()}
        onSave={(box) => { say?.({ op: "save", box }); close(`${box.name} is saved.`); }}
        onDrop={() => { say?.({ op: "drop", key: draft.key }); close(`${draft.name} is gone. Your cards are untouched.`); }}
      />
    );
  }
  return (
    <>
      <div aria-live="polite">
        {saved && <Notice tone="success" className="mb-4">{saved}</Notice>}
        {trouble && <Notice tone="error" className="mb-4">{trouble}</Notice>}
        {waiting > 0 && offline && <p className="mb-4 text-sm font-bold">No signal. It works on this phone already and is sent when you are back.</p>}
      </div>

      {boxes.length > 0 && (
        <ul className="space-y-3">
          {layout.boxes.map((b) => (
            <li key={b.box.key} className="rounded-xl border-2 border-line-strong bg-surface p-3 md:p-4" data-box>
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1 basis-48">
                  <h2 className="type-title text-xl leading-tight wrap-anywhere">{b.box.name}</h2>
                  <p className="mt-1 leading-snug"><b>{plural(b.cards, "card")}</b>, {sortWords(b.box)}</p>
                  <p className="text-sm leading-snug text-muted wrap-anywhere">{shape(b.box)}. {ruleWords(b.box.rule, cards)}{b.box.tell && ". Buyers are told which box"}</p>
                </div>
                <Button size="sm" variant="secondary" className="min-h-11! shrink-0" onClick={() => open(b.box)}>Change<span className="sr-only"> {b.box.name}</span></Button>
              </div>
              <Ends of={b} />
              {outOfOrder(b.box) && <OutOfOrder box={b.box} say={say} />}
              {b.box.sort === "none" && b.box.was && b.box.was !== "none" && <Button size="sm" variant="secondary" className="mt-2 min-h-11!" onClick={() => say?.({ op: "save", box: sortedAgain(b.box), fresh: true })}>It is sorted again</Button>}
            </li>
          ))}
        </ul>
      )}

      {proposals.length > 0 && (
        <section aria-labelledby="from-cards" className={boxes.length ? "mt-8" : undefined}>
          <h2 id="from-cards" className="type-title text-xl">{boxes.length ? "Not in a box yet" : "How are they sorted?"}</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {proposals.map((p) => (
              <li key={p.box.name} className="py-3" data-proposal>
                <p className="leading-snug font-semibold">{p.fact}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {p.sorts.slice(0, 3).map((sort) => (
                    <Button key={sort} size="sm" variant="secondary" className="min-h-11!" onClick={() => open({ ...p.box, key: newId().slice(0, 24), sort })}>
                      {SORTS.find((s) => s.value === sort)!.label}<span className="sr-only">: {p.box.name}</span>
                    </Button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {boxes.length < MAX_BOXES && <Button variant={proposals.length ? "ghost" : "secondary"} className="mt-4" onClick={() => open({ ...plainBox(newId().slice(0, 24)), sort: "set" })}>{proposals.length ? "Something else" : "Add a box"}</Button>}
      {boxes.length > 0 && (
        <p className="mt-4 text-sm leading-snug text-muted">
          {loose > 0 && `${plural(loose, "card")} on the floor ${loose === 1 ? "is" : "are"} in none of these. `}
          When a card fits two boxes, it is taken to be in the one that says more about it. Your boxes are kept for your next show.
        </p>
      )}
    </>
  );
}
