import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addCardsToCase, caseValues, createShow, marketValues, registerForShow, saveImport, updateCard } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb, resetDb } from "@/lib/db";
import type { ImportedCard } from "@/lib/importers/types";
import type { CardSource, User } from "@/lib/types";
import { CADE_MATCHES } from "./fixtures/ebay";
import { getQuotes, headlineQuote, refreshPrices, setPricingFetch } from "./index";
import { fakeNetwork, json } from "./testkit";

const HOUR = 3600_000;
const SNORLAX = { name: "Snorlax", set_name: "Jungle", card_number: "11/64", year: 1999, variant: "Holo Unlimited", condition: "NM" };
const CADE = {
  name: "Cade Cunningham", category: "Basketball", set_name: "Prizm", card_number: "282", year: 2021, variant: "Silver", grader: "PSA", grade: "10",
};
let vendor: User;

/** Add a card the way an import does and return its id. */
function add(card: Partial<ImportedCard> & { name: string }, source: CardSource = "collectr", owner = vendor): number {
  saveImport(owner.id, source, [imported({ dedupe_key: JSON.stringify(card), ...card })]);
  return getDb().prepare("SELECT max(id) FROM cards").pluck().get() as number;
}
const sources = (id: number) => getQuotes([id])[id].map((q) => q.source);

beforeEach(() => {
  freshDb();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T12:00:00Z") });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubEnv("EBAY_CLIENT_ID", "");
  vi.stubEnv("EBAY_CLIENT_SECRET", "");
  vendor = makeUser("Vendor");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks(); setPricingFetch(null); });
const withEbay = () => { vi.stubEnv("EBAY_CLIENT_ID", "id"); vi.stubEnv("EBAY_CLIENT_SECRET", "secret"); };

describe("getQuotes", () => {
  it("has every id as a key, also unknown ones", () => {
    const id = add(SNORLAX);
    expect(getQuotes([id, 999, id])).toEqual({ [id]: [], 999: [] });
    expect(getQuotes([])).toEqual({});
    expect(headlineQuote([])).toBeNull();
  });
  it("falls back to the value in the vendor's own export, and names the platform", () => {
    const id = add({ ...CADE, market_cents: 32000 }, "cardladder");
    expect(getQuotes([id])[id]).toEqual([{
      card_id: id, source: "import", cents: 32000, basis: "Value from the vendor's Card Ladder export", url: "", fetched_at: expect.stringMatching(/Z$/),
    }]);
  });
  it("does not treat a typed-in or spreadsheet number as a market source", () => {
    expect(sources(add({ ...CADE, market_cents: 1 }, "generic"))).toEqual([]);
    expect(sources(add({ ...SNORLAX, market_cents: 1 }, "manual"))).toEqual([]);
  });
  it("puts the best source for the card first and the import last", async () => {
    withEbay();
    const listings = [...CADE_MATCHES, ...Array.from({ length: 4 }, (_, i) => ({
      itemId: `s${i}`, title: "Snorlax 11/64 Jungle Holo Pokemon NM", price: { value: "70.00", currency: "USD" }, buyingOptions: ["FIXED_PRICE"],
    }))];
    fakeNetwork({ listings });
    const raw = add({ ...SNORLAX, market_cents: 5000 }), slab = add({ ...CADE, market_cents: 30000 }, "alt");
    expect(await refreshPrices([raw, slab])).toEqual({ checked: 2, updated: 2, failed: 0 });
    expect(sources(raw)).toEqual(["tcgplayer", "ebay", "import"]);
    expect(sources(slab)).toEqual(["ebay", "import"]);
    const quotes = getQuotes([raw, slab]);
    expect(headlineQuote(quotes[raw])).toMatchObject({ cents: 6210, source: "tcgplayer", fetched_at: "2026-12-23T12:00:00.000Z" });
    expect(headlineQuote(quotes[slab])).toMatchObject({ cents: 34000, basis: "5 for sale now, the middle one asks this" });
  });
  it("stops showing an eBay value after 24 hours, as eBay's licence asks", async () => {
    withEbay();
    fakeNetwork({ listings: CADE_MATCHES });
    const id = add({ ...CADE, market_cents: 30000 });
    await refreshPrices([id]);
    vi.setSystemTime(Date.now() + 23 * HOUR);
    expect(sources(id)).toEqual(["ebay", "import"]);
    vi.setSystemTime(Date.now() + 2 * HOUR);
    expect(sources(id)).toEqual(["import"]);
  });
  it("drops the old answer when the card is edited into another card", async () => {
    fakeNetwork();
    const id = add(SNORLAX);
    await refreshPrices([id]);
    expect(sources(id)).toEqual(["tcgplayer"]);
    updateCard(vendor.id, id, { card_number: "27/64", variant: "" });
    expect(sources(id)).toEqual([]);
    await refreshPrices([id]);
    expect(getQuotes([id])[id]).toMatchObject([{ cents: 800 }]);
  });
  it("reads more ids than one SQL statement can hold", () => {
    const ids = Array.from({ length: 40_000 }, (_, i) => i + 1);
    expect(Object.keys(getQuotes(ids))).toHaveLength(40_000);
  });
});

describe("a figure does not change under somebody who looks at it", () => {
  const at = (iso: string) => vi.setSystemTime(new Date(iso));
  it("the vendor's own figure stays until the night after somebody looked, and says when that ends", async () => {
    fakeNetwork();
    const id = add({ ...SNORLAX, market_cents: 18000 });
    await refreshPrices([id], { later: true });
    expect(getQuotes([id])[id]).toMatchObject([{ source: "import", cents: 18000, until: Date.parse("2026-12-24T09:00:00Z") }]);
    at("2026-12-24T08:59:00Z");
    expect(marketValues([id])[id]).toMatchObject({ source: "import", cents: 18000 });
    at("2026-12-24T09:00:00Z");
    expect(getQuotes([id])[id]).toMatchObject([{ source: "tcgplayer", cents: 6210 }, { source: "import" }]);
  });
  it("a newer figure of the same source waits too, and a card without any gets its first at once", async () => {
    fakeNetwork();
    const id = add(SNORLAX);
    await refreshPrices([id], { later: true });
    expect(getQuotes([id])[id]).toMatchObject([{ cents: 6210 }]);
    getDb().prepare("UPDATE card_prices SET cents = 5000").run();
    at("2026-12-24T15:00:00Z");
    await refreshPrices([id], { later: true });
    expect(getQuotes([id])[id]).toMatchObject([{ cents: 5000, fetched_at: "2026-12-23T12:00:00.000Z" }]);
    // A copy somebody puts in on that day says the same as the one that is there.
    const twin = add(SNORLAX, "generic", makeUser("Other"));
    await refreshPrices([twin], { later: true });
    expect(getQuotes([twin])[twin]).toMatchObject([{ cents: 5000 }]);
    at("2026-12-25T09:00:00Z");
    expect(getQuotes([id, twin])).toMatchObject({ [id]: [{ cents: 6210 }], [twin]: [{ cents: 6210 }] });
  });
  it("kept values of a whole case turn with the night as well", async () => {
    fakeNetwork();
    const id = add({ ...SNORLAX, market_cents: 18000 }), show = createShow(vendor.id, { name: "Expo", starts_on: "2026-12-26" });
    const reg = registerForShow(vendor.id, show.id, "A1").id;
    addCardsToCase(vendor.id, show.id, [id]);
    await refreshPrices([id], { later: true });
    expect(caseValues(reg, [{ card_id: id }])[id]).toMatchObject({ cents: 18000 });
    at("2026-12-24T09:00:01Z");
    expect(caseValues(reg, [{ card_id: id }])[id]).toMatchObject({ cents: 6210 });
  });
});
it("says of a played raw card that the figure is not for its condition, and of no other", async () => {
  fakeNetwork();
  const [nm, hp, slab, own] = [add(SNORLAX), add({ ...SNORLAX, condition: "HP" }), add({ ...CADE, market_cents: 100 }), add({ name: "Zubat", condition: "HP", market_cents: 11000 })];
  await refreshPrices([nm, hp]);
  const v = marketValues([nm, hp, slab, own]);
  expect(v[hp]).toEqual({ cents: 6210, source: "tcgplayer", not_for: "HP" });
  expect([nm, slab, own].map((id) => "not_for" in v[id]!)).toEqual([false, false, false]);
});

describe("refreshPrices", () => {
  it("writes nothing down for the cards it did not ask about while a source is down", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => add({ ...SNORLAX, name: `Snorlax ${i}` }));
    const checks = () => getDb().prepare("SELECT COUNT(*) FROM card_price_checks").pluck().get() as number;
    const asked = vi.fn(async () => { throw new Error("down"); });
    setPricingFetch(asked);
    await refreshPrices(ids);
    const first = checks();
    expect(first).toBeLessThan(30);
    await refreshPrices(ids);
    expect(checks()).toBe(first);
    // Up again: every card gets its turn.
    vi.advanceTimersByTime(HOUR);
    setPricingFetch(async () => json({}, 404));
    await refreshPrices(ids);
    expect(checks()).toBe(60);
  });
  it("leaves fresh values alone, refetches old ones, and obeys force and maxAgeHours", async () => {
    const net = fakeNetwork();
    const id = add(SNORLAX);
    const lookups = () => net.calls.filter((c) => c.url.pathname.endsWith("/cards")).length;
    await refreshPrices([id]);
    expect(lookups()).toBe(1);
    vi.setSystemTime(Date.now() + 23 * HOUR);
    expect(await refreshPrices([id])).toEqual({ checked: 0, updated: 0, failed: 0 });
    expect(lookups()).toBe(1);
    await refreshPrices([id], { maxAgeHours: 1 });
    expect(lookups()).toBe(2);
    await refreshPrices([id], { force: true });
    expect(lookups()).toBe(3);
    vi.setSystemTime(Date.now() + 25 * HOUR);
    expect(await refreshPrices([id])).toEqual({ checked: 1, updated: 1, failed: 0 });
  });
  it("remembers a miss for a day", async () => {
    const net = fakeNetwork();
    const id = add({ ...SNORLAX, card_number: "99/64" });
    expect(await refreshPrices([id])).toEqual({ checked: 1, updated: 0, failed: 0 });
    const before = net.calls.length;
    expect(await refreshPrices([id])).toEqual({ checked: 0, updated: 0, failed: 0 });
    expect(net.calls).toHaveLength(before);
    vi.setSystemTime(Date.now() + 25 * HOUR);
    expect((await refreshPrices([id])).checked).toBe(1);
  });
  it("removes a value that can no longer be found", async () => {
    let gone = false;
    fakeNetwork({ override: (u) => (gone && u.pathname.includes("/cards") ? json([]) : undefined) });
    const id = add(SNORLAX);
    await refreshPrices([id]);
    gone = true;
    await refreshPrices([id], { force: true });
    expect(sources(id)).toEqual([]);
  });
  it("asks once for copies of the same card, within a refresh and across vendors", async () => {
    const net = fakeNetwork();
    const other = makeUser("Other");
    const a = add(SNORLAX), b = add({ ...SNORLAX, name: "SNORLAX" }), c = add(SNORLAX, "alt", other);
    expect(await refreshPrices([a, b])).toEqual({ checked: 2, updated: 2, failed: 0 });
    const before = net.calls.length;
    vi.setSystemTime(Date.now() + 5 * HOUR);
    expect(await refreshPrices([c])).toEqual({ checked: 1, updated: 1, failed: 0 });
    expect(net.calls).toHaveLength(before);
    expect(getQuotes([c])[c][0]).toMatchObject({ cents: 6210, fetched_at: "2026-12-23T12:00:00.000Z" }); // not newer than it is
  });
  it("does not start the same lookup twice when two pages ask together", async () => {
    const net = fakeNetwork();
    const id = add(SNORLAX);
    await Promise.all([refreshPrices([id]), refreshPrices([id])]);
    expect(net.calls.filter((c) => c.url.pathname.endsWith("/cards"))).toHaveLength(1);
  });
  it("counts a broken source instead of throwing, keeps the last good value, and waits before retrying", async () => {
    let down = false;
    const net = fakeNetwork({ override: () => (down ? json({}, 500) : undefined) });
    const id = add(SNORLAX);
    await refreshPrices([id]);
    down = true;
    expect(await refreshPrices([id], { force: true })).toEqual({ checked: 1, updated: 0, failed: 1 });
    expect(getQuotes([id])[id]).toMatchObject([{ cents: 6210 }]);
    const before = net.calls.length;
    expect((await refreshPrices([id])).checked).toBe(0);
    expect(net.calls).toHaveLength(before);
    down = false;
    vi.setSystemTime(Date.now() + 16 * 60_000);
    expect(await refreshPrices([id])).toEqual({ checked: 1, updated: 1, failed: 0 });
  });
  it("counts timeouts, dropped connections and nonsense answers as failures", async () => {
    const id = add(SNORLAX);
    fakeNetwork({ timeoutMs: 20, override: () => new Promise<Response>(() => {}) });
    expect(await refreshPrices([id], { force: true })).toMatchObject({ failed: 1 });
    fakeNetwork({ override: () => Promise.reject(new TypeError("fetch failed")) });
    expect(await refreshPrices([id], { force: true })).toMatchObject({ failed: 1 });
    fakeNetwork({ override: () => new Response("<html>") });
    expect(await refreshPrices([id], { force: true })).toMatchObject({ failed: 1 });
  });
  it("never calls a source without keys, or one that does not fit the card", async () => {
    const net = fakeNetwork();
    expect(await refreshPrices([add(CADE)])).toEqual({ checked: 0, updated: 0, failed: 0 });
    expect(net.calls).toHaveLength(0);
    await refreshPrices([add(SNORLAX)]);
    expect(net.hosts()).not.toContain("api.ebay.com");
  });
  it("survives a card being deleted while its price is on the way", async () => {
    const id = add(SNORLAX);
    fakeNetwork({ override: () => { getDb().prepare("DELETE FROM cards WHERE id = ?").run(id); return undefined; } });
    expect((await refreshPrices([id])).failed).toBe(0);
    expect(getDb().prepare("SELECT count(*) FROM card_prices").pluck().get()).toBe(0);
  });
  it("deletes prices with their card", async () => {
    fakeNetwork();
    const id = add(SNORLAX);
    await refreshPrices([id]);
    getDb().prepare("DELETE FROM cards WHERE id = ?").run(id);
    for (const t of ["card_prices", "card_price_checks"]) expect(getDb().prepare(`SELECT count(*) FROM ${t}`).pluck().get()).toBe(0);
  });
});

it("adds the tables to a database file made before they existed, keeping its cards", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "showswap-prices-"));
  try {
    process.env.SHOWSWAP_DB = path.join(dir, "old.db");
    resetDb();
    const id = add({ ...SNORLAX, market_cents: 5000 }, "collectr", makeUser("Old vendor"));
    resetDb();
    const old = new Database(process.env.SHOWSWAP_DB);
    old.exec("DROP TABLE card_prices; DROP TABLE card_price_checks;");
    old.close();
    expect(getQuotes([id])[id]).toMatchObject([{ source: "import", cents: 5000 }]);
  } finally {
    freshDb();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
