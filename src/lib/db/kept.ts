// Answers of expensive queries, kept until something they were made from is written. A show page asks a dozen questions that each go
// through every card of the show, and Cloudflare's free plan stops the site after 5 million rows read in a day: 40 visits to a show of
// 4,000 cards. Between two changes the answers are the same, so they are read once.
//
// Nothing has to be kept in step by hand: every write goes through the one connection, which notes the table (watchWrites). Whatever is
// not certain counts as a change of everything.
import type { Db, DbStatement } from "./setup";
import { SCHEMA } from "./schema";

/** Values kept, all answers together: rows times columns. A few MB. */
const MAX_VALUES = 200_000;
const MAX_ONE = 40_000;

interface Answer { at: string; rows: Record<string, unknown>[]; values: number }
interface Watch { /** Table -> number of its last write. */ written: Map<string, number>; /** The last write that may have touched any table. */ any: number; n: number; busy: () => boolean; outside: () => unknown; answers: Map<string, Answer>; held: number }
const watches = new WeakMap<object, Watch>();

/** Rows that point at one of these can go or change with it. */
const PARENTS = new Set([...SCHEMA.matchAll(/\bREFERENCES\s+(\w+)/gi)].map((m) => m[1].toLowerCase()));
const WRITE = /^\s*(INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM)\s+(\w+)/i;

/** The table a statement writes to, "*" for more than that or something else, "" when it only reads. */
export function writesTo(sql: string): string {
  if (/^\s*(SELECT|PRAGMA|EXPLAIN)\b/i.test(sql)) return "";
  const [, how, table] = WRITE.exec(sql) ?? [];
  if (!table) return "*";
  return /REPLACE|DELETE/i.test(how) && PARENTS.has(table.toLowerCase()) ? "*" : table.toLowerCase();
}

/** `busy`: a transaction is open. `outside`: changes when another connection has written to the same file. */
export function watchWrites(db: Db, busy: () => boolean, outside: () => unknown = () => 0): void {
  const w: Watch = { written: new Map(), any: 0, n: 0, busy, outside, answers: new Map(), held: 0 };
  const note = (table: string) => { w.n++; if (table === "*") w.any = w.n; else w.written.set(table, w.n); };
  const make = db.prepare.bind(db), run = db.exec.bind(db);
  const watched = (s: DbStatement & { pluck?: () => DbStatement }, table: string, sure: boolean): DbStatement => {
    for (const name of ["run", "get", "all"] as const) {
      const call = s[name].bind(s) as (...args: unknown[]) => unknown;
      s[name] = ((...args: unknown[]) => {
        let nothing = false;
        try {
          const out = call(...args);
          // Many pages tidy up first and mostly find nothing to do.
          nothing = sure && name === "run" && (out as { changes: number }).changes === 0;
          return out;
        } finally { if (!nothing) note(table); }
      }) as never;
    }
    const pluck = s.pluck?.bind(s);
    if (pluck) s.pluck = () => { const p = pluck(); return p === s ? s : watched(p, table, sure); };
    return s;
  };
  db.prepare = (sql: string) => {
    const statement = make(sql), table = writesTo(sql);
    return table ? watched(statement, table, WRITE.test(sql)) : statement;
  };
  db.exec = (sql: string) => { try { return run(sql); } finally { note("*"); } };
  watches.set(db, w);
}

const reads = new Map<string, string[]>();
/** Every table named after FROM or JOIN, in subqueries too. Do not write "FROM a, b" in a query that is kept. */
function tablesOf(sql: string): string[] {
  let t = reads.get(sql);
  if (!t) {
    if (reads.size > 500) reads.clear();
    reads.set(sql, (t = [...new Set([...sql.matchAll(/\b(?:FROM|JOIN)\s+(\w+)/gi)].map((m) => m[1].toLowerCase()))]));
  }
  return t;
}

/**
 * Like db.prepare(sql).all(...params), for a query that reads much and answers little. It must depend on nothing but its tables and its
 * values: no date('now'), no random(). The rows are the caller's own to change.
 */
export function keptRows(db: Db, sql: string, ...params: (string | number | null)[]): Record<string, unknown>[] {
  const w = watches.get(db);
  // What is read inside a transaction may be taken back.
  if (!w || w.busy()) return db.prepare(sql).all(...params) as Record<string, unknown>[];
  const at = `${w.any}|${tablesOf(sql).map((t) => w.written.get(t) ?? 0).join(",")}|${w.outside()}`;
  const key = `${sql}\n${JSON.stringify(params)}`;
  const had = w.answers.get(key);
  const drop = (k: string, a: Answer) => { w.answers.delete(k); w.held -= a.values; };
  if (had?.at === at) {
    w.answers.delete(key);
    w.answers.set(key, had);
    return had.rows.map((r) => ({ ...r }));
  }
  if (had) drop(key, had);
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  // The search itself can be long: a list of card ids.
  const values = 10 + key.length / 20 + rows.length * Object.keys(rows[0] ?? {}).length;
  if (values > MAX_ONE) return rows;
  w.answers.set(key, { at, rows: rows.map((r) => ({ ...r })), values });
  w.held += values;
  for (const [k, a] of w.answers) { if (w.held <= MAX_VALUES) break; drop(k, a); }
  return rows;
}
