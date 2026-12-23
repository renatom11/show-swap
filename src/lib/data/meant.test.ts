import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { matchesNeedles, searchNeedles } from "@/lib/search/match";
import { HALL, HELD_OUT, QUERIES } from "@/lib/search/queries.fixture";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, askedAtTable, countMyCards, createCard, createShow, createWant, listNotifications, meantAmongMine, meantAnywhere, meantAtShow, recordAsk,
  registerForShow, removeFromCase, searchAllShows, searchShow, takeBackTableAsk, whoHasIt, type CardInput,
} from "@/lib/data";
import { freshDb, makeUser } from "./testkit";
import { tokenClauses } from "./util";

let organizer: User, vendor: User, other: User, fan: User, show: Show;
const LIVE = new Date("2090-01-10T18:00:00Z");
const bring = (over: Partial<CardInput> & { name: string }, who = vendor) => { const id = createCard(who.id, over).id; addCardsToCase(who.id, show.id, [id]); return id; };
const names = (q: string) => searchShow(show.id, { q }).map((c) => c.name);
const asks = () => getDb().prepare("SELECT key, found FROM show_asks ORDER BY key").all();

beforeEach(() => {
  freshDb();
  organizer = makeUser("Organizer"); vendor = makeUser("Vendor"); other = makeUser("Other"); fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: "2090-01-10" });
  registerForShow(vendor.id, show.id, "A1", "");
  registerForShow(other.id, show.id, "B2", "");
});

describe("search in the database", () => {
  it("gives the answer that a phone gives, for every query of the test set", () => {
    const cards = Object.values(HALL);
    addCardsToCase(vendor.id, show.id, cards.map((c) => createCard(vendor.id, { ...c, cert_number: "" } as unknown as CardInput).id));
    const stored = getDb().prepare("SELECT c.id AS id, t.text AS text FROM cards c JOIN card_search t ON t.card_id = c.id").all() as { id: number; text: string }[];
    for (const [q] of [...Object.values(QUERIES).flat(), ...HELD_OUT]) {
      const t = tokenClauses(q, "c");
      expect(t.params.length).toBeLessThan(60);
      const sql = (getDb().prepare(`SELECT c.id AS id FROM cards c WHERE ${t.sql.join(" AND ")} ORDER BY c.id`).all(...t.params) as { id: number }[]).map((r) => r.id);
      expect(sql, q).toEqual(stored.filter((c) => matchesNeedles(c.text, searchNeedles(q))).map((c) => c.id));
    }
  });
  it("finds by nickname and in other languages", () => {
    bring({ name: "Charizard", set_name: "Base Set", grader: "PSA", grade: "9" });
    for (const q of ["zard", "zard psa 9", "リザードン", "リザードン psa 9", "Dracaufeu", "glurak"]) expect([q, names(q)]).toEqual([q, ["Charizard"]]);
    expect(names("zard psa 10")).toEqual([]);
  });
});

describe("what a search that found nothing was after", () => {
  it("is what is at this show", () => {
    bring({ name: "Charizard" });
    expect(meantAtShow(show.id, "charzard")).toEqual({ q: "charizard", found: true });
    expect(meantAnywhere("charzard", "2090-01-01")).toEqual({ q: "charizard", found: true });
    const elsewhere = createShow(organizer.id, { name: "Small Show", starts_on: "2090-02-10" });
    expect(meantAtShow(elsewhere.id, "charzard")).toBeNull();
  });
  it("knows a card that came in a moment ago", () => {
    bring({ name: "Snorlax" });
    expect(meantAtShow(show.id, "wembanyma")).toBeNull();
    bring({ name: "Victor Wembanyama" });
    expect(meantAtShow(show.id, "wembanyma")?.q).toBe("wembanyama");
  });
  it("does not say what somebody has at home", () => {
    createCard(vendor.id, { name: "Victor Wembanyama" });
    bring({ name: "Snorlax" });
    expect(meantAtShow(show.id, "wembanyma")).toBeNull();
    expect(meantAnywhere("wembanyma", "2090-01-01")).toBeNull();
    expect(meantAmongMine(other.id, "wembanyma")).toBeNull();
    expect(meantAmongMine(vendor.id, "wembanyma")?.q).toBe("wembanyama");
    expect(countMyCards(vendor.id, { q: "wemby" })).toBe(1);
  });
  it("does not show a card that has left the show", () => {
    const id = bring({ name: "Victor Wembanyama" });
    expect(meantAtShow(show.id, "wembanyma")?.found).toBe(true);
    const row = getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number };
    removeFromCase(vendor.id, row.id);
    expect(meantAtShow(show.id, "wembanyma")?.found ?? false).toBe(false);
  });
});

describe("want lists", () => {
  it("are told about a card by its nickname or in another language, once", () => {
    createWant(fan.id, { query: "zard" });
    createWant(organizer.id, { query: "リザードン" });
    bring({ name: "Charizard ex" });
    expect([listNotifications(fan.id).length, listNotifications(organizer.id).length]).toEqual([1, 1]);
    bring({ name: "Snorlax" });
    expect(listNotifications(fan.id).length).toBe(1);
  });
  it("keep to exactly what was written when it has a slip", () => {
    createWant(fan.id, { query: "charzard" });
    bring({ name: "Charizard" });
    expect(listNotifications(fan.id)).toEqual([]);
  });
});

describe("the ask log", () => {
  const ask = (visit: string, q: string, literal = false) => recordAsk({ showId: show.id, visit, q, literal }, LIVE);
  it("counts a slip, a nickname and a name in another language as one question, answered", () => {
    bring({ name: "Charizard" });
    for (const [i, q] of ["charzard", "Charizard", "zard", "リザードン", "glurak"].entries()) ask(`v${i}`, q);
    expect(asks()).toEqual(Array.from({ length: 5 }, () => ({ key: "charizard", found: 1 })));
  });
  it("uses the proper name of a Pokemon nobody has", () => {
    bring({ name: "Snorlax" });
    ask("a", "charzard"); ask("b", "Charizard");
    expect(asks()).toEqual([{ key: "charizard", found: 0 }, { key: "charizard", found: 0 }]);
  });
  it("believes somebody who says it was no slip", () => {
    bring({ name: "Charizard" });
    ask("a", "charzard");
    ask("a", "charzard", true);
    expect(asks()).toEqual([{ key: "charzard", found: 0 }]);
  });
  it("counts rc and rookie as one", () => {
    ask("a", "lebron rc"); ask("b", "lebron rookie");
    expect(new Set((asks() as { key: string }[]).map((a) => a.key)).size).toBe(1);
  });
  it("takes back a question from the table that was put right", () => {
    bring({ name: "Charizard" }, other);
    expect(askedAtTable(vendor.id, show.id, "charzard", LIVE)).toBe(true);
    expect(asks()).toEqual([{ key: "charizard", found: 1 }]);
    takeBackTableAsk(vendor.id, show.id, "charzard");
    expect(asks()).toEqual([]);
  });
});

describe("not me, but another table", () => {
  it("looks for what was meant, and says so", () => {
    bring({ name: "Charizard" }, other);
    const a = whoHasIt(vendor.id, show.id, "do you have charzard", LIVE);
    expect([a.q, a.meant, a.booths.length]).toEqual(["charzard", "charizard", 1]);
    expect(whoHasIt(vendor.id, show.id, "zard", LIVE)).toMatchObject({ booths: [{}] });
    expect(whoHasIt(vendor.id, show.id, "charizard", LIVE).meant).toBeUndefined();
  });
  it("offers nothing else when the vendor has it as typed", () => {
    bring({ name: "Charzard Custom" });
    bring({ name: "Charizard" }, other);
    expect(whoHasIt(vendor.id, show.id, "charzard", LIVE).meant).toBeUndefined();
  });
});

it("the search over every show understands the same", () => {
  bring({ name: "Umbreon VMAX", set_name: "Evolving Skies", card_number: "215/203" });
  expect(searchAllShows("moonbreon", { limit: 5, today: "2090-01-01" }).length).toBe(1);
});
