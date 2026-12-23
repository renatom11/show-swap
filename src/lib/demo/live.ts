// Keeping the demo on Cloudflare usable for as long as its link is shared. Called by the Durable Object (cf-worker.ts).
import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "@/lib/data/accounts";
import { placeholders, tx } from "@/lib/data/util";
import { getDb } from "@/lib/db";
import { demoUsers } from "./kit";
import { rollDemoShows, seedDemo, topUpDemo } from "./seed";
import { MIN_DEMO_PASSWORD, usableDemoPassword } from "./site";

/** The DEMO_PASSWORD secret when it may be used. The one printed in the repository is refused. */
function usablePassword(secret: string | undefined): string | null {
  if (!secret) return null;
  if (usableDemoPassword(secret)) return secret;
  console.warn(`DEMO_PASSWORD ignored: use at least ${MIN_DEMO_PASSWORD} characters, and not the password from the README.`);
  return null;
}

/**
 * Run at every start. An empty database gets the demo data. One that has it gets its shows moved to today, and then what has been
 * added to the demo since (topUpDemo); trouble with one of these does not stop the others. Without a usable password each demo
 * account gets a random one that nobody knows, so the shows can be browsed but the accounts cannot be signed in to. Adding or
 * changing the secret later is picked up here, and signs everybody out of the demo accounts.
 */
export function prepareDemo(secret: string | undefined): void {
  const password = usablePassword(secret);
  const db = getDb();
  const newPassword = () => password ?? randomBytes(32).toString("hex");
  const ids = [...demoUsers().values()];
  if (!ids.length) {
    // Never wipe a database that has accounts of its own.
    if (db.prepare("SELECT 1 FROM users LIMIT 1").get()) return;
    seedDemo(newPassword);
    console.log(password ? "Demo accounts use DEMO_PASSWORD." : "DEMO_PASSWORD is not set: nobody can sign in to the demo accounts.");
    return;
  }
  for (const work of [rollDemoShows, () => topUpDemo(newPassword), () => usePassword(password, ids)]) {
    try { work(); } catch (err) { console.error("demo data", err); }
  }
}

/** `ids`: the accounts there were before the top-up. The ones it added have this password already. */
function usePassword(password: string | null, ids: number[]): void {
  const db = getDb();
  const [first] = db.prepare("SELECT password_hash FROM users WHERE id = ?").all(ids[0]) as { password_hash: string }[];
  if (!password || verifyPassword(password, first.password_hash)) return;
  tx(() => {
    // One hash for all: they share the password, and hashing is slow on purpose.
    db.prepare(`UPDATE users SET password_hash = ? WHERE id IN (${placeholders(ids.length)})`).run(hashPassword(password), ...ids);
    db.prepare(`DELETE FROM sessions WHERE user_id IN (${placeholders(ids.length)})`).run(...ids);
  });
  console.log("Demo accounts now use the new DEMO_PASSWORD.");
}
