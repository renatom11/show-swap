// Test helpers (not used by the app).
import { getDb, resetDb } from "@/lib/db";
import { checkDurableLimits } from "@/lib/db/limits";
import type { ImportedCard } from "@/lib/importers/types";
import type { User } from "@/lib/types";
import { createUser } from "./accounts";

/** Fresh in-memory database that also refuses what Cloudflare's SQLite would. Call in beforeEach. */
export function freshDb(): void {
  process.env.SHOWSWAP_DB = ":memory:";
  resetDb();
  const db = getDb();
  const prepare = db.prepare.bind(db);
  db.prepare = ((sql: string) => {
    const statement = prepare(sql) as unknown as Record<"all" | "get" | "run", (...args: unknown[]) => unknown>;
    for (const name of ["all", "get", "run"] as const) {
      const call = statement[name].bind(statement);
      statement[name] = (...args) => { checkDurableLimits(sql, args); return call(...args); };
    }
    return statement;
  }) as unknown as typeof db.prepare;
}

let n = 0;
export function makeUser(name = "User"): User {
  n += 1;
  return createUser({ email: `u${n}-${Date.now()}@example.com`, name, password: "password1" });
}

export function imported(over: Partial<ImportedCard> & { name: string }): ImportedCard {
  return {
    category: "Pokemon", set_name: "", card_number: "", year: null, variant: "", condition: "", grader: "", grade: "",
    cert_number: "", quantity: 1, market_cents: null, image_url: "", notes: "", external_id: "",
    dedupe_key: over.name.toLowerCase(),
    ...over,
  };
}
