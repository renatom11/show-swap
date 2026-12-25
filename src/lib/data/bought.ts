// "I bought it", from the one who bought: a visitor with a want list, at a table or on the way home. It ends that want on the list, on the
// walk and in the alerts, or takes one off when they need several. What they paid is on their phone only (src/lib/told/told.ts): nothing here
// has a place for an amount. And it is nobody else's business: the vendor's card is not marked sold by it, and no vendor, organizer or friend
// reads any of this. Their own hold on that copy ends with it, and its vendor reads only that they no longer need it held. A want that was bought stays as it is with paused = 2, so that "Undo" brings it back: everything that looks for a want
// looks for paused = 0.
import { getDb, keptHere } from "@/lib/db";
import { cardGradeLine, cardSetLine } from "@/components/format";
import type { Clock } from "@/lib/format";
import type { CaseEntry, Want } from "@/lib/types";
import { getCaseEntry } from "./case";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { isTapId } from "./once";
import { endBoughtHold, holdAsBefore } from "./reservations";
import { withdrawSightingAsks } from "./sightings";
import { nowIso, tx } from "./util";
import { boughtOnWalk } from "./walk";
import { caseMatcher } from "./want-match";

/** `paused` of a want that was bought. */
const WANT_BOUGHT = 2;
/** Purchases one person can write down at one show. */
const MAX_BOUGHT = 300;
/** What a want looks like where somebody says that they have it now: the note is for whom. */
export type WantMet = Pick<Want, "id" | "query" | "note" | "copies">;
/** What it did to the want: took one off, ended it, ended one that was paused, or nothing (they still look for another). */
type Took = "" | "copy" | "want" | "paused";
/** `tap`: of the tap that said so, "Undo" names it. `want_id`: null when it was for nothing on the list. The rest is the card as it was, because it can leave the case. `whom`: the note of the want. `hold`: their hold on it that ended with this, and what it was: "12 pending". */
export interface BoughtRow {
  id: number; user_id: number; tap: string; show_id: number; show_card_id: number; want_id: number | null; took: Took;
  name: string; line: string; label: string; show_vendor_id: number; vendor: string; booth: string; whom: string; at: string; hold: string;
}

const lean = ({ id, query, note, copies }: Want): WantMet => ({ id, query, note, copies });
/** What this person still looks for at this show, newest first. */
export const wantsLeft = (userId: number, showId: number): WantMet[] =>
  keptHere<Want>("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC", userId, showId).map(lean);
/** Which of their wants this card is one of. */
export function wantsMet(userId: number, entry: Pick<CaseEntry, "id" | "owner_id" | "grader" | "grade" | "show_id">): WantMet[] {
  const wants = keptHere<Want>("SELECT * FROM wants WHERE user_id = ? AND paused = 0 AND (show_id IS NULL OR show_id = ?) ORDER BY id DESC", userId, entry.show_id);
  if (!wants.length) return [];
  const find = caseMatcher([{ card_id: entry.id, owner_id: entry.owner_id, grader: entry.grader, grade: entry.grade }]);
  return wants.filter((w) => find(w).length > 0).map(lean);
}
/** What they bought at a show, the last first. */
export const boughtAt = (userId: number, showId: number): BoughtRow[] => getDb().prepare("SELECT * FROM bought WHERE user_id = ? AND show_id = ? ORDER BY at DESC, id DESC").all(userId, showId) as BoughtRow[];

const byTap = (userId: number, tap: string) => getDb().prepare("SELECT * FROM bought WHERE user_id = ? AND tap = ?").get(userId, tap) as BoughtRow | undefined;

/**
 * They have it. `wantId`: which of their wants it was for; one that is gone, or somebody else's, ends nothing. The same tap twice counts once.
 * `at`: when they tapped, which can be a while ago in a hall without signal, or the day before.
 */
export function buyIt(userId: number, showCardId: number, o: { tap: string; wantId?: number | null; another?: boolean }, at: Clock = new Date()): void {
  if (!isTapId(o.tap)) throw new ValidationError("That tap was not understood");
  if (byTap(userId, o.tap)) return;
  const db = getDb(), e = getCaseEntry(showCardId);
  if (!e) throw new NotFoundError("That card is not listed any more. It is still written down on this phone");
  if (e.vendor_id === userId) throw new NotAllowedError("This is your own card");
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM bought WHERE user_id = ? AND show_id = ?").get(userId, e.show_id) as { n: number };
  if (n >= MAX_BOUGHT) throw new ValidationError(`ShowSwap keeps ${MAX_BOUGHT} purchases for one show`);
  const want = o.wantId ? (db.prepare("SELECT * FROM wants WHERE id = ? AND user_id = ? AND paused <> ?").get(o.wantId, userId, WANT_BOUGHT) as Want | undefined) : undefined;
  const took: Took = !want || o.another ? "" : want.copies > 1 ? "copy" : want.paused ? "paused" : "want";
  const when = new Date(at).toISOString();
  boughtOnWalk(userId, e, () => tx(() => {
    const hold = endBoughtHold(userId, showCardId, when);
    db.prepare(`INSERT INTO bought (user_id, tap, show_id, show_card_id, want_id, took, name, line, label, show_vendor_id, vendor, booth, whom, at, hold) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(userId, o.tap, e.show_id, showCardId, want?.id ?? null, took, e.name, cardSetLine(e), cardGradeLine(e), e.show_vendor_id, e.vendor_name, e.booth, want?.note ?? "", when, hold);
    if (took === "copy") db.prepare("UPDATE wants SET copies = copies - 1, updated_at = ? WHERE id = ?").run(nowIso(), want!.id);
    else if (took) {
      // Nobody has to bring one any more.
      withdrawSightingAsks(userId, { wantId: want!.id });
      db.prepare("UPDATE wants SET paused = ?, updated_at = ? WHERE id = ?").run(WANT_BOUGHT, nowIso(), want!.id);
    }
  }), at);
}

function lookOn(row: BoughtRow): void {
  if (!row.took || row.want_id === null) return;
  const set = { copy: "copies = copies + 1", want: "paused = 0", paused: "paused = 1" }[row.took];
  // Taken up again by hand in the meantime: then it is as they left it.
  getDb().prepare(`UPDATE wants SET ${set}, updated_at = ? WHERE id = ? AND user_id = ?${row.took === "copy" ? "" : ` AND paused = ${WANT_BOUGHT}`}`).run(nowIso(), row.want_id, row.user_id);
}
/** "Undo": as if it had never been bought. */
export function unbuyIt(userId: number, tap: string): void {
  const row = byTap(userId, tap), db = getDb();
  if (!row) return;
  tx(() => {
    lookOn(row);
    if (row.hold) holdAsBefore(userId, row.hold);
    db.prepare("DELETE FROM bought WHERE id = ?").run(row.id);
    // Another copy of it may have been bought as well.
    if (db.prepare("SELECT 1 FROM bought WHERE user_id = ? AND show_card_id = ?").get(userId, row.show_card_id)) return;
    db.prepare("DELETE FROM walk_cards WHERE user_id = ? AND show_card_id = ? AND saved_at IS NULL").run(userId, row.show_card_id);
    db.prepare("UPDATE walk_cards SET done_at = NULL WHERE user_id = ? AND show_card_id = ?").run(userId, row.show_card_id);
  });
}
/** "Still looking for another?" Yes: the card is bought, and the want goes on as it was. */
export function wantAnother(userId: number, tap: string): void {
  const row = byTap(userId, tap);
  if (!row?.took) return;
  tx(() => { lookOn(row); getDb().prepare("UPDATE bought SET took = '' WHERE id = ?").run(row.id); });
}
