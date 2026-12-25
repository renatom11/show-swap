// "I have one now": a card leaves somebody's walk when they own it, however it came onto it (a want, "Add to my walk", "Put those booths on my
// walk" under My sets). Told from the pocket it fills (card_slots), so only for cards with a set and a number. A copy they had before they
// picked the card is no reason: then they want another one.
import { fitsPrinting, printingOf } from "@/lib/sets/identify";
import type { Want } from "@/lib/types";
import { STILL_OWNED, type BuiltSet } from "./sets";
import { slotRows, type Listed } from "./sheets";

interface Copy { id: number; set_key: string; slot: string; total: number | null; variant: string; graded: number; at: string }
type Pocket = Pick<Listed, "set_key" | "slot" | "total" | "variant" | "grader">;
const alike = (a: number | null, b: number | null) => a === null || b === null || a === b;

/** Have they got one like it, in the same printing and raw or graded as it is, after `since`? */
export type GotSince = (c: Pocket, since: string) => boolean;
export function gotSince(userId: number): GotSince {
  let by: Map<string, Copy[]> | undefined;
  return (c, since) => {
    if (!c.set_key) return false;
    if (!by) {
      by = new Map();
      for (const o of slotRows<Copy>("own copies",
        `SELECT c.id AS id, k.set_key AS set_key, k.slot AS slot, k.total AS total, c.variant AS variant, c.grader <> '' AS graded, MAX(c.created_at, c.mine_at) AS at
         FROM cards c JOIN card_slots k ON k.card_id = c.id WHERE c.owner_id IN (SELECT value FROM json_each(?)) AND k.set_key <> '' AND ${STILL_OWNED}`, JSON.stringify([userId]))) {
        const key = `${o.set_key} ${o.slot}`, had = by.get(key);
        if (had) had.push(o); else by.set(key, [o]);
      }
    }
    const kind = printingOf(c.variant);
    return (by.get(`${c.set_key} ${c.slot}`) ?? []).some((o) => {
      const own = printingOf(o.variant);
      return o.at > since && alike(o.total, c.total) && own.first === kind.first && own.reverse === kind.reverse && Boolean(o.graded) === (c.grader !== "");
    });
  };
}
/** The wants of these that are still a reason to look at this card. Somebody who needs several goes on until they say so. */
export const stillWanted = (wants: readonly Want[], c: Pocket, got: GotSince): Want[] => wants.filter((w) => w.copies > 1 || !got(c, w.updated_at));

/** A card they put on their walk. `hole`: it was a number they were missing then. */
export function isSettled(c: Pocket, mark: { saved_at: string; hole: number; for_show?: string | null }, sets: readonly BuiltSet[], got: GotSince): boolean {
  if (mark.for_show || !c.set_key) return false;
  const set = sets.find((s) => s.key === c.set_key && s.slots && alike(s.total, c.total) && fitsPrinting(c.variant, s.printing));
  if (set?.missing.includes(c.slot)) return false;
  if (set?.slots?.includes(c.slot) || (set && mark.hole)) {
    // Ticked by hand, or another printing than this one that will do for their set.
    const own = set.have.get(c.slot);
    if (mark.hole || own === null || (own && own.created_at > mark.saved_at)) return true;
  }
  return got(c, mark.saved_at);
}
