import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { keptRows, keptValue, watchWrites, type KeptOptions, type Scope } from "./kept";
import { setUpDb, type Db } from "./setup";

export type { Changed } from "./kept";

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
    const others = db.prepare("PRAGMA data_version").pluck();
    watchWrites(db as unknown as Db, { busy: () => db.inTransaction, outside: () => others.get() });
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

/** For a query that reads much, answers little and is asked again and again: see ./kept.ts. */
export function kept<T>(sql: string, ...params: (string | number | null)[]): T[] {
  return keptRows(getDb() as unknown as Db, sql, params) as T[];
}
/** The same, for a query that depends on less than all of its tables: see Scope there. */
export function keptFor<T>(scopes: readonly Scope[], sql: string, ...params: (string | number | null)[]): T[] {
  return keptRows(getDb() as unknown as Db, sql, params, scopes) as T[];
}
/** What one person's open page asks again and again, about themselves: kept in memory only, until one of its tables is written. */
export function keptHere<T>(sql: string, ...params: (string | number | null)[]): T[] {
  return keptRows(getDb() as unknown as Db, sql, params, undefined, { here: true }) as T[];
}
/** For what is worked out from many rows by more than a query. */
export function keptWork<T>(name: string, scopes: readonly Scope[], work: () => T, options?: KeptOptions<T>): T {
  return keptValue(getDb() as unknown as Db, name, scopes, work, options);
}

/** Test helper: drop the cached connection so the next getDb() opens a fresh one. */
export function resetDb(): void {
  g.__showswapDb?.close();
  g.__showswapDb = undefined;
}
