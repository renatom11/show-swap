// "I don't want to deal with this person": ends what is open between the two and keeps anything new from starting (./standing).
import { getDb } from "@/lib/db";
import { endOpen } from "./ending";
import { ValidationError } from "./errors";
import { writeBlock } from "./standing";

/** One person can block this many. */
export const MAX_BLOCKED = 500;

/**
 * Block somebody. Messages, proposals, holds, table lists, splits and loops between the two stop, whoever would start them. What
 * was open is ended with the ordinary words, so the other person sees a declined hold and not a block. A paused person may do it too.
 */
export function blockPerson(userId: number, otherId: number): void {
  const { n } = getDb().prepare("SELECT COUNT(*) AS n FROM blocks WHERE blocker_id = ?").get(userId) as { n: number };
  if (n >= MAX_BLOCKED) throw new ValidationError(`You can block up to ${MAX_BLOCKED} people. Take one back first`);
  writeBlock(userId, otherId);
  endOpen(userId, { withId: otherId, agreed: true });
}
