// One tap, one deed. When the signal goes between a tap and its answer, the phone cannot know whether the tap arrived, and sends it again
// (src/components/signal/wire.ts). Every tap has an id. What once() did for one is written down in the same transaction as the deed itself,
// so the second time nothing is done and the same answer comes back.
import { getDb } from "@/lib/db";
import { nowIso, tx } from "./util";

/** A phone asks within minutes, or when its owner opens the page again. */
const KEEP_MS = 2 * 86_400_000;
/** Taps that reached us, whatever came of them. In memory: nothing depends on it but the words on the phone. */
const heard = new Set<string>();
const MAX_HEARD = 5000;
let swept = "";

export const isTapId = (id: string) => /^[a-z0-9]{12,40}$/.test(id);

/** Does `act`, unless this tap of theirs has done it already: then its answer of that time, which has to be plain JSON. A refusal is not kept. */
export function once<T>(userId: number, tap: string, act: () => T): T {
  if (!isTapId(tap)) return act();
  return tx(() => {
    const db = getDb(), had = db.prepare("SELECT answer FROM taps WHERE user_id = ? AND id = ?").get(userId, tap) as { answer: string } | undefined;
    if (had) return JSON.parse(had.answer) as T;
    const got = act(), now = nowIso(), day = now.slice(0, 10);
    if (swept !== day) {
      swept = day;
      db.prepare("DELETE FROM taps WHERE at < ?").run(new Date(Date.parse(now) - KEEP_MS).toISOString());
    }
    db.prepare("INSERT INTO taps (user_id, id, at, answer) VALUES (?, ?, ?, ?)").run(userId, tap, now, JSON.stringify(got ?? null));
    return got;
  });
}

/** A tap of theirs has reached the server (src/lib/auth.ts). */
export function heardTap(userId: number, tap: string): void {
  if (!isTapId(tap)) return;
  heard.add(`${userId}:${tap}`);
  if (heard.size > MAX_HEARD) heard.delete(heard.values().next().value!);
}

/** The first time that this process hears of it. For what comes with every request until the phone has its answer. */
export function firstHeard(userId: number, tap: string): boolean {
  if (!isTapId(tap) || heard.has(`${userId}:${tap}`)) return false;
  heardTap(userId, tap);
  return true;
}

/** "done": and what it did is written down. "heard": it was here. "no": nothing is known of it. */
export type TapState = "done" | "heard" | "no";
export function tapState(userId: number, tap: string): TapState {
  if (!isTapId(tap)) return "no";
  if (getDb().prepare("SELECT 1 FROM taps WHERE user_id = ? AND id = ?").get(userId, tap)) return "done";
  return heard.has(`${userId}:${tap}`) ? "heard" : "no";
}
