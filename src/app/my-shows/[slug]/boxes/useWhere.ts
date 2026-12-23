import { useCallback, useMemo } from "react";
import { layOut } from "@/lib/boxes/layout";
import { placeWords } from "@/lib/boxes/plan";
import type { BoxCard } from "@/lib/boxes/types";
import { unpackRows } from "@/lib/rows";
import type { BoxDeskData } from "./desk";
import { useBoxes } from "./outbox";

const NONE = { boxes: [], at: "", who: 0 };
type Now = Pick<BoxCard, "card_id" | "location" | "status">;

/** Where the card in your hand goes back to: "White box: row 2, about a third in, between Gengar 094 and Gyarados 026". "" = no box. */
export function useWhere(desk: BoxDeskData | null, slug: string, now: readonly Now[]): (cardId: number) => string {
  const cards = useMemo(() => (desk ? unpackRows(desk.cards) : []), [desk]);
  const { boxes } = useBoxes(desk?.plan ?? NONE, slug);
  const here = useMemo(() => {
    if (!cards.length) return null;
    const by = new Map(now.map((n) => [n.card_id, n]));
    const list = cards.map((c) => { const n = by.get(c.card_id); return n ? { ...c, location: n.location, status: n.status } : c; });
    return { layout: layOut(boxes, list), ids: new Map(list.map((c) => [c.card_id, c.show_card_id])) };
  }, [cards, boxes, now]);
  return useCallback((cardId) => {
    const place = here?.layout.where(here.ids.get(cardId) ?? -1);
    return place ? placeWords(place, true) : "";
  }, [here]);
}
