// What one new card costs a show with many: the free plan of Cloudflare counts every row that is read. Over a stand-in for its storage,
// where a restart is a new wrapper over the same file.
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { durableDb } from "@/lib/db/durable";
import { setUpDb, type Db } from "@/lib/db/setup";
import type { Show, User } from "@/lib/types";
import { narrowSearch, searchShowPage, addCardsToCase, addToWalk, createShow, getRegistration, getShowBySlug, recordAsk, registerForShow, saveImport, searchShow, updateCard } from "./index";
import { comingTo } from "./set-room";
import { imported, makeUser } from "./testkit";

const g = globalThis as unknown as { __showswapDb?: unknown };
let raw: Database.Database, asked: { sql: string; values: unknown[] }[] = [];
function start(): void {
  g.__showswapDb = durableDb({
    sql: {
      exec(sql, ...values) {
        asked.push({ sql, values });
        const s = raw.prepare(sql);
        if (!s.reader) { s.run(...values); return { toArray: () => [] }; }
        const rows = s.all(...values);
        return { toArray: () => rows as never, rowsRead: rows.length + 30 };
      },
    },
    transactionSync: (fn) => raw.transaction(fn)(),
  }, "test");
}
/** The cases whose cards were read one by one, and the queries that went through the cards of every case. */
function readCases(): { cases: number[]; all: string[] } {
  const through = asked.filter((a) => /FROM show_cards sc (LEFT )?JOIN|FROM card_search/.test(a.sql) && !/json_each/.test(a.sql));
  const one = through.filter((a) => /WHERE sc\.show_vendor_id = \?/.test(a.sql));
  return { cases: [...new Set(one.map((a) => Number(a.values[0])))], all: through.filter((a) => !one.includes(a)).map((a) => a.sql) };
}

let show: Show, vendors: User[], home: number;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2036-06-20T17:00:00Z"), toFake: ["Date"] }); // before the show
  resetDb();
  raw = new Database(":memory:");
  raw.pragma("foreign_keys = ON");
  setUpDb(raw as unknown as Db);
  start();
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: "2036-07-01" });
  vendors = ["Ann", "Bo", "Cy"].map((name, i) => {
    const v = makeUser(name);
    registerForShow(v.id, show.id, `A${i}`);
    const ids = saveImport(v.id, "generic", Array.from({ length: 41 }, (_, k) => imported({ name: `${name} card ${k}`, dedupe_key: `${k}` }))).cardIds;
    addCardsToCase(v.id, show.id, ids.slice(0, 40));
    if (i === 1) home = ids[40];
    return v;
  });
  getShowBySlug(show.slug); searchShow(show.id, { q: "ann card 7" });
  asked = [];
});
afterEach(() => { g.__showswapDb = undefined; raw.close(); vi.useRealTimers(); });

describe("one more card at a show", () => {
  it("is counted from its own case, without going through the others", () => {
    addCardsToCase(vendors[1].id, show.id, [home]);
    asked = [];
    expect(getShowBySlug(show.slug)).toMatchObject({ vendor_count: 3, card_count: 121 });
    // Nor through the rest of its own: the one card is added to what was known.
    expect(readCases()).toEqual({ cases: [], all: [] });
  });
  it("is found after the server has slept, with the words of its own case alone read again", () => {
    addCardsToCase(vendors[1].id, show.id, [home]);
    start();
    asked = [];
    expect(searchShow(show.id, { q: "bo card 40" }).map((e) => e.name)).toEqual(["Bo card 40"]);
    expect(readCases()).toEqual({ cases: [getRegistration(vendors[1].id, show.id)!.id], all: [] });
  });
  it("or a card with another name on it is found by that name after the server has slept", () => {
    updateCard(vendors[0].id, getDb().prepare("SELECT MIN(id) AS id FROM cards WHERE owner_id = ?").all(vendors[0].id).map((r) => (r as { id: number }).id)[0], { name: "Snorlax" });
    start();
    expect(searchShow(show.id, { q: "snorlax" }).map((e) => e.name)).toEqual(["Snorlax"]);
    expect(searchShow(show.id, { q: "ann card 0" })).toEqual([]);
  });
});

describe("filters at a show", () => {
  it("work on the lists that are kept: another limit, year or kind reads no case again", () => {
    // More cards than are looked up one by one, so the values are those kept with each case.
    for (const v of vendors) addCardsToCase(v.id, show.id, saveImport(v.id, "collectr", Array.from({ length: 80 }, (_, k) => imported({ name: `Slab ${k}`, year: 1950 + k, category: k % 2 ? "Football" : "Basketball", market_cents: 100 * (k + 1), dedupe_key: `s${k}` }))).cardIds);
    const find = (w: Parameters<typeof narrowSearch>[2]) => searchShowPage(show.id, { ...narrowSearch(show.id, {}, w).filters, limit: 24 }).total;
    expect(find({ max: 40 })).toBe(120);
    asked = [];
    expect([find({ max: 40 }), find({ min: 60 }), find({ from: 1950, to: 1959 }), find({ kinds: ["Football", "Basketball"], min: 80 })]).toEqual([120, 63, 30, 3]);
    expect(readCases()).toEqual({ cases: [], all: [] });
    // Up to 300 figures are read by their cards; more come from what is kept with each case.
    expect(Math.max(...asked.filter((a) => /card_prices/.test(a.sql)).map((a) => JSON.parse(a.values[0] as string).length))).toBeLessThanOrEqual(300);
  });
});

describe("what one tap of a visitor costs everybody after it", () => {
  /** Every search for the cards of a show from the cases down is a row per card. */
  const plans = () => asked.filter((a) => /walk_cards/.test(a.sql) && /^\s*SELECT/.test(a.sql)).flatMap((a) => (raw.prepare(`EXPLAIN QUERY PLAN ${a.sql}`).all(...a.values) as { detail: string }[]).map((r) => r.detail));
  it("who is coming is found person by person, not by going through every card of the show or everything ever put on a walk", () => {
    const a = makeUser("Vis");
    makeUser("Vos");
    const card = (raw.prepare("SELECT MIN(id) AS id FROM show_cards").get() as { id: number }).id;
    addToWalk(a.id, card);
    asked = [];
    expect(comingTo(show.id).sort()).toEqual([...vendors.map((v) => v.id), a.id].sort());
    expect(plans().filter((d) => /^SCAN (x|sc)\b/.test(d))).toEqual([]);
    expect(plans().some((d) => /SEARCH x .*user_id=\?/.test(d))).toBe(true);
  });
  it("a search is noted without going through the cards of the show", () => {
    updateCard(vendors[1].id, (raw.prepare("SELECT card_id AS id FROM show_cards WHERE show_vendor_id = ?").get(getRegistration(vendors[1].id, show.id)!.id) as { id: number }).id, { name: "Snorlax" });
    searchShow(show.id, { q: "snorlax" });
    asked = [];
    expect(recordAsk({ showId: show.id, visit: "v1", q: "snorlax" })).toBe(true);
    expect(recordAsk({ showId: show.id, visit: "v1", q: "umbreon star" })).toBe(true);
    expect(raw.prepare("SELECT words, found FROM show_asks ORDER BY words").all()).toEqual([{ words: "snorlax", found: 1 }, { words: "umbreon star", found: 0 }]);
    expect(readCases()).toEqual({ cases: [], all: [] });
  });
});
