// The organizer takes a show back. Nobody else has a table there: it can be deleted, for good. Others have: it can only be called off. Then its
// pages say so, it is not among the shows to go to any more, and nobody new can join or ask for a hold. Tables, cards, holds, messages and notes
// stay as they are, and one tap puts it back on.
import { daysChanged } from "./same-day";
import { getDb } from "@/lib/db";
import { formatDateRange, showPhase, type Clock } from "@/lib/format";
import type { Show } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { leavingCase } from "./leaving";
import { leavingLine } from "./line";
import { notify } from "./notifications";
import { getShow } from "./shows";
import { assertActive, assertOwnAccount } from "./standing";
import { nowIso, tx } from "./util";

/** SQL, alias sc: an entry that says what somebody else bought or got: a finished hold, trade or loop, or a handover. Or that somebody else's card was sold there. */
export const SOMEBODYS = `(EXISTS (SELECT 1 FROM reservations r WHERE r.show_card_id = sc.id AND r.status = 'completed')
  OR EXISTS (SELECT 1 FROM trade_cards tc JOIN trades t ON t.id = tc.trade_id WHERE tc.show_card_id = sc.id AND t.status = 'completed')
  OR EXISTS (SELECT 1 FROM loop_legs g JOIN loops l ON l.id = g.loop_id WHERE g.show_card_id = sc.id AND l.status = 'done')
  OR EXISTS (SELECT 1 FROM handovers h WHERE h.show_card_id = sc.id AND h.status = 'done')
  OR (sc.lent > 0 AND sc.status IN ('sold','traded')))`;

const ids = (sql: string, ...params: (string | number)[]) => (getDb().prepare(sql).all(...params) as { id: number }[]).map((r) => r.id);
/** A show that nobody else has a table at goes, with its organizer's case. Their cards stay in their collection. */
export function dropShow(id: number): void {
  const db = getDb();
  // A finished sale there is the buyer's record. Then the show stays too, off every page.
  if (db.prepare(`SELECT 1 FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id WHERE sv.show_id = ? AND ${SOMEBODYS} LIMIT 1`).get(id)) return void db.prepare("UPDATE shows SET removed_at = ? WHERE id = ?").run(nowIso(), id);
  leavingCase(ids("SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ?", id), true);
  db.prepare("UPDATE reports SET for_show = NULL WHERE for_show = ?").run(id);
  db.prepare("UPDATE shows SET from_show = NULL WHERE from_show = ?").run(id);
  db.prepare("DELETE FROM shows WHERE id = ?").run(id);
}

function mine(userId: number, showId: number): Show {
  const show = getShow(showId);
  if (!show) throw new NotFoundError("That show is no longer listed");
  if (show.organizer_id !== userId) throw new NotAllowedError("Only the organizer of this show can do that");
  return show;
}
/** Tables of others, also one that was taken off: a vendor has cards and notes there. */
const othersAt = (show: Show) => ids("SELECT user_id AS id FROM show_vendors WHERE show_id = ? AND user_id <> ?", show.id, show.organizer_id);
/** Whoever said "I'm going", or has an open hold at a table there. Never the organizer. */
const visitorsOf = (show: Show) => ids(
  `SELECT user_id AS id FROM show_plans WHERE show_id = ? AND plan = 'going'
   UNION SELECT r.requester_id FROM show_vendors sv JOIN show_cards sc ON sc.show_vendor_id = sv.id JOIN reservations r ON r.show_card_id = sc.id WHERE sv.show_id = ? AND r.status IN ('pending','confirmed')`,
  show.id, show.id).filter((id) => id !== show.organizer_id);
const when = (s: Show) => formatDateRange(s.starts_on, s.ends_on);

/** For the end of the edit page: can it be deleted, or only be called off. Null once the show is over. */
export function endingOf(userId: number, showId: number, at: Clock = new Date()): { tables: number; off: boolean } | null {
  const show = mine(userId, showId);
  return showPhase(show, at) === "past" ? null : { tables: othersAt(show).length, off: show.called_off !== "" };
}

/** Organizer only, while nobody else has a table there. For good. */
export function deleteShow(userId: number, showId: number, at: Clock = new Date()): void {
  assertActive(userId);
  assertOwnAccount(userId);
  tx(() => {
    const show = mine(userId, showId);
    if (othersAt(show).length) throw new ValidationError("Somebody else has a table at this show, so it cannot be deleted. You can call it off");
    const going = visitorsOf(show);
    dropShow(show.id);
    if (showPhase(show, at) !== "past") for (const id of going) notify(id, { kind: "organizer", dedupeKey: `gone:show:${show.id}@${show.created_at}`, href: "/shows", text: `${show.name} (${when(show)}) is not listed any more. The organizer deleted it.` });
  });
}

/** Organizer only: it does not take place. */
export function callOffShow(userId: number, showId: number, at: Clock = new Date()): void {
  assertActive(userId);
  assertOwnAccount(userId);
  tx(() => {
    const show = mine(userId, showId);
    if (show.called_off) return;
    if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
    const now = at instanceof Date ? at.toISOString() : new Date(at).toISOString();
    getDb().prepare("UPDATE shows SET called_off = ?, back_on = '' WHERE id = ?").run(now, show.id);
    daysChanged(show.id);
    for (const t of ids("SELECT id FROM show_vendors WHERE show_id = ?", show.id)) leavingLine(t, "off");
    tell(show, `off:${now}`, `${show.name} (${when(show)}) is called off. The organizer said so on ShowSwap.`, "Your cards, holds and messages are still there.", "Holds you have there are still open: write to the vendor if you want to see the card somewhere else.");
  });
}
/** Organizer only: it takes place after all. */
export function putShowOn(userId: number, showId: number, at: Clock = new Date()): void {
  assertActive(userId);
  tx(() => {
    const show = mine(userId, showId);
    if (!show.called_off) return;
    if (showPhase(show, at) === "past") throw new ValidationError("This show is over");
    getDb().prepare("UPDATE shows SET called_off = '', back_on = ? WHERE id = ?").run(nowIso(), show.id);
    daysChanged(show.id);
    tell(show, `on:${show.called_off}`, `${show.name} (${when(show)}) takes place after all. The organizer put it back on.`, "Your table is as you left it.", "Everything there is as it was.");
  });
}
/** Organizer only: whoever read "called off" has read by now that it takes place, so the picture to post is the usual one again. */
export function usualPicture(userId: number, showId: number): void {
  assertActive(userId);
  getDb().prepare("UPDATE shows SET back_on = '' WHERE id = ?").run(mine(userId, showId).id);
}
function tell(show: Show, key: string, words: string, vendors: string, visitors: string): void {
  const tables = new Set(othersAt(show));
  for (const id of tables) notify(id, { kind: "organizer", dedupeKey: `${key}:show:${show.id}`, href: `/my-shows/${show.slug}`, text: `${words} ${vendors}` });
  for (const id of visitorsOf(show)) if (!tables.has(id)) notify(id, { kind: "organizer", dedupeKey: `${key}:show:${show.id}`, href: `/shows/${show.slug}`, text: `${words} ${visitors}` });
}
