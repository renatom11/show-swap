// Regression tests for defects found in review: search normal form, import overwrites, reservation holds,
// selling from the case, sold cards across shows, show time zones, large id lists, schema migration.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  ValidationError,
  addCardsToCase, applyListToCase, assertOwnsCards, bulkSetIntent, bulkUpdateCase, cancelReservation, completeReservation,
  confirmReservation, countMyCards, createCard, createList, createShow, declineReservation, getCard, getCase, getCaseEntry,
  getReservation, getShow, listMyCards, listShows, normalizeText, openReservationCounts, registerForShow,
  requestReservation, saveImport, searchAllShows, searchShow, setStatus, tokenize, updateCard, updateShow,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "./testkit";

let organizer: User, vendor: User, fan: User, fan2: User, show: Show;

beforeEach(() => {
  freshDb();
  organizer = makeUser("Organizer");
  vendor = makeUser("Vintage Vault");
  fan = makeUser("Fan");
  fan2 = makeUser("Second Fan");
  show = createShow(organizer.id, { name: "Motor City Card Show", starts_on: "2030-01-10", ends_on: "2030-01-11" });
  registerForShow(vendor.id, show.id, "A1", "");
});

/** Put a new card in the vendor's case for `show` and return its show card id. */
function inCase(input: Parameters<typeof createCard>[1], showId = show.id): { cardId: number; showCardId: number } {
  const card = createCard(vendor.id, input);
  addCardsToCase(vendor.id, showId, [card.id]);
  const row = getDb()
    .prepare("SELECT sc.id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sc.card_id = ? AND sv.show_id = ?")
    .get(card.id, showId) as { id: number };
  return { cardId: card.id, showCardId: row.id };
}

describe("search normal form", () => {
  beforeEach(() => {
    for (const name of ["Pikachu (Full Art)", "Charizard ex (Special Illustration Rare)", "Luka Dončić", "ÉCLAIR", "Farfetch'd", "Shaquille O’Neal"]) {
      inCase({ name });
    }
    inCase({ name: "Mew", set_name: "Base Set", card_number: "4/102", year: 1999, grader: "CGC", grade: "9.5" });
    inCase({ name: "Luka Doncic", set_name: "Prizm", card_number: "#280", year: 2018, grader: "PSA", grade: "10" });
  });
  const names = (q: string) => searchShow(show.id, { q }).map((c) => c.name).sort();

  it("normalizes both sides the same way", () => {
    expect(normalizeText("Luka Dončić")).toBe("luka doncic");
    expect(normalizeText("ÉCLAIR")).toBe("eclair");
    expect(normalizeText("Farfetch’d")).toBe(normalizeText("Farfetch'd"));
    expect(normalizeText('Pikachu (Full Art), "Promo" #4/102 PSA-9.5 Jr.')).toBe("pikachu full art promo 4 102 psa 9.5 jr");
    expect(normalizeText(null)).toBe("");
    expect(tokenize("Charizard (Special)")).toEqual(["charizard", "special"]);
  });

  it("finds cards whose text has brackets", () => {
    expect(names("pikachu full art")).toEqual(["Pikachu (Full Art)"]);
    expect(names("pikachu (full art)")).toEqual(["Pikachu (Full Art)"]);
    expect(names("charizard special")).toEqual(["Charizard ex (Special Illustration Rare)"]);
    expect(names("illustration rare")).toEqual(["Charizard ex (Special Illustration Rare)"]);
  });

  it("ignores accents and letter case beyond ASCII", () => {
    expect(names("doncic")).toEqual(["Luka Doncic", "Luka Dončić"]);
    expect(names("Dončić")).toEqual(["Luka Doncic", "Luka Dončić"]);
    expect(names("éclair")).toEqual(["ÉCLAIR"]);
    expect(names("eclair")).toEqual(["ÉCLAIR"]);
    expect(names("ÉCLAIR")).toEqual(["ÉCLAIR"]);
  });

  it("treats every kind of apostrophe alike", () => {
    expect(names("farfetch’d")).toEqual(["Farfetch'd"]);
    expect(names("farfetch'd")).toEqual(["Farfetch'd"]);
    expect(names("farfetchd")).toEqual(["Farfetch'd"]);
    expect(names("o'neal")).toEqual(["Shaquille O’Neal"]);
  });

  it("keeps prefix words, whole numbers, card numbers and joined grades working", () => {
    expect(names("pika")).toEqual(["Pikachu (Full Art)"]);
    expect(names("9")).toEqual([]); // not 9.5, not 1999
    expect(names("9.5")).toEqual(["Mew"]);
    expect(names("1999")).toEqual(["Mew"]);
    expect(names("4/102")).toEqual(["Mew"]);
    expect(names("#280")).toEqual(["Luka Doncic"]);
    expect(names("psa10")).toEqual(["Luka Doncic"]);
    expect(names("PSA-10")).toEqual(["Luka Doncic"]);
    expect(names("()")).toEqual([]); // only punctuation matches nothing rather than everything
  });

  it("uses the same rules for My cards and the search across shows", () => {
    expect(listMyCards(vendor.id, { q: "pikachu full art" })).toHaveLength(1);
    expect(countMyCards(vendor.id, { q: "doncic" })).toBe(2);
    expect(listMyCards(vendor.id, { q: "farfetch’d" })).toHaveLength(1);
    expect(searchAllShows("éclair", { today: "2030-01-10" })).toHaveLength(1);
    expect(searchAllShows("charizard special", { today: "2030-01-10" })).toHaveLength(1);
  });
});

describe("saveImport keeps what the vendor set", () => {
  const file = [imported({
    name: "Charizard", dedupe_key: "k1", notes: "bought from a friend, paid $900", price_cents: 120_000,
    category: "", year: null, cert_number: "",
  })];

  it("does not restore a note the vendor cleared", () => {
    const [id] = saveImport(vendor.id, "collectr", file).cardIds;
    expect(getCard(id)?.notes).toBe("bought from a friend, paid $900");
    updateCard(vendor.id, id, { notes: "" });
    saveImport(vendor.id, "collectr", file);
    expect(getCard(id)?.notes).toBe("");
  });

  it("does not restore a price the vendor cleared to Ask", () => {
    const [id] = saveImport(vendor.id, "collectr", file).cardIds;
    updateCard(vendor.id, id, { price_cents: null });
    saveImport(vendor.id, "collectr", file);
    expect(getCard(id)?.price_cents).toBeNull();
  });

  it("does not blank details filled in by hand when the file has no value", () => {
    const [id] = saveImport(vendor.id, "collectr", file).cardIds;
    updateCard(vendor.id, id, { category: "Pokemon", year: 1999, cert_number: "12345678", set_name: "Base Set" });
    saveImport(vendor.id, "collectr", [{ ...file[0], set_name: "Base Set Unlimited", market_cents: 90_000 }]);
    expect(getCard(id)).toMatchObject({
      category: "Pokemon", year: 1999, cert_number: "12345678", // kept
      set_name: "Base Set Unlimited", market_cents: 90_000,       // refreshed from the platform
    });
  });
});

describe("reservations and manual holds", () => {
  let showCardId: number;
  beforeEach(() => { showCardId = inCase({ name: "Charizard" }).showCardId; });
  const status = () => getCaseEntry(showCardId)!.status;

  it("a pending request that is cancelled or declined leaves the vendor's manual hold alone", () => {
    setStatus(vendor.id, showCardId, "reserved");
    const r1 = requestReservation(fan.id, showCardId);
    cancelReservation(fan.id, r1.id);
    expect(status()).toBe("reserved");
    const r2 = requestReservation(fan2.id, showCardId);
    declineReservation(vendor.id, r2.id);
    expect(status()).toBe("reserved");
  });

  it("ending a confirmed reservation still releases the card", () => {
    const r = requestReservation(fan.id, showCardId);
    confirmReservation(vendor.id, r.id);
    expect(status()).toBe("reserved");
    cancelReservation(fan.id, r.id);
    expect(status()).toBe("available");
  });
});

describe("selling from the case", () => {
  let showCardId: number;
  beforeEach(() => { showCardId = inCase({ name: "Charizard" }).showCardId; });

  it("sold or traded completes the confirmed holder and declines pending requests", () => {
    const held = requestReservation(fan.id, showCardId);
    const waiting = requestReservation(fan2.id, showCardId);
    confirmReservation(vendor.id, held.id);
    expect(openReservationCounts([showCardId, 9999])).toEqual({ [showCardId]: { confirmed: 1, pending: 1 }, 9999: { confirmed: 0, pending: 0 } });
    setStatus(vendor.id, showCardId, "sold");
    expect(getReservation(held.id)?.status).toBe("completed");
    expect(getReservation(waiting.id)?.status).toBe("declined");
    expect(openReservationCounts([showCardId])).toEqual({ [showCardId]: { confirmed: 0, pending: 0 } });
  });

  it("bulk update follows the same rules", () => {
    const other = inCase({ name: "Blastoise" }).showCardId;
    const held = requestReservation(fan.id, showCardId);
    confirmReservation(vendor.id, held.id);
    const waiting = requestReservation(fan2.id, other);
    expect(bulkUpdateCase(vendor.id, [showCardId, other], { status: "traded", location: "behind_case" })).toBe(2);
    expect(getReservation(held.id)?.status).toBe("completed");
    expect(getReservation(waiting.id)?.status).toBe("declined");
    expect(getCaseEntry(other)).toMatchObject({ status: "traded", location: "behind_case" });
  });

  it("completing one reservation as sold declines the other holds instead of completing them", () => {
    const buyer = requestReservation(fan.id, showCardId);
    const second = requestReservation(fan2.id, showCardId);
    confirmReservation(vendor.id, buyer.id);
    confirmReservation(vendor.id, second.id);
    completeReservation(vendor.id, buyer.id, "sold");
    expect(getReservation(buyer.id)?.status).toBe("completed");
    expect(getReservation(second.id)?.status).toBe("declined");
  });

  it("setting a held card back to available declines the confirmed hold and keeps pending requests", () => {
    const held = requestReservation(fan.id, showCardId);
    const waiting = requestReservation(fan2.id, showCardId);
    confirmReservation(vendor.id, held.id);
    setStatus(vendor.id, showCardId, "available");
    expect(getCaseEntry(showCardId)!.status).toBe("available");
    expect(getReservation(held.id)?.status).toBe("declined");
    expect(getReservation(waiting.id)?.status).toBe("pending");
  });
});

describe("a sold card across shows", () => {
  let next: Show;
  beforeEach(() => {
    next = createShow(organizer.id, { name: "Next Show", starts_on: "2030-02-01" });
    registerForShow(vendor.id, next.id, "B2", "");
  });
  const nextCase = () => getCase(getDb().prepare("SELECT id FROM show_vendors WHERE show_id = ? AND user_id = ?").pluck().get(next.id, vendor.id) as number);

  it("is not offered again at the next show, and the skip is reported", () => {
    const sold = inCase({ name: "Charizard" });
    const kept = createCard(vendor.id, { name: "Blastoise" });
    const stack = inCase({ name: "Energy", quantity: 4 });
    setStatus(vendor.id, sold.showCardId, "sold");
    setStatus(vendor.id, stack.showCardId, "sold"); // one of four sold: the rest can still go to the next show
    expect(addCardsToCase(vendor.id, next.id, [sold.cardId, kept.id, stack.cardId])).toEqual({ added: 2, alreadyInCase: 0, skippedSold: 1 });
    expect(nextCase().map((e) => e.name).sort()).toEqual(["Blastoise", "Energy"]);

    const list = createList(vendor.id, "Everything I bring", [sold.cardId, kept.id]);
    expect(applyListToCase(vendor.id, next.id, list.id)).toEqual({ added: 0, alreadyInCase: 1, skippedSold: 1 });
  });

  it("marks the card in the vendor's other cases when it sells, and declines the holds there", () => {
    const card = inCase({ name: "Charizard" });
    const stack = inCase({ name: "Energy", quantity: 4 });
    addCardsToCase(vendor.id, next.id, [card.cardId, stack.cardId]);
    const there = nextCase().find((e) => e.id === card.cardId)!;
    const hold = requestReservation(fan.id, there.show_card_id);
    confirmReservation(vendor.id, hold.id);

    setStatus(vendor.id, card.showCardId, "traded");
    setStatus(vendor.id, stack.showCardId, "sold");
    expect(getCaseEntry(there.show_card_id)!.status).toBe("traded");
    expect(getReservation(hold.id)?.status).toBe("declined");
    expect(nextCase().find((e) => e.id === stack.cardId)!.status).toBe("available"); // quantity 4 is not mirrored
    expect(searchAllShows("charizard", { today: "2030-01-10" })).toHaveLength(0);

    // Undoing a mis-tap brings it back everywhere.
    setStatus(vendor.id, card.showCardId, "available");
    expect(getCaseEntry(there.show_card_id)!.status).toBe("available");
  });
});

describe("show time zones", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("stores a validated IANA zone, defaulting to Eastern", () => {
    expect(show.timezone).toBe("America/New_York");
    const la = createShow(organizer.id, { name: "LA Show", starts_on: "2030-03-01", timezone: "America/Los_Angeles" });
    expect(la.timezone).toBe("America/Los_Angeles");
    expect(() => createShow(organizer.id, { name: "Bad", starts_on: "2030-03-01", timezone: "Mars/Olympus" })).toThrow(ValidationError);
    expect(() => updateShow(organizer.id, la.id, { timezone: "nope" })).toThrow(ValidationError);
    expect(updateShow(organizer.id, la.id, { venue: "Convention Center" }).timezone).toBe("America/Los_Angeles");
    expect(updateShow(organizer.id, la.id, { timezone: "America/Denver" }).timezone).toBe("America/Denver");
  });

  it("a Los Angeles show is still live at 4:30 pm Pacific on its last day, whatever the server's zone", () => {
    const la = createShow(organizer.id, { name: "LA Show", starts_on: "2026-12-23", ends_on: "2026-12-24", timezone: "America/Los_Angeles" });
    const ny = createShow(organizer.id, { name: "NY Show", starts_on: "2026-12-23", ends_on: "2026-12-24", timezone: "America/New_York" });
    for (const s of [la, ny]) {
      registerForShow(vendor.id, s.id, "A1", "");
      inCase({ name: `Umbreon ${s.name}` }, s.id);
    }
    const ids = (upcoming: boolean) => listShows({ upcoming }).map((s) => s.id);

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-25T00:30:00Z")); // 4:30 pm Pacific, 7:30 pm Eastern on Dec 24
    expect(ids(true)).toEqual(expect.arrayContaining([la.id, ny.id]));
    expect(searchAllShows("umbreon").map((e) => e.show_slug).sort()).toEqual([la.slug, ny.slug].sort());
    expect(searchAllShows("umbreon")[0].timezone).toBeTruthy();

    vi.setSystemTime(new Date("2026-12-25T05:30:00Z")); // 12:30 am Eastern on Dec 25, 9:30 pm Pacific on Dec 24
    expect(ids(true)).toContain(la.id);
    expect(ids(true)).not.toContain(ny.id);
    expect(ids(false)).toEqual([ny.id]);
    expect(searchAllShows("umbreon").map((e) => e.show_slug)).toEqual([la.slug]);
    // An explicit instant gives the same answer as the clock.
    expect(listShows({ upcoming: true, today: new Date("2026-12-25T05:30:00Z") }).map((s) => s.id)).toContain(la.id);

    vi.setSystemTime(new Date("2026-12-25T08:00:00Z")); // midnight Pacific
    expect(ids(true)).not.toContain(la.id);
    expect(searchAllShows("umbreon")).toHaveLength(0);
  });
});

describe("large id lists", () => {
  it("works above SQLite's bound variable limit", () => {
    const db = getDb();
    const insert = db.prepare("INSERT INTO cards (owner_id, name) VALUES (?, 'Bulk')");
    db.transaction(() => { for (let i = 0; i < 33_000; i++) insert.run(vendor.id); })();
    const ids = (db.prepare("SELECT id FROM cards WHERE owner_id = ?").pluck().all(vendor.id) as number[]);
    expect(ids.length).toBe(33_000);
    expect(assertOwnsCards(vendor.id, ids)).toHaveLength(33_000);
    expect(bulkSetIntent(vendor.id, ids, "pc")).toBe(33_000);
    expect(addCardsToCase(vendor.id, show.id, ids).added).toBe(33_000);
    const showCardIds = db.prepare("SELECT id FROM show_cards").pluck().all() as number[];
    expect(bulkUpdateCase(vendor.id, showCardIds, { location: "off_site" })).toBe(33_000);
    expect(Object.keys(openReservationCounts(showCardIds))).toHaveLength(33_000);
  }, 60_000);
});

describe("schema", () => {
  it("adds the timezone column to a database file made before it existed", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "showswap-"));
    const file = path.join(dir, "old.db");
    const old = new Database(file);
    old.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL, password_hash TEXT NOT NULL,
        bio TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT '');
      CREATE TABLE shows (id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, venue TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '', region TEXT NOT NULL DEFAULT '', starts_on TEXT NOT NULL, ends_on TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '', organizer_id INTEGER NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT '');
      INSERT INTO users (id, email, name, password_hash) VALUES (1, 'o@example.com', 'O', 'x');
      INSERT INTO shows (id, slug, name, starts_on, ends_on, organizer_id) VALUES (7, 'old-show', 'Old Show', '2030-01-01', '2030-01-02', 1);
    `);
    old.close();
    try {
      process.env.SHOWSWAP_DB = file;
      resetDb();
      expect(getShow(7)).toMatchObject({ slug: "old-show", timezone: "America/New_York" });
      expect(listShows({ upcoming: true, today: "2030-01-02" }).map((s) => s.id)).toEqual([7]);
      resetDb(); // opening it a second time is a no-op
      expect(getShow(7)?.timezone).toBe("America/New_York");
      const indexes = getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'index'").pluck().all() as string[];
      expect(indexes).toEqual(expect.arrayContaining([
        "show_cards_card", "list_cards_card", "reservations_show_card", "reservations_requester",
        "messages_thread", "threads_starter", "threads_vendor", "show_vendors_user",
      ]));
    } finally {
      resetDb();
      process.env.SHOWSWAP_DB = ":memory:";
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
