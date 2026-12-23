// Keeping the demo on Cloudflare usable for as long as its link is shared. Called by the Durable Object (cf-worker.ts).
import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword } from "@/lib/data/accounts";
import { tx } from "@/lib/data/util";
import { getDb } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN, rollDemoShows, seedDemo } from "./seed";

const MIN_LENGTH = 8;

/** The DEMO_PASSWORD secret when it may be used. The one printed in the repository is refused. */
function usablePassword(secret: string | undefined): string | null {
  if (!secret) return null;
  if (secret.length >= MIN_LENGTH && secret !== "showswap") return secret;
  console.warn(`DEMO_PASSWORD ignored: use at least ${MIN_LENGTH} characters, and not the password from the README.`);
  return null;
}

/**
 * Run at every start. An empty database gets the demo data. Without a usable password each demo account gets its own
 * random one that nobody knows, so the shows can be browsed but the accounts cannot be signed in to. Adding or changing
 * the secret later is picked up here, and signs everybody out of the demo accounts.
 */
export function prepareDemo(secret: string | undefined): void {
  const password = usablePassword(secret);
  const db = getDb();
  const demo = db.prepare("SELECT id, password_hash FROM users WHERE email LIKE ? ORDER BY id").all(`%${DEMO_EMAIL_DOMAIN}`) as {
    id: number; password_hash: string;
  }[];
  if (!demo.length) {
    // Never wipe a database that has accounts of its own.
    if (db.prepare("SELECT 1 FROM users LIMIT 1").get()) return;
    seedDemo(() => password ?? randomBytes(32).toString("hex"));
    console.log(password ? "Demo accounts use DEMO_PASSWORD." : "DEMO_PASSWORD is not set: nobody can sign in to the demo accounts.");
    return;
  }
  rollDemoShows();
  if (password && !verifyPassword(password, demo[0].password_hash)) {
    tx(() => {
      for (const { id } of demo) {
        db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(password), id);
        db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
      }
    });
    console.log("Demo accounts now use the new DEMO_PASSWORD.");
  }
}
