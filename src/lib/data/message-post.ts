// Writes one message into a conversation. No checks: ./messages (what people type) and ./trades (the steps of a trade) make them.
import { getDb } from "@/lib/db";
import type { Message } from "@/lib/types";
import { nowIso, tx } from "./util";

export function postMessage(userId: number, threadId: number, text: string): Message {
  const db = getDb();
  return tx(() => {
    const now = nowIso();
    const info = db
      .prepare("INSERT INTO messages (thread_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)")
      .run(threadId, userId, text, now);
    db.prepare("UPDATE threads SET updated_at = ? WHERE id = ?").run(now, threadId);
    return db.prepare("SELECT * FROM messages WHERE id = ?").get(Number(info.lastInsertRowid)) as Message;
  });
}
