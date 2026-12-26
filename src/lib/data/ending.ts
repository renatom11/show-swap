// Ends what is still open around one person: between them and somebody they blocked, when their account is paused, and before it is
// deleted. Everything goes through the ordinary functions, as if they had tapped it themselves, so holds are released, groups are
// told in the ordinary words, and nobody can tell a block from a change of mind.
import { getDb } from "@/lib/db";
import { partAlong } from "./along";
import { partBinders } from "./binders";
import { partSpots } from "./case-photo";
import { cancelEyes } from "./eyes";
import { endEyes, type EyesRow } from "./eyes-settle";
import { openTables } from "./handshake-shown";
import { partHelp } from "./helping";
import { endTable } from "./handshake";
import { endInvites } from "./invites-end";
import { partLent } from "./lent-settle";
import { partLine } from "./line";
import { leaveLoop } from "./loops";
import { dropSeeker, endSplit, lotById, type SplitRow } from "./lot-settle";
import { leaveSplit, letGroupGo } from "./lots";
import { withdrawBring } from "./bring";
import { cancelReservation, declineReservation } from "./reservations";
import { withdrawSightingAsks } from "./sightings";
import { partHunts } from "./hunt-share";
import { partNights } from "./trade-night-seat";
import { cancelTrade, declineTrade, withdrawTrade } from "./trades";

/** One thing that cannot be ended must not keep the rest open, or a block and a pause from counting. */
function each<T>(rows: readonly T[], work: (row: T) => void): void {
  for (const r of rows) {
    try {
      work(r);
    } catch (err) {
      console.error("could not end something that was open", err);
    }
  }
}

export interface EndOptions {
  /** Only what is between the two. */
  withId?: number;
  /** Also what both sides had agreed: holds, trades, loops. A pause leaves those alone. */
  agreed: boolean;
}

export function endOpen(userId: number, { withId, agreed }: EndOptions): void {
  const db = getDb();
  const all = <T>(sql: string, params: Record<string, number>) => db.prepare(sql).all({ me: userId, ...params }) as T[];
  const other = withId ?? 0;

  each([userId], (id) => partNights(id, withId));
  each([userId], (id) => partHunts(id, withId));
  each([userId], (id) => partAlong(id, withId));
  each([userId], (id) => partBinders(id, withId));
  each([userId], (id) => partHelp(id, withId));
  each([userId], (id) => partSpots(id, withId));
  each([userId], (id) => partLine(id, withId, agreed && withId === undefined));
  each([userId], (id) => partLent(id, withId));
  // A pause only hides them (./invites).
  if (agreed) each([userId], (id) => endInvites(id, withId));
  // Groups first: their holds cannot be released one by one.
  const splits = all<SplitRow & { host: number; mine: number }>(
    `SELECT s.*, sv.user_id AS host, EXISTS (SELECT 1 FROM lot_split_people p WHERE p.split_id = s.id AND p.user_id = @me) AS mine
     FROM lot_splits s JOIN lots l ON l.id = s.lot_id JOIN show_vendors sv ON sv.id = l.show_vendor_id WHERE s.status IN ('asking','agreed','held')
       AND (sv.user_id = @me OR EXISTS (SELECT 1 FROM lot_split_people p WHERE p.split_id = s.id AND p.user_id = @me))
       AND (@other = 0 OR sv.user_id = @other OR EXISTS (SELECT 1 FROM lot_split_people p WHERE p.split_id = s.id AND p.user_id = @other))`,
    { other },
  );
  each(splits.filter((s) => agreed || s.status !== "held"), (s) => {
    if (s.mine) return leaveSplit(userId, s.id);
    // The vendor. While a group is forming they do not know of it, so it ends the way it does when anybody says no.
    if (s.status === "asking") return endSplit(lotById(s.lot_id)!, s, "person", "somebody cannot make it", { actor: userId });
    letGroupGo(userId, s.id);
  });
  each(all<{ lot_id: number; user_id: number }>(
    `SELECT k.lot_id, k.user_id FROM lot_seekers k JOIN lots l ON l.id = k.lot_id JOIN show_vendors sv ON sv.id = l.show_vendor_id
     WHERE (k.user_id = @me AND (@other = 0 OR sv.user_id = @other)) OR (sv.user_id = @me AND k.user_id = @other)`, { other },
  ), (k) => dropSeeker(k.lot_id, k.user_id));

  each(all<{ id: number }>(
    `SELECT l.id FROM loops l JOIN loop_legs g ON g.loop_id = l.id WHERE g.giver_id = @me AND l.status IN ('open'${agreed ? ",'agreed'" : ""})
       AND (@other = 0 OR EXISTS (SELECT 1 FROM loop_legs o WHERE o.loop_id = l.id AND o.giver_id = @other))`,
    { other },
  ), (l) => leaveLoop(userId, l.id));

  const trades = all<{ id: number; proposer_id: number; status: string }>(
    `SELECT id, proposer_id, status FROM trades WHERE status IN ('pending','accepted') AND ((attendee_id = @me AND (@other = 0 OR vendor_id = @other)) OR (vendor_id = @me AND (@other = 0 OR attendee_id = @other)))`,
    { other },
  );
  each(trades, (t) => {
    if (t.status === "accepted") { if (agreed) cancelTrade(userId, t.id); }
    else if (t.proposer_id === userId) withdrawTrade(userId, t.id);
    // Somebody else's question to a paused person can wait for the end of the pause: they can still say no.
    else if (agreed) declineTrade(userId, t.id);
  });

  const holds = all<{ id: number; requester_id: number; status: string }>(
    `SELECT r.id, r.requester_id, r.status FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     WHERE r.status IN ('pending','confirmed') AND ((r.requester_id = @me AND (@other = 0 OR sv.user_id = @other)) OR (sv.user_id = @me AND (@other = 0 OR r.requester_id = @other)))`,
    { other },
  );
  each(holds, (r) => {
    if (r.requester_id === userId) { if (agreed || r.status === "pending") cancelReservation(userId, r.id, true); }
    else if (agreed) declineReservation(userId, r.id, true);
  });

  const tables = withId === undefined
    ? openTables("(h.visitor_id = ? OR sv.user_id = ?)", [userId, userId])
    : openTables("((h.visitor_id = ? AND sv.user_id = ?) OR (h.visitor_id = ? AND sv.user_id = ?))", [userId, withId, withId, userId]);
  each(tables, (t) => endTable(userId, t.id));

  each(all<{ card: number; asker: number }>(
    `SELECT b.show_card_id AS card, b.user_id AS asker FROM bring_requests b JOIN show_cards sc ON sc.id = b.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     WHERE b.status IN ('waiting','coming') AND ((b.user_id = @me AND (@other = 0 OR sv.user_id = @other)) OR (sv.user_id = @me AND b.user_id = @other))`, { other },
  ), (b) => withdrawBring(b.asker, b.card));

  withdrawSightingAsks(userId, { vendorId: withId });
  if (withId !== undefined) withdrawSightingAsks(withId, { vendorId: userId });

  const looks = all<EyesRow>(
    `SELECT * FROM eyes_requests WHERE status = 'open' AND ((asker_id = @me AND (@other = 0 OR @other IN (vendor_id, looker_id))) OR (@other <> 0 AND asker_id = @other AND @me IN (vendor_id, looker_id))
       OR (@other = 0 AND (looker_id = @me OR vendor_id = @me)))`, { other },
  );
  const release = db.prepare("UPDATE eyes_requests SET looker_id = NULL, taken_at = NULL, after_it = 0 WHERE id = ? AND status = 'open'");
  each(looks, (r) => {
    const lookers = [userId, withId];
    if (r.asker_id === userId && (withId === undefined || r.vendor_id === withId)) return cancelEyes(userId, r.id);
    if (r.vendor_id === userId && (withId !== undefined || agreed)) return endEyes(r, "declined");
    if (lookers.includes(r.looker_id ?? 0)) release.run(r.id);
  });
}
