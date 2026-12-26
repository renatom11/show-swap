// The demo data on databases that have been in use: what a new deploy adds, and that it leaves everything else alone.
import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addCardsToCase, authenticate, createShow, createUser, createWant, getCase, getOrCreateThread, getRegistration, getShowBySlug, listMyCards,
  loopBoard, proposeTrade, registerForShow, removeFromCase, requestBring, requestReservation, saveImport, sendMessage, setStatus, setStory, tablesAt, updateShow, vendorAsks,
} from "@/lib/data";
import { freshDb, imported } from "@/lib/data/testkit";
import { getDb, resetDb } from "@/lib/db";
import { demoUsers } from "./kit";
import { prepareDemo } from "./live";
import { rollDemoShows, seedDemo, topUpDemo } from "./seed";

const PASSWORD = "a-demo-password";
const db = () => getDb();
const count = (sql: string, ...p: (string | number)[]) => db().prepare(sql).pluck().get(...p) as number;
const live = () => getShowBySlug("motor-city-card-show")!;
const later = () => getShowBySlug("great-lakes-collectors-expo")!;
const as = (name: string) => demoUsers().get(`${name}@showswap.test`)!;

/** The demo as it first went out: no other piece, and no list of pieces. */
function oldDemo(): void {
  seedDemo(() => PASSWORD, (key) => key === "core");
  db().exec("DELETE FROM demo_pieces");
}

type Row = Record<string, unknown>;
/** Every row of every table, by table and row number. */
function everything(): Map<string, Row> {
  const tables = db().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").pluck().all() as string[];
  return new Map(tables.flatMap((t) => (db().prepare(`SELECT rowid AS _r, * FROM ${t}`).all() as Row[]).map((r) => [`${t}:${r._r}`, r] as const)));
}
/** What the top-up did to rows that were there before: gone, or different. */
function changes(before: Map<string, Row>): string[] {
  const now = everything();
  return [...before].flatMap(([key, was]) => {
    const is = now.get(key);
    if (!is) return [`${key} gone`];
    return Object.keys(was).filter((c) => was[c] !== is[c]).map((c) => `${key}.${c}`);
  });
}

/** A week of visitors: one with an account, and some who played the demo's vendors and its attendee. */
function visitors(): { vera: number } {
  const vera = createUser({ email: "vera@example.com", name: "Vera", password: "password1" }).id;
  const cards = saveImport(vera, "generic", [
    imported({ name: "Pidgeotto", set_name: "Base Set", card_number: "22/102", intent: "for_trade" }), imported({ name: "Jolteon", set_name: "Jungle", grader: "PSA", grade: "9", intent: "for_trade" }),
  ]).cardIds;
  // Each of these matches cards that later pieces put in the cases.
  for (const query of ["ho-oh silver tempest", "aquapolis lugia", "farfetch'd base set", "connor bedard", "magikarp paldea", "dratini base set", "haunter base set"]) createWant(vera, { query });
  registerForShow(vera, live().id, "H24", "My first table");
  addCardsToCase(vera, live().id, cards);
  const inCase = (vendor: string, name: string, show = live(), variant = "") => getCase(getRegistration(as(vendor), show.id)!.id).find((c) => c.name === name && c.variant.includes(variant))!.show_card_id;
  requestReservation(vera, inCase("modern", "Magikarp"), "Is it still there?");
  requestReservation(vera, inCase("vintage", "Gengar", later()));
  // Stephen Curry, unless this demo has him packed already.
  const home = getCase(getRegistration(as("hoops"), later().id)!.id).filter((c) => c.location === "off_site");
  requestBring(vera, (home.find((c) => c.name === "Stephen Curry") ?? home[0]).show_card_id, { day: later().starts_on });
  proposeTrade(vera, { attendeeCards: [cards[0]], vendorCards: [inCase("vintage", "Vaporeon")] });
  sendMessage(vera, getOrCreateThread(vera, as("gridiron"), { showCardId: inCase("gridiron", "Tom Brady") }).id, "Hello?");
  // Of the same name and days as the demo's, from before that was refused.
  const twin = createShow(vera, { name: "Vera's Cards", starts_on: live().starts_on, ends_on: live().ends_on });
  db().prepare("UPDATE shows SET name = 'Motor City Card Show' WHERE id = ?").run(twin.id);

  setStatus(as("vintage"), inCase("vintage", "Umbreon"), "sold");
  removeFromCase(as("hoops"), inCase("hoops", "Michael Jordan", live(), "Rookie"));
  const cade = getCase(getRegistration(as("hoops"), live().id)!.id).find((c) => c.variant.includes("Tie-Dye"))!;
  setStory(as("hoops"), cade.id, "A visitor wrote this.");
  createWant(as("fan"), { query: "Tarik Skubal Refractor", form: "graded" });
  db().prepare("UPDATE users SET bio = 'A visitor wrote this too' WHERE id = ?").run(as("modern"));
  return { vera };
}
/**
 * The demo's own rows that new content moves along with: a card that is now on hold, a conversation with a newer message, an alert
 * to a demo vendor that now counts one more person, a slab at a demo vendor's table whose label is covered, the address, the entry and the help desk of a demo show.
 */
function expected(key: string): boolean {
  const alert = /^notifications:(\d+)\.text$/.exec(key);
  if (alert) return [...demoUsers().values()].includes(count("SELECT user_id FROM notifications WHERE id = ?", Number(alert[1])));
  const covers = /^show_vendors:(\d+)\.covers$/.exec(key);
  if (covers) return [...demoUsers().values()].includes(count("SELECT user_id FROM show_vendors WHERE id = ?", Number(covers[1])));
  const door = /^shows:(\d+)\.(address|entry|entry_child|table_count|parking|description)$/.exec(key);
  if (door) return count("SELECT COUNT(*) FROM shows WHERE id = ? AND slug IN ('motor-city-card-show', 'great-lakes-collectors-expo')", Number(door[1])) === 1;
  // The help desk, in words and on the map, of the live demo show only.
  const desk = /^(shows:(\d+)\.help_desk|show_maps:(\d+)\.\w+)$/.exec(key);
  if (desk) return Number(desk[2] ?? desk[3]) === live().id;
  return /^(show_cards:\d+\.(status|location|moved_at|updated_at)|threads:\d+\.updated_at)$/.test(key);
}

beforeEach(() => {
  freshDb();
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("topping up an existing demo", () => {
  it("adds every feature's content to the first demo, once", () => {
    const errors = vi.spyOn(console, "error");
    oldDemo();
    prepareDemo(PASSWORD);
    expect(errors).not.toHaveBeenCalled();
    const [fan, vintage] = [as("fan"), as("vintage")];
    expect(count("SELECT COUNT(*) FROM show_maps WHERE show_id = ?", live().id)).toBe(1);
    expect(count("SELECT COUNT(*) FROM trades WHERE status IN ('pending','accepted')")).toBe(3);
    expect(loopBoard(fan, live().id).asked).toHaveLength(1);
    expect(loopBoard(fan, live().id).waiting).toHaveLength(1);
    expect(vendorAsks(vintage, live().id).canAnswer.length).toBeGreaterThan(0);
    expect(tablesAt(vintage, live().id)).toHaveLength(1);
    for (const t of ["wants", "stamps", "card_stories", "passport_pages", "bring_requests", "pack_marks", "set_chases", "walk_cards", "loop_offers"]) expect([t, count(`SELECT COUNT(*) FROM ${t}`)]).not.toEqual([t, 0]);
    expect(authenticate("sam@showswap.test", PASSWORD)?.name).toBe("Sam Sorter");

    const before = everything();
    prepareDemo(PASSWORD);
    expect(topUpDemo(() => PASSWORD)).toEqual([]);
    expect(changes(before)).toEqual([]);
    expect(everything().size).toBe(before.size);
  });

  it("ends up with what a fresh seed has", () => {
    const sizes = () => Object.fromEntries((db().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").pluck().all() as string[]).map((t) => [t, count(`SELECT COUNT(*) FROM ${t}`)]));
    seedDemo(() => PASSWORD);
    const fresh = sizes();
    freshDb();
    oldDemo();
    prepareDemo(PASSWORD);
    // The accounts of the first release were there already, so they are not written down. A key is made when it is first asked for, and
    // that depends on the time: the picture of the busy aisles is remembered for some minutes.
    const same = { demo_pieces: 0, app_secrets: 0 };
    expect({ ...sizes(), ...same }).toEqual({ ...fresh, ...same });
  });

  it("changes nothing that visitors made, and tells them nothing", () => {
    const errors = vi.spyOn(console, "error");
    oldDemo();
    const { vera } = visitors();
    const before = everything();
    prepareDemo(PASSWORD);
    expect(errors).not.toHaveBeenCalled();
    expect(changes(before).filter((c) => !expected(c))).toEqual([]);

    // Of the show cards, only the demo's own changed, and none a visitor is waiting for or has taken out or sold.
    const demo = new Set(demoUsers().values());
    for (const c of changes(before).filter((x) => x.startsWith("show_cards:"))) {
      const id = Number(/\d+/.exec(c)![0]);
      expect(demo.has(count("SELECT c.owner_id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE sc.id = ?", id))).toBe(true);
      expect(count("SELECT COUNT(*) FROM reservations WHERE show_card_id = ? AND requester_id = ?", id, vera)).toBe(0);
      expect(count("SELECT COUNT(*) FROM bring_requests WHERE show_card_id = ? AND user_id = ?", id, vera)).toBe(0);
    }
    // Nothing new is hers.
    const personal = new Map<string, string[]>();
    const columns = (t: string) => {
      if (!personal.has(t)) personal.set(t, (db().prepare(`PRAGMA foreign_key_list(${t})`).all() as { table: string; from: string }[]).filter((f) => f.table === "users").map((f) => f.from));
      return personal.get(t)!;
    };
    const hers = [...everything()].filter(([key, row]) => !before.has(key) && columns(key.split(":")[0]).some((c) => row[c] === vera));
    expect(hers).toEqual([]);
    // Skipped, because a visitor sold or removed the card; the rest of each piece is there.
    expect(getCase(getRegistration(as("hoops"), live().id)!.id).some((c) => c.name === "Michael Jordan" && c.variant === "Rookie")).toBe(false);
    expect(count("SELECT COUNT(*) FROM card_stories")).toBeGreaterThan(3);
    expect(count("SELECT COUNT(*) FROM trades WHERE status = 'pending' AND attendee_id = ?", as("fan"))).toBeGreaterThan(0);
  });

  it("leaves an account alone that a visitor made under a demo address, also when the password changes", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    oldDemo();
    db().prepare("UPDATE users SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '-7 days')").run();
    const sam = createUser({ email: "sam@showswap.test", name: "Sam who is real", password: "my-own-password" });
    prepareDemo("another-demo-password");
    expect(listMyCards(sam.id)).toEqual([]);
    expect(count("SELECT COUNT(*) FROM wants WHERE user_id = ?", sam.id)).toBe(0);
    expect(authenticate("sam@showswap.test", "my-own-password")?.name).toBe("Sam who is real");
    expect(authenticate("fan@showswap.test", "another-demo-password")).not.toBeNull();
    expect(errors.mock.calls.map((c) => c[0])).toEqual(['demo piece "loops" was not added']);
    expect(count("SELECT COUNT(*) FROM stamps")).toBeGreaterThan(0);
  });

  it("does not bring back what visitors threw away from a release that was there", () => {
    seedDemo(() => PASSWORD, (key) => ["core", "wants", "hall-map", "trades", "asks", "walk", "packing"].includes(key));
    db().exec("DELETE FROM demo_pieces; DELETE FROM wants; DELETE FROM show_maps; DELETE FROM trades; DELETE FROM walk_cards; DELETE FROM bring_requests");
    const added = topUpDemo(() => PASSWORD);
    expect(added).toContain("loops");
    expect(added).toContain("trail");
    for (const key of ["core", "wants", "hall-map", "trades", "asks", "walk", "packing"]) expect(added).not.toContain(key);
    expect(count("SELECT COUNT(*) FROM show_maps WHERE show_id = ?", live().id)).toBe(0);
  });

  it("leaves nothing half done when a piece fails, still adds the others, and finishes at the next start", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    oldDemo();
    // Fails at the end of the piece: its last rows are the ones in passport_visitors.
    db().exec("CREATE TRIGGER broken BEFORE INSERT ON passport_visitors BEGIN SELECT RAISE(ABORT, 'disk trouble'); END");
    prepareDemo(PASSWORD);
    expect(errors).toHaveBeenCalledTimes(1);
    expect(count("SELECT COUNT(*) FROM passport_pages")).toBe(0);
    expect(count("SELECT COUNT(*) FROM wants WHERE query = 'ken griffey upper deck'")).toBe(0);
    expect(count("SELECT COUNT(*) FROM handshakes")).toBe(1);
    db().exec("DROP TRIGGER broken");
    const before = everything();
    expect(topUpDemo(() => PASSWORD)).toEqual(["passports"]);
    expect(changes(before)).toEqual([]);
    expect(count("SELECT COUNT(*) FROM passport_pages")).toBeGreaterThan(0);
  });

  it("does nothing to a database that is not a demo", () => {
    createUser({ email: "someone@example.com", name: "Someone", password: "password1" });
    const before = everything();
    prepareDemo(PASSWORD);
    expect(topUpDemo(() => PASSWORD)).toEqual([]);
    expect([changes(before), everything().size]).toEqual([[], before.size]);
  });
});

describe("the demo shows' dates", () => {
  it("move first, so a demo that slept for weeks is topped up at a show that is on; renaming a show does not lose it", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T17:00:00Z") });
    oldDemo();
    updateShow(as("organizer"), live().id, { name: "Renamed by a visitor" });
    vi.setSystemTime(new Date("2027-02-10T17:00:00Z"));
    prepareDemo(PASSWORD);
    expect(live()).toMatchObject({ name: "Renamed by a visitor", starts_on: "2027-02-10", ends_on: "2027-02-11" });
    expect(count("SELECT COUNT(*) FROM stamps WHERE show_id = ?", live().id)).toBeGreaterThan(0);
    expect(db().prepare("SELECT DISTINCT visit_day FROM bring_requests WHERE visit_day <> '' ORDER BY 1").pluck().all()).toEqual([later().starts_on, later().ends_on]);
  });

  it("move the dates that belong to them, all or nothing", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T17:00:00Z") });
    seedDemo(() => PASSWORD);
    const state = () => ({
      show: live().starts_on, days: db().prepare("SELECT DISTINCT visit_day FROM bring_requests WHERE visit_day <> '' ORDER BY 1").pluck().all(),
      asked: count("SELECT max(asked_at) FROM show_asks"), stamp: count("SELECT max(seen_at) FROM stamps"),
    });
    vi.setSystemTime(new Date("2027-01-10T17:00:00Z"));
    const before = state();
    db().exec("CREATE TRIGGER broken BEFORE UPDATE ON shows BEGIN SELECT RAISE(ABORT, 'no'); END");
    expect(rollDemoShows).toThrow("no");
    expect(state()).toEqual(before);
    db().exec("DROP TRIGGER broken");
    rollDemoShows();
    const after = state();
    expect(after).toMatchObject({ show: "2027-01-10", days: [later().starts_on, later().ends_on] });
    expect([String(after.asked), String(after.stamp)].every((t) => t > "2027-01-08" && t <= new Date().toISOString())).toBe(true);
    rollDemoShows();
    expect(state()).toEqual(after);
  });
});

// Real databases made by earlier versions of the seed: SHOWSWAP_OLD_DEMOS=/path/a.db,/path/b.db npx vitest run src/lib/demo
describe.each((process.env.SHOWSWAP_OLD_DEMOS ?? "").split(",").filter(Boolean))("the old database %s", (file) => {
  it("is topped up around its visitors", () => {
    const errors = vi.spyOn(console, "error");
    const copy = `${file}.test-copy`;
    fs.copyFileSync(file, copy);
    try {
      process.env.SHOWSWAP_DB = copy;
      resetDb();
      rollDemoShows();
      const { vera } = visitors();
      const before = everything();
      const started = performance.now();
      prepareDemo(PASSWORD);
      process.stdout.write(`${file}: ${Math.round(performance.now() - started)} ms, ${everything().size - before.size} rows added\n`);
      // A database from before the password was changed: every demo account gets the new one.
      expect(changes(before).filter((c) => !expected(c) && !/^users:\d+\.password_hash$/.test(c))).toEqual([]);
      expect(errors).not.toHaveBeenCalled();
      expect(authenticate("vera@example.com", "password1")?.id).toBe(vera);
      expect(topUpDemo(() => PASSWORD)).toEqual([]);
    } finally {
      resetDb();
      for (const end of ["", "-wal", "-shm"]) fs.rmSync(copy + end, { force: true });
    }
  });
});
