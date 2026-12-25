// Writes one message into a conversation. No checks: ./messages (what people type) and ./trades (the steps of a trade) make them.
import { getDb } from "@/lib/db";
import type { Message } from "@/lib/types";
import { stir } from "./news";
import { isRinger, ring } from "./ring";
import { MESSAGE_WAIT_MS } from "@/lib/ring/words";
import { nowIso, tx } from "./util";

export function postMessage(userId: number, threadId: number, text: string, /** A step of a trade: no question, and no answer to one. */ step = false): Message {
  const db = getDb();
  return tx(() => {
    const now = nowIso();
    const info = db
      .prepare("INSERT INTO messages (thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)")
      .run(threadId, userId, text, now);
    db.prepare("UPDATE threads SET updated_at = ?, asks = CASE WHEN ? = 1 THEN asks WHEN starter_id = ? THEN ? ELSE 0 END WHERE id = ?").run(now, step ? 1 : 0, userId, Number(info.lastInsertRowid), threadId);
    const t = db.prepare("SELECT starter_id, vendor_id FROM threads WHERE id = ?").get(threadId) as { starter_id: number; vendor_id: number }, to = t.starter_id === userId ? t.vendor_id : t.starter_id;
    stir(userId);
    stir(to, { id: Number(info.lastInsertRowid), by: userId, thread: threadId });
    // By who sent it: three questions about three cards are one ring.
    if (isRinger(to)) ring(to, `msg:${userId}`, "msg", threadId, { at: Date.now() + MESSAGE_WAIT_MS });
    return db.prepare("SELECT * FROM messages WHERE id = ?").get(Number(info.lastInsertRowid)) as Message;
  });
}
