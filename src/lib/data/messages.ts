import { getDb, kept } from "@/lib/db";
import { cardTitle } from "@/lib/format";
import type { Message, Thread } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { nowIso, tx } from "./util";
import { postMessage } from "./message-post";
import { assertActive, assertReach } from "./standing";

export const MAX_MESSAGE_LENGTH = 2000;

/** A thread as seen by one participant. */
export type ThreadSummary = Thread & {
  /** The other participant. */
  other_id: number;
  other_name: string;
  /** 1: the other one is the organizer of the show the thread is about. The show's own row says so, never a name. */
  runs_show: number;
  /** True when the viewer is the vendor side of the thread. */
  i_am_vendor: boolean;
  show_slug: string | null;
  show_name: string | null;
  /** Null when the thread is not about a card (or the card left the case). */
  card_id: number | null;
  card_name: string | null;
  /** cardTitle() of the card, e.g. "1999 Base Set Charizard #4/102 Holo PSA 9". */
  card_title: string | null;
  last_body: string | null;
  last_at: string | null;
  last_sender_id: number | null;
  /** Messages from the other party the viewer has not read. */
  unread: number;
};

type SummaryRow = Omit<ThreadSummary, "i_am_vendor" | "card_title"> & {
  c_set_name: string | null; c_card_number: string | null; c_year: number | null;
  c_variant: string | null; c_grader: string | null; c_grade: string | null;
};

const SUMMARY_SELECT = `
  SELECT t.*, o.id AS other_id, CASE WHEN s.organizer_id = o.id THEN 1 ELSE 0 END AS runs_show,
         -- Asked through the show's page, and has neither a table there nor answered: their name is still their own.
         CASE WHEN s.organizer_id = o.id AND t.starter_id = @me AND t.show_card_id IS NULL AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = t.id AND m.sender_id = o.id)
           AND NOT EXISTS (SELECT 1 FROM show_vendors sv WHERE sv.show_id = s.id AND sv.user_id = o.id) THEN 'The organizer' ELSE o.name END AS other_name, s.slug AS show_slug, s.name AS show_name,
         c.id AS card_id, c.name AS card_name, c.set_name AS c_set_name, c.card_number AS c_card_number, c.year AS c_year,
         c.variant AS c_variant, c.grader AS c_grader, c.grade AS c_grade,
         lm.body AS last_body, lm.created_at AS last_at, lm.sender_id AS last_sender_id,
         (SELECT COUNT(*) FROM messages m WHERE m.thread_id = t.id AND m.sender_id <> @me AND m.read_at IS NULL) AS unread
  FROM threads t
  JOIN users o ON o.id = CASE WHEN t.starter_id = @me THEN t.vendor_id ELSE t.starter_id END
  LEFT JOIN shows s ON s.id = t.show_id
  LEFT JOIN show_cards sc ON sc.id = t.show_card_id
  LEFT JOIN cards c ON c.id = sc.card_id
  LEFT JOIN messages lm ON lm.id = (SELECT MAX(m2.id) FROM messages m2 WHERE m2.thread_id = t.id)`;

function toSummary(row: SummaryRow, me: number): ThreadSummary {
  const { c_set_name, c_card_number, c_year, c_variant, c_grader, c_grade, ...rest } = row;
  return {
    ...rest,
    i_am_vendor: row.vendor_id === me,
    card_title:
      row.card_name === null
        ? null
        : cardTitle({
            name: row.card_name, set_name: c_set_name ?? "", card_number: c_card_number ?? "", year: c_year,
            variant: c_variant ?? "", grader: c_grader ?? "", grade: c_grade ?? "",
          }),
  };
}

function participantThread(userId: number, threadId: number): Thread {
  const t = getDb().prepare("SELECT * FROM threads WHERE id = ?").get(threadId) as Thread | undefined;
  if (!t) throw new NotFoundError("Conversation not found");
  if (t.starter_id !== userId && t.vendor_id !== userId) throw new NotAllowedError("You are not part of that conversation");
  return t;
}

/**
 * Open (or find) the conversation between the acting user (starterId) and a vendor.
 * With showCardId the thread is about that card (it must be in that vendor's case; the show is derived from it):
 * one thread per person per card. Without it, one general thread per pair per show (showId) or overall.
 */
export function getOrCreateThread(
  starterId: number,
  vendorId: number,
  opts: { showId?: number | null; showCardId?: number | null } = {},
): Thread {
  assertActive(starterId);
  if (starterId === vendorId) throw new ValidationError("You cannot message yourself");
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM users WHERE id = ?").get(vendorId)) throw new NotFoundError("Vendor not found");
  let showId = opts.showId ?? null;
  const showCardId = opts.showCardId ?? null;
  if (showCardId !== null) {
    const sc = db
      .prepare("SELECT sv.user_id AS vendor_id, sv.show_id AS show_id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.id = ? AND sv.removed_at = ''")
      .get(showCardId) as { vendor_id: number; show_id: number } | undefined;
    if (!sc) throw new NotFoundError("That card is not in a case");
    if (sc.vendor_id !== vendorId) throw new ValidationError("That card belongs to a different vendor");
    showId = sc.show_id;
  } else if (showId !== null && !db.prepare("SELECT 1 FROM shows WHERE id = ?").get(showId)) {
    throw new NotFoundError("Show not found");
  }
  return tx(() => {
    const existing = (
      showCardId !== null
        ? db.prepare("SELECT * FROM threads WHERE starter_id = ? AND vendor_id = ? AND show_card_id = ?").get(starterId, vendorId, showCardId)
        : db
            .prepare(
              `SELECT * FROM threads WHERE show_card_id IS NULL AND show_id IS ?
               AND ((starter_id = ? AND vendor_id = ?) OR (starter_id = ? AND vendor_id = ?)) ORDER BY id LIMIT 1`,
            )
            .get(showId, starterId, vendorId, vendorId, starterId)
    ) as Thread | undefined;
    if (existing) return existing;
    assertReach(starterId, vendorId);
    const info = db
      .prepare("INSERT INTO threads (show_id, show_card_id, starter_id, vendor_id) VALUES (?, ?, ?, ?)")
      .run(showId, showCardId, starterId, vendorId);
    return db.prepare("SELECT * FROM threads WHERE id = ?").get(Number(info.lastInsertRowid)) as Thread;
  });
}

/** Participants only. Bumps the thread's updated_at. */
export function sendMessage(userId: number, threadId: number, body: string): Message {
  assertActive(userId);
  const thread = participantThread(userId, threadId);
  assertReach(userId, thread.starter_id === userId ? thread.vendor_id : thread.starter_id);
  const text = (body ?? "").trim();
  if (!text) throw new ValidationError("Write a message first");
  if (text.length > MAX_MESSAGE_LENGTH) throw new ValidationError(`Messages can be at most ${MAX_MESSAGE_LENGTH} characters`);
  return postMessage(userId, threadId, text);
}

/** My conversations, most recently active first. Does not mark anything read. */
export function listThreads(userId: number): ThreadSummary[] {
  const rows = getDb()
    .prepare(`${SUMMARY_SELECT} WHERE t.starter_id = @me OR t.vendor_id = @me ORDER BY t.updated_at DESC, t.id DESC`)
    .all({ me: userId }) as SummaryRow[];
  return rows.map((r) => toSummary(r, userId));
}

/**
 * Participants only. Marks the other party's messages as read, then returns the thread (unread = 0)
 * and all messages oldest first.
 */
export function getThread(userId: number, threadId: number): { thread: ThreadSummary; messages: Message[] } {
  participantThread(userId, threadId);
  const db = getDb();
  db.prepare("UPDATE messages SET read_at = ? WHERE thread_id = ? AND sender_id <> ? AND read_at IS NULL").run(nowIso(), threadId, userId);
  const row = db.prepare(`${SUMMARY_SELECT} WHERE t.id = @id`).get({ me: userId, id: threadId }) as SummaryRow;
  const messages = db.prepare("SELECT * FROM messages WHERE thread_id = ? ORDER BY id").all(threadId) as Message[];
  return { thread: toSummary(row, userId), messages };
}

/** Total unread messages across all my conversations (nav badge). */
export function unreadCount(userId: number): number {
  return kept<{ n: number }>(
    `SELECT COUNT(*) AS n FROM messages m JOIN threads t ON t.id = m.thread_id
     WHERE (t.starter_id = ? OR t.vendor_id = ?) AND m.sender_id <> ? AND m.read_at IS NULL`,
    userId, userId, userId,
  )[0].n;
}
