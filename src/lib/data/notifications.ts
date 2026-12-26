import { getDb, keptHere } from "@/lib/db";
import type { Notification } from "@/lib/types";
import { stir } from "./news";
import { asItIsNow } from "./still-true";
import { chunks, clampLimit, cleanIds, nowIso, placeholders } from "./util";

export interface NotifyInput {
  /** Short name of the feature, e.g. "want". /alerts shows a label for the kinds it knows (KIND_LABEL there). */
  kind: string;
  /** One or two plain sentences that make sense on their own. Shown as text, never as HTML. */
  text: string;
  /** Where a tap goes: a path on this site ("/shows/..."). Anything else is dropped and the alert has no link. */
  href: string;
  /** Names the event, e.g. `loop:${rowKey(loop)}:done`. Never a bare id of a row that can be deleted: see rowKey. A person gets one alert per key, for as long as the alert is kept (pruneNotifications). Leave out if repeats are fine. */
  dedupeKey?: string;
}

const MAX_TEXT = 500;

/**
 * Names a row for good. SQLite gives the number of a deleted row to the next new one, so "hold 7 has ended" can be said about two
 * different holds. Only a table with AUTOINCREMENT never does that.
 */
export const rowKey = (row: { id: number; created_at: string }) => `${row.id}@${row.created_at}`;

const DAY_MS = 86_400_000;
/** How long an alert is kept after it was made. Nobody pages back this far, and what it was about is over. */
export const KEEP_READ_DAYS = 90;
export const KEEP_UNREAD_DAYS = 180;
let prunedAt = 0;
/**
 * Delete old alerts. An alert is also the note that this person was told already, so one about a show that is not over stays
 * however old it is: a show listed a year ahead must not tell everybody twice. Runs by itself, at most once a day.
 */
export function pruneNotifications(at: Date = new Date()): number {
  const before = (days: number) => new Date(at.getTime() - days * DAY_MS).toISOString();
  return getDb()
    .prepare(
      `DELETE FROM notifications WHERE created_at < ? AND (read_at IS NOT NULL OR created_at < ?)
         AND NOT EXISTS (SELECT 1 FROM shows s WHERE s.ends_on >= ?
           AND (instr(notifications.href || '/', '/' || s.slug || '/') > 0 OR instr(COALESCE(dedupe_key, '') || ':', ':show:' || s.id || ':') > 0))`,
    )
    .run(before(KEEP_READ_DAYS), before(KEEP_UNREAD_DAYS), before(1).slice(0, 10)).changes;
}

/**
 * Tell one person something. It appears on /alerts and in the count on the bell in the header.
 *
 *   notify(vendorId, { kind: "hold", text: "Casey asked you to hold ...", href: "/reservations?tab=requests", dedupeKey: `hold:${rowKey(hold)}` });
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
    stir(userId);
    if (made && Date.now() - prunedAt > DAY_MS) {
      prunedAt = Date.now();
      pruneNotifications();
    }
    return made > 0;
  } catch (err) {
    console.error("notify failed", err);
    return false;
  }
}

/** Your alerts, newest first. For the next page pass the last id you have as `before`. */
export function listNotifications(userId: number, opts: { limit?: number; before?: number } = {}): Notification[] {
  const db = getDb(), rows = asItIsNow((db
    .prepare("SELECT * FROM notifications WHERE user_id = ? AND id < ? ORDER BY id DESC LIMIT ?")
    .all(userId, opts.before ?? Number.MAX_SAFE_INTEGER, clampLimit(opts.limit, 50, 200)) as Notification[]).map((n) => ({ ...n, text: inTodaysWords(n.text) })));
  // The page of a show that was taken down or deleted since is "not found". What happened is still true, so only the link goes.
  const slugs = [...new Set(rows.flatMap((n) => slugIn(n.href) ?? []))];
  if (!slugs.length) return rows;
  const there = new Set((db.prepare("SELECT slug FROM shows WHERE removed_at = '' AND slug IN (SELECT value FROM json_each(?))").all(JSON.stringify(slugs)) as { slug: string }[]).map((s) => s.slug));
  return rows.map((n) => { const slug = slugIn(n.href); return slug && !there.has(slug) ? { ...n, href: "" } : n; });
}
/** Alerts written before "On the floor" became "At the table" for visitors. */
export const inTodaysWords = (text: string): string => text.replace(". On the floor.", ". At the table.");
const slugIn = (href: string) => /^\/(?:shows|my-shows)\/([^/?#]+)/.exec(href)?.[1];

/** For the count on the bell. */
export function unreadNotificationCount(userId: number): number {
  return keptHere<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL", userId)[0].n;
}

/** Mark these alerts read, or all of them when no ids are given. Other people's ids are ignored. Returns how many changed. */
export function markNotificationsRead(userId: number, ids?: readonly number[]): number {
  const db = getDb();
  const now = nowIso();
  stir(userId);
  if (!ids) return db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL").run(now, userId).changes;
  let n = 0;
  for (const part of chunks(cleanIds(ids))) {
    n += db
      .prepare(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${placeholders(part.length)})`)
      .run(now, userId, ...part).changes;
  }
  return n;
}
