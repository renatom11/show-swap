// A table that sells no cards, beside the hall's own "Grading" corner: found by what it does and not by its name. Four written rows.
import { getRegistration, registerForShow, setPartial } from "@/lib/data";
import { NO_CARDS } from "@/lib/tables/none";
import type { Demo } from "./kit";

export function gradingTable(d: Demo): void {
  d.step(() => {
    const id = d.account("lantern", "Blue Lantern", "An order takes about 40 business days. We send the cards back to your home.");
    if (getRegistration(id, d.live.id)) return;
    setPartial(id, registerForShow(id, d.live.id, "A02", "Card grading. Hand in raw cards here").id, NO_CARDS);
  });
}
