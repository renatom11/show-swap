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
  /** The first of them; `total` says how many there are. None is in the case yet. */
  cards: (CardTileData & { id: number; value: MarketValueData | null; /** People whose want list matches it, where there are enough of them. */ wantedBy?: number })[];
  /** Every card that matches the search and is not in the case, shown here or not. */
  total: number;
  /** The search, sent along so "all of them" means the same to the server. */
  q: string;
  listId?: number;
  /** Which cards, and in which order: for "all of them", and for the page after adding. */
  graded: boolean;
  byValue: boolean;
  locations: { value: string; label: string }[];
  /** The vendor's tables, when there are several. */
  tables: readonly string[];
}

/** For "Which table?". */
export const tableOptions = (tables: readonly string[]) => [{ value: "", label: "Which table? Not said" }, ...tables.map((t) => ({ value: t, label: `Table ${t}` }))];
export function AddPicker({ showId, cards, total, q, listId, graded, byValue, locations, tables }: AddPickerProps) {
  const [state, action] = useActionState<FormState, FormData>(addCardsAction.bind(null, showId), {});
  // With `all` on, every matching card goes in except the ones in `picked`: a big collection does not fit on one page.
  const [all, setAll] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const isOn = (id: number) => picked.has(id) !== all;
  const count = all ? total - picked.size : picked.size;
  const [location, setLocation] = useState(locations[0]?.value ?? "");
  const [table, setTable] = useState("");
  const form = useRef<HTMLFormElement>(null);
  // React resets the form's fields once the action has run, without telling the state behind them. When the action
  // comes back with an error, write the chosen location and the ticks into the fields again before the browser
  // paints, so the retry sends what the vendor picked and not "On the floor" with nothing ticked.
  const chosen = useRef({ location, table, all, picked });
  useLayoutEffect(() => { chosen.current = { location, table, all, picked }; }, [location, table, all, picked]);
  useLayoutEffect(() => {
    if (!state.error || !form.current) return;
    const where = form.current.elements.namedItem("location");
    if (where instanceof HTMLSelectElement) where.value = chosen.current.location;
    const which = form.current.elements.namedItem("table");
    if (which instanceof HTMLSelectElement) which.value = chosen.current.table;
    for (const box of form.current.querySelectorAll<HTMLInputElement>('input[data-card]')) {
      box.checked = chosen.current.picked.has(Number(box.value)) !== chosen.current.all;
    }
  }, [state]);

  return (
    <form ref={form} action={action}>
      {listId && <input type="hidden" name="list" value={listId} />}
      {graded && <input type="hidden" name="graded" value="1" />}
      {byValue && <input type="hidden" name="sort" value="value" />}
      {all && (
        <>
          <input type="hidden" name="all" value="1" />
          <input type="hidden" name="q" value={q} />
          {[...picked].map((id) => <input key={id} type="hidden" name="except" value={id} />)}
        </>
      )}
      <Panel
        padded={false}
        title={
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
            <input type="checkbox" className="size-5 accent-primary" checked={count === total} onChange={() => { setAll(count !== total); setPicked(new Set()); }} />
            <span>{total === 1 ? "Select it" : `Select all ${total.toLocaleString("en-US")}`}</span>
          </label>
        }
      >
        <ul className="divide-y divide-line">
          {cards.map((card) => (
            <li key={card.id} className={cx(isOn(card.id) && "bg-sunken")}>
              <label className="block cursor-pointer">
                <CardRow
                  card={card}
                  value={card.value}
                  leading={
                    <span className="-m-2 flex size-11 items-center justify-center">
                      <input
                        type="checkbox" data-card name={all ? undefined : "card"} value={card.id} className="size-5 accent-primary"
                        checked={isOn(card.id)}
                        onChange={() => setPicked((prev) => { const next = new Set(prev); if (!next.delete(card.id)) next.add(card.id); return next; })}
                      />
                    </span>
                  }
                  actions={
                    card.wantedBy ? <Badge tone="trade">Wanted by {card.wantedBy} people</Badge> : undefined
                  }
                />
              </label>
            </li>
          ))}
        </ul>
        {total > cards.length && (
          <p className="border-t border-line px-4 py-3 text-sm text-muted">
            And {plural(total - cards.length, "more card")}. “Select all” takes them too; to pick single ones, search for them.
          </p>
        )}
      </Panel>

      <div className="sticky bottom-[calc(var(--tabs-h)+0.5rem+env(safe-area-inset-bottom))] z-30 mt-4 space-y-2 md:bottom-4">
        {state.error && <Notice tone="error" className="shadow-case">{state.error}</Notice>}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl border-2 border-ink bg-surface p-2.5 shadow-case md:gap-3 md:p-3">
          <Select aria-label="Where will these cards be?" name="location" options={locations} value={location} onChange={(e) => setLocation(e.target.value)} />
          {tables.length > 0 && <Select aria-label="Which table?" name="table" options={tableOptions(tables)} value={table} onChange={(e) => setTable(e.target.value)} className="order-last col-span-2" />}
          <SubmitButton pendingLabel="Adding…" className="px-4!">{count ? `Add ${plural(count, "card")}` : "Add cards"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}
