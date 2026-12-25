// "Your password again", before something that can't be taken back: the phone may be in somebody else's hand.
import { getDb } from "@/lib/db";
import { verifyPassword } from "./accounts";
import { NotAllowedError, ValidationError } from "./errors";
import { assertTries, countTry } from "./tries";

/** Wrong ones by one account in ten minutes, whatever it was for. */
export const MAX_WRONG_OWN = 5;

export function assertPassword(userId: number, password: string, now: number = Date.now()): void {
  const user = getDb().prepare("SELECT password_hash FROM users WHERE id = ?").get(userId) as { password_hash: string } | undefined;
  if (!user?.password_hash) throw new NotAllowedError("That account is not here any more");
  const bucket = `leave:${userId}`;
  assertTries(bucket, MAX_WRONG_OWN, "Too many wrong passwords just now", now);
  if (verifyPassword(password ?? "", user.password_hash)) return;
  countTry(bucket, now);
  throw new ValidationError("That is not your password");
}
