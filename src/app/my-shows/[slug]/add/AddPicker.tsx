"use client";

import { useActionState, useLayoutEffect, useRef, useState } from "react";
import { CardRow, type CardTileData } from "@/components/CardTile";
import type { MarketValueData } from "@/components/MarketValue";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { Badge, Notice, Panel, Select, SubmitButton } from "@/components/ui";
import type { FormState } from "../../../cards/_lib/options";
import { addCardsAction } from "../../actions";

export interface AddPickerProps {
  showId: number;
  cards: (CardTileData & { id: number; inCase: boolean; value: MarketValueData | null; /** People at large whose want list matches it. */ wantedBy?: number })[];
  locations: { value: string; label: string }[];
}

export function AddPicker({ showId, cards, locations }: AddPickerProps) {
  const [state, action] = useActionState<FormState, FormData>(addCardsAction.bind(null, showId), {});
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [location, setLocation] = useState(locations[0]?.value ?? "");
  const form = useRef<HTMLFormElement>(null);
  // React resets the form's fields once the action has run, without telling the state behind them. When the action
  // comes back with an error, write the chosen location and the ticks into the fields again before the browser
  // paints, so the retry sends what the vendor picked and not "On the floor" with nothing ticked.
  const chosen = useRef({ location, picked });
  useLayoutEffect(() => { chosen.current = { location, picked }; }, [location, picked]);
  useLayoutEffect(() => {
    if (!state.error || !form.current) return;
    const where = form.current.elements.namedItem("location");
    if (where instanceof HTMLSelectElement) where.value = chosen.current.location;
    for (const box of form.current.querySelectorAll<HTMLInputElement>('input[name="card"]:not(:disabled)')) {
      box.checked = chosen.current.picked.has(Number(box.value));
    }
  }, [state]);
  const free = cards.filter((c) => !c.inCase);
  const allOn = free.length > 0 && picked.size === free.length;

  return (
    <form ref={form} action={action}>
      <Panel
        padded={false}
        title={
          free.length > 0 ? (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
              <input type="checkbox" className="size-5 accent-primary" checked={allOn} onChange={() => setPicked(allOn ? new Set() : new Set(free.map((c) => c.id)))} />
              <span>{allOn ? "Clear selection" : `Select all ${free.length} not in the case`}</span>
            </label>
          ) : (
            <span className="text-base">All of these are in your case already</span>
          )
        }
      >
        <ul className="divide-y divide-line">
          {cards.map((card) => (
            <li key={card.id} className={cx(picked.has(card.id) && "bg-sunken")}>
              <label className={cx("block", !card.inCase && "cursor-pointer")}>
                <CardRow
                  card={card}
                  value={card.value}
                  className={cx(card.inCase && "opacity-60")}
                  leading={
                    <span className="-m-2 flex size-11 items-center justify-center">
                      <input
                        type="checkbox" name="card" value={card.id} className="size-5 accent-primary" disabled={card.inCase}
                        checked={card.inCase || picked.has(card.id)}
                        onChange={() => setPicked((prev) => { const next = new Set(prev); if (!next.delete(card.id)) next.add(card.id); return next; })}
                      />
                    </span>
                  }
                  actions={
                    card.inCase || card.wantedBy ? (
                      <>
                        {!!card.wantedBy && <Badge tone="trade">Wanted by {card.wantedBy === 1 ? "1 person" : `${card.wantedBy} people`}</Badge>}
                        {card.inCase && <Badge>In your case</Badge>}
                      </>
                    ) : undefined
                  }
                />
              </label>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 mt-4 space-y-2 md:bottom-4">
        {state.error && <Notice tone="error" className="shadow-case">{state.error}</Notice>}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border-2 border-ink bg-surface p-2.5 shadow-case md:gap-3 md:p-3">
          <Select aria-label="Where will these cards be?" name="location" options={locations} value={location} onChange={(e) => setLocation(e.target.value)} />
          <SubmitButton pendingLabel="Adding…" className="px-4!">{picked.size ? `Add ${plural(picked.size, "card")}` : "Add cards"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
