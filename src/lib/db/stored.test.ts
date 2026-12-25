// Answers stored in the database (./kept.ts), over a stand-in for a Durable Object's storage. A restart is a new wrapper over the same storage.
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { durableDb, type DurableStorage } from "./durable";
import { keptRows, keptValue, type Scope } from "./kept";
import { SCHEMA } from "./schema";
import type { Db } from "./setup";

let raw: Database.Database, db: Db, worked = 0;
let refuse = "";

function start(build = "one"): void {
  const storage: DurableStorage = {
    sql: {
      exec(query, ...values) {
        if (refuse && query.includes(refuse)) throw new Error("rows written: limit reached");
        const s = raw.prepare(query);
        // As if everything took many rows.
        if (s.reader) { const rows = s.all(...values); return { toArray: () => rows as never, rowsRead: 1000 }; }
        s.run(...values);
        return { toArray: () => [], rowsRead: 0 };
      },
    },
    transactionSync: (fn) => raw.transaction(fn)(),
  };
  db = durableDb(storage, build);
}
const run = (sql: string, ...p: unknown[]) => db.prepare(sql).run(...p);
const names = (scopes: readonly Scope[] = ["cards"]) => keptValue(db, "names", scopes, () => {
  worked++;
  return (db.prepare("SELECT name FROM cards ORDER BY id").all() as { name: string }[]).map((r) => r.name).join();
});
/** What a server that has just started answers, and whether it had to work it out. */
const cold = (scopes?: readonly Scope[], build?: string) => { start(build); const before = worked; return [names(scopes), worked > before ? "worked out" : "stored"]; };
const stored = () => raw.prepare("SELECT COUNT(*) FROM kept_answers").pluck().get();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-06-01T12:00:00Z") });
  vi.spyOn(Math, "random").mockReturnValue(0.5); // no tidying up
  refuse = "";
  worked = 0;
  raw = new Database(":memory:");
  raw.pragma("foreign_keys = ON");
  raw.exec(SCHEMA);
  start();
  run("INSERT INTO users (id, email, password_hash, name) VALUES (1, 'a@b.test', 'x', 'A')");
  run("INSERT INTO shows (id, organizer_id, slug, name, starts_on, ends_on) VALUES (1, 1, 's', 'S', '2026-01-01', '2026-01-01')");
  run("INSERT INTO show_vendors (id, show_id, user_id) VALUES (1, 1, 1)");
  run("INSERT INTO cards (id, owner_id, name) VALUES (1, 1, 'Mew'), (2, 1, 'Abra')");
  run("INSERT INTO show_cards (id, show_vendor_id, card_id) VALUES (1, 1, 1)");
});
afterEach(() => { raw.close(); vi.useRealTimers(); vi.restoreAllMocks(); });
const later = (minutes = 6) => vi.setSystemTime(Date.now() + minutes * 60_000);

it("an answer for one open page is only in memory, and is read again once its table was written", () => {
  const here = () => keptValue(db, "mine", ["cards"], () => { worked++; for (let i = 0; i < 400; i++) db.prepare("SELECT id FROM cards").all(); return (db.prepare("SELECT COUNT(*) AS n FROM cards").get() as { n: number }).n; }, { here: true });
  expect([here(), here(), worked]).toEqual([2, 2, 1]);
  run("INSERT INTO cards (id, owner_id, name) VALUES (3, 1, 'Zubat')");
  expect([here(), here(), worked]).toEqual([3, 3, 2]);
  expect(stored()).toBe(0);
});
describe("an answer that grows", () => {
  const list = () => keptValue(db, "seen 1", ["case 1", "print 1", "users~"], () => { worked++; return new Map<number, string>(); }, { grows: true });
  it("holds until its case is written, not another table or case, and is never stored", () => {
    list().set(1, "Mew");
    run("UPDATE cards SET name = 'Kadabra' WHERE id = 2"); // in no case
    run("INSERT INTO show_vendors (id, show_id, user_id) VALUES (2, 1, 1) ON CONFLICT DO NOTHING");
    expect(list().get(1)).toBe("Mew");
    for (const sql of ["UPDATE show_cards SET status = 'sold' WHERE id = 1", "UPDATE cards SET notes = 'x' WHERE id = 1", "UPDATE users SET name = 'B'", "DELETE FROM show_cards WHERE id = 1"]) {
      list().set(1, "Mew");
      run(sql);
      expect(list().size, sql).toBe(0);
    }
    expect(stored()).toBe(0);
  });
  it("goes with what was there when a transaction is taken back", () => {
    list().set(1, "Mew");
    expect(() => raw.transaction(() => { run("UPDATE show_cards SET status = 'sold' WHERE id = 1"); throw new Error("no"); })()).toThrow("no");
    list().set(1, "Mew");
    expect(list().get(1)).toBe("Mew");
  });
  it("is empty each time when nothing can be written any more", () => {
    refuse = "write_marks (";
    list().set(1, "Mew");
    expect(list().size).toBe(0);
  });
});

describe("what a source said about a price", () => {
  it("matters when it is about another card, not when it was only asked again", () => {
    const n = () => raw.prepare("SELECT n FROM write_marks WHERE name = 'prices 1'").pluck().get();
    run("INSERT INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at) VALUES (1, 'tcgplayer', 'hit', 'a', '1')");
    const see = () => run("INSERT INTO write_marks (name, n, seen) VALUES ('prices 1', 0, 1) ON CONFLICT (name) DO UPDATE SET seen = 1");
    see();
    const was = n();
    run("UPDATE card_price_checks SET lookup_key = 'a', outcome = 'error', checked_at = '2'");
    expect(n()).toBe(was);
    run("UPDATE card_price_checks SET lookup_key = 'b'");
    expect(n()).not.toBe(was);
  });
});

describe("stored answers", () => {
  it("outlive the server", () => {
    expect(cold()).toEqual(["Mew,Abra", "worked out"]);
    expect(cold()).toEqual(["Mew,Abra", "stored"]);
  });
  it.each([
    ["an insert", () => run("INSERT INTO cards (id, owner_id, name) VALUES (3, 1, 'Jynx')")],
    ["an update", () => run("UPDATE cards SET name = 'Muk' WHERE id = 1")],
    ["a delete", () => run("DELETE FROM cards WHERE id = 2")],
    ["what goes with a deleted owner", () => { run("DELETE FROM shows"); run("DELETE FROM users WHERE id = 1"); }],
    ["a replace", () => run("INSERT OR REPLACE INTO cards (id, owner_id, name) VALUES (1, 1, 'Muk')")],
    ["a write by another connection", () => raw.prepare("UPDATE cards SET name = 'Muk' WHERE id = 1").run()],
  ])("end with %s, after a restart too", (_, write) => {
    cold();
    start();
    write();
    const [answer, how] = cold();
    expect(how).toBe("worked out");
    expect(answer).toBe((raw.prepare("SELECT name FROM cards ORDER BY id").pluck().all() as string[]).join());
  });
  it("still hold after a transaction that was taken back", () => {
    cold();
    expect(() => db.transaction(() => { run("UPDATE cards SET name = 'Muk'"); expect(names()).toBe("Muk,Muk"); throw new Error("no"); })()).toThrow("no");
    expect(names()).toBe("Mew,Abra");
    expect(cold()).toEqual(["Mew,Abra", "stored"]);
  });
  it("are not shared by two builds", () => {
    cold();
    expect(cold(undefined, "two")[1]).toBe("worked out");
    // Back to the build before.
    expect(cold(undefined, "one")[1]).toBe("stored");
    start("two");
    run("UPDATE cards SET name = 'Muk' WHERE id = 1");
    expect(cold(undefined, "one")).toEqual(["Muk,Abra", "worked out"]);
  });
  it("are not stored by a server that does not know its build", () => {
    start("");
    names();
    expect(stored()).toBe(0);
  });
  it("are not written again and again while their table changes all the time", () => {
    cold();
    const made = () => raw.prepare("SELECT made FROM kept_answers").pluck().get();
    const first = made();
    for (let i = 0; i < 5; i++) { later(0.5); run("UPDATE cards SET name = ? WHERE id = 1", `N${i}`); expect(cold()).toEqual([`N${i},Abra`, "worked out"]); }
    expect(made()).toBe(first);
    later();
    expect(cold()).toEqual(["N4,Abra", "worked out"]);
    expect(cold()).toEqual(["N4,Abra", "stored"]);
  });
  it("cost one more written row for the first write after them, and none for the next", () => {
    cold();
    const changes = () => Number(raw.prepare("SELECT total_changes()").pluck().get());
    const cost = () => { const before = changes(); run("UPDATE cards SET notes = notes || 'x' WHERE id = 1"); return changes() - before; };
    expect([cost(), cost()]).toEqual([2, 1]);
  });
  it("are left out when storing fails, and the page is answered", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    refuse = "kept_answers (key";
    expect(names()).toBe("Mew,Abra");
    refuse = "INSERT INTO write_marks";
    expect(cold()).toEqual(["Mew,Abra", "worked out"]);
    expect(warn).toHaveBeenCalled();
    refuse = "";
    run("UPDATE cards SET name = 'Muk' WHERE id = 1");
    expect(cold()[0]).toBe("Muk,Abra");
  });
  it("are cut into parts that are never too long, and never through a character", () => {
    const long = `${"x".repeat(599_999)}😀${"é".repeat(700_000)}`;
    const ask = () => keptValue(db, "long", ["cards"], () => { worked++; return long; });
    keptValue(db, "warm", ["cards"], () => db.prepare("SELECT 1 AS x").all().length); // so that something was read
    const costly = () => keptValue(db, "long", ["cards"], () => { worked++; db.prepare("SELECT 1 AS x").all(); return long; });
    expect(costly()).toBe(long);
    expect(raw.prepare("SELECT COUNT(*) FROM kept_answers WHERE key LIKE '%' AND length(value) > 1000").pluck().get()).toBeGreaterThan(2);
    expect(Number(raw.prepare("SELECT MAX(length(CAST(value AS BLOB))) FROM kept_answers").pluck().get())).toBeLessThan(2_000_000);
    start();
    const before = worked;
    expect(ask() === long).toBe(true);
    expect(worked).toBe(before);
  });
  it("end by themselves when they say so", () => {
    const until = Date.now() + 60_000;
    const ask = () => keptValue(db, "until", ["cards"], () => { worked++; db.prepare("SELECT 1 AS x").all(); return { until }; }, { still: (v) => Date.now() <= v.until });
    ask(); start(); ask();
    expect(worked).toBe(1);
    later(2);
    ask(); start(); ask();
    expect(worked).toBe(3);
  });
  it("are the caller's own rows", () => {
    const ask = () => keptRows(db, "SELECT name FROM cards", []);
    ask()[0].name = "changed";
    expect(ask()[0].name).toBe("Mew");
  });
});

describe("parts of a table", () => {
  const holds = (scope: Scope, write: string) => { cold([scope]); start(); run(write); later(); return cold([scope])[1] === "stored"; };
  const INSERT = "INSERT INTO show_cards (id, show_vendor_id, card_id) VALUES (2, 1, 2)";
  const SOLD = "UPDATE show_cards SET status = 'sold' WHERE id = 1";
  beforeEach(() => {
    run("INSERT INTO users (id, email, password_hash, name) VALUES (2, 'b@b.test', 'x', 'B')");
    run("INSERT INTO show_vendors (id, show_id, user_id) VALUES (2, 1, 2)");
    run("INSERT INTO cards (id, owner_id, name) VALUES (5, 2, 'Onix')");
    run("INSERT INTO show_cards (id, show_vendor_id, card_id) VALUES (9, 2, 5)");
  });
  it.each<[Scope, string, boolean]>([
    ["show_cards+", SOLD, true], ["show_cards+", INSERT, false], ["show_cards+", "DELETE FROM show_cards WHERE id = 1", false], ["show_cards+", "DELETE FROM cards WHERE id = 1", false],
    ["case 1", SOLD, false], ["case 1", INSERT, false], ["case 1", "DELETE FROM cards WHERE id = 1", false], ["case 1", "UPDATE cards SET name = 'x' WHERE id = 1", false],
    ["case 1", "UPDATE cards SET intent = 'pc' WHERE id = 1", false], ["case 1", "UPDATE cards SET notes = 'x' WHERE id = 1", true], ["case 1", "UPDATE cards SET name = 'x' WHERE id = 2", true],
    ["case 1", "INSERT INTO card_slots (card_id, set_key, slot, v) VALUES (1, 'base', '4', 1)", false], ["case 1", "INSERT INTO card_slots (card_id, set_key, slot, v) VALUES (2, 'base', '4', 1)", true],
    ["case 1", "UPDATE show_cards SET show_vendor_id = 1 WHERE id = 9", false], ["case 2", "UPDATE show_cards SET show_vendor_id = 1 WHERE id = 9", false],
    ["case 2", SOLD, true], ["case 2", INSERT, true], ["case 2", "UPDATE cards SET name = 'x' WHERE id = 1", true],
    ["print 1", SOLD, true], ["print 1", "UPDATE cards SET notes = 'x' WHERE id = 1", false], ["print 1", INSERT, false],
    ["prices 1", "INSERT INTO card_prices (card_id, source, cents, basis, url, fetched_at) VALUES (1, 'tcgplayer', 5, '', '', '')", false], ["prices 2", "INSERT INTO card_prices (card_id, source, cents, basis, url, fetched_at) VALUES (1, 'tcgplayer', 5, '', '', '')", true],
    ["asks 1", "INSERT INTO reservations (show_card_id, requester_id) VALUES (1, 2)", false], ["asks 2", "INSERT INTO reservations (show_card_id, requester_id) VALUES (1, 2)", true],
    ["asks 1", "INSERT INTO bring_requests (show_card_id, user_id, created_at, updated_at) VALUES (1, 2, '', '')", false], ["asks 1", "INSERT INTO last_calls (show_card_id, day, called_at) VALUES (1, '', '')", true],
    ["ticks 1", "INSERT INTO last_calls (show_card_id, day, called_at) VALUES (1, '', '')", false], ["ticks 1", "INSERT INTO pack_marks (show_card_id, marked_at) VALUES (1, '')", false], ["ticks 2", "INSERT INTO pack_marks (show_card_id, marked_at) VALUES (1, '')", true],
    ["ticks 1", SOLD, true],
    ["cards~", "INSERT INTO cards (id, owner_id, name) VALUES (6, 1, 'Zubat')", true], ["cards~", "UPDATE cards SET name = 'x' WHERE id = 1", false], ["cards~", "DELETE FROM cards WHERE id = 1", false],
    ["users~", "UPDATE users SET password_hash = 'y' WHERE id = 1", true], ["users~", "UPDATE users SET name = 'y' WHERE id = 1", false],
  ])("%s, then %s: still holds = %s", (scope, write, still) => { expect(holds(scope, write)).toBe(still); });
});
