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
    g.__showswapDb = db;
  }
  return g.__showswapDb;
}

/** Test helper: drop the cached connection so the next getDb() opens a fresh one. */
export function resetDb(): void {
  g.__showswapDb?.close();
  g.__showswapDb = undefined;
}
