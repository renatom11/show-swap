import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_TIMEZONE, showToday } from "@/lib/format";
import { SCHEMA } from "./schema";
import { normalizeText } from "./text";

// Single shared connection. DB file path is configurable so tests can use ":memory:" or a temp file.
const g = globalThis as unknown as { __showswapDb?: Database.Database };

/** Columns added after a table first shipped. CREATE TABLE IF NOT EXISTS does not touch an existing table. */
const MIGRATIONS: { table: string; column: string; ddl: string }[] = [
  { table: "shows", column: "timezone", ddl: `ALTER TABLE shows ADD COLUMN timezone TEXT NOT NULL DEFAULT '${DEFAULT_TIMEZONE}'` },
];

function migrate(db: Database.Database): void {
  for (const m of MIGRATIONS) {
    const cols = db.pragma(`table_info(${m.table})`) as { name: string }[];
    if (cols.some((c) => c.name === m.column)) continue;
    try {
      db.exec(m.ddl);
    } catch (err) {
      // Another process opening the same file may have added it first.
      if (!/duplicate column name/i.test(String((err as Error)?.message))) throw err;
    }
  }
}

/** JS functions callable from SQL on this connection. */
function registerFunctions(db: Database.Database): void {
  // ss_norm(text): the search normal form (see normalizeText).
  db.function("ss_norm", { deterministic: true }, (s: unknown) => normalizeText(s));
  // show_today(timezone, at): YYYY-MM-DD "today" for a show. `at` is an ISO instant, or a plain date used as is.
  db.function("show_today", { deterministic: true }, (tz: unknown, at: unknown) =>
    showToday(typeof tz === "string" ? tz : null, typeof at === "string" ? at : new Date()),
  );
}

export function getDb(): Database.Database {
  if (!g.__showswapDb) {
    const file = process.env.SHOWSWAP_DB ?? path.join(process.cwd(), "data", "showswap.db");
    if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = new Database(file);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    registerFunctions(db);
    db.exec(SCHEMA);
    migrate(db);
    g.__showswapDb = db;
  }
  return g.__showswapDb;
}

/** Test helper: drop the cached connection so the next getDb() opens a fresh one. */
export function resetDb(): void {
  g.__showswapDb?.close();
  g.__showswapDb = undefined;
}
