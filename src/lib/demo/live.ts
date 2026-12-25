// Keeping the demo on Cloudflare usable for as long as its link is shared. Called by the Durable Object (cf-worker.ts).
import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "@/lib/data/accounts";
import { placeholders, tx } from "@/lib/data/util";
import { getDb } from "@/lib/db";
import { demoUsers } from "./kit";
import { FLOOR } from "./floor";
import { rollDemoShows, seedDemo, topUpDemo } from "./seed";
import { MIN_DEMO_PASSWORD, usableDemoPassword } from "./site";

/** The DEMO_PASSWORD secret when it may be used. The one printed in the repository is refused. */
function usablePassword(secret: string | undefined): string | null {
  if (!secret) return null;
  if (usableDemoPassword(secret)) return secret;
  console.warn(`DEMO_PASSWORD ignored: use at least ${MIN_DEMO_PASSWORD} characters, and not the password from the README.`);
  return null;
}

/** Nobody knows it. One for as long as this runs, because hashing it for each table would take a while. */
let random = "";
const randomPassword = () => (random ||= randomBytes(32).toString("hex")); // Not at the top: Workers refuse random numbers there.
const LATER = new Set([...FLOOR.map((t) => t.key), "floor-people", "boxes", "best-copy", "selling", "together", "trade-up", "before-doors", "kids-welcome", "came-in", "digging", "case-photo", "in-line"]);
/** How many cards one request may wait for, on a machine that is slow and does one thing at a time. The largest table is a portion of its own. */
const PORTION = Math.max(400, ...FLOOR.map((t) => t.cards));

/**
 * Another portion of the demo's tables, for the request that is about to be answered. The show pages are right after each: a table is
 * there with all of its cards or not at all. Returns whether there may be more to add.
 */
export function continueDemo(secret: string | undefined): boolean {
  return demoUsers(1).size > 0 && topUpDemo(() => usablePassword(secret) ?? randomPassword(), PORTION).length > 0;
}

/**
 * Run at every start. An empty database gets the demo data. One that has it gets its shows moved to today, and then what has been
 * added to the demo since (topUpDemo); trouble with one of these does not stop the others. Without a usable password each demo
 * account gets a random one that nobody knows, so the shows can be browsed but the accounts cannot be signed in to. Adding or
 * changing the secret later is picked up here, and signs everybody out of the demo accounts.
 * `inPortions`: leave the big tables to continueDemo, so that the first request is not kept waiting for all of them.
 */
export function prepareDemo(secret: string | undefined, inPortions = false): void {
  const password = usablePassword(secret);
  const db = getDb();
  const newPassword = () => password ?? randomPassword();
  const [first] = demoUsers(1).values();
  if (!first) {
    // Never wipe a database that has accounts of its own.
    if (db.prepare("SELECT 1 FROM users LIMIT 1").get()) return;
    seedDemo(newPassword, inPortions ? (key) => !LATER.has(key) : undefined);
    console.log(password ? "Demo accounts use DEMO_PASSWORD." : "DEMO_PASSWORD is not set: nobody can sign in to the demo accounts.");
    return;
  }
  for (const work of [rollDemoShows, () => topUpDemo(newPassword, inPortions ? 0 : Infinity), () => usePassword(password, first)]) {
    try { work(); } catch (err) { console.error("demo data", err); }
  }
}

/** `first`: one of the accounts, that says for all of them. */
function usePassword(password: string | null, first: number): void {
  const db = getDb();
  const { password_hash } = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(first) as { password_hash: string };
  if (!password || verifyPassword(password, password_hash)) return;
  const ids = [...demoUsers().values()];
  tx(() => {
    // One hash for all: they share the password, and hashing is slow on purpose.
    db.prepare(`UPDATE users SET password_hash = ? WHERE id IN (${placeholders(ids.length)})`).run(hashPassword(password), ...ids);
    db.prepare(`DELETE FROM sessions WHERE user_id IN (${placeholders(ids.length)})`).run(...ids);
  });
  console.log("Demo accounts now use the new DEMO_PASSWORD.");
}
