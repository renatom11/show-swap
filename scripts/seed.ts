// Demo data for local use. Idempotent: wipes every table and reseeds.  Run: npm run seed
// It refuses to run in production, or on a database that holds real accounts, unless you pass --force.
import { getDb } from "@/lib/db";
import { DEMO_EMAIL_DOMAIN, seedDemo } from "@/lib/demo/seed";

/** Local only. On Cloudflare the password comes from the DEMO_PASSWORD secret (see DEPLOY.md). */
const PASSWORD = "showswap";

/** Why the seed must not wipe this database, or null when it is safe. */
function refusal(): string | null {
  if (process.argv.includes("--force")) return null;
  if (process.env.NODE_ENV === "production") return "NODE_ENV is production";
  const real = getDb().prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email) NOT LIKE ?").get(`%${DEMO_EMAIL_DOMAIN}`) as { n: number };
  if (real.n > 0) return `the database has ${real.n} account${real.n === 1 ? "" : "s"} that ${real.n === 1 ? "is" : "are"} not demo data (email not ending in ${DEMO_EMAIL_DOMAIN})`;
  return null;
}

function main(): void {
  const why = refusal();
  if (why) {
    console.error(`Seed refused: ${why}.\nSeeding deletes every user, card, show and message. Pass --force to wipe it anyway: npm run seed -- --force`);
    process.exit(1);
  }
  seedDemo(() => PASSWORD);
  console.log(`\nDemo logins (password for all: ${PASSWORD})`);
  console.log("  organizer@showswap.test   Great Lakes Card Shows (organizer)");
  console.log("  vintage@showswap.test     Vintage Vault, booth A12 (vintage Pokemon)");
  console.log("  modern@showswap.test      Paldea Pulls, booth B07 (modern Pokemon)");
  console.log("  hoops@showswap.test       Hardwood Slabs, booth C03 (basketball)");
  console.log("  gridiron@showswap.test    Diamond & Gridiron, booth D21 (football / baseball)");
  console.log("  north@showswap.test      Blue Line Cards, at the upcoming show only (hockey)");
  console.log("  fan@showswap.test         Casey Collector (attendee)");
}

main();
