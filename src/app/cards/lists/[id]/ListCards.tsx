"use client";

import { useState, useTransition } from "react";
import { CardRow, type CardTileData } from "@/components/CardTile";
import type { MarketValueData } from "@/components/MarketValue";
import { cx } from "@/components/cx";
import { plural } from "@/components/format";
import { Button, Notice, Panel } from "@/components/ui";
import type { ActionResult } from "../../_lib/options";
import { removeFromListAction } from "../actions";

export interface ListCardsProps {
  listId: number;
  cards: (CardTileData & { id: number; value: MarketValueData | null })[];
}

export function ListCards({ listId, cards }: ListCardsProps) {
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  const selected = cards.filter((c) => picked.has(c.id)).map((c) => c.id);
  const allPicked = selected.length === cards.length;

  const remove = (ids: number[]) =>
    start(async () => {
      let r: ActionResult;
      try {
        r = await removeFromListAction(listId, ids);
      } catch {
        r = { ok: false, message: "Could not reach ShowSwap. Check your connection and try again." };
      }
      setResult(r);
      if (r.ok) setPicked(new Set());
    });

  return (
    <div>
      {result && <Notice tone={result.ok ? "success" : "error"} className="mb-3">{result.message}</Notice>}
      <Panel
        padded={false}
        title={
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
            <input
              type="checkbox" className="size-5 accent-primary" checked={allPicked}
              onChange={() => setPicked(allPicked ? new Set() : new Set(cards.map((c) => c.id)))}
            />
            <span>{allPicked ? "Clear selection" : "Select all"}</span>
          </label>
        }
        actions={
          selected.length > 0 && (
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => remove(selected)}>
              {pending ? "Removing…" : `Take ${plural(selected.length, "card")} off the list`}
            </Button>
          )
        }
      >
        <ul className="divide-y divide-line">
          {cards.map((card) => (
            <li key={card.id} className={cx(picked.has(card.id) && "bg-sunken")}>
              <CardRow
                card={card}
                value={card.value}
                leading={
                  <label className="-m-2 flex size-11 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox" className="size-5 accent-primary" aria-label={`Select ${card.name}`} checked={picked.has(card.id)}
                      onChange={() => setPicked((prev) => { const next = new Set(prev); if (!next.delete(card.id)) next.add(card.id); return next; })}
                    />
                  </label>
                }
                actions={
                  <>
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => remove([card.id])} aria-label={`Take ${card.name} off the list`}>Take off list</Button>
                    <Button size="sm" variant="ghost" href={`/cards/${card.id}`} aria-label={`Edit ${card.name}`}>Edit</Button>
                  </>
                }
              />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
