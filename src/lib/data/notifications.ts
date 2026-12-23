import { getDb } from "@/lib/db";
import type { Notification } from "@/lib/types";
import { chunks, clampLimit, cleanIds, nowIso, placeholders } from "./util";

export interface NotifyInput {
  /** Short name of the feature, e.g. "want". /alerts shows a label for the kinds it knows (KIND_LABEL there). */
  kind: string;
  /** One or two plain sentences that make sense on their own. Shown as text, never as HTML. */
  text: string;
  /** Where a tap goes: a path on this site ("/shows/..."). Anything else is dropped and the alert has no link. */
  href: string;
  /** Names the event, e.g. "want:12:show:3:card:99". A person gets one alert per key, ever. Leave out if repeats are fine. */
  dedupeKey?: string;
}

const MAX_TEXT = 500;

/**
 * Tell one person something. It appears on /alerts and in the count on the bell in the header.
 *
 *   notify(vendorId, { kind: "hold", text: "Casey asked you to hold ...", href: "/reservations?tab=requests", dedupeKey: `hold:${id}` });
 *
 * - Call it from the data layer, after the thing it reports has been saved.
 * - It never throws: telling someone about an event must not undo the event. Failures are logged.
 * - Returns true when a new alert was made. With a dedupeKey the person has already had, it returns false, and the
 *   existing alert gets the new text and href (so its link stays good) but stays read and where it is in the list.
 * - The text is private to that person, but still do not put someone else's email or reservation in it.
 */
export function notify(userId: number, { kind, text, href, dedupeKey }: NotifyInput): boolean {
  try {
    const db = getDb();
    const body = text.trim().slice(0, MAX_TEXT);
    const link = /^\/(?![/\\])/.test(href) ? href : "";
    const key = dedupeKey || null;
    const made = db
      .prepare(
        `INSERT INTO notifications (user_id, kind, text, href, dedupe_key, created_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (user_id, dedupe_key) DO NOTHING`,
      )
      .run(userId, kind, body, link, key, nowIso()).changes;
    if (!made) db.prepare("UPDATE notifications SET text = ?, href = ? WHERE user_id = ? AND dedupe_key = ?").run(body, link, userId, key);
    return made > 0;
  } catch (err) {
    console.error("notify failed", err);
    return false;
  }
}

/** Your alerts, newest first. For the next page pass the last id you have as `before`. */
export function listNotifications(userId: number, opts: { limit?: number; before?: number } = {}): Notification[] {
  return getDb()
    .prepare("SELECT * FROM notifications WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT ?")
    .all(userId, opts.before ?? Number.MAX_SAFE_INTEGER, clampLimit(opts.limit, 50, 200)) as Notification[];
}

/** For the count on the bell. */
export function unreadNotificationCount(userId: number): number {
  return (getDb().prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL").get(userId) as { n: number }).n;
}

/** Mark these alerts read, or all of them when no ids are given. Other people's ids are ignored. Returns how many changed. */
export function markNotificationsRead(userId: number, ids?: readonly number[]): number {
  const db = getDb();
  const now = nowIso();
  if (!ids) return db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL").run(now, userId).changes;
  let n = 0;
  for (const part of chunks(cleanIds(ids))) {
    n += db
      .prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${placeholders(part.length)})`)
      .run(now, userId, ...part).changes;
  }
  return n;
}
