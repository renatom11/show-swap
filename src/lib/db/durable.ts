// The database on Cloudflare: a better-sqlite3 look-alike over a Durable Object's own SQLite storage, which is
// synchronous too, so the data layer runs unchanged. Only what the application uses is implemented.
// Limits there, unlike local SQLite: 100 bound values per statement, 50-byte LIKE patterns, no custom functions.
import { watchWrites } from "./kept";
import { setUpDb, type Db, type DbStatement } from "./setup";

type Value = string | number | null;
type Row = Record<string, Value>;
export interface DurableStorage {
  sql: { exec(query: string, ...bindings: Value[]): { toArray(): Row[]; readonly rowsRead?: number } };
  transactionSync<T>(fn: () => T): T;
}

/** Durable Object SQL takes positional values only: turn "@name" plus an object into "?" plus a list. */
function bind(sql: string, args: unknown[]): [string, Value[]] {
  const named = args[0];
  if (args.length !== 1 || named === null || typeof named !== "object") return [sql, args as Value[]];
  const values: Value[] = [];
  const query = sql.replace(/@([a-z_]+)/gi, (_, name: string) => {
    if (!(name in named)) throw new RangeError(`Missing named parameter "${name}"`);
    values.push((named as Row)[name]);
    return "?";
  });
  return [query, values];
}

/** `build`: see Storing in ./kept.ts. Without one no answers are stored. */
export function durableDb(storage: DurableStorage, build = ""): Db {
  let open = 0; // transactions, one inside the other
  let read = 0;
  const rows = (sql: string, args: unknown[]): Row[] => {
    const [query, values] = bind(sql, args);
    const cursor = storage.sql.exec(query, ...values), out = cursor.toArray();
    read += cursor.rowsRead ?? out.length;
    return out;
  };
  const db: Db = {
    prepare(sql: string): DbStatement & { pluck(): DbStatement } {
      const first = (r: Row) => Object.values(r)[0];
      const run: DbStatement["run"] = (...args) => {
        rows(sql, args);
        // The cursor's rowsWritten also counts index rows, so ask SQLite itself.
        const [r] = rows("SELECT changes() AS changes, last_insert_rowid() AS id", []);
        return { changes: Number(r.changes), lastInsertRowid: Number(r.id) };
      };
      return {
        all: (...args) => rows(sql, args),
        get: (...args) => rows(sql, args)[0],
        run,
        pluck: () => ({
          all: (...args) => rows(sql, args).map(first),
          get: (...args) => { const r = rows(sql, args)[0]; return r && first(r); },
          run,
        }),
      };
    },
    transaction: (fn) => () => {
      open++;
      try { return storage.transactionSync(fn); } finally { open--; }
    },
    exec: (sql) => { storage.sql.exec(sql); },
  };
  watchWrites(db, { busy: () => open > 0, keep: { cost: () => read, build } });
  return db;
}

/** Make this storage what getDb() returns. The Durable Object calls it before serving anything. */
export function installDurableDb(storage: DurableStorage, build = ""): void {
  const db = durableDb(storage, build);
  setUpDb(db);
  (globalThis as unknown as { __showswapDb?: unknown }).__showswapDb = db;
}
