import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  NotAllowedError, NotFoundError, ValidationError,
  addCardsToCase, applyListToCase, caseDemand, createCard, createList, createShow, createWant, deleteWant, getCase, isVagueWant,
  listNotifications, listWants, markNotificationsRead, notify, registerForShow, removeFromCase, saveImport, searchShow, setStatus,
  setWantPaused, unreadNotificationCount, updateWant, wantedCounts, type CardInput,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "./testkit";
import { createWants, getRegistration as regOf } from ".";
import { WANTS_PER_BATCH, alertWants, caseMatcher, gradeNumber, meantBy, wantMatcher, type MatchableCard } from "./want-match";

let vendor: User, fan: User, other: User, show: Show, past: Show, later: Show;
const card = (over: Partial<CardInput> & { name: string }, owner = vendor) => createCard(owner.id, over).id;
const alerts = (u: User) => listNotifications(u.id);

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vintage Vault");
  fan = makeUser("Fan");
  other = makeUser("Other");
  show = createShow(vendor.id, { name: "Big Show", starts_on: "2090-01-10" });
  later = createShow(vendor.id, { name: "Later Show", starts_on: "2091-01-10" });
  past = createShow(vendor.id, { name: "Old Show", starts_on: "2020-01-10" });
  for (const s of [show, later, past]) registerForShow(vendor.id, s.id, "A1", "");
});

describe("notify", () => {
  it("sends one alert per person and key, and refreshes the one they have", () => {
    expect(notify(fan.id, { kind: "x", text: "One", href: "/a", dedupeKey: "k" })).toBe(true);
    markNotificationsRead(fan.id);
    expect(notify(fan.id, { kind: "x", text: "Two", href: "/b", dedupeKey: "k" })).toBe(false);
    expect(alerts(fan)).toMatchObject([{ text: "Two", href: "/b" }]);
    expect(unreadNotificationCount(fan.id)).toBe(0);
    expect(notify(other.id, { kind: "x", text: "One", href: "/a", dedupeKey: "k" })).toBe(true);
    notify(fan.id, { kind: "x", text: "Same", href: "" });
    notify(fan.id, { kind: "x", text: "Same", href: "" });
    expect(alerts(fan)).toHaveLength(3);
  });

  it("never throws and drops links to other sites", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(notify(9999, { kind: "x", text: "No such person", href: "/" })).toBe(false);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
    for (const href of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)"]) notify(fan.id, { kind: "x", text: "t", href });
    expect(alerts(fan).map((n) => n.href)).toEqual(["", "", "", ""]);
  });

  it("marks only your own alerts read, and pages back in time", () => {
    for (let i = 0; i < 5; i++) notify(fan.id, { kind: "x", text: String(i), href: "/" });
    const first = listNotifications(fan.id, { limit: 2 });
    expect(first.map((n) => n.text)).toEqual(["4", "3"]);
    expect(listNotifications(fan.id, { before: first[1].id }).map((n) => n.text)).toEqual(["2", "1", "0"]);
    expect(markNotificationsRead(other.id, first.map((n) => n.id))).toBe(0);
    expect(markNotificationsRead(fan.id, [first[0].id])).toBe(1);
    expect(unreadNotificationCount(fan.id)).toBe(4);
    expect(markNotificationsRead(fan.id)).toBe(4);
  });
});

describe("writing wants", () => {
  it("rejects vague wants and accepts real ones", () => {
    for (const q of ["psa 10", "pokemon", "holo rookie", "2023", "4/102", "ch", "a b", "!!!", "cards", "Yu-Gi-Oh!", "Pokémon holo 1st edition"]) expect([q, isVagueWant(q)]).toEqual([q, true]);
    for (const q of ["charizard base set", "mew", "Ho-Oh", "prizm silver luka", "evolving skies", "リザードン", "Dončić"]) expect([q, isVagueWant(q)]).toEqual([q, false]);
    expect(() => createWant(fan.id, { query: "psa 10" })).toThrow(ValidationError);
    expect(() => createWant(fan.id, { query: " " })).toThrow(ValidationError);
    expect(() => createWant(fan.id, { query: "charizard ".repeat(20) })).toThrow(ValidationError);
  });

  it("rejects words that turn out to match most of what is on show", () => {
    const ids = saveImport(vendor.id, "collectr", Array.from({ length: 40 }, (_, i) => imported({ name: `Player${i}`, set_name: "Zenith", dedupe_key: `k${i}` }))).cardIds;
    addCardsToCase(vendor.id, show.id, ids);
    expect(() => createWant(fan.id, { query: "zenith" })).toThrow(/40 of the 40/);
    expect(createWant(fan.id, { query: "zenith player7" }).query).toBe("zenith player7");
  });

  it("validates the grade, the show and duplicates", () => {
    expect(createWant(fan.id, { query: "Charizard", min_grade: 9.5 })).toMatchObject({ form: "graded", min_grade: 9.5 });
    expect(() => createWant(fan.id, { query: "blastoise", form: "raw", min_grade: 9 })).toThrow(ValidationError);
    for (const g of [0, 11, 9.3, NaN]) expect(() => createWant(fan.id, { query: "blastoise", min_grade: g })).toThrow(ValidationError);
    expect(() => createWant(fan.id, { query: "blastoise", show_id: past.id })).toThrow(ValidationError);
    expect(() => createWant(fan.id, { query: "blastoise", show_id: 999 })).toThrow(ValidationError);
    expect(() => createWant(fan.id, { query: "  charizard! ", min_grade: 9.5 })).toThrow(/already/);
    expect(createWant(fan.id, { query: "charizard" }).form).toBe("any");
  });

  it("only lets the owner change a want", () => {
    const w = createWant(fan.id, { query: "charizard" });
    expect(() => updateWant(other.id, w.id, { query: "mewtwo" })).toThrow(NotAllowedError);
    expect(() => setWantPaused(other.id, w.id, true)).toThrow(NotAllowedError);
    expect(() => deleteWant(other.id, w.id)).toThrow(NotAllowedError);
    expect(listWants(other.id)).toEqual([]);
    expect(updateWant(fan.id, w.id, { query: "mewtwo", show_id: show.id })).toMatchObject({ query: "mewtwo", show_id: show.id });
    deleteWant(fan.id, w.id);
    expect(() => deleteWant(fan.id, w.id)).toThrow(NotFoundError);
  });

  it("can still edit a want whose show has ended since", () => {
    const w = createWant(fan.id, { query: "charizard", show_id: show.id });
    getDb().prepare("UPDATE shows SET starts_on = '2020-01-01', ends_on = '2020-01-01' WHERE id = ?").run(show.id);
    expect(updateWant(fan.id, w.id, { query: "charizard holo", show_id: show.id }).query).toBe("charizard holo");
  });
});

describe("matching", () => {
  it("reads grades", () => {
    expect(["10", "9.5", "GEM MT 10", "Authentic", ""].map(gradeNumber)).toEqual([10, 9.5, 10, null, null]);
  });

  it("agrees with card search", () => {
    const ids = [
      card({ name: "Charizard", set_name: "Base Set", card_number: "4/102", year: 1999, grader: "PSA", grade: "9" }),
      card({ name: "Luka Dončić", set_name: "Prizm", card_number: "280", year: 2018, grader: "BGS", grade: "9.5" }),
      card({ name: "Farfetch’d", set_name: "151", card_number: "95", condition: "NM" }),
      card({ name: "Charmander", set_name: "Base Set 2", card_number: "9" }),
    ];
    addCardsToCase(vendor.id, show.id, ids);
    const rows = getDb().prepare("SELECT c.*, t.text FROM cards c JOIN card_search t ON t.card_id = c.id ORDER BY c.id").all() as { id: number; owner_id: number; text: string; grader: string; grade: string }[];
    const find = wantMatcher(rows);
    for (const q of ["char", "charizard base", "9", "9.5", "doncic prizm", "farfetchd 151", "4", "10", "psa9", "base 2", "zard", "!!"]) {
      const ours = find({ user_id: fan.id, query: q, form: "any", min_grade: null }).map((c) => c.id);
      expect([q, ours]).toEqual([q, searchShow(show.id, { q }).map((e) => e.id).sort((a, b) => a - b)]);
    }
  });

  it("lists what is on show, without your own, gone or past cards", () => {
    registerForShow(fan.id, show.id, "B2", "");
    addCardsToCase(fan.id, show.id, [card({ name: "Charizard mine" }, fan)]);
    const [nine, seven, raw, sold] = [
      card({ name: "Charizard", grader: "PSA", grade: "9" }), card({ name: "Charizard", grader: "PSA", grade: "7" }),
      card({ name: "Charizard raw" }), card({ name: "Charizard sold" }),
    ];
    addCardsToCase(vendor.id, show.id, [nine, seven, raw, sold]);
    addCardsToCase(vendor.id, later.id, [raw]);
    addCardsToCase(vendor.id, past.id, [nine]);
    setStatus(vendor.id, getCase(searchShow(show.id, { q: "sold" })[0].show_vendor_id).find((e) => e.id === sold)!.show_card_id, "sold");
    createWant(fan.id, { query: "charizard" });
    createWant(fan.id, { query: "charizard", min_grade: 8 });
    createWant(fan.id, { query: "charizard", form: "raw", show_id: show.id });
    const [rawHere, graded, any] = listWants(fan.id);
    expect(any.matches.map((m) => [m.id, m.show_slug])).toEqual([[nine, "big-show"], [seven, "big-show"], [raw, "big-show"], [raw, "later-show"]]);
    expect(graded.matches.map((m) => m.id)).toEqual([nine]);
    expect(rawHere).toMatchObject({ match_count: 1, show: { slug: "big-show" } });
    expect(alerts(fan)).toEqual([]);
  });
});

describe("alerts for wants", () => {
  it("tells each owner once per want and card, and never about their own cards", () => {
    createWant(fan.id, { query: "charizard base" });
    createWant(other.id, { query: "charizard" });
    createWant(vendor.id, { query: "charizard" });
    setWantPaused(other.id, createWant(other.id, { query: "base set charizard" }).id, true);
    const id = card({ name: "Charizard", set_name: "Base Set", grader: "PSA", grade: "9" });
    addCardsToCase(vendor.id, show.id, [id], "behind_case");
    const sc = searchShow(show.id)[0].show_card_id;
    expect(alerts(fan)).toMatchObject([{ kind: "want", href: `/shows/big-show/cards/${sc}`, read_at: null }]);
    expect(alerts(fan)[0].text).toBe("Base Set Charizard PSA 9 will be at Big Show with Vintage Vault, booth A1. Behind the case, ask to see it. You want “charizard base”.");
    expect(alerts(other)).toHaveLength(1);
    expect(alerts(vendor)).toEqual([]);

    // Again, and out and back in: no second alert, and the link follows the card.
    addCardsToCase(vendor.id, show.id, [id]);
    removeFromCase(vendor.id, sc);
    addCardsToCase(vendor.id, show.id, [id]);
    expect(alerts(fan)).toMatchObject([{ href: `/shows/big-show/cards/${searchShow(show.id)[0].show_card_id}` }]);
    // Another show is news.
    addCardsToCase(vendor.id, later.id, [id]);
    expect(alerts(fan)).toHaveLength(2);
  });

  it("works through a list, respects the show, and stays quiet for past shows", () => {
    createWant(fan.id, { query: "charizard", show_id: later.id });
    createWant(other.id, { query: "charizard" });
    const list = createList(vendor.id, "All", [card({ name: "Charizard" })]);
    applyListToCase(vendor.id, past.id, list.id);
    expect([alerts(fan).length, alerts(other).length]).toEqual([0, 0]);
    applyListToCase(vendor.id, show.id, list.id);
    expect([alerts(fan).length, alerts(other).length]).toEqual([0, 1]);
    applyListToCase(vendor.id, later.id, list.id);
    expect([alerts(fan).length, alerts(other).length]).toEqual([1, 2]);
  });

  it("sums up a big batch, once", () => {
    const w = createWant(fan.id, { query: "charizard" });
    const ids = Array.from({ length: 20 }, (_, i) => card({ name: `Charizard ${i}` }));
    addCardsToCase(vendor.id, show.id, ids);
    expect(alerts(fan)).toHaveLength(6);
    expect(alerts(fan)[5]).toMatchObject({ text: expect.stringContaining("15 more cards that match “charizard”"), href: `/wants#want-${w.id}` });
  });

  it("does not stop cards from being added when it fails", () => {
    createWant(fan.id, { query: "charizard" });
    const id = card({ name: "Charizard" });
    getDb().exec("DROP TABLE notifications");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(addCardsToCase(vendor.id, show.id, [id]).added).toBe(1);
    getDb().exec("DROP TABLE wants");
    expect(addCardsToCase(vendor.id, later.id, [id]).added).toBe(1);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it("handles 500 new cards against 5,000 wants quickly", () => {
    const ids = saveImport(vendor.id, "collectr", Array.from({ length: 500 }, (_, i) => imported({ name: `Name${i} Star`, set_name: `Set${i % 20}`, card_number: `${i}/500`, dedupe_key: `k${i}` }))).cardIds;
    const add = getDb().prepare("INSERT INTO wants (user_id, query) VALUES (?, ?)");
    // Of a hundred people: one person gets no more than a few alerts for one case (below).
    const people = Array.from({ length: 100 }, (_, i) => Number(getDb().prepare("INSERT INTO users (email, password_hash, name) VALUES (?, '', ?)").run(`p${i}@example.com`, `P${i}`).lastInsertRowid));
    getDb().transaction(() => { for (let i = 0; i < 5000; i++) add.run(people[i % 100], `name${i} star`); })();
    const db = getDb();
    db.prepare("INSERT INTO show_cards (show_vendor_id, card_id) SELECT (SELECT id FROM show_vendors WHERE show_id = ?), id FROM cards").run(show.id);
    const reg = (db.prepare("SELECT id FROM show_vendors WHERE show_id = ?").get(show.id) as { id: number }).id;
    const t = performance.now();
    const sent = alertWants(reg, ids);
    const ms = performance.now() - t;
    expect(sent).toBeGreaterThanOrEqual(500);
    expect(ms).toBeLessThan(5000);
  });
  it("tells somebody with a long list about ten wants, and counts the others in one line", () => {
    const ids = Array.from({ length: 14 }, (_, i) => card({ name: `Name${i}x` }));
    createWants(fan.id, ids.map((_, i) => ({ query: `name${i}x` })));
    const reg = regOf(vendor.id, show.id)!.id;
    for (const id of ids) getDb().prepare("INSERT OR IGNORE INTO show_cards (show_vendor_id, card_id) VALUES (?, ?)").run(reg, id);
    alertWants(reg, ids);
    const texts = (getDb().prepare("SELECT text FROM notifications WHERE user_id = ? AND kind = 'want' ORDER BY id").all(fan.id) as { text: string }[]).map((n) => n.text);
    expect(texts).toHaveLength(WANTS_PER_BATCH + 1);
    expect(texts[0]).toContain("Cards for 4 more of your wants are in the case of ");
  });
});

describe("what vendors see", () => {
  it("counts wants and people, never names them", () => {
    const [zard, mew, pika] = [card({ name: "Charizard" }), card({ name: "Mewtwo" }), card({ name: "Pikachu" })];
    createWant(fan.id, { query: "charizard" });
    createWant(fan.id, { query: "charizard", form: "raw" });
    createWant(other.id, { query: "chariz" });
    createWant(other.id, { query: "mewtwo", show_id: later.id });
    // Two people are not enough to say anything at all.
    expect(wantedCounts(vendor.id, show.id, [zard, mew, pika])).toEqual({});
    const [third, fourth] = [makeUser("Third"), makeUser("Fourth")];
    createWant(third.id, { query: "charizard" });
    for (const u of [fan, third]) createWant(u.id, { query: "mewtwo", show_id: later.id });
    createWant(fourth.id, { query: "mewtwo" });
    createWant(vendor.id, { query: "pikachu" });
    expect(caseDemand(vendor.id, show.id)).toEqual({ people: 0, cards: 0 });
    expect(wantedCounts(vendor.id, show.id, [zard, mew, pika])).toEqual({ [zard]: 3 });
    expect(wantedCounts(vendor.id, later.id, [zard, mew, pika])).toEqual({ [zard]: 3, [mew]: 4 });
    expect(wantedCounts(vendor.id, past.id, [zard])).toEqual({});
    expect(wantedCounts(other.id, show.id, [zard])).toEqual({});
    addCardsToCase(vendor.id, show.id, [zard, mew, pika]);
    addCardsToCase(vendor.id, past.id, [zard]);
    expect(caseDemand(vendor.id, show.id)).toEqual({ people: 3, cards: 1 });
    expect(caseDemand(vendor.id, past.id)).toEqual({ people: 0, cards: 0 });
    expect(caseDemand(fan.id, show.id)).toEqual({ people: 0, cards: 0 });
    setStatus(vendor.id, searchShow(show.id, { q: "charizard" })[0].show_card_id, "sold");
    expect(caseDemand(vendor.id, show.id)).toEqual({ people: 0, cards: 0 });
  });
});

it("reading only the cards the wants mean finds every card that reading all of them does", () => {
  const names = ["Charizard", "Farfetch'd", "Nidoran ♀", "Mr. Mime", "Pokémon Center", "100% Done", "snake_case", "Flabébé", "Mewtwo \\ Mew", "Ho-Oh"];
  registerForShow(vendor.id, show.id, "A1", "");
  addCardsToCase(vendor.id, show.id, names.flatMap((name, i) => [card({ name, set_name: "Base Set", card_number: `${i + 1}/102`, year: 1999, grader: "PSA", grade: String(i + 1) }), card({ name: `${name} Holo`, set_name: "Neo" })]));
  const read = (only: { sql: string; params: (string | number)[] }) => getDb()
    .prepare(`SELECT c.id AS id, c.owner_id AS owner_id, c.grader AS grader, c.grade AS grade, t.text AS text FROM cards c JOIN card_search t ON t.card_id = c.id WHERE ${only.sql} ORDER BY c.id`)
    .all(...only.params) as (MatchableCard & { id: number })[];
  const every = read({ sql: "1", params: [] });
  const queries = [...names, ...names.map((n) => n.toUpperCase()), "psa 9", "psa 10 charizard", "base set 4/102", "1999 mew", "ho oh", "farfetchd", "neo holo", "", "!!", "#4", "x"];
  const wants = (list: string[]) => list.map((query) => ({ user_id: fan.id, query, form: "any" as const, min_grade: null }));
  for (const list of [...queries.map((q) => [q]), queries, Array.from({ length: 70 }, (_, i) => `word${i}`).concat("charizard")]) {
    const some = read(meantBy(wants(list)));
    for (const w of wants(list)) {
      const right = wantMatcher(every)(w).map((c) => c.id);
      expect(wantMatcher(some)(w).map((c) => c.id), w.query).toEqual(right);
      expect(caseMatcher(every.map((c) => ({ ...c, card_id: c.id })))(w).map((c) => c.id), w.query).toEqual(right);
    }
  }
  expect(read(meantBy(wants(["charizard"])))).toHaveLength(2);
});
