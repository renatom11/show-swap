// "Ring my phone", the half that everything else calls: something moved for somebody, look whether their phone should ring.
// - It writes one row inside the caller's transaction and is done. If that rolls back, the row is gone too and nothing is sent.
// - Nobody waits for it: ./ring-send looks at the rows after the answer is on its way.
// - Whoever has no such phone costs nothing: who has one is known without reading.
// - It never throws. A phone that does not ring must not stop a hold.
import { getDb } from "@/lib/db";
import { offlineEnabled } from "@/lib/pocket/worker";
import { SAID, type RingKind } from "@/lib/ring/words";

/** Who runs the rest. Cloudflare has its own way to work after an answer, and to wake up (cf-worker.ts). */
export interface RingHost { /** Send in so many ms, after what is running now. */ soon(ms: number): void; /** The same at a time that may be hours away. */ wake(at: number): void }
interface State {
  db: unknown;
  /** Everybody with a phone that rings. Read once. */
  people: Set<number>;
  /** What each person was told last about a hold, and when: five that end together are one ring. */
  told: Map<number, { what: string; at: number }>;
  /** How often in a row nothing could be looked up or written down. */
  failed: number;
  send?: () => Promise<void>;
}
/** On globalThis, like the database: pages and routes have copies of this file. */
const g = globalThis as { __showswapRing?: State; __showswapRingHost?: RingHost };
export function ringState(): State {
  const db = getDb();
  if (g.__showswapRing?.db !== db) {
    const people = new Set((db.prepare("SELECT DISTINCT user_id AS id FROM push_devices").all() as { id: number }[]).map((r) => r.id));
    g.__showswapRing = { db, people, told: new Map(), failed: 0, send: g.__showswapRing?.send };
    // The server has just started: what was to go in the seconds before it stopped.
    if (people.size) sendAt(Date.now());
  }
  return g.__showswapRing!;
}
/** ./ring-send says so when it is loaded: it needs what calls this file. */
export const sendWith = (send: () => Promise<void>) => { g.__showswapRing = { ...(g.__showswapRing ?? { db: null, people: new Set(), told: new Map(), failed: 0 }), send }; };
const go = () => void g.__showswapRing?.send?.();
let timer: ReturnType<typeof setTimeout> | undefined;
/** A server of one's own. */
const here: RingHost = {
  soon: (ms) => { setTimeout(go, ms).unref?.(); },
  // A timer can't be longer than 24 days. It looks again by then.
  wake: (at) => { clearTimeout(timer); timer = setTimeout(go, Math.min(Math.max(0, at - Date.now()), 2 ** 31 - 1)); timer.unref?.(); },
};
const SOON_MS = 10_000;
export function sendAt(at: number): void {
  const ms = Math.max(0, at - Date.now()), host = g.__showswapRingHost ?? here;
  if (ms <= SOON_MS) host.soon(ms);
  else host.wake(at);
}

/** Turned off with the service worker: SHOWSWAP_OFFLINE=off (src/lib/pocket/worker.ts). */
export const anyRinger = () => offlineEnabled() && ringState().people.size > 0;
export const isRinger = (userId: number) => offlineEnabled() && ringState().people.has(userId);

/** `key`: the newest of these replaces the one before, here and on the screen. */
export function ring(userId: number, key: string, kind: RingKind, about: number, { hint = "", at = Date.now() }: { hint?: string; at?: number } = {}): void {
  try {
    if (!isRinger(userId)) return;
    // What waits already is not put off by the next one. Only a line's own clock moves both ways.
    getDb().prepare(
      `INSERT INTO rings (user_id, key, kind, about, hint, due_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, key) DO UPDATE SET kind = excluded.kind, about = excluded.about, hint = excluded.hint,
         due_at = CASE WHEN rings.due_at <> '' AND rings.due_at < excluded.due_at AND excluded.kind <> 'due' THEN rings.due_at ELSE excluded.due_at END`,
    ).run(userId, key, kind, about, hint, new Date(at).toISOString());
    // The far ones too: whoever sends also sets the clock, to the first of all that wait.
    sendAt(at - Date.now() <= SOON_MS ? at : Date.now());
  } catch (err) {
    console.error("ring", err instanceof Error ? err.message : "");
  }
}
/** They did it themselves, just now. */
export function hush(userId: number, key: string): void {
  if (isRinger(userId)) getDb().prepare("UPDATE rings SET due_at = '' WHERE user_id = ? AND key = ?").run(userId, key);
}

// ---------------------------------------------------------------- holds

const holdKey = (id: number) => `hold:${id}`;
/** The vendor: one ring for all who ask. The row remembers which, so nobody has to go through a whole case to count them. */
export function ringAsked(vendorId: number, showId: number, holdId: number): void {
  if (!isRinger(vendorId)) return;
  const had = getDb().prepare("SELECT hint FROM rings WHERE user_id = ? AND key = ?").get(vendorId, `ask:${showId}`) as { hint: string } | undefined;
  const ids = had?.hint ? (JSON.parse(had.hint) as number[]) : [];
  ring(vendorId, `ask:${showId}`, "ask", showId, { hint: JSON.stringify([...ids.filter((id) => id !== holdId), holdId].slice(-50)) });
}
/** Whoever asked: it was answered, or it has ended. `had`: it was confirmed before. */
export const ringHold = (userId: number, holdId: number, had = false) => ring(userId, holdKey(holdId), "hold", holdId, { hint: had ? "had" : "" });
/** The same when the hold itself is about to be deleted. */
export const ringLost = (userId: number, holdId: number, show: number, booth: string) => ring(userId, holdKey(holdId), "said", holdId, { hint: JSON.stringify({ show, ...SAID.gone(booth), u: "/reservations" }) });
/** A card is kept for them, so the doors of the last day matter. */
export const ringClosing = (userId: number, showId: number) => ring(userId, `close:${showId}`, "close", showId);
/** The same doors, and a card of theirs is in somebody else's case (./lent.ts). */
export const ringCollect = (userId: number, showId: number) => ring(userId, `collect:${showId}`, "close", showId, { hint: "lent" });
export const hushHold = (userId: number, holdId: number) => hush(userId, holdKey(holdId));
