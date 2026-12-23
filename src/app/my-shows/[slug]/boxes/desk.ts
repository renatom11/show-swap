// The vendor's boxes for the pages where a card is in the hand: the scanner and the packing list.
import { boxCards, myBoxes } from "@/lib/data";
import type { BoxCard } from "@/lib/boxes/types";
import { packRows, type PackedRows } from "@/lib/rows";
import type { Plan } from "./outbox";

export interface BoxDeskData { plan: Plan; cards: PackedRows<BoxCard> }
/** Null, and nothing sent, for a vendor who has not said how their boxes are sorted. */
export function boxDesk(userId: number, showVendorId: number): BoxDeskData | null {
  const plan = myBoxes(userId);
  return plan.boxes.length ? { plan: { ...plan, who: userId }, cards: packRows(boxCards(showVendorId)) } : null;
}
