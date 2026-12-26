import { getDb, kept, keptHere } from "@/lib/db";
import { isSmallTalk } from "@/lib/small-talk";
import { conditionAsk } from "@/lib/condition-ask";
import { cardTitle } from "@/lib/format";
import type { Message, Thread } from "@/lib/types";
import { NotAllowedError, NotFoundError, ValidationError } from "./errors";
import { whyNoWords } from "./strangers";
import { nowIso, tx } from "./util";
import { postMessage } from "./message-post";
import { REMOVED_MESSAGE } from "./reports";
import { stir } from "./news";
import { nameAt } from "./old-names";
import { assertActive, assertReach, closedTo } from "./standing";

export const MAX_MESSAGE_LENGTH = 2000;

/** A thread as seen by one participant. */
export type ThreadSummary = Thread & {
  /** The other participant. */
  other_id: number;
  other_name: string;
  /** 1: the other one is the organizer of the show the thread is about. The show's own row says so, never a name. */
  runs_show: number;
  /** 1: the viewer is. */
  i_run: number;
  /** The booth of the other one's own table at that show, '' without a number. Null: they have none there, whatever they call themselves. */
  other_booth: string | null;
  /** True when the viewer is the vendor side of the thread. */
  i_am_vendor: boolean;
  show_slug: string | null;
  show_name: string | null;
  /** Null when the thread is not about a card (or the card left the case). */
  card_id: number | null;
  card_name: string | null;
  /** cardTitle() of the card, e.g. "1999 Base Set Charizard #4/102 Holo PSA 9". */
  card_title: string | null;
  /** Of a card without a grade, as its own vendor needs it to find the right one of many, with its table and everything they wrote as their booth. */
  card_condition: string; at_table: string | null; card_booth: string | null;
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

/** SQL, for a row m of messages that `me` has not read: not from somebody they blocked. Nothing of those waits for them, and it does again once the block is taken back. */
const notBlocked = (me: string) => `NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = ${me} AND b.blocked_id = m.sender_id)`;
const SUMMARY_SELECT = `
  SELECT t.*, o.id AS other_id, CASE WHEN s.organizer_id = o.id THEN 1 ELSE 0 END AS runs_show, CASE WHEN s.organizer_id = @me THEN 1 ELSE 0 END AS i_run,
         -- Asked through the show's page, and has neither a table there nor answered: their name is still their own.
         CASE WHEN s.organizer_id = o.id AND t.starter_id = @me AND t.show_card_id IS NULL AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = t.id AND m.sender_id = o.id)
           AND NOT EXISTS (SELECT 1 FROM show_vendors sv WHERE sv.show_id = s.id AND sv.user_id = o.id) THEN 'The organizer' ELSE o.name END AS other_name,
         (SELECT w.booth FROM show_vendors w WHERE w.show_id = t.show_id AND w.user_id = o.id AND w.removed_at = '') AS other_booth, s.slug AS show_slug, s.name AS show_name,
         c.id AS card_id, c.name AS card_name, c.set_name AS c_set_name, c.card_number AS c_card_number, c.year AS c_year,
         c.variant AS c_variant, c.grader AS c_grader, c.grade AS c_grade,
         iif(COALESCE(c.grader, '') = '', COALESCE(c.condition, ''), '') AS card_condition, sc.at_table, own.booth AS card_booth,
         lm.body AS last_body, lm.created_at AS last_at, lm.sender_id AS last_sender_id,
         (SELECT COUNT(*) FROM messages m WHERE m.thread_id = t.id AND m.sender_id <> @me AND m.read_at IS NULL AND ${notBlocked("@me")}) AS unread
  FROM threads t
  JOIN users o ON o.id = CASE WHEN t.starter_id = @me THEN t.vendor_id ELSE t.starter_id END
  LEFT JOIN shows s ON s.id = t.show_id
  LEFT JOIN show_cards sc ON sc.id = t.show_card_id
  LEFT JOIN show_vendors own ON own.id = sc.show_vendor_id
  LEFT JOIN cards c ON c.id = sc.card_id
  LEFT JOIN messages lm ON lm.id = (SELECT MAX(m2.id) FROM messages m2 WHERE m2.thread_id = t.id)`;

function toSummary(row: SummaryRow, me: number): ThreadSummary {
  const { c_set_name, c_card_number, c_year, c_variant, c_grader, c_grade, ...rest } = row;
  return {
    ...rest,
    other_name: nameAt(row.show_id, row.other_id, row.other_name),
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
 * Somebody new begins none with a person who takes no messages from new people (./strangers). `wordless`: none of theirs comes with it, because the
 * other one opens it, it is for the cards of a trade, or for the fixed question about a raw card.
 */
export function getOrCreateThread(
  starterId: number,
  vendorId: number,
  opts: { showId?: number | null; showCardId?: number | null; wordless?: boolean } = {},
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
    const why = opts.wordless ? null : whyNoWords(starterId, vendorId, { showId, showCardId });
    if (why) throw why;
    const info = db
      .prepare("INSERT INTO threads (show_id, show_card_id, starter_id, vendor_id) VALUES (?, ?, ?, ?)")
      .run(showId, showCardId, starterId, vendorId);
    return db.prepare("SELECT * FROM threads WHERE id = ?").get(Number(info.lastInsertRowid)) as Thread;
  });
}

/** Messages in a row without an answer: in one conversation, and to one person in all of them, because every card can have its own. */
export const MAX_UNANSWERED = 5, MAX_UNANSWERED_PERSON = 10;
/** After this long somebody may ask again. */
const QUIET_DAYS = 7;
/** What `me` wrote to `other` since they last answered, in this conversation and in all. Zero while the two have something to arrange. */
function unanswered(me: number, other: number, threadId: number): { here: number; all: number } {
  const db = getDb();
  const between = "FROM messages m JOIN threads t ON t.id = m.thread_id WHERE ((t.starter_id = @me AND t.vendor_id = @other) OR (t.starter_id = @other AND t.vendor_id = @me))";
  const n = db.prepare(
    `SELECT COALESCE(SUM(m.thread_id = @thread), 0) AS here, COUNT(*) AS "all" ${between} AND m.sender_id = @me AND m.created_at > @since AND NOT EXISTS (SELECT 1 FROM trade_messages tm WHERE tm.message_id = m.id)
       AND m.id > COALESCE((SELECT MAX(m.id) ${between} AND m.sender_id = @other), 0)`,
  ).get({ me, other, thread: threadId, since: new Date(Date.now() - QUIET_DAYS * 86_400_000).toISOString() }) as { here: number; all: number };
  if (n.all < MAX_UNANSWERED) return n;
  // The two have something to arrange: "I am at the door", "back in ten".
  if (db.prepare(
    `SELECT 1 FROM reservations r JOIN show_cards sc ON sc.id = r.show_card_id JOIN show_vendors sv ON sv.id = sc.show_vendor_id
     WHERE r.status = 'confirmed' AND ((r.requester_id = @me AND sv.user_id = @other) OR (r.requester_id = @other AND sv.user_id = @me)) LIMIT 1`,
  ).get({ me, other })) return { here: 0, all: 0 };
  return n;
}
/** A hold can still be asked for then, but without a note: it would be the sixth message (./reservations). */
export const noNoteTo = (me: number, other: number): boolean => unanswered(me, other, 0).all >= MAX_UNANSWERED;
function assertAnswered(me: number, t: Thread): void {
  const other = t.starter_id === me ? t.vendor_id : t.starter_id, { here, all } = unanswered(me, other, t.id);
  if (here < MAX_UNANSWERED && all < MAX_UNANSWERED_PERSON) return;
  const { name } = getDb().prepare("SELECT name FROM users WHERE id = ?").get(other) as { name: string };
  throw new ValidationError(`Not sent. ${name} has ${here < MAX_UNANSWERED ? MAX_UNANSWERED_PERSON : MAX_UNANSWERED} messages in a row from you and has not answered yet. You can write again when they do. At the show, their table is the quickest way`);
}

/** The one question that also somebody new may send, once: about the shape of the raw card this conversation is about, in our words. */
export function fixedAsk(userId: number, t: Thread): string | null {
  if (t.starter_id !== userId || t.show_card_id === null) return null;
  const card = getDb().prepare("SELECT c.name FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ? AND c.grader = '' AND sc.status IN ('available','reserved')").get(t.show_card_id) as { name: string } | undefined, ask = card && conditionAsk(card.name);
  return ask && !getDb().prepare("SELECT 1 FROM messages WHERE thread_id = ? AND sender_id = ? AND body = ?").get(t.id, userId, ask) ? ask : null;
}

/** Participants only. Bumps the thread's updated_at. */
export function sendMessage(userId: number, threadId: number, body: string): Message {
  assertActive(userId);
  const thread = participantThread(userId, threadId);
  assertReach(userId, thread.starter_id === userId ? thread.vendor_id : thread.starter_id);
  const text = (body ?? "").trim();
  if (!text) throw new ValidationError("Write a message first");
  if (text.length > MAX_MESSAGE_LENGTH) throw new ValidationError(`Messages can be at most ${MAX_MESSAGE_LENGTH} characters`);
  const why = whyNoWords(userId, thread.starter_id === userId ? thread.vendor_id : thread.starter_id, { showId: thread.show_id, showCardId: thread.show_card_id });
  if (why && text !== fixedAsk(userId, thread)) throw why;
  assertAnswered(userId, thread);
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
  if (db.prepare("UPDATE messages SET read_at = ? WHERE thread_id = ? AND sender_id <> ? AND read_at IS NULL").run(nowIso(), threadId, userId).changes) stir(userId);
  const row = db.prepare(`${SUMMARY_SELECT} WHERE t.id = @id`).get({ me: userId, id: threadId }) as SummaryRow;
  const messages = db.prepare("SELECT * FROM messages WHERE thread_id = ? ORDER BY id").all(threadId) as Message[];
  return { thread: toSummary(row, userId), messages };
}

/** Total unread messages across all my conversations (nav badge). */
export function unreadCount(userId: number): number {
  return kept<{ n: number }>(
    `SELECT COUNT(*) AS n FROM messages m JOIN threads t ON t.id = m.thread_id
     WHERE (t.starter_id = ? OR t.vendor_id = ?) AND m.sender_id <> ? AND m.read_at IS NULL AND ${notBlocked("?")}`,
    userId, userId, userId, userId,
  )[0].n;
}

/**
 * SQL, for a row t of threads: its vendor has not said a word since the last question. A step of a trade is no question and no answer. The first
 * half stands as it is in the index threads_asks, so that only what is open is read. The one rule for the vendor and whoever helps them.
 */
export const OPEN_QUESTION = `t.asks IS NOT 0 AND (t.asks > 0 OR
  (SELECT m.sender_id FROM messages m WHERE m.thread_id = t.id AND NOT EXISTS (SELECT 1 FROM trade_messages x WHERE x.message_id = m.id) ORDER BY m.id DESC LIMIT 1) = t.starter_id)`;

/** Vendor only: "No answer needed". The next message is a question again. */
export function needsNoAnswer(userId: number, threadId: number): void {
  if (participantThread(userId, threadId).vendor_id !== userId) throw new NotAllowedError("Only the vendor can say that");
  getDb().prepare("UPDATE threads SET asks = 0 WHERE id = ?").run(threadId);
}

const EARLIER = 3;
/** "Use an earlier answer": the last three different answers of this vendor to people who wrote to their table at this show, without small talk. Nobody else is ever given them. */
export function earlierAnswers(userId: number, t: Pick<Thread, "vendor_id" | "show_id">): string[] {
  if (t.vendor_id !== userId || t.show_id === null) return [];
  // An open conversation asks this every few seconds: it looks at the ones that moved last, and not again before something was written.
  return keptHere<{ body: string }>(
    `SELECT m.body FROM (SELECT id, starter_id FROM threads WHERE vendor_id = ? AND show_id = ? ORDER BY updated_at DESC, id DESC LIMIT 40) t JOIN messages m ON m.thread_id = t.id
     WHERE m.sender_id = ? AND m.body <> ? AND EXISTS (SELECT 1 FROM show_vendors sv WHERE sv.show_id = ? AND sv.user_id = ?)
       AND EXISTS (SELECT 1 FROM messages q WHERE q.thread_id = t.id AND q.sender_id = t.starter_id AND q.id < m.id AND NOT EXISTS (SELECT 1 FROM trade_messages x WHERE x.message_id = q.id))
       AND NOT EXISTS (SELECT 1 FROM trade_messages x WHERE x.message_id = m.id) GROUP BY m.body ORDER BY MAX(m.id) DESC LIMIT 40`, userId, t.show_id, userId, REMOVED_MESSAGE, t.show_id, userId,
  ).map((m) => m.body).filter((body) => !isSmallTalk(body)).slice(0, EARLIER);
}

export interface Wrote { thread_id: number; who_id: number; who: string; card: string; /** They have read it, and not answered. */ read: boolean }
/** Who waits for a vendor's answer about their table at a show, the last one first: read or not. What was sold since needs none. Steps of a trade are told as trades. */
export function unansweredAtTable(userId: number, showId: number): Wrote[] {
  const open = keptHere<Omit<Wrote, "read">>(
    `SELECT t.id AS thread_id, u.id AS who_id, u.name AS who, COALESCE(c.name, '') AS card FROM threads t JOIN users u ON u.id = t.starter_id
     LEFT JOIN show_cards sc ON sc.id = t.show_card_id LEFT JOIN cards c ON c.id = sc.card_id
     WHERE t.vendor_id = ? AND t.show_id = ? AND ${OPEN_QUESTION} AND COALESCE(sc.status, 'available') IN ('available','reserved') ORDER BY t.updated_at DESC, t.id DESC`, userId, showId,
  ), fresh = unreadAtTable(userId, showId), unread = new Set(fresh.map((r) => r.thread_id)), closed = open.length ? closedTo(userId) : null;
  return [...fresh, ...open.filter((r) => !unread.has(r.thread_id) && !closed!.has(r.who_id)).map((r) => ({ ...r, who: nameAt(showId, r.who_id, r.who), read: true }))];
}
/** Those that were not read yet. Reads nothing while no message is unread. */
export function unreadAtTable(userId: number, showId: number): Wrote[] {
  if (!unreadCount(userId)) return [];
  const closed = closedTo(userId);
  return kept<Omit<Wrote, "read">>(
    `SELECT t.id AS thread_id, u.id AS who_id, u.name AS who, COALESCE(c.name, '') AS card FROM threads t JOIN users u ON u.id = t.starter_id
     LEFT JOIN show_cards sc ON sc.id = t.show_card_id LEFT JOIN cards c ON c.id = sc.card_id
     WHERE t.vendor_id = ? AND t.show_id = ? AND EXISTS (SELECT 1 FROM messages m WHERE m.thread_id = t.id AND m.sender_id = t.starter_id AND m.read_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM trade_messages s WHERE s.message_id = m.id)) ORDER BY t.updated_at DESC, t.id DESC`, userId, showId,
  ).filter((r) => !closed.has(r.who_id)).map((r) => ({ ...r, who: nameAt(showId, r.who_id, r.who), read: false }));
}
