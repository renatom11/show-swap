// Who may write what others would see, and who has asked not to deal with whom. The one place for both.
//
// assertActive(userId) is the first line of every function here that posts, publishes, asks or answers. standing.test.ts goes
// through every function of the data layer that writes, so one that forgets it, and does not say why it may, fails the tests.
// assertReach(me, them) comes before anything that starts or goes on between two people. What it says is the same whether they
// blocked me, are paused or have left: nobody is told that somebody blocked them.
//
// Only getDb, the errors and the demo's address are imported, so that every other file can use this one.
import { getDb, kept } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN } from "@/lib/demo/site";
import { nowIso } from "@/lib/format";
import { NotFoundError, ValidationError } from "./errors";

/** What a paused person reads when they try. A ValidationError, so that every form shows it as it is. */
export class PausedError extends ValidationError {
  constructor() {
    super("Your account is paused, so you can’t do this right now. Your account page says what still works");
  }
}

export interface Pause {
  /** What the people who run the site wrote to them. "" = nothing. */
  note: string;
  at: string;
}
interface Off { why: "paused" | "gone"; note: string; at: string }
const off = (userId: number) => getDb().prepare("SELECT why, note, at FROM accounts_off WHERE user_id = ?").get(userId) as Off | undefined;

/** Null when the account works as usual. */
export function pauseOf(userId: number): Pause | null {
  const row = off(userId);
  return row?.why === "paused" ? { note: row.note, at: row.at } : null;
}
export function isGoneAccount(userId: number): boolean {
  return off(userId)?.why === "gone";
}

/** First line of every write that somebody else would see. */
export function assertActive(userId: number): void {
  if (off(userId)) throw new PausedError();
}

// ---- Two people ----

export function hasBlocked(userId: number, otherId: number): boolean {
  return getDb().prepare("SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?").get(userId, otherId) !== undefined;
}

/** Why these two cannot deal with each other just now, as `userId` may read it, or null when they can. */
export function whyApart(userId: number, otherId: number): string | null {
  const name = () => (getDb().prepare("SELECT name FROM users WHERE id = ?").get(otherId) as { name: string } | undefined)?.name ?? "This person";
  if (hasBlocked(userId, otherId)) return `You have blocked ${name()}. You can take that back on your account page`;
  if (off(otherId) || hasBlocked(otherId, userId)) return `${name()} can’t take messages or requests here at the moment`;
  return null;
}
export function assertReach(userId: number, otherId: number): void {
  const why = whyApart(userId, otherId);
  if (why) throw new ValidationError(why);
}

/** Everybody who is not matched with this person: paused, gone, or blocked by one of the two. For lists that name nobody. */
export function closedTo(userId: number): Set<number> {
  const rows = kept<{ id: number }>("SELECT user_id AS id FROM accounts_off UNION SELECT blocked_id FROM blocks WHERE blocker_id = ? UNION SELECT blocker_id FROM blocks WHERE blocked_id = ?", userId, userId);
  return new Set(rows.map((r) => r.id));
}
/** Is there anybody in this group who cannot deal with another of them? For loops and splits, where strangers are brought together. */
export function anyApart(userIds: readonly number[]): boolean {
  const ids = [...new Set(userIds)];
  return ids.some((id) => {
    const closed = closedTo(id);
    return ids.some((other) => closed.has(other));
  });
}
/** The same question for many groups at once: reads the lists one time. */
export function apartCheck(): (userIds: readonly number[]) => boolean {
  const db = getDb();
  const gone = new Set((db.prepare("SELECT user_id AS id FROM accounts_off").all() as { id: number }[]).map((r) => r.id));
  const pairs = new Set((db.prepare("SELECT blocker_id AS a, blocked_id AS b FROM blocks").all() as { a: number; b: number }[]).flatMap((r) => [`${r.a}:${r.b}`, `${r.b}:${r.a}`]));
  if (!gone.size && !pairs.size) return () => false;
  return (ids) => ids.some((a) => gone.has(a) || ids.some((b) => pairs.has(`${a}:${b}`)));
}

export interface BlockedPerson { id: number; name: string; at: string }
/** For the account page: the people I blocked. Never who blocked me. */
export function listBlocked(userId: number): BlockedPerson[] {
  return getDb().prepare("SELECT u.id AS id, COALESCE(NULLIF(b.called, ''), u.name) AS name, b.at AS at FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.at DESC, u.id").all(userId) as BlockedPerson[];
}
/** Take a block back. What it ended stays ended. */
export function unblockPerson(userId: number, otherId: number): void {
  getDb().prepare("DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?").run(userId, otherId);
}
/** Data layer only (./blocking ends what is open between the two). */
export function writeBlock(userId: number, otherId: number): void {
  if (userId === otherId) throw new ValidationError("You cannot block yourself");
  if (!getDb().prepare("SELECT 1 FROM users WHERE id = ?").get(otherId)) throw new NotFoundError("That person is not here any more");
  getDb().prepare("INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, at) VALUES (?, ?, ?)").run(userId, otherId, nowIso());
}

/** Not from an account of the demo, which every visitor can use: one of them would do it to all the others. */
export function assertOwnAccount(userId: number): void {
  const user = getDb().prepare("SELECT email FROM users WHERE id = ?").get(userId) as { email: string } | undefined;
  if (user?.email.toLowerCase().endsWith(DEMO_EMAIL_DOMAIN)) throw new ValidationError("This is a demo account that visitors share, so it can’t do that. List a show of your own to try it");
}
