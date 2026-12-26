// Notices about missing slabs that run out, are due a word to their owner, or have vendors who signed up since. Server only.
import { after } from "next/server";
import { addCardsToCase, splitByNotice, sweepHeldOver, sweepMissing } from "@/lib/data";
import type { CardLocation } from "@/lib/types";

const EVERY_MS = 60_000;
let sweptAt = 0;
/** After the response has gone out. Safe on every page view. */
export function sweepMissingLater(): void {
  if (Date.now() - sweptAt < EVERY_MS) return;
  sweptAt = Date.now();
  after(() => {
    try {
      sweepMissing();
      sweepHeldOver();
    } catch (err) {
      console.error("missing slab notices failed", err);
    }
  });
}

export interface AddedToCase { added: number; alreadyInCase: number; skippedSold: number; /** Notices to be read first: their cards are not in the case yet. */ notices: number[]; /** The table said that it has no cards, until now. */ tickOff?: true; /** They stay in another case on that day. */ stay?: number }
/**
 * Cards into a case, except those with a notice about the very slab. Nobody is stopped: the notice says what it says, and its page has
 * the button that puts the card in (see src/app/missing/[id]/page.tsx).
 */
export function addUnlessMissing(userId: number, showId: number, cardIds: readonly number[], location: CardLocation, /** Which of several tables. */ table = ""): AddedToCase {
  const { clear, held } = splitByNotice(userId, cardIds);
  if (!held.length) return { ...addCardsToCase(userId, showId, cardIds, location, false, table), notices: [] };
  const r = clear.length ? addCardsToCase(userId, showId, clear, location, false, table) : { added: 0, alreadyInCase: 0, skippedSold: 0, tickOff: undefined, stay: undefined };
  return { added: r.added, alreadyInCase: r.alreadyInCase, skippedSold: r.skippedSold, notices: held.map((h) => h.notice.id), ...(r.tickOff && { tickOff: r.tickOff }), ...(r.stay && { stay: r.stay }) };
}
/** For the page that says what went in. */
export const noticeParam = (r: Pick<AddedToCase, "notices" | "tickOff" | "stay">) => (r.notices.length ? `&notice=${r.notices.slice(0, 5).join(".")}` : "") + (r.tickOff ? "&tick=off" : "") + (r.stay ? `&stay=${r.stay}` : "");
