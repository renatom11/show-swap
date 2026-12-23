// Counts wrong answers of one account at something that can be guessed: the owner's key, the password before deleting an account.
// Uses the table of ./sign-in-limit, which clears itself.
import { getDb } from "@/lib/db";
import { ValidationError } from "./errors";

const TRY_MS = 10 * 60_000;

export function assertTries(bucket: string, most: number, what: string, now: number = Date.now()): void {
  const row = getDb().prepare("SELECT since, wrong FROM sign_in_tries WHERE bucket = ?").get(bucket) as { since: number; wrong: number } | undefined;
  if (row && now - row.since < TRY_MS && row.wrong >= most) {
    const min = Math.max(1, Math.ceil((row.since + TRY_MS - now) / 60_000));
    throw new ValidationError(`${what}. Try again in ${min === 1 ? "a minute" : `${min} minutes`}`);
  }
}
export function countTry(bucket: string, now: number = Date.now()): void {
  const db = getDb();
  db.prepare("DELETE FROM sign_in_tries WHERE since <= ?").run(now - TRY_MS);
  db.prepare("INSERT INTO sign_in_tries (bucket, since, wrong) VALUES (?, ?, 1) ON CONFLICT (bucket) DO UPDATE SET wrong = wrong + 1").run(bucket, now);
}
