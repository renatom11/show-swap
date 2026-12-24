"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { cardGradeLine, cardSetLine } from "@/components/format";
import type { CardTileData } from "@/components/CardTile";
import { PlaceText } from "@/components/boxes/PlaceText";
import type { Layout } from "@/lib/boxes/layout";
import type { Box } from "@/lib/boxes/types";
import { Checked } from "./Checked";
import type { useBoxes } from "./outbox";

const SHOWN = 3;
type Item = CardTileData & { show_card_id: number; card_id: number };

/** "Do you have...?", and somebody waits: where to put the hand. Cards that are in no box are not mentioned. */
export function InBoxes({ cards, layout, boxes, say }: { cards: readonly Item[]; layout: Layout; boxes: readonly Box[]; say: ReturnType<typeof useBoxes>["say"] }) {
  const [all, setAll] = useState(false);
  const [last, setLast] = useState(0);
  const found = cards
    .flatMap((card) => { const place = layout.where(card.show_card_id); return place ? [{ card, place }] : []; })
    .sort((a, b) => Number(a.place.aside) - Number(b.place.aside) || a.place.order[0] - b.place.order[0] || a.place.order[1] - b.place.order[1]);
  if (!found.length) return null;
  const many = cards.length > 1;
  return (
    <section aria-label="Where it is" className="mt-2 rounded-xl border-2 border-primary bg-surface px-3 md:px-4" data-in-boxes>
      <ul className="divide-y divide-line">
        {found.slice(0, all ? undefined : SHOWN).map(({ card, place }) => {
          const box = boxes.find((b) => b.key === place.box);
          return (
            <li key={card.show_card_id} className="py-2.5">
              {many && <p className="text-sm leading-snug text-muted wrap-anywhere"><b className="text-ink">{card.name}</b> {[cardSetLine(card), cardGradeLine(card)].filter(Boolean).join(" · ")}</p>}
              <PlaceText place={place} big />
              {box && !place.aside && <Checked box={box} card={card.card_id} name={card.name} slab={card.grader !== ""} say={say} latest={last === card.card_id} onTold={() => setLast(card.card_id)} />}
            </li>
          );
        })}
      </ul>
      {found.length > SHOWN && !all && <Button variant="ghost" size="sm" className="mb-2 px-0!" onClick={() => setAll(true)}>{found.length - SHOWN} more</Button>}
    </section>
  );
}
