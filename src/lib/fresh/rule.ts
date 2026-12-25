// What counts as new on a table. One rule for the walk, "What now?" and the list of what came in, so that they never disagree.
//
// A card is new when it was put in a case after the doors opened that day, and was not part of setting that case up. show_cards.added_at
// says when it was put in. Nothing else moves that: not a new place (from the box to the floor), not an edit, not the same file imported
// again, not a hold that ended; and a card that was taken out and put back keeps its time (case_out in the schema).
//
// Vendors set up late, so the hour alone does not tell. Cards put in one after the other, less than GAP apart, are one load. A load is
// setting up, and none of it is new, when
//   - it is more than a dozen cards and makes the case at least half as big again: that is a table being filled, not a card that walked in;
//   - it began less than two hours after the first card of the case, or after such a load: somebody who comes at 10:30 is not done at 11;
//   - it began before the doors opened that day, and went on after them.
// A table that buys a stack of forty at 2 PM and already has three hundred out has forty new cards. The rule is meant to miss some
// rather than call a hall "new" because its vendors were stuck in traffic.

const MINUTE = 60_000;
export const GAP_MS = 10 * MINUTE;
export const SETTING_UP_MS = 120 * MINUTE;
/** Up to this many at once are never taken for setting up. */
export const A_DOZEN = 12;
/** Older than this, next to the newest card of the case, nobody asks any more: a show does not last that long. */
const KEEP_MS = 4 * 24 * 60 * MINUTE;

/** When it was put in and when its load began, in ms. */
export type CameLater = [id: number, at: number, from: number];

/** The cards of one case that were not put in while setting it up, as far as the case itself can tell. The doors are for src/lib/data/fresh.ts. */
export function cameLater(cards: readonly { id: number; /** Or in ms. */ added_at: string | number }[]): CameLater[] {
  // "" is a card from before this was written down: older than any other.
  const timed = cards.map((c) => ({ id: c.id, at: typeof c.added_at === "number" ? c.added_at : c.added_at ? Date.parse(c.added_at) : 0 })).sort((a, b) => a.at - b.at || a.id - b.id);
  if (!timed.length) return [];
  const newest = timed[timed.length - 1].at, out: CameLater[] = [];
  let filled = timed[0].at;
  for (let i = 0; i < timed.length; ) {
    let end = i + 1;
    while (end < timed.length && timed[end].at - timed[end - 1].at < GAP_MS) end++;
    const from = timed[i].at, n = end - i;
    if (n > A_DOZEN && n * 2 >= i) filled = from;
    if (from - filled >= SETTING_UP_MS) {
      for (const c of timed.slice(i, end)) if (newest - c.at < KEEP_MS) out.push([c.id, c.at, from]);
    }
    i = end;
  }
  return out;
}
