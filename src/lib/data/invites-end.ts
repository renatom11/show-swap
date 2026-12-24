// Takes back invitations nobody has answered (./invites), with their alerts. Its own file, so that ./ending needs nothing else of them.
// The organizer goes on reading "Invited": why it ended is not said.
import { getDb } from "@/lib/db";
import { nowIso, tx } from "./util";

/** One alert for each organizer, show and vendor. A show's number can be given again once it is deleted, so its first day of being listed goes with it. */
export const inviteKey = (show: { id: number; created_at: string }) => `invite:show:${show.id}:${show.created_at}`;

/** Those from and to this person, or only between them and one other. `side`: only those sent to them. */
export function endInvites(userId: number, withId?: number, side?: "vendor"): void {
  const db = getDb();
  const open = db.prepare(
    `SELECT i.show_id AS show_id, i.vendor_id AS vendor_id, s.created_at AS created_at FROM show_invites i JOIN shows s ON s.id = i.show_id
     WHERE i.status = 'open' AND ((i.vendor_id = @me AND (@other = 0 OR i.organizer_id = @other)) OR (@both = 1 AND i.organizer_id = @me AND (@other = 0 OR i.vendor_id = @other)))`,
  ).all({ me: userId, other: withId ?? 0, both: side ? 0 : 1 }) as { show_id: number; vendor_id: number; created_at: string }[];
  tx(() => {
    for (const i of open) {
      db.prepare("UPDATE show_invites SET status = 'ended', answered_at = ? WHERE show_id = ? AND vendor_id = ?").run(nowIso(), i.show_id, i.vendor_id);
      db.prepare("DELETE FROM notifications WHERE user_id = ? AND dedupe_key = ?").run(i.vendor_id, inviteKey({ id: i.show_id, created_at: i.created_at }));
    }
  });
}
