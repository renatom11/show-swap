import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { setUpDb } from "./setup";

// Single shared connection. DB file path is configurable so tests can use ":memory:" or a temp file.
// On Cloudflare the Durable Object has already put its own storage here (see ./durable.ts).
const g = globalThis as unknown as { __showswapDb?: Database.Database };

export function getDb(): Database.Database {
  if (!g.__showswapDb) {
    const file = process.env.SHOWSWAP_DB ?? path.join(process.cwd(), "data", "showswap.db");
    if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new Database(file);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    setUpDb(db);
    keepStatements(db);
    g.__showswapDb = db;
  }
  return g.__showswapDb;
}

const MAX_STATEMENTS = 1000;
/**
 * Getting a statement ready often takes longer than running it, and marking 5,000 cards sold asks for the same twenty statements every
 * time. So the ones used last are kept. Whoever wants to change how one answers (pluck and the like), or reads from it bit by bit, gets
 * one of their own. Cloudflare keeps its own.
 */
const OWN = ["pluck", "raw", "expand", "bind", "safeIntegers", "iterate"] as const;
function keepStatements(db: Database.Database): void {
  const make = db.prepare.bind(db), kept = new Map<string, Database.Statement>();
  db.prepare = ((sql: string) => {
    let s = kept.get(sql);
    if (s) kept.delete(sql);
    else {
      s = make(sql);
      for (const how of OWN) (s as unknown as Record<string, unknown>)[how] = (...args: unknown[]) => (make(sql) as unknown as Record<string, (...a: unknown[]) => unknown>)[how](...args);
      if (kept.size >= MAX_STATEMENTS) kept.delete(kept.keys().next().value!);
    }
    kept.set(sql, s);
    return s;
  }) as typeof db.prepare;
}

/** Test helper: drop the cached connection so the next getDb() opens a fresh one. */
export function resetDb(): void {
  g.__showswapDb?.close();
  g.__showswapDb = undefined;
}
