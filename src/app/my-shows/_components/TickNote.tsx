import { Notice } from "@/components/ui";
import { NO_CARDS_TICK, noCards } from "@/lib/tables/none";

/** Where cards go into a case, for a table that has said it has none. */
export const TickNote = ({ reg }: { reg: { partial?: number } | null | undefined }) => (noCards(reg) ? <Notice className="mb-4">You ticked “{NO_CARDS_TICK}”. With the first card you put in, the tick goes.</Notice> : null);
