// The tables with hundreds of cards: what they cost to write, that they come once, and that nobody is told about them.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getRegistration, removeFromCase, getCase } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { photoSrc } from "@/lib/photo-hosts";
import { FLOOR } from "./floor";
import { demoUsers, LIVE_SHOW } from "./kit";
import { continueDemo, prepareDemo } from "./live";
import { seedDemo, topUpDemo } from "./seed";

const PASSWORD = "a-demo-password";
const all = <T>(sql: string, ...p: (string | number)[]) => getDb().prepare(sql).all(...p) as T[];
const count = (sql: string, ...p: (string | number)[]) => all<{ n: number }>(sql, ...p)[0].n;
const FLOOR_CARDS = "FROM cards WHERE dedupe_key LIKE 'floor:%'";

/** Rows as Cloudflare counts them: one for the row, and one for each index of its table that has it. An index with a condition has only the rows that fit it. */
function written(): number {
  const tables = all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
  return tables.reduce((sum, { name }) => sum + count(`SELECT COUNT(*) AS n FROM ${name}`)
    + all<{ sql: string | null }>("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ?", name)
      .reduce((n, i) => n + count(`SELECT COUNT(*) AS n FROM ${name}${/\sWHERE\s[^]+$/i.exec(i.sql ?? "")?.[0] ?? ""}`), 0), 0);
}

beforeEach(() => {
  freshDb();
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("the demo's floor", () => {
  it("is a card show: thousands of cards, mostly raw, more than half Pokemon, tables of every size", () => {
    seedDemo(() => PASSWORD);
    // Half of what Cloudflare's free plan allows in a day.
    expect(written()).toBeLessThan(45_000);
    const cards = all<{ vendor: number; grader: string; category: string }>(
      "SELECT v.id AS vendor, c.grader, c.category FROM shows s JOIN show_vendors v ON v.show_id = s.id JOIN show_cards sc ON sc.show_vendor_id = v.id JOIN cards c ON c.id = sc.card_id WHERE s.slug = ?", LIVE_SHOW.slug);
    const share = (f: (c: (typeof cards)[number]) => boolean) => cards.filter(f).length / cards.length;
    expect(cards.length).toBeGreaterThan(4_000);
    expect(share((c) => c.grader === "")).toBeGreaterThan(0.7);
    expect(share((c) => c.grader === "")).toBeLessThan(0.76);
    expect(share((c) => c.category === "Pokemon")).toBeGreaterThan(0.5);
    const sizes = [...Map.groupBy(cards, (c) => c.vendor).values()].map((c) => c.length);
    expect(sizes.length).toBeGreaterThan(30);
    expect([Math.min(...sizes) < 30, Math.max(...sizes) >= 400]).toEqual([true, true]);
  });

  it("has whole cards with pictures that may load, and no cert number twice", () => {
    seedDemo(() => PASSWORD);
    expect(count(`SELECT COUNT(*) AS n ${FLOOR_CARDS} AND (name = '' OR set_name = '' OR market_cents IS NULL OR market_cents < 1 OR (grader = '') = (condition = '') OR (grader = '') <> (grade = '') OR price_cents IS NOT NULL)`)).toBe(0);
    expect(count(`SELECT COUNT(*) AS n ${FLOOR_CARDS} AND category = 'Pokemon' AND (image_url = '' OR card_number = '')`)).toBe(0);
    for (const { u } of all<{ u: string }>(`SELECT DISTINCT image_url AS u ${FLOOR_CARDS} AND image_url <> ''`)) expect([u, photoSrc(u)]).toEqual([u, u]);
    expect(all("SELECT cert_number FROM cards WHERE cert_number <> '' AND dedupe_key LIKE 'floor:%' GROUP BY grader, cert_number HAVING COUNT(*) > 1")).toEqual([]);
  });

  it("comes in portions, once, and rings nobody's bell", () => {
    prepareDemo(PASSWORD, true);
    expect(count(`SELECT COUNT(*) AS n ${FLOOR_CARDS}`)).toBe(0);
    const alerts = count("SELECT COUNT(*) AS n FROM notifications");
    let had = 0, turns = 0;
    while (continueDemo(PASSWORD)) {
      const now = count(`SELECT COUNT(*) AS n ${FLOOR_CARDS}`);
      expect(now - had).toBeLessThanOrEqual(400);
      had = now;
      expect(++turns).toBeLessThan(20);
    }
    expect(had).toBe(FLOOR.reduce((n, t) => n + t.cards, 0));
    expect(count("SELECT COUNT(*) AS n FROM notifications")).toBe(alerts);
    // Even with its note gone, a table is not filled twice.
    getDb().prepare("DELETE FROM demo_pieces WHERE key LIKE 'floor:%'").run();
    topUpDemo(() => PASSWORD);
    expect(count(`SELECT COUNT(*) AS n ${FLOOR_CARDS}`)).toBe(had);
  });

  it("leaves a card out that a visitor took out", () => {
    seedDemo(() => PASSWORD);
    const reg = getRegistration(demoUsers().get("slabwall@showswap.test")!, 1)!;
    const [first] = getCase(reg.id);
    removeFromCase(reg.user_id, first.show_card_id);
    expect(topUpDemo(() => PASSWORD)).toEqual([]);
    expect(getCase(reg.id).some((c) => c.show_card_id === first.show_card_id)).toBe(false);
  });
});

describe("the demo's boxes", () => {
  it("are said by four vendors in four rows, whether the tables come at once or in portions", () => {
    const boxes = () => getDb().prepare("SELECT u.email, p.boxes FROM box_plans p JOIN users u ON u.id = p.user_id ORDER BY 1").all();
    prepareDemo(PASSWORD, true);
    while (continueDemo(PASSWORD));
    const inPortions = boxes();
    expect(inPortions).toHaveLength(4);
    freshDb();
    seedDemo(() => PASSWORD);
    expect(boxes()).toEqual(inPortions);
  });
});

describe("the demo's best copy", () => {
  it("has Casey one copy away from the answer, in one row", () => {
    prepareDemo(PASSWORD, true);
    while (continueDemo(PASSWORD));
    const rows = getDb().prepare("SELECT l.looks, u.email FROM copy_looks l JOIN users u ON u.id = l.user_id").all() as { looks: string; email: string }[];
    expect(rows.map((r) => r.email)).toEqual(["fan@showswap.test"]);
    expect(Object.keys(JSON.parse(rows[0].looks))).toHaveLength(2);
  });
});
