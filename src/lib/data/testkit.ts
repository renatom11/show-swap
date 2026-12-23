// Test helpers (not used by the app).
import { getDb, resetDb } from "@/lib/db";
import { checkDurableLimits } from "@/lib/db/limits";
import type { ImportedCard } from "@/lib/importers/types";
import type { User } from "@/lib/types";
import { createUser, getUser } from "./accounts";

/** Fresh in-memory database that also refuses what Cloudflare's SQLite would. Call in beforeEach. */
export function freshDb(): void {
  process.env.SHOWSWAP_DB = ":memory:";
  resetDb();
  const db = getDb();
  const prepare = db.prepare.bind(db), checked = new WeakSet<object>();
  db.prepare = ((sql: string) => {
    const statement = prepare(sql) as unknown as Record<"all" | "get" | "run", (...args: unknown[]) => unknown>;
    // The database hands out the same statement again for the same SQL.
    if (checked.has(statement)) return statement;
    checked.add(statement);
    for (const name of ["all", "get", "run"] as const) {
      const call = statement[name].bind(statement);
      statement[name] = (...args) => { checkDurableLimits(sql, args); return call(...args); };
    }
    return statement;
  }) as unknown as typeof db.prepare;
}

let n = 0;
/** Somebody whose first day it is, and who does not count for other people's figures yet (./small-groups). */
export function makeNewcomer(name = "New"): User {
  n += 1;
  return createUser({ email: `u${n}-${Date.now()}@example.com`, name, password: "password1" });
}
/** Somebody who has been around for a month. */
export function makeUser(name = "User"): User {
  const user = makeNewcomer(name);
  getDb().prepare("UPDATE users SET created_at = ? WHERE id = ?").run(new Date(Date.now() - 30 * 24 * 3600_000).toISOString(), user.id);
  return getUser(user.id)!;
}

export function imported(over: Partial<ImportedCard> & { name: string }): ImportedCard {
  return {
    category: "Pokemon", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "", grade: "",
    cert_number: "", quantity: 1, market_cents: null, image_url: "", notes: "", external_id: "",
    dedupe_key: over.name.toLowerCase(),
    ...over,
  };
}
