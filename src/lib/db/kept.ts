// Answers of expensive queries, kept until something they were made from is written. A show page asks a dozen questions that each go
// through every card of the show, and Cloudflare's free plan stops the site after 5 million rows read in a day: 40 visits to a show of
// 4,000 cards. Between two changes the answers are the same, so they are read once.
//
// Nothing has to be kept in step by hand: every write goes through the one connection, which notes the table (watchWrites). Whatever is
// not certain counts as a change of everything. On Cloudflare the server is gone soon after a visitor, so what took many rows is also
// stored in the database, and triggers there tell whether it still holds (keptValue).
import { createHash } from "node:crypto";
import type { Db, DbStatement } from "./setup";
import { MARKED_TABLES, SCHEMA } from "@/lib/db/schema";

/** Values kept, all answers together: rows times columns. A few MB. */
const MAX_VALUES = 400_000;
const MAX_ONE = 40_000;
/** What one that grows counts for from the start, in characters: a table's cards that people look at. */
const GROWN = 20_000;

interface Answer { /** The writes it was worked out after. */ since: string; /** The same as Watch.n. */ n: number; outside: unknown; /** The marks it goes with, "" when there are none. */ at: string; value: unknown; values: number }
interface Watch {
  /** Table -> number of its last write. */
  written: Map<string, number>;
  /** The last write that may have touched any table. */
  any: number; n: number;
  /** Of the last writes to the cards and the cases: which row each of them wrote. `from`: what was written before that is not in it. */
  rows: { from: number; list: { n: number; table: string; id: number }[] };
  /** Table -> number of its last write that may have been to any of its rows. */
  many: Map<string, number>;
  busy: () => boolean; outside: () => unknown;
  /** Only there when answers are to be stored. */
  keep?: Storing;
  /** The same prepare, not watched. */
  raw: Db["prepare"];
  answers: Map<string, Answer>; held: number;
  /** Answers stored in the hour that began at `from`. */
  stored: { from: number; n: number };
}
/**
 * `cost`: how many rows have been read so far. `build`: a name for the code that is running. Other code may ask other questions, or put the
 * answers together in another way, so each build has its own.
 */
export interface Storing { cost: () => number; build: string }
// Next.js builds this file once for the pages and once for the routes, and they share the database: what is known about it they share too.
const watches = ((globalThis as { __showswapWatches?: WeakMap<object, Watch> }).__showswapWatches ??= new WeakMap<object, Watch>());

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

/** Tables where it is worth knowing which row was written: a case has 500 cards, and a tap changes one. */
const BY_ROW = new Set(["cards", "card_search", "card_slots", "show_cards"]);
const MOST_ROWS = 400;
const ONE_NEW = /^\s*INSERT(?:\s+OR\s+IGNORE)?\s+INTO\s+(?:cards|show_cards)\s*\([^)]*\)\s*VALUES\s*\([^)]*\)\s*$/i;
const ONE_PUT = /^\s*INSERT\s+OR\s+REPLACE\s+INTO\s+(?:card_search|card_slots)\s*\(\s*card_id\b[^)]*\)\s*VALUES\s*\(\s*\?[^)]*\)\s*$/i;
/** What comes after the id is words of the query itself, so the id is the last value. */
const ONE_CHANGED = /^\s*UPDATE\s+(?:cards|show_cards)\s+SET\s(?![\s\S]*\b(?:card_id|show_vendor_id|owner_id|id)\s*=[^;]*\bWHERE\b)[\s\S]*\bWHERE\s+id\s*=\s*\?(?:\s+AND\s+\w+\s*(?:=|<>|!=)\s*'[^']*')*\s*$/i;
/**
 * The one row that this statement wrote, by its id (cards, show_cards) or its card_id (card_search, card_slots), or null when that cannot be
 * told for certain. Told from the statement, so nobody who writes has to say it.
 */
export function rowOf(sql: string, args: readonly unknown[], out: unknown): number | null {
  const id = ONE_NEW.test(sql) ? (out as { changes?: number; lastInsertRowid?: number | bigint } | undefined)?.changes === 1 ? (out as { lastInsertRowid: number | bigint }).lastInsertRowid : null
    : ONE_PUT.test(sql) ? args[0] : ONE_CHANGED.test(sql) ? args[args.length - 1] : null;
  return (typeof id === "number" || typeof id === "bigint") && Number.isSafeInteger(Number(id)) ? Number(id) : null;
}

/**
 * `busy`: a transaction is open. `outside`: changes when another connection has written to the same file. `keep`: store answers that
 * took many rows in the database too.
 */
export function watchWrites(db: Db, { busy, outside = () => 0, keep }: { busy: () => boolean; outside?: () => unknown; keep?: Storing }): void {
  const w: Watch = { written: new Map(), any: 0, n: 0, busy, outside, keep: keep?.build ? keep : undefined, raw: db.prepare.bind(db), rows: { from: 0, list: [] }, many: new Map(), answers: new Map(), held: 0, stored: { from: 0, n: 0 } };
  const note = (table: string, row: number | null = null) => {
    w.n++;
    if (table === "*") { w.any = w.n; return; }
    w.written.set(table, w.n);
    if (!BY_ROW.has(table)) return;
    if (row === null) { w.many.set(table, w.n); return; }
    w.rows.list.push({ n: w.n, table, id: row });
    if (w.rows.list.length > 2 * MOST_ROWS) w.rows.from = w.rows.list.splice(0, MOST_ROWS).at(-1)!.n;
  };
  const make = db.prepare.bind(db), run = db.exec.bind(db);
  const watched = (s: DbStatement & { pluck?: () => DbStatement }, table: string, sql: string): DbStatement => {
    const sure = WRITE.test(sql);
    for (const name of ["run", "get", "all"] as const) {
      const call = s[name].bind(s) as (...args: unknown[]) => unknown;
      s[name] = ((...args: unknown[]) => {
        let nothing = false, row: number | null = null;
        try {
          const out = call(...args);
          // Many pages tidy up first and mostly find nothing to do.
          nothing = sure && name === "run" && (out as { changes: number }).changes === 0;
          if (name === "run" && BY_ROW.has(table)) row = rowOf(sql, args, out);
          return out;
        } finally { if (!nothing) note(table, row); }
      }) as never;
    }
    const pluck = s.pluck?.bind(s);
    if (pluck) s.pluck = () => { const p = pluck(); return p === s ? s : watched(p, table, sql); };
    return s;
  };
  db.prepare = (sql: string) => {
    const statement = make(sql), table = writesTo(sql);
    return table ? watched(statement, table, sql) : statement;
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
    reads.set(sql, (t = [...new Set([...sql.matchAll(/\b(?:FROM|JOIN)\s+(\w+)/gi)].map((m) => m[1].toLowerCase()).filter((x) => x !== "json_each"))]));
  }
  return t;
}

/**
 * What an answer was made from. A table, or a part of one that changes less often: "show_cards+" for which cards are in which case and
 * not how they are, "cards~" and "users~" for those that were there already and what pages print of them, "case 12" for one case: which
 * cards, their status, place and what a list of them needs (src/lib/data/sheets.ts); "print 12" for which cards and everything written on
 * them, which a hold or a sale does not change; "prices 12" for the quotes of the cards that are in it, "asks 12" for the holds and visits people
 * asked for there, "ticks 12" for what its vendor ticked while packing and put on last call. The triggers in ./schema.ts keep a mark for each (write_marks).
 */
export type Scope = string;
const MARKED = new Set<string>(MARKED_TABLES);
const OF_A_CASE: Record<string, string[]> = {
  case: ["show_cards", "cards", "card_slots"], print: ["show_cards", "cards"], prices: ["card_prices", "card_price_checks"], asks: ["reservations", "bring_requests"], ticks: ["pack_marks", "last_calls"],
};
const tablesIn = (scope: Scope) => OF_A_CASE[scope.split(" ", 1)[0]] ?? [scope.replace(/[+~]$/, "")];
const isMarked = (scope: Scope) => scope.includes(" ") || MARKED.has(tablesIn(scope)[0]);

/** From this many rows on an answer is worth one written row. The free plan allows 50 times as many rows read as written. */
const WORTH_STORING = 300;
/** One answer is not stored again before this, however often what it was made from changes. */
const STORE_AGAIN_MS = 5 * 60_000;
/** The free plan stops all writing after 100,000 rows a day, so what visitors ask for must not use them up. */
const STORED_PER_HOUR = 1000;
const MOST_STORED = 2000;
/** One value in Durable Object storage has at most 2 MB, and a character up to 3 bytes. */
const PART = 600_000;
const MAX_PARTS = 12;

const hash = (s: string) => createHash("sha256").update(s).digest("base64url").slice(0, 27);

/** Where the marks stand. A mark that is not `seen` does not move with the next write, so nothing can be told from it until it is. */
function marks(w: Watch, scopes: readonly Scope[]): { at: string; unseen: string[] } {
  const have = new Map((w.raw("SELECT name, n, seen FROM write_marks WHERE name IN (SELECT value FROM json_each(?))").all(JSON.stringify(scopes)) as { name: string; n: number; seen: number }[]).map((m) => [m.name, m]));
  return { at: scopes.map((s) => have.get(s)?.n ?? 0).join(), unseen: scopes.filter((s) => !have.get(s)?.seen) };
}
function see(w: Watch, unseen: readonly string[]): void {
  for (const name of unseen) w.raw("INSERT INTO write_marks (name, n, seen) VALUES (?, 0, 1) ON CONFLICT (name) DO UPDATE SET seen = 1").run(name);
}

function stored(w: Watch, id: string): { at: string; made: number; value: string } | null {
  const parts = w.raw("SELECT at, made, value FROM kept_answers WHERE key = ? ORDER BY part").all(id) as { at: string; made: number; value: string }[];
  return parts.length ? { ...parts[0], value: parts.map((p) => p.value).join("") } : null;
}
function store(w: Watch, id: string, at: string, value: string, now: number): void {
  const parts: string[] = [];
  for (let i = 0; i < value.length; ) {
    let end = Math.min(value.length, i + PART);
    if (/[\uD800-\uDBFF]/.test(value[end - 1])) end++; // never between the two halves of one character
    parts.push(value.slice(i, end));
    i = end;
  }
  if (parts.length > MAX_PARTS) return;
  w.raw("DELETE FROM kept_answers WHERE key = ? AND part >= ?").run(id, parts.length);
  const put = w.raw("INSERT OR REPLACE INTO kept_answers (key, part, at, made, value) VALUES (?, ?, ?, ?, ?)");
  // An answer half written must not look whole: the first part, which says what it goes with, comes last.
  for (let i = parts.length - 1; i >= 0; i--) put.run(id, i, at, now, parts[i]);
  if (Math.random() < 0.02) pruneStored(w, id.slice(0, id.indexOf(":")));
}
function pruneStored(w: Watch, build: string): void {
  w.raw("DELETE FROM kept_answers WHERE key NOT IN (SELECT key FROM kept_answers WHERE part = 0 AND key LIKE ? ORDER BY made DESC LIMIT ?)").run(`${build}:%`, MOST_STORED);
}

export interface KeptOptions<T> {
  /** false: the caller keeps the answer in memory itself. */
  memory?: boolean;
  /** true: only in memory. For what somebody's own page asks every few seconds: a row or two for each of their cards, which is not worth storing. */
  here?: boolean;
  /** For an answer that also ends by itself, at a time that is part of it. */
  still?: (value: T) => boolean;
  /** From this many rows read on it is stored. */
  worth?: number;
  /** The caller puts more into the answer as it is asked for. So it is not stored, but it does go with the marks. */
  grows?: boolean;
  /**
   * The answer as it is now, from what it was and the rows that were written since. Only asked when every write to its tables since then is
   * known by its row, so one tap does not cost a whole case. A row in `changed` may be anybody's, or be as it was: read it again.
   */
  patch?: (had: T, changed: Changed) => T;
}
/** Rows written: ids of cards (their own fields, search text or slot) and of entries in cases (show_cards). */
export interface Changed { cards: number[]; entries: number[] }
/** From this many on, reading everything is no more work. */
const MOST_PATCHED = 60;
function changedSince(w: Watch, had: Answer, tables: readonly string[]): Changed | null {
  if (w.any > had.n || w.rows.from > had.n || had.outside !== w.outside()) return null;
  if (tables.some((t) => (BY_ROW.has(t) ? w.many : w.written).get(t)! > had.n)) return null;
  const cards = new Set<number>(), entries = new Set<number>();
  for (let i = w.rows.list.length - 1; i >= 0 && w.rows.list[i].n > had.n; i--) {
    const r = w.rows.list[i];
    if (tables.includes(r.table)) (r.table === "show_cards" ? entries : cards).add(r.id);
  }
  return cards.size + entries.size > MOST_PATCHED ? null : { cards: [...cards], entries: [...entries] };
}

/**
 * `work()`, or what it returned before if nothing in `scopes` has been written since. For something that takes many rows to work out and
 * can be written as JSON. It must depend on nothing but `name`, the tables in `scopes` and constants: no clock, no random numbers.
 * The answer belongs to everybody who asks: do not change it.
 *
 * In memory it lasts as long as the server does. On Cloudflare that is a few seconds after the last visitor, so there it is also stored
 * in the database, next to where the marks of its scopes stood. Whoever writes to a table moves its mark, with triggers: so also when a
 * transaction is taken back, rows go with the one they belong to, or an older version of this code is put back for a while.
 */
export function keptValue<T>(db: Db, name: string, scopes: readonly Scope[], work: () => T, { memory = true, still = () => true, worth = WORTH_STORING, grows = false, here = false, patch }: KeptOptions<T> = {}): T {
  const w = watches.get(db);
  if (!w) return work();
  const now = () => `${w.any}|${scopes.map((s) => Math.max(...tablesIn(s).map((t) => w.written.get(t) ?? 0))).join()}|${w.outside()}`;
  const since = now(), n = w.n, outside = w.outside();
  const had = w.answers.get(name);
  const patched = (): { value: T } | null => {
    const changed = patch && had && still(had.value as T) ? changedSince(w, had, scopes.flatMap(tablesIn)) : null;
    return changed && { value: patch!(had!.value as T, changed) };
  };
  // What is read inside a transaction may be taken back, so it is not kept. What was known before still holds until the transaction writes.
  if (w.busy()) return had?.since === since && still(had.value as T) ? (had.value as T) : (patched() ?? { value: work() }).value;
  const drop = (k: string, a: Answer) => { w.answers.delete(k); w.held -= a.values; };
  const hold = (value: T, at: string, chars: number): T => {
    const old = w.answers.get(name);
    if (old) drop(name, old);
    const values = 10 + (name.length + chars) / 20;
    if (!memory || values > MAX_ONE) return value;
    w.answers.set(name, { since, n, outside, at, value, values });
    w.held += values;
    for (const [k, a] of w.answers) { if (w.held <= MAX_VALUES) break; drop(k, a); }
    return value;
  };
  if (had?.since === since && still(had.value as T)) {
    w.answers.delete(name);
    w.answers.set(name, had);
    return had.value as T;
  }
  const size = (v: T) => grows ? GROWN : (typeof v === "string" ? v.length : 20 * valuesIn(v));
  if (!w.keep || here || !scopes.every(isMarked)) {
    const { value } = patched() ?? { value: work() };
    return hold(value, "", size(value));
  }

  const { at, unseen } = marks(w, scopes);
  if (had && !unseen.length && had.at === at && still(had.value as T)) { had.since = since; had.n = n; had.outside = outside; return had.value as T; }
  if (grows) {
    try { see(w, unseen); } catch { return work(); }
    return hold(work(), at, GROWN);
  }
  const id = `${w.keep.build}:${hash(name)}`, old = stored(w, id);
  if (old && !unseen.length && old.at === at) {
    const value = JSON.parse(old.value) as T;
    if (still(value)) return hold(value, at, old.value.length);
  }

  const before = w.keep.cost();
  const small = patched(), value = small ? small.value : work();
  // What was worth storing before still is, although it took few rows this time.
  if (small ? !had!.at : !(w.keep.cost() - before >= worth)) return hold(value, "", size(value));
  try {
    const time = Date.now();
    if (time - w.stored.from > 3600_000 || time < w.stored.from) w.stored = { from: time, n: 0 };
    if (w.stored.n >= STORED_PER_HOUR) return hold(value, "", size(value));
    w.stored.n++;
    // Nothing else ran since the marks were read: one connection, and `work` does not wait for anything.
    see(w, unseen);
    if (old && time - old.made < STORE_AGAIN_MS && time >= old.made) return hold(value, at, size(value));
    const json = JSON.stringify(value);
    store(w, id, at, json, time);
    return hold(value, at, json.length);
  } catch (err) {
    // The day's written rows are used up, or the disk is full. The page can be answered all the same.
    console.warn("answer not stored", err);
    return hold(value, "", size(value));
  }
}
function valuesIn(v: unknown): number {
  if (Array.isArray(v)) return v.length * (v.length && typeof v[0] === "object" && v[0] ? valuesIn(v[0]) : 1);
  return v && typeof v === "object" ? Object.values(v).reduce((n: number, x) => n + valuesIn(x), 0) : 1;
}

/**
 * Like db.prepare(sql).all(...params), for a query that reads much and answers little. It must depend on nothing but its tables and its
 * values: no date('now'), no random(). The rows are the caller's own to change. `scopes`: when less than its tables is enough.
 */
export function keptRows(db: Db, sql: string, params: readonly (string | number | null)[], scopes: readonly Scope[] = tablesOf(sql), options?: { here?: boolean }): Record<string, unknown>[] {
  return keptValue(db, `${sql}\n${JSON.stringify(params)}`, scopes, () => db.prepare(sql).all(...params) as Record<string, unknown>[], options).map((r) => ({ ...r }));
}
