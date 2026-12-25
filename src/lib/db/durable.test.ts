// The Cloudflare path without Cloudflare: the data layer on the Durable Object wrapper, over a stand-in for its
// storage that enforces the limits that differ from local SQLite.
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addCardsToCase, authenticate, bulkSetIntent, countMyCards, getShowBySlug, listMyCards, listShows, openReservationCounts,
  saveImport, searchAllShows, searchShowPage, updateCard,
} from "@/lib/data";
import { imported, makeUser } from "@/lib/data/testkit";
import { tx } from "@/lib/data/util";
import { getDb, resetDb } from "@/lib/db";
import { prepareDemo } from "@/lib/demo/live";
import { rollDemoShows } from "@/lib/demo/seed";
import { installDurableDb, pieces, type DurableStorage } from "./durable";
import { checkDurableLimits } from "./limits";
import { SCHEMA } from "./schema";
import { AFTER_MIGRATIONS } from "./setup";

const g = globalThis as unknown as { __showswapDb?: unknown };
const parts = new Set(pieces(SCHEMA));
let raw: Database.Database;

function storage(db: Database.Database): DurableStorage {
  return {
    sql: {
      exec(query, ...bindings) {
        // Cloudflare: "statement too long". It goes for the whole text, so the schema has to come in parts.
        if (Buffer.byteLength(query) > 100_000) throw new Error("statement too long: SQLITE_TOOBIG");
        if (parts.has(query)) { db.exec(query); return { toArray: () => [] }; }
        checkDurableLimits(query, bindings);
        const s = db.prepare(query);
        if (s.reader) { const rows = s.all(...bindings); return { toArray: () => rows as never }; }
        s.run(...bindings);
        return { toArray: () => [] };
      },
    },
    transactionSync: (fn) => db.transaction(fn)(),
  };
}

beforeEach(() => {
  resetDb();
  raw = new Database(":memory:");
  raw.pragma("foreign_keys = ON");
  installDurableDb(storage(raw));
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  g.__showswapDb = undefined;
  raw.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("data layer on Durable Object storage", () => {
  it("sets the schema up in parts that are short enough, with nothing lost or cut in two", () => {
    const list = pieces(SCHEMA), whole = new Database(":memory:");
    expect(list.join("")).toBe(SCHEMA);
    expect(list.length).toBeGreaterThan(1);
    for (const p of list) expect(Buffer.byteLength(p)).toBeLessThan(80_000);
    whole.exec(SCHEMA + AFTER_MIGRATIONS);
    const all = (db: Database.Database) => db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE '%stat%' ORDER BY type, name").all();
    expect(all(raw)).toEqual(all(whole));
    whole.close();
  });

  it("handles id lists over 100 and long search words", () => {
    prepareDemo("a-demo-password");
    const show = getShowBySlug("motor-city-card-show")!;
    const vendor = authenticate("vintage@showswap.test", "a-demo-password")!;
    const word = "x".repeat(80);
    const { cardIds, created } = saveImport(vendor.id, "generic", Array.from({ length: 450 }, (_, i) => imported({ name: `${word} ${i}`, dedupe_key: `k${i}` })));
    expect(created).toBe(450);
    expect(bulkSetIntent(vendor.id, cardIds, "for_trade")).toBe(450);
    expect(addCardsToCase(vendor.id, show.id, cardIds).added).toBe(450);
    expect(countMyCards(vendor.id, { q: word })).toBe(450);
    const page = searchShowPage(show.id, { limit: 200 }, "high");
    expect(page.entries).toHaveLength(200);
    expect(Object.keys(openReservationCounts(cardIds))).toHaveLength(450);
    expect(searchAllShows("charizard psa 9").length).toBeGreaterThan(0);
  });

  it("rolls back a failed transaction, nested ones included", () => {
    const u = makeUser("Before");
    expect(() => tx(() => {
      tx(() => getDb().prepare("UPDATE users SET name = 'After' WHERE id = ?").run(u.id));
      throw new Error("no");
    })).toThrow("no");
    expect(getDb().prepare("SELECT name FROM users WHERE id = ?").pluck().get(u.id)).toBe("Before");
  });
});

describe("search text", () => {
  it("follows edits and re-imports, and is filled in for cards saved before it existed", () => {
    const u = makeUser();
    const found = (q: string) => listMyCards(u.id, { q }).length;
    const [id] = saveImport(u.id, "generic", [imported({ name: "Umbreon", set_name: "Neo", dedupe_key: "k" })]).cardIds;
    expect(found("umbreon neo")).toBe(1);
    updateCard(u.id, id, { grader: "PSA", grade: "10" });
    expect(found("psa10")).toBe(1);
    saveImport(u.id, "generic", [imported({ name: "Espeon", dedupe_key: "k" })]);
    expect([found("umbreon"), found("espeon neo psa 10")]).toEqual([0, 1]);
    raw.exec("DROP TABLE card_search");
    installDurableDb(storage(raw));
    expect(found("espeon neo psa 10")).toBe(1);
  });
  it("does not go through every card again at the next start", () => {
    const u = makeUser();
    const ids = saveImport(u.id, "generic", ["Umbreon", "Espeon"].map((name) => imported({ name, dedupe_key: name }))).cardIds;
    const start = () => {
      const s = storage(raw), asked: string[] = [];
      installDurableDb({ ...s, sql: { exec: (sql, ...b) => { asked.push(sql); return s.sql.exec(sql, ...b); } } });
      return asked.filter((q) => /^SELECT c\.\* FROM cards c WHERE NOT EXISTS/.test(q)).length;
    };
    start();
    expect(start()).toBe(0);
    // Written by code that does not know of the marker.
    raw.prepare("DELETE FROM card_slots WHERE card_id = ?").run(Math.max(...ids));
    expect(start()).toBe(2);
    expect(start()).toBe(0);
  });
});

describe("demo on Cloudflare", () => {
  const signIn = (password: string) => authenticate("fan@showswap.test", password);

  it.each([undefined, "", "short", "showswap"])("seeds shows but no usable sign-in when DEMO_PASSWORD is %j", (secret) => {
    prepareDemo(secret);
    expect(listShows()).toHaveLength(3);
    for (const guess of ["showswap", "", "short", "undefined"]) expect(signIn(guess)).toBeNull();
  });

  it("applies a password added or changed later, and leaves data alone", () => {
    prepareDemo(undefined);
    const before = getDb().prepare("SELECT COUNT(*) FROM cards").pluck().get();
    prepareDemo("first-password");
    expect(signIn("first-password")).not.toBeNull();
    prepareDemo("second-password");
    expect([signIn("first-password"), signIn("second-password")?.name]).toEqual([null, "Casey Collector"]);
    expect(getDb().prepare("SELECT COUNT(*) FROM cards").pluck().get()).toBe(before);
  });

  it("does not touch a database that only has real accounts", () => {
    makeUser();
    prepareDemo("a-demo-password");
    expect(listShows()).toHaveLength(0);
  });

  it("moves the demo shows forward once the live one is over", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T17:00:00Z") });
    prepareDemo(undefined);
    vi.setSystemTime(new Date("2026-12-24T17:00:00Z"));
    rollDemoShows();
    expect(getShowBySlug("motor-city-card-show")).toMatchObject({ starts_on: "2026-12-23", ends_on: "2026-12-24" });
    vi.setSystemTime(new Date("2027-01-10T17:00:00Z"));
    rollDemoShows();
    expect(listShows().map((s) => [s.starts_on, s.ends_on])).toEqual([["2026-12-28", "2026-12-29"], ["2027-01-10", "2027-01-11"], ["2027-02-03", "2027-02-04"]]);
  });
});
