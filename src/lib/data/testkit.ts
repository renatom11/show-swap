// Test helpers (not used by the app).
import { blamesSome, isHallPlace } from "@/lib/look-alike";
import Database from "better-sqlite3";
import { getDb, resetDb } from "@/lib/db";
import { checkDurableLimits } from "@/lib/db/limits";
import type { ImportedCard } from "@/lib/importers/types";
import type { User } from "@/lib/types";
import { createUser, getUser } from "./accounts";

/**
 * The columns that fill in the time themselves ask SQLite, which goes by the clock of the machine. A test that sets a clock of its own (vi.useFakeTimers)
 * then had rows from another day than the rest, and passed or failed by the hour it was run at. Here SQLite's "now" is the test's.
 */
function oneClock(db: Database.Database): void {
  const plain = new Database(":memory:");
  db.function("strftime", { varargs: true }, (...args: unknown[]) => {
    const [format, ...rest] = args.map((a) => (a === "now" ? new Date().toISOString() : a));
    return plain.prepare(`SELECT strftime(${[format, ...rest].map(() => "?").join()})`).pluck().get(format, ...rest);
  });
}
/** Fresh in-memory database that also refuses what Cloudflare's SQLite would. Call in beforeEach. */
export function freshDb(): void {
  process.env.SHOWSWAP_DB = ":memory:";
  resetDb();
  const db = getDb();
  oneClock(db);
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
  // "Organizer" and "Rod is a scammer" are no names to sign up with (judge 7, A5); whoever runs a show takes it afterwards.
  const user = createUser({ email: `u${n}-${Date.now()}@example.com`, name: isHallPlace(name) || blamesSome(name) ? "Somebody" : name, password: "password1" });
  if (user.name === name) return user;
  getDb().prepare("UPDATE users SET name = ? WHERE id = ?").run(name, user.id);
  return getUser(user.id)!;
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

/** As on a database from before numbers were written down (src/lib/db/numbers.ts): the next new row gets the number of the one that was just deleted. */
export const numberComesAgain = (table: string) => void getDb().prepare("DELETE FROM numbers_used WHERE what = ?").run(table);
