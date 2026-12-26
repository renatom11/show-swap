// What is said out loud after something was done in My case, and where the focus goes: one sentence, and the button that was pressed, what stands in its place, or
// "Undo" (src/components/aloud.tsx). Every action of the case goes through here, so that none of them is silent. Pure.
import { plural } from "@/components/format";
import type { CardLocation, ShowCardStatus } from "@/lib/types";

/** Ids of the places in a row, by the card, because a card that moves to another list is drawn anew there. */
export const at = {
  /** The box to tick. */ tick: (card: number) => `tick-${card}`,
  /** "Case", "Behind" or "Home", whichever is on. */ where: (card: number) => `where-${card}`,
  /** "Sold" in a row that is closed. */ sold: (card: number) => `sold-${card}`,
  undo: "case-undo", undoTaken: "taken-undo", undoFewer: "fewer-undo", ticked: "ticked-do",
};
const WHERE: Record<CardLocation, string> = { on_floor: "in the case", behind_case: "behind the case", off_site: "at home" };
const MARKED: Record<ShowCardStatus, string> = { available: "available again", reserved: "on hold", sold: "marked sold", traded: "marked traded" };

interface Row { show_card_id: number; card_id: number; name: string; quantity: number; of?: unknown; copy_of?: number; status: ShowCardStatus }
interface Did { ids: readonly number[]; location?: CardLocation; status?: ShowCardStatus; table?: string; aside?: number; took?: { n: number } }
export interface Heard { text: string; at?: string }
/** `items`: as they were before. `undo`: "Undo" is there now. `message`: what the server says, for what has no words of its own here. */
export function caseSays(items: readonly Row[], did: Did, { ok, message, bulk, undo }: { ok: boolean; message: string; bulk: boolean; undo: boolean }): Heard {
  const rows = items.filter((i) => did.ids.includes(i.show_card_id)), one = bulk ? undefined : rows[0], first = rows[0]?.card_id ?? 0;
  if (!ok) return { text: message, at: did.status && !bulk ? at.sold(first) : did.location && !bulk ? at.where(first) : at.tick(first) };
  const who = one?.name ?? plural(rows.length, "card"), are = !one && rows.length > 1 ? "are" : "is", back = one ? undefined : at.tick(first);
  if (did.location) return { text: `${who} ${are} ${WHERE[did.location]} now.`, at: one ? at.where(first) : back };
  if (did.aside !== undefined) return { text: did.aside ? `${did.aside} of ${who} put aside.` : `None of ${who} is put aside any more.`, at: undefined };
  if (did.status === "sold" || did.status === "traded") {
    const n = did.took?.n ?? 1, some = one && one.quantity > 1 && !one.of && one.status !== "sold" && one.status !== "traded";
    return { text: `${some ? `${n === 1 ? "One" : n} ${who}` : who} ${MARKED[did.status]}.${some ? ` ${Math.max(0, one.quantity - n)} left.` : ""}${undo ? " You can undo that." : ""}`, at: undo ? at.undo : back };
  }
  if (did.status) return { text: `${who} ${are} ${MARKED[did.status]}.`, at: one ? at.sold(one.copy_of ?? first) : back };
  if (did.table !== undefined) return { text: `${who} ${are} ${did.table ? `at ${did.table} now` : "at no table that was said"}.`, at: back };
  return { text: message, at: back };
}

/** `had`: so many were ticked before. The way to the actions is told with the first one, and not again with each. */
export const tickSays = (n: number, had: number): string => (!n ? "Nothing is ticked." : `${n.toLocaleString("en-US")} ticked.${had ? "" : " The next button leads to what you can do with them."}`);
