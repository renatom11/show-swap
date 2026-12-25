import { getDb } from "@/lib/db";
import { NO_CARDS } from "@/lib/tables/none";

/** A card is in the case: "We have no cards here" does not hold any more. True when it was said until now, and whoever put the card in reads that. */
export const cardsAfterAll = (showVendorId: number): boolean => getDb().prepare("UPDATE show_vendors SET partial = 0 WHERE id = ? AND partial = ?").run(showVendorId, NO_CARDS).changes > 0;
