// Schema, column migrations and the search index, run whenever a database is opened. Shared by both drivers:
// better-sqlite3 (local, src/lib/db/index.ts) and Durable Object storage (Cloudflare, src/lib/db/durable.ts).
// So only plain SQL that both accept: no custom functions, no BEGIN, at most 100 bound values per statement.
import { DEFAULT_TIMEZONE } from "@/lib/format";
import { SCHEMA } from "./schema";
import { cardSearchText, type SearchableCard } from "./text";

/** The part of better-sqlite3 the application uses. src/lib/db/durable.ts implements it for Cloudflare. */
export interface DbStatement {
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
}
export interface Db {
  prepare(sql: string): DbStatement;
  exec(sql: string): unknown;
  transaction<T>(fn: () => T): () => T;
}

/** Columns added after a table first shipped. CREATE TABLE IF NOT EXISTS does not touch an existing table. */
export const MIGRATIONS: { table: string; column: string; ddl: string }[] = [
  { table: "shows", column: "timezone", ddl: `ALTER TABLE shows ADD COLUMN timezone TEXT NOT NULL DEFAULT '${DEFAULT_TIMEZONE}'` },
];

function migrate(db: Db): void {
  for (const m of MIGRATIONS) {
    const cols = db.prepare(`PRAGMA table_info(${m.table})`).all() as { name: string }[];
    if (cols.some((c) => c.name === m.column)) continue;
    try {
      db.exec(m.ddl);
    } catch (err) {
      // Another process opening the same file may have added it first.
      if (!/duplicate column name/i.test(String((err as Error)?.message))) throw err;
    }
  }
}

/** Give cards saved before the card_search table existed their search text. Normally finds nothing to do. */
function indexMissingCards(db: Db): void {
  const missing = db
    .prepare("SELECT c.* FROM cards c WHERE NOT EXISTS (SELECT 1 FROM card_search t WHERE t.card_id = c.id)")
    .all() as (SearchableCard & { id: number })[];
  if (!missing.length) return;
  const add = db.prepare("INSERT OR IGNORE INTO card_search (card_id, text) VALUES (?, ?)");
  db.transaction(() => { for (const c of missing) add.run(c.id, cardSearchText(c)); })();
}

export function setUpDb(db: Db): void {
  db.exec(SCHEMA);
  migrate(db);
  indexMissingCards(db);
}
