import { beforeEach, describe, expect, it, vi } from "vitest";
import { freshDb } from "@/lib/data/testkit";
import { tx } from "@/lib/data/util";
import { getDb, kept, keptWork } from "./index";
import { writesTo } from "./kept";

const COUNT = "SELECT COUNT(*) AS n FROM cards c WHERE c.owner_id = ?";
const SHOWN = "SELECT COUNT(*) AS n FROM show_cards";
const n = (sql: string, ...p: number[]) => kept<{ n: number }>(sql, ...p)[0].n;
let owner = 0, asked = 0;

const addCard = (name = "Pikachu") =>
  Number(getDb().prepare("INSERT INTO cards (owner_id, name) VALUES (?, ?)").run(owner, name).lastInsertRowid);

beforeEach(() => {
  freshDb();
  const db = getDb();
  owner = Number(db.prepare("INSERT INTO users (email, password_hash, name) VALUES ('a@b.test', 'x', 'A')").run().lastInsertRowid);
  addCard();
  // Count how often the kept queries really reach the database.
  asked = 0;
  const prepare = db.prepare.bind(db);
  db.prepare = ((sql: string) => { if (sql === COUNT || sql === SHOWN) asked++; return prepare(sql); }) as typeof db.prepare;
});

describe("kept answers", () => {
  it("are read once until their table is written", () => {
    expect([n(COUNT, owner), n(COUNT, owner), asked]).toEqual([1, 1, 1]);
    getDb().prepare("INSERT INTO shows (organizer_id, slug, name, starts_on, ends_on) VALUES (?, 't', 'T', '2026-01-01', '2026-01-01')").run(owner);
    expect([n(COUNT, owner), asked]).toEqual([1, 1]);
    addCard();
    expect([n(COUNT, owner), asked]).toEqual([2, 2]);
  });
  it("stay when a tidying statement found nothing", () => {
    n(COUNT, owner);
    getDb().prepare("DELETE FROM cards WHERE id = -1").run();
    getDb().prepare("UPDATE cards SET name = 'x' WHERE id = -1").run();
    expect([n(COUNT, owner), asked]).toEqual([1, 1]);
  });
  it("notice what a delete takes along", () => {
    const db = getDb();
    const card = addCard("Mew");
    const show = Number(db.prepare("INSERT INTO shows (organizer_id, slug, name, starts_on, ends_on) VALUES (?, 's', 'S', '2026-01-01', '2026-01-01')").run(owner).lastInsertRowid);
    const reg = Number(db.prepare("INSERT INTO show_vendors (show_id, user_id) VALUES (?, ?)").run(show, owner).lastInsertRowid);
    db.prepare("INSERT INTO show_cards (show_vendor_id, card_id) VALUES (?, ?)").run(reg, card);
    expect(n(SHOWN)).toBe(1);
    db.prepare("DELETE FROM cards WHERE id = ?").run(card);
    expect(n(SHOWN)).toBe(0);
  });
  it("are not made from something that is taken back", () => {
    expect(n(COUNT, owner)).toBe(1);
    expect(() => tx(() => { addCard(); expect(n(COUNT, owner)).toBe(2); throw new Error("no"); })).toThrow("no");
    expect(n(COUNT, owner)).toBe(1);
  });
  it("hold inside a transaction until it writes, and what it reads then is nobody else's", () => {
    const one = Number(addCard("Mew")), work = () => getDb().prepare("SELECT name FROM cards WHERE id = ?").get(one), ask = () => keptWork("one", ["cards"], work);
    const before = ask();
    expect(() => tx(() => {
      expect(ask()).toBe(before);
      getDb().prepare("UPDATE cards SET name = 'Muk' WHERE id = ?").run(one);
      expect(ask()).toEqual({ name: "Muk" });
      throw new Error("no");
    })).toThrow("no");
    expect(ask()).toEqual({ name: "Mew" });
  });
  it("belong to whoever asked", () => {
    const rows = kept<{ n: number }>(COUNT, owner);
    rows[0].n = 99;
    expect(n(COUNT, owner)).toBe(1);
  });
  it("tell what a statement writes to", () => {
    expect(writesTo("SELECT 1")).toBe("");
    expect(writesTo("INSERT INTO show_cards (a) VALUES (1)")).toBe("show_cards");
    expect(writesTo("UPDATE show_cards SET a = 1")).toBe("show_cards");
    expect(writesTo("DELETE FROM cards WHERE id = 1")).toBe("*");
    expect(writesTo("WITH x AS (SELECT 1) DELETE FROM cards")).toBe("*");
  });
});

// A build has this file twice: once for the pages and once for the routes. Whichever is asked first opens the database.
it("is kept for the pages too when a route opened the database", async () => {
  const db = getDb();
  vi.resetModules();
  const pages = await import("./index");
  expect(pages.keptWork).not.toBe(keptWork);
  expect(pages.getDb()).toBe(db);
  let worked = 0;
  const ask = () => pages.keptWork("asked by a page", ["shows"], () => [++worked]);
  ask(); ask();
  expect(worked).toBe(1);
  // A write by the other one counts here all the same.
  getDb().prepare("INSERT INTO shows (organizer_id, slug, name, starts_on, ends_on) VALUES (?, 't', 'T', '2026-01-01', '2026-01-01')").run(owner);
  expect(ask()).toEqual([2]);
});
