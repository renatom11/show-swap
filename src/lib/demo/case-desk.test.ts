// The kept answers behind the want list and My case (src/lib/data/case-desk.ts and ./sheets.ts) against the queries they stand for, on the
// demo: as it is, and after everything that should end one of them. The server sleeps in between, so what is stored is tested too.
import Database from "better-sqlite3";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  applyPackTicks, bulkSetIntent, calledThatDay, cancelReservation, caseDemand, confirmReservation, getCase, getRegistration, getShowBySlug, listForVendor, listMyShows, listWants, myTrailPieces, packList,
  removeFromCase, requestBring, requestReservation, setLocation, setStatus, updateCard, updateRegistration, vendorAsks,
} from "@/lib/data";
import { HOLD_VIEW, ownCards, ownCardsLeft, ticksIn, visitsIn } from "@/lib/data/case-desk";
import { HANDED } from "@/lib/data/handed";
import { searchAllShows, searchEachShow } from "@/lib/data/case";
import { listShows, listShowsOnly } from "@/lib/data/shows";
import { getDb, resetDb } from "@/lib/db";
import { durableDb } from "@/lib/db/durable";
import { setUpDb, type Db } from "@/lib/db/setup";
import { demoUsers, LIVE_SHOW, UPCOMING_SHOW } from "./kit";
import { seedDemo } from "./seed";

const g = globalThis as unknown as { __showswapDb?: unknown };
let raw: Database.Database;
const all = (sql: string, ...p: unknown[]) => raw.prepare(sql).all(...p);
/** The server starts again over the same file. */
function start(): void {
  g.__showswapDb = durableDb({
    sql: {
      exec(sql, ...values) {
        const s = raw.prepare(sql);
        if (!s.reader) { s.run(...values); return { toArray: () => [] }; }
        const rows = s.all(...values);
        // Every answer is worth storing here.
        return { toArray: () => rows as never, rowsRead: rows.length + 400 };
      },
    },
    transactionSync: (fn) => raw.transaction(fn)(),
  }, "test");
}
beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  resetDb();
  raw = new Database(":memory:");
  raw.pragma("foreign_keys = ON");
  setUpDb(raw as unknown as Db);
  start();
  seedDemo(() => "a-demo-password");
});
afterEach(() => { g.__showswapDb = undefined; raw.close(); vi.useRealTimers(); });

const ORDER = "ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'confirmed' THEN 1 ELSE 2 END, r.updated_at DESC, r.id DESC";
/** What each question answered before it was kept. */
function same(userId: number, showId: number, what: string): void {
  const reg = getRegistration(userId, showId)!.id, show = raw.prepare("SELECT * FROM shows WHERE id = ?").get(showId) as never;
  expect(listForVendor(userId), what).toEqual(all(`${HOLD_VIEW} WHERE sv.user_id = ? ${ORDER}`, userId));
  expect(listForVendor(userId, { showId, status: "pending" }), what).toEqual(all(`${HOLD_VIEW} WHERE sv.user_id = ? AND s.id = ? AND r.status = 'pending' ${ORDER}`, userId, showId));
  expect(visitsIn(reg), what).toEqual(all(
    `SELECT b.*, u.name AS name FROM bring_requests b JOIN show_cards sc ON sc.id = b.show_card_id JOIN users u ON u.id = b.user_id WHERE sc.show_vendor_id = ? AND b.status IN ('waiting','coming','staying')
     ORDER BY CASE b.visit_day WHEN '' THEN '9' ELSE b.visit_day END, CASE b.visit_time WHEN '' THEN '9' ELSE b.visit_time END, b.id`, reg));
  expect(ticksIn(reg).packed, what).toEqual(all("SELECT m.* FROM pack_marks m JOIN show_cards sc ON sc.id = m.show_card_id WHERE sc.show_vendor_id = ?", reg));
  expect(calledThatDay({ ...(show as object), ends_on: "2000-01-01" } as never, reg), what).toEqual(new Set(
    (all("SELECT l.show_card_id AS id FROM last_calls l JOIN show_cards sc ON sc.id = l.show_card_id WHERE sc.show_vendor_id = ? AND l.day = '2000-01-01'", reg) as { id: number }[]).map((r) => r.id)));
  const own = "SELECT c.id FROM cards c WHERE c.owner_id = ?", byName = "ORDER BY c.name COLLATE NOCASE, c.id";
  expect(ownCards(userId).map((c) => ({ id: c.card_id })), what).toEqual(all(`${own} ${byName}`, userId));
  expect(ownCardsLeft(userId).map((c) => ({ id: c.card_id })), what).toEqual(all(
    `${own} AND NOT (c.quantity <= 1 AND EXISTS (SELECT 1 FROM show_cards g WHERE g.card_id = c.id AND g.status IN ('sold','traded'))) AND NOT ${HANDED("c")} ${byName}`, userId));
  expect(myTrailPieces(userId, showId).map((e) => e.show_card_id).sort((a, b) => a - b), what).toEqual((all(
    "SELECT sc.id AS id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.show_vendor_id = ? AND c.intent = 'pc' AND sc.status IN ('available','reserved') ORDER BY sc.id", reg) as { id: number }[]).map((r) => r.id));
  expect(listMyShows(userId).map((s) => ({ id: s.id, n: s.card_count })), what).toEqual(all(
    "SELECT s.id AS id, (SELECT COUNT(*) FROM show_cards sc WHERE sc.show_vendor_id = sv.id) AS n FROM show_vendors sv JOIN shows s ON s.id = sv.show_id WHERE sv.user_id = ? AND s.removed_at = '' ORDER BY s.starts_on, s.id", userId));
}
/** Whole pages, with everything kept and with nothing kept. */
const pages = (userId: number, showId: number) => {
  const { read_at: _at, ...pack } = packList(userId, showId);
  void _at;
  return JSON.stringify([listWants(userId), pack, vendorAsks(userId, showId), caseDemand(userId, showId)]);
};
function asIfNothingWereKept(f: () => string): string {
  raw.exec("DELETE FROM kept_answers");
  start();
  return f();
}

it("answers what the tables say, whoever asks", () => {
  const cases = all("SELECT sv.user_id AS user, sv.show_id AS show FROM show_vendors sv ORDER BY sv.id") as { user: number; show: number }[];
  expect(cases.length).toBeGreaterThan(30);
  for (const c of cases) same(c.user, c.show, "first");
  start();
  for (const c of cases) same(c.user, c.show, "stored");
  expect(listShowsOnly({ upcoming: true })).toEqual(listShows({ upcoming: true }).map(({ vendor_count: _v, card_count: _c, ...s }) => { void _v; void _c; return s; }));
});

it("shows the first cards of every show and counts all of them", () => {
  for (const q of ["charizard", "psa 10", "bewd", "1999 base set", "no such card"]) {
    const every = [0, 500, 1000].flatMap((offset) => searchAllShows(q, { limit: 500, offset })), each = searchEachShow(q, 4);
    expect(every.length).toBeLessThan(1500);
    expect(each.reduce((n, g) => n + g.matches, 0), q).toBe(every.length);
    expect(each.flatMap((g) => g.entries), q).toEqual([...Map.groupBy(every, (e) => e.show_id).values()].flatMap((g) => [...g].sort((a, b) => Number(a.status === "reserved") - Number(b.status === "reserved")).slice(0, 4)));
  }
});

it("still does after everything that can change it", () => {
  const users = demoUsers(), as = (n: string) => users.get(`${n}@showswap.test`)!;
  const show = getShowBySlug(LIVE_SHOW.slug)!, next = getShowBySlug(UPCOMING_SHOW.slug)!, vendor = as("vintage"), fan = as("fan");
  const mine = () => getCase(getRegistration(vendor, show.id)!.id);
  const free = () => mine().find((e) => e.status === "available" && e.intent === "for_sale" && e.location !== "off_site" && !(all("SELECT 1 FROM lot_cards WHERE show_card_id = ?", e.show_card_id).length) && !(all("SELECT 1 FROM reservations WHERE show_card_id = ?", e.show_card_id).length))!;
  let hold = 0;
  const steps: [string, () => void][] = [
    ["a hold is asked for", () => { hold = requestReservation(fan, free().show_card_id, "", "Saturday 2pm").id; }],
    ["it is given", () => { confirmReservation(vendor, hold); }],
    ["it is dropped", () => { cancelReservation(fan, hold); }],
    ["a card is ticked", () => { applyPackTicks(vendor, show.id, [{ cardId: free().id, do: "back", device: "d", clock: 1, ageMs: 0 }]); }],
    ["a card goes on last call", () => { getDb().prepare("INSERT OR REPLACE INTO last_calls (show_card_id, day, called_at) VALUES (?, '2000-01-01', 'x')").run(free().show_card_id); }],
    ["a card is sold", () => { setStatus(vendor, free().show_card_id, "sold"); }],
    ["a card goes home", () => { setLocation(vendor, free().show_card_id, "off_site"); }],
    ["somebody wants to see it", () => { requestBring(fan, mine().find((e) => e.location === "off_site" && e.status === "available" && e.intent !== "pc" && !all("SELECT 1 FROM bring_requests WHERE show_card_id = ?", e.show_card_id).length)!.show_card_id, {}); }],
    ["a card gets another name", () => { updateCard(vendor, free().id, { name: "Aaa" }); }],
    ["a card is for its owner alone", () => { bulkSetIntent(vendor, [free().id], "pc"); }],
    ["a card leaves the case", () => { removeFromCase(vendor, free().show_card_id); }],
    ["the table moves", () => { updateRegistration(vendor, getRegistration(vendor, show.id)!.id, { booth: "Z9" }); }],
    ["a visitor takes another name", () => { getDb().prepare("UPDATE users SET name = 'Zed' WHERE id = ?").run(fan); }],
  ];
  for (const [what, change] of steps) {
    pages(vendor, show.id);
    change();
    same(vendor, show.id, what);
    start();
    same(vendor, show.id, `${what}, after a rest`);
    same(vendor, next.id, `${what}, the other show`);
    const kept = pages(vendor, show.id), fans = JSON.stringify(listWants(fan));
    expect(kept, what).toBe(asIfNothingWereKept(() => pages(vendor, show.id)));
    expect(fans, what).toBe(JSON.stringify(listWants(fan)));
  }
}, 60_000);
