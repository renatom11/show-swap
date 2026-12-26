import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { sightingText } from "@/lib/worth/words";
import {
  addCardsToCase, addMissingList, askFromSighting, backIntoCase, removeFromCase, removeManyFromCase, setStatus, blockPerson, chooseShow, createCard, createShow, createWant, deleteAccount, leaveShow, listNotifications, packList, peopleLooking,
  planShow, registerForShow, requestReservation, confirmReservation, setWantPaused, showPlans, sightingsOf, startSet, sweepWorth, correctMyWorth, lookAtShows, withdrawSightingAsks, worthOf,
  updateWant, deleteWant, type CardInput, MAX_SIGHTING_ASKS, noteWorth, completeReservation, markNotificationsRead,
} from "./index";
import { comingTo } from "./set-room";
import { freshDb, makeUser } from "./testkit";

const NOW = new Date("2026-12-23T17:00:00Z");
let boss: User, fan: User, vault: User, blue: User, third: User;
const show = (name: string, starts_on: string, city = name): Show => createShow(boss.id, { name, city, starts_on, ends_on: starts_on });
const card = (owner: User, name: string, over: Partial<CardInput> = {}) => createCard(owner.id, { name, category: "Pokemon", set_name: "Skyridge", intent: "for_sale", ...over }).id;
function put(owner: User, at: Show, ...ids: number[]): number[] {
  registerForShow(owner.id, at.id, "A1");
  addCardsToCase(owner.id, at.id, ids);
  return ids.map((id) => (getDb().prepare("SELECT sc.id AS id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sc.card_id = ?").get(at.id, id) as { id: number }).id);
}
/** A show that was filled while it was still to come, and is over now. */
function past(name: string, on: string, owner: User, ...ids: number[]): { show: Show; entries: number[] } {
  const s = show(name, "2027-01-02");
  const entries = put(owner, s, ...ids);
  getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ?, created_at = ? WHERE id = ?").run(on, on, `${on}T12:00:00.000Z`, s.id);
  getDb().prepare("UPDATE show_cards SET added_at = ?, updated_at = ? WHERE show_vendor_id IN (SELECT id FROM show_vendors WHERE show_id = ?)").run(`${on}T12:00:00.000Z`, `${on}T12:00:00.000Z`, s.id);
  return { show: s, entries };
}
const alerts = (u: User, kind: string) => listNotifications(u.id).filter((n) => n.kind === kind);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  freshDb();
  [boss, fan, vault, blue, third] = ["Boss", "Fan", "Vintage Vault", "Blue Line", "Third"].map(makeUser);
});

afterEach(() => vi.useRealTimers());

describe("what each show has", () => {
  it("counts cards wanted, what is nowhere else, and holes, without what cannot be had", () => {
    const a = show("Novi", "2027-01-16"), b = show("Toledo", "2027-01-02");
    for (const q of ["gengar", "lugia", "mew"]) createWant(fan.id, { query: q });
    // They have the 1 of three and miss two, and one of those is in a case.
    card(fan, "Clefable", { set_name: "Jungle", card_number: "1/3" });
    startSet(fan.id, (getDb().prepare("SELECT set_key AS k FROM card_slots WHERE set_key <> '' LIMIT 1").get() as { k: string }).k);
    const [, , held] = put(vault, a, card(vault, "Gengar"), card(vault, "Lugia"), card(vault, "Mew"), card(vault, "Gengar", { intent: "pc", variant: "Holo" }), card(vault, "Electrode", { set_name: "Jungle", card_number: "2/3" }));
    put(blue, b, card(blue, "Gengar"));
    registerForShow(blue.id, a.id); registerForShow(third.id, a.id);
    const w = () => worthOf(fan.id, NOW).shows;
    expect(w().get(a.id)!.facts).toMatchObject({ vendors: 3, posted: 1, cards: 3, only: 2, wants: 3, sets: [{ name: "Jungle", holes: 1 }] });
    expect(w().get(b.id)!.facts).toMatchObject({ cards: 1, only: 0, wants: 1 });
    // Held for somebody else is not there to be had; held for them it is.
    const r = requestReservation(blue.id, held);
    confirmReservation(vault.id, r.id);
    expect(w().get(a.id)!.facts.cards).toBe(2);
    expect(worthOf(vault.id, NOW).blank).toBe(true);
  });
  it("keeps to the show a want is for, leaves out paused wants, and respects too far", () => {
    const a = show("Novi", "2027-01-16"), b = show("Toledo", "2027-01-02");
    put(vault, a, card(vault, "Gengar")); put(blue, b, card(blue, "Gengar"));
    const w = createWant(fan.id, { query: "gengar", show_id: a.id });
    expect([...worthOf(fan.id, NOW).shows.values()].map((x) => [x.show_id, x.facts.cards])).toEqual([[b.id, 0], [a.id, 1]]);
    planShow(fan.id, a.id, "far", NOW);
    expect([...worthOf(fan.id, NOW).shows.keys()]).toEqual([b.id]);
    planShow(fan.id, a.id, null, NOW);
    setWantPaused(fan.id, w.id, true);
    expect(worthOf(fan.id, NOW).blank).toBe(true);
  });
  it("chooses, and names what only the other one has", () => {
    const a = show("Novi", "2027-01-16"), b = show("Toledo", "2027-01-02"), later = show("Lansing", "2027-06-01");
    for (const q of ["gengar", "lugia", "mewtwo", "umbreon"]) createWant(fan.id, { query: q });
    put(vault, a, card(vault, "Gengar"), card(vault, "Lugia"), card(vault, "Mewtwo")); put(blue, b, card(blue, "Gengar"), card(blue, "Umbreon"));
    put(third, later, card(third, "Gengar"), card(third, "Lugia"), card(third, "Mewtwo"), card(third, "Umbreon"));
    const choose = () => { const w = worthOf(fan.id, NOW); return chooseShow(w, [a, b, later], NOW); };
    expect(choose()).toMatchObject({ kind: "pick", first: { id: a.id }, second: { id: b.id }, early: true });
    expect([choose()!.firstOnly.map((f) => f.title), choose()!.secondOnly.map((f) => f.title)]).toEqual([["Lugia, Skyridge", "Mewtwo, Skyridge"], ["Umbreon, Skyridge"]]);
    planShow(fan.id, b.id, "going", NOW);
    expect(choose()).toMatchObject({ kind: "going", first: { id: b.id }, second: { id: a.id }, firstOnly: [] });
    planShow(fan.id, a.id, "far", NOW);
    expect(choose()).toBeNull();
  });
  it("sets the best show against the one that adds the most, not the runner-up with the same cards", () => {
    const [a, b, c] = [show("Novi", "2027-01-16"), show("Toledo", "2027-01-02"), show("Flint", "2027-01-09")];
    for (const q of ["gengar", "lugia", "mewtwo", "umbreon"]) createWant(fan.id, { query: q });
    put(vault, a, card(vault, "Gengar"), card(vault, "Lugia"), card(vault, "Mewtwo")); put(blue, b, card(blue, "Gengar"), card(blue, "Lugia")); put(third, c, card(third, "Umbreon"));
    expect(chooseShow(worthOf(fan.id, NOW), [a, b, c], NOW)).toMatchObject({ kind: "pick", first: { id: a.id }, second: { id: c.id } });
  });
  it("keeps plans private to each person, and going counts as coming", () => {
    const a = show("Novi", "2027-01-16");
    planShow(fan.id, a.id, "going", NOW);
    expect([showPlans(fan.id).get(a.id), showPlans(blue.id).size, comingTo(a.id)]).toEqual(["going", 0, [fan.id]]);
    planShow(fan.id, a.id, "far", NOW);
    expect(comingTo(a.id)).toEqual([]);
    expect(() => planShow(fan.id, 999, "going", NOW)).toThrow(/no longer listed/);
    expect(() => planShow(fan.id, a.id, "going", new Date("2027-03-01T00:00:00Z"))).toThrow(/over/);
  });
});

describe("the one alert", () => {
  const fill = (a: Show) => { put(vault, a, card(vault, "Gengar"), card(vault, "Lugia")); put(blue, a, card(blue, "Mewtwo")); };
  beforeEach(() => { for (const q of ["gengar", "lugia", "mewtwo"]) createWant(fan.id, { query: q }); });
  it("comes once, when enough vendors have posted and enough is there", () => {
    const a = show("Novi", "2027-01-16");
    fill(a);
    expect(sweepWorth(a.id, NOW)).toBe(0); // two cases are too few to judge
    put(third, a, card(third, "Pikachu"));
    expect(sweepWorth(a.id, NOW)).toBe(1);
    expect(alerts(fan, "worth")[0]).toMatchObject({ href: "/shows/novi" });
    expect(alerts(fan, "worth")[0].text).toMatch(/^Novi looks worth the drive\. 3 cards you want are already in cases there\./);
    addCardsToCase(third.id, a.id, [card(third, "Gengar")]);
    expect(sweepWorth(a.id, NOW)).toBe(0);
    expect(alerts(fan, "worth")).toHaveLength(1);
  });
  it("is told a few people at a time, so that a big show never keeps everybody else waiting, and reaches all of them once", () => {
    const a = show("Novi", "2027-01-16");
    const yes = Array.from({ length: 12 }, (_, i) => makeUser(`Yes${i}`));
    for (const u of yes) for (const q of ["gengar", "lugia", "mewtwo"]) createWant(u.id, { query: q });
    fill(a);
    put(third, a, card(third, "Pikachu"));
    let clock = 1_000_000;
    // Every look at the clock finds it 60 ms on.
    const now = vi.spyOn(Date, "now").mockImplementation(() => (clock += 60));
    try {
      const told: number[] = [];
      told.push(sweepWorth(a.id, NOW));
      // It took long, so the next one waits, whatever changes.
      addCardsToCase(third.id, a.id, [card(third, "Snorlax")]);
      expect(sweepWorth(a.id, NOW)).toBe(0);
      const told_ = () => [fan, ...yes].filter((u) => alerts(u, "worth").length).length;
      expect(told_()).toBeLessThan(yes.length);
      for (let i = 0; i < 20; i++) { clock += 60_000; told.push(sweepWorth(a.id, NOW)); }
      expect(told_()).toBe(yes.length + 1);
      expect(told.reduce((x, y) => x + y, 0)).toBe(yes.length + 1);
      expect(Math.max(...told)).toBeLessThan(6);
    } finally { now.mockRestore(); }
  });
  it("is quiet about shows that are too far, decided, or on already", () => {
    const [a, b, c] = [show("Novi", "2027-01-16"), show("Toledo", "2027-01-02"), show("Flint", "2026-12-23")];
    for (const s of [a, b, c]) { fill(s); put(third, s, card(third, "Pikachu")); }
    planShow(fan.id, a.id, "far", NOW); planShow(fan.id, b.id, "going", NOW);
    expect([a, b, c].map((s) => sweepWorth(s.id, NOW))).toEqual([0, 0, 0]);
  });
});

describe("sightings", () => {
  let next: Show;
  beforeEach(() => { next = show("Great Lakes", "2027-01-16", "Detroit"); });
  const look = (who: User, query = "kabutops") => { const want = { user_id: who.id, query, form: "any" as const, min_grade: null }; return sightingsOf(who.id, [want], NOW).get(want); };

  it("says where a card turned up, whose booth, and where that vendor goes next", () => {
    const id = card(vault, "Kabutops");
    past("Lansing", "2026-10-11", vault, id); past("Novi", "2026-11-15", vault, id);
    registerForShow(vault.id, next.id);
    expect(sightingText(look(fan)!, NOW)).toBe("Seen at 2 shows since October. Last in Novi with Vintage Vault, who will be at Great Lakes in January. It was the same copy each time.");
    // For a visitor too, and not for its owner.
    expect(sightingsOf(null, [{ user_id: 0, query: "kabutops", form: "any", min_grade: null }], NOW).size).toBe(1);
    expect(look(vault)).toBeUndefined();
  });
  it("tells copies apart by certificate and by row", () => {
    past("Lansing", "2026-10-11", vault, card(vault, "Kabutops", { grader: "PSA", grade: "8", cert_number: "777" }));
    past("Novi", "2026-11-15", blue, card(blue, "Kabutops", { grader: "PSA", grade: "8", cert_number: "777" }));
    expect(look(fan)!.copies).toBe(1);
    past("Flint", "2026-11-22", third, card(third, "Kabutops"));
    expect(look(fan)).toMatchObject({ copies: 2, shows: 3 });
  });
  it("leaves out what was never in public: personal collection, left at home, put in afterwards, sold before", () => {
    past("One", "2026-10-11", vault, card(vault, "Kabutops", { intent: "pc" }));
    const home = past("Two", "2026-10-12", vault, card(vault, "Kabutops", { variant: "a" }));
    getDb().prepare("UPDATE show_cards SET location = 'off_site' WHERE id = ?").run(home.entries[0]);
    const late = past("Three", "2026-10-13", vault, card(vault, "Kabutops", { variant: "b" }));
    getDb().prepare("UPDATE show_cards SET added_at = '2026-10-20T00:00:00.000Z' WHERE id = ?").run(late.entries[0]);
    const sold = past("Four", "2026-10-14", vault, card(vault, "Kabutops", { variant: "c" }));
    getDb().prepare("UPDATE show_cards SET status = 'sold', updated_at = '2026-10-01T00:00:00.000Z' WHERE id = ?").run(sold.entries[0]);
    past("Old", "2025-01-10", vault, card(vault, "Kabutops", { variant: "d" }));
    put(vault, next, card(vault, "Kabutops", { variant: "e" })); // not open yet: that is a match, not a sighting
    expect(look(fan)).toBeUndefined();
  });
  it("forgets a case that is taken down, a show that is, a paused or deleted vendor, and somebody blocked", () => {
    const { show: novi } = past("Novi", "2026-11-15", vault, card(vault, "Kabutops"));
    const db = getDb();
    expect(look(fan)).toBeDefined();
    db.prepare("UPDATE show_vendors SET removed_at = 'x' WHERE show_id = ?").run(novi.id); expect(look(fan)).toBeUndefined();
    db.prepare("UPDATE show_vendors SET removed_at = ''").run();
    db.prepare("UPDATE shows SET removed_at = 'x' WHERE id = ?").run(novi.id); expect(look(fan)).toBeUndefined();
    db.prepare("UPDATE shows SET removed_at = ''").run();
    db.prepare("INSERT INTO accounts_off (user_id, why, at) VALUES (?, 'paused', '')").run(vault.id); expect(look(fan)).toBeUndefined();
    db.prepare("DELETE FROM accounts_off").run();
    expect(look(fan)).toBeDefined();
    blockPerson(vault.id, fan.id); expect(look(fan)).toBeUndefined(); expect(look(blue)).toBeDefined();
    deleteAccount(vault.id, "password1"); expect(look(blue)).toBeUndefined();
  });

  describe("asking", () => {
    let want: number, entry: number, cardId: number;
    const ask = (who = fan, w = want, at = next) => askFromSighting(who.id, w, entry, at.id, NOW);
    beforeEach(() => {
      cardId = card(vault, "Kabutops");
      entry = past("Novi", "2026-11-15", vault, cardId).entries[0];
      registerForShow(vault.id, next.id);
      want = createWant(fan.id, { query: "kabutops" }).id;
    });
    it("tells the vendor that someone is looking, and not who", () => {
      ask(); ask();
      const told = alerts(vault, "bring");
      expect(told).toHaveLength(1);
      expect(told[0].text).toMatch(/^Someone is looking for a card you showed in Novi: .*Kabutops.*bring it to Great Lakes/);
      expect(told[0].text).not.toContain("Fan");
      ask(blue, createWant(blue.id, { query: "kabutops skyridge" }).id);
      expect(alerts(vault, "bring").map((n) => n.text.slice(0, 20))).toEqual(["2 people are looking"]);
      const suggested = () => packList(vault.id, next.id, NOW).suggestions[0];
      expect(suggested()).toMatchObject({ card_id: cardId, people: 2, reasons: ["2 people saw it at an earlier show and asked you to bring it"] });
      createWant(makeUser("Another").id, { query: "kabutops skyridge" });
      expect(suggested()).toMatchObject({ card_id: cardId, people: 3, reasons: ["2 people saw it at an earlier show and asked you to bring it", "3 people are hunting it"] });
      expect(comingTo(next.id)).toEqual(expect.arrayContaining([fan.id, blue.id]));
      expect(sightingsOf(fan.id, [{ id: want, user_id: fan.id, query: "kabutops", form: "any", min_grade: null }], NOW).values().next().value!.ask!.asked).toBe(true);
    });
    it("is taken back when the want becomes another one, is paused or is deleted", () => {
      const kabutops = { query: "kabutops", form: "any" as const, min_grade: null, show_id: null };
      const asked = () => alerts(vault, "bring").length;
      ask();
      updateWant(fan.id, want, kabutops); expect(asked()).toBe(1); // saved as it was
      updateWant(fan.id, want, { ...kabutops, query: "lugia" }); expect(asked()).toBe(0);
      updateWant(fan.id, want, kabutops); ask(); expect(asked()).toBe(1);
      setWantPaused(fan.id, want, true); expect(asked()).toBe(0);
      setWantPaused(fan.id, want, false); ask(); expect(asked()).toBe(1);
      deleteWant(fan.id, want); expect(asked()).toBe(0);
      expect(packList(vault.id, next.id, NOW).suggestions).toEqual([]);
    });
    it("is answered by the want's own alert when one is in the case", () => {
      ask();
      addCardsToCase(vault.id, next.id, [cardId]);
      expect(alerts(fan, "want")).toHaveLength(1);
    });
    it("can be taken back, and is over when the two are apart", () => {
      ask(); withdrawSightingAsks(blue.id); expect(alerts(vault, "bring")).toHaveLength(1);
      withdrawSightingAsks(fan.id, { wantId: want }); expect(alerts(vault, "bring")).toHaveLength(0);
      ask(); blockPerson(vault.id, fan.id);
      expect(alerts(vault, "bring")).toHaveLength(0);
      expect(() => ask()).toThrow(/can’t take messages/);
    });
    it("is refused for somebody else's want, another card, a vendor who is not going, a paused want, and too many", () => {
      expect(() => ask(blue)).toThrow(/want list/);
      const mew = createWant(fan.id, { query: "mewtwo" }).id;
      expect(() => ask(fan, mew)).toThrow(/not on ShowSwap/);
      expect(() => ask(fan, want, show("Toledo", "2027-01-02"))).toThrow(/not signed up/);
      setWantPaused(fan.id, want, true); expect(() => ask()).toThrow(/paused/); setWantPaused(fan.id, want, false);
      const add = getDb().prepare("INSERT INTO sighting_asks (user_id, want_id, vendor_id, show_id, card_id, seen_in, created_at) VALUES (?, ?, ?, ?, ?, '', '')");
      for (let i = 0; i < MAX_SIGHTING_ASKS; i++) add.run(fan.id, mew, makeUser().id, next.id, cardId);
      expect(() => ask()).toThrow(/already asked for/);
      leaveShow(vault.id, next.id);
      expect(look(fan)!.ask).toBeNull();
    });
  });
});

describe("for vendors choosing shows", () => {
  it("counts people for a card of theirs only from three on, and per card", () => {
    const a = show("Great Lakes", "2027-01-16");
    card(vault, "Gengar"); card(vault, "Lugia");
    const people = ["a", "b", "c", "d"].map(makeUser);
    people.forEach((p, i) => { planShow(p.id, a.id, "going", NOW); createWant(p.id, { query: i < 2 ? "gengar" : "lugia" }); });
    expect(peopleLooking(vault.id, [a.id]).size).toBe(0); // four people, but only two for each card
    createWant(people[2].id, { query: "gengar" });
    expect(peopleLooking(vault.id, [a.id]).get(a.id)).toBe(3);
    put(blue, a, card(blue, "Gengar"));
    expect(peopleLooking(vault.id, [a.id]).size).toBe(0); // somebody brings one
  });
});

it("is quick with fifty shows, a long past and full want lists", () => {
  const db = getDb();
  const names = ["Gengar", "Lugia", "Mewtwo", "Umbreon", "Blastoise", "Venusaur", "Alakazam", "Raichu", "Snorlax", "Scyther"];
  const addShow = db.prepare("INSERT INTO shows (slug, name, starts_on, ends_on, organizer_id) VALUES (?, ?, ?, ?, ?)"), reg = db.prepare("INSERT INTO show_vendors (show_id, user_id) VALUES (?, ?)");
  const addCard = db.prepare("INSERT INTO cards (owner_id, name, set_name, category, dedupe_key) VALUES (?, ?, ?, 'Pokemon', ?)"), text = db.prepare("INSERT OR REPLACE INTO card_search (card_id, text) VALUES (?, ?)");
  const show_card = db.prepare("INSERT INTO show_cards (show_vendor_id, card_id, added_at) VALUES (?, ?, '')");
  const vendors = Array.from({ length: 5 }, (_, i) => makeUser(`V${i}`));
  db.transaction(() => {
    for (let s = 0; s < 100; s++) {
      const day = s < 50 ? "2027-01-10" : "2026-10-10", id = addShow.run(`s${s}`, `Show ${s}`, day, day, boss.id).lastInsertRowid;
      for (const v of vendors) {
        const r = reg.run(id, v.id).lastInsertRowid;
        for (let c = 0; c < 80; c++) {
          const name = `${names[c % 10]} ${s}x${c}`, made = addCard.run(v.id, name, "Skyridge", `${s}-${c}`).lastInsertRowid;
          text.run(made, ` ${name.toLowerCase()} skyridge pokemon `);
          show_card.run(r, made);
        }
      }
    }
  })();
  const add = db.prepare("INSERT INTO wants (user_id, query, created_at, updated_at) VALUES (?, ?, '', '')");
  for (let i = 0; i < 50; i++) add.run(fan.id, i < 10 ? names[i] : `nothing${i} skyridge`);
  const crowd = Array.from({ length: 30 }, (_, i) => makeUser(`C${i}`));
  crowd.forEach((p, i) => { for (let k = 0; k < 10; k++) add.run(p.id, `${names[(i + k) % 10]} ${k}x${i}`); for (let s = 1; s <= 50; s += 5) planShow(p.id, s, "going", NOW); });
  const time = (fn: () => unknown) => { const t = performance.now(); fn(); return Math.round(performance.now() - t); };
  const ms = { worth: time(() => worthOf(fan.id, NOW)), sightings: time(() => sightingsOf(fan.id, Array.from({ length: 50 }, (_, i) => ({ user_id: fan.id, query: i < 10 ? names[i] : `none${i}`, form: "any" as const, min_grade: null })), NOW)), vendor: time(() => peopleLooking(vendors[0].id, Array.from({ length: 50 }, (_, i) => i + 1))) };
  if (process.env.SHOW_TIMES) process.stdout.write(`${JSON.stringify(ms)}\n`);
  expect(Math.max(...Object.values(ms))).toBeLessThan(3000);
});

describe("cards for somebody that go again", () => {
  const DAY = 86_400_000, at = (days: number, hours = 0) => new Date(NOW.getTime() + days * DAY + hours * 3_600_000);
  // The show is on January 16.
  const EVE = 23;
  let s: Show, entries: number[], turn = 0;
  const texts = () => alerts(fan, "worth").map((n) => n.text), gone = (...i: number[]) => { for (const n of i) getDb().prepare("DELETE FROM show_cards WHERE id = ?").run(entries[n]); };
  const said = () => texts().filter((t) => /See what changed/.test(t));
  const fill = (...names: string[]) => {
    entries = put(vault, s, ...names.map((n) => card(vault, n)));
    for (const u of [blue, third]) put(u, s, card(u, "Pikachu"));
  };
  beforeEach(() => {
    // What was swept is remembered by show and the moment it was made: another one each time.
    vi.setSystemTime(NOW.getTime() - ++turn * 1000);
    s = show("Grand Rapids", "2027-01-16");
    for (const q of ["gengar", "lugia", "mewtwo", "umbreon"]) createWant(fan.id, { query: q });
  });
  describe("where it was worth the drive", () => {
    beforeEach(() => {
      fill("Gengar", "Lugia", "Mewtwo", "Umbreon");
      expect(sweepWorth(s.id, NOW)).toBe(1);
      expect(texts()[0]).toMatch(/looks worth the drive\. 4 cards you want/);
    });
    it("says once how many are left, and no alert says anything that is not so", () => {
      gone(0, 1, 2);
      expect(sweepWorth(s.id, at(1))).toBe(1);
      // One line. Nobody had read that it was worth the drive, so it does not say that this is over.
      expect(texts()).toEqual(["3 cards you want are gone from Grand Rapids, 1 is left. See what changed."]);
      expect(alerts(fan, "worth").find((n) => /See what/.test(n.text))!.href).toBe("/wants?at=grand-rapids#gone");
      expect(sweepWorth(s.id, at(1, 1))).toBe(0);
      // The last one goes too: the same one line, New again.
      gone(3);
      expect(sweepWorth(s.id, at(2))).toBe(1);
      expect(said()).toEqual(["All 4 cards you want are gone from Grand Rapids. See what changed."]);
      expect(texts()).toHaveLength(1);
    });
    it("says in the same line that it is not worth the drive any more, only to whoever has read that it was", () => {
      markNotificationsRead(fan.id);
      const cards = entries.map((id) => (getDb().prepare("SELECT card_id AS id FROM show_cards WHERE id = ?").get(id) as { id: number }).id);
      gone(0, 1, 2);
      expect(sweepWorth(s.id, at(1))).toBe(1);
      expect(texts()).toEqual(["3 cards you want are gone from Grand Rapids, 1 is left. It no longer looks worth the drive. See what changed."]);
      markNotificationsRead(fan.id);
      for (const n of alerts(fan, "want")) getDb().prepare("DELETE FROM notifications WHERE id = ?").run(n.id);
      getDb().prepare("DELETE FROM told_gone").run();
      addCardsToCase(vault.id, s.id, cards.slice(0, 3));
      expect(sweepWorth(s.id, at(2))).toBe(1);
      expect(texts()).toEqual([expect.stringMatching(/^Grand Rapids: 4 cards for you there now, no fewer than before\. It looks worth the drive again\. /)]);
    });
    it("says so on the day before if there is less than they were told, once, and New again on the day itself until the doors close", () => {
      gone(0, 1); sweepWorth(s.id, at(1));
      expect(said()).toEqual(["2 cards you want are gone from Grand Rapids, 2 are left. See what changed."]);
      // Told, and nothing has changed since.
      expect(sweepWorth(s.id, at(EVE))).toBe(0);
      gone(2);
      expect(sweepWorth(s.id, at(EVE, 1))).toBe(1);
      expect(said()).toEqual(["Grand Rapids is tomorrow. 3 cards you want are gone, 1 is left. See what changed."]);
      expect(sweepWorth(s.id, at(EVE, 2))).toBe(0);
      gone(3);
      // Noon at the show, then five in the afternoon: tables are packed up.
      expect(sweepWorth(s.id, at(EVE + 1))).toBe(1);
      expect(said()).toEqual(["Grand Rapids is today. All 4 cards you want are gone. See what changed."]);
      correctMyWorth(fan.id, at(EVE + 1, 5));
      expect(texts()).toEqual(["Grand Rapids: All 4 cards you want are gone. See what changed."]);
      expect(sweepWorth(s.id, at(EVE + 1, 5))).toBe(0);
    });
    it("says so in the evening and at night too: it stands under the bell and rings no phone", () => {
      gone(0, 1, 2);
      // One in the morning there.
      expect(sweepWorth(s.id, at(1, 13))).toBe(1);
      expect(said()).toHaveLength(1);
      expect(sweepWorth(s.id, at(2))).toBe(0);
    });
    it("keeps quiet when they stopped looking themselves, or said too far", () => {
      for (const w of getDb().prepare("SELECT id FROM wants WHERE user_id = ? ORDER BY id LIMIT 3").all(fan.id) as { id: number }[]) deleteWant(fan.id, w.id);
      gone(0, 1);
      expect(sweepWorth(s.id, at(1))).toBe(0);
      planShow(fan.id, s.id, "far", NOW);
      gone(3);
      expect(sweepWorth(s.id, at(EVE))).toBe(0);
      expect(said()).toEqual([]);
    });
    it("is put right when they open their alerts, also one from before the cards were remembered", () => {
      getDb().prepare("DELETE FROM show_looks").run();
      gone(0, 1, 2);
      expect(sweepWorth(s.id, at(1))).toBe(0);
      expect(texts()).toEqual([expect.stringContaining("no longer so")]);
      gone(3);
      correctMyWorth(fan.id, at(1));
      expect(said()).toEqual(["The card you want is gone from Grand Rapids. See what changed."]);
    });
  });
  it("tells whoever had only a little there as well, and whoever is going", () => {
    fill("Gengar", "Lugia");
    planShow(fan.id, s.id, "going", NOW);
    expect(sweepWorth(s.id, NOW)).toBe(0);
    gone(0);
    // Half is not more than half, but no Gengar is left there.
    expect(sweepWorth(s.id, at(1))).toBe(1);
    expect(sweepWorth(s.id, at(EVE))).toBe(0);
    expect(texts()).toEqual(["Grand Rapids is tomorrow. 1 card you want is gone, 1 is left. See what changed."]);
  });
  it("waits for the day before when others for the same want are left, and the page of the alerts says so", () => {
    fill("Gengar", "Gengar ex", "Dark Gengar", "Gengar Prime"); sweepWorth(s.id, NOW);
    expect(correctMyWorth(fan.id, at(1))).toEqual([]);
    gone(0);
    expect(sweepWorth(s.id, at(1))).toBe(0);
    for (const h of [1, 2]) expect(correctMyWorth(fan.id, at(1, h))).toEqual(["At Grand Rapids 1 card for you went, and 3 are left. A small change like this is an alert on the day before the show."]);
    expect(texts()).toEqual([]);
    expect(sweepWorth(s.id, at(EVE))).toBe(1);
    expect(texts()).toEqual(["Grand Rapids is tomorrow. 1 card you want is gone, 3 are left. See what changed."]);
    expect(correctMyWorth(fan.id, at(EVE, 1))).toEqual([]);
  });
  it("hears of it who wrote their list after the cards were there, and saw them on the page of the shows", () => {
    fill("Gengar", "Lugia"); sweepWorth(s.id, NOW);
    const walt = makeUser("Walt K"); createWant(walt.id, { query: "lugia" });
    noteWorth(walt.id, worthOf(walt.id, NOW));
    const rows = () => getDb().prepare("SELECT * FROM show_looks WHERE user_id = ?").all(walt.id), was = rows();
    noteWorth(walt.id, worthOf(walt.id, NOW));
    expect([was.length, rows()]).toEqual([1, was]);
    gone(1); sweepWorth(s.id, at(1));
    expect(alerts(walt, "worth").map((n) => n.text)).toEqual(["The card you want is gone from Grand Rapids. See what changed."]);
  });
  it("is quiet about what they bought themselves", () => {
    fill("Gengar", "Lugia"); sweepWorth(s.id, NOW);
    const r = requestReservation(fan.id, entries[0]); confirmReservation(vault.id, r.id); completeReservation(vault.id, r.id, "sold");
    expect([sweepWorth(s.id, at(1)), correctMyWorth(fan.id, at(1)), sweepWorth(s.id, at(EVE))]).toEqual([0, [], 0]);
    expect(texts()).toEqual([]);
  });
  it("says nothing on the day before when nothing changed, or when the same card lies in another case there", () => {
    fill("Gengar", "Lugia");
    put(blue, s, card(blue, "Gengar"));
    sweepWorth(s.id, NOW);
    gone(0);
    expect(sweepWorth(s.id, at(EVE))).toBe(0);
    expect(texts()).toEqual([]);
    expect(lookAtShows(fan.id, at(EVE))).toEqual([]);
  });
  it("does not call a card gone that is only held for somebody", () => {
    fill("Gengar", "Lugia"); sweepWorth(s.id, NOW);
    confirmReservation(vault.id, requestReservation(blue.id, entries[0]).id);
    expect(sweepWorth(s.id, at(EVE))).toBe(0);
    expect(lookAtShows(fan.id, at(EVE))).toEqual([]);
  });
  it("counts a card once that is wanted and missing from a set", () => {
    addMissingList(fan.id, { name: "Skyridge", numbers: "1-4" });
    entries = put(vault, s, ...[1, 2, 3, 4].map((n) => card(vault, `Lugia ${n}`, { card_number: String(n) })));
    sweepWorth(s.id, NOW); gone(0, 1, 2);
    sweepWorth(s.id, at(1));
    expect(said()).toEqual(["3 cards you want are gone from Grand Rapids, 1 is left. See what changed."]);
  });
  it("stands on their want list until they look on another day", () => {
    fill("Gengar", "Lugia", "Mewtwo");
    const look = (d: number, h = 0) => lookAtShows(fan.id, at(d, h)).map((g) => [g.show.id, g.left, ...g.cards.map((c) => `${c.title}: ${c.why}`)]);
    expect(look(0)).toEqual([]);
    gone(0);
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE id = ?").run(entries[1]);
    const two = [[s.id, 1, "Gengar, Skyridge: No longer listed", "Lugia, Skyridge: Sold"]];
    expect(look(2)).toEqual(two);
    expect(look(2, 1)).toEqual(two);
    // They know: nothing more to tell.
    expect(sweepWorth(s.id, at(EVE))).toBe(0);
    expect(look(3)).toEqual([]);
  });
  describe("\"See what changed\" names what the alert counted", () => {
    const names = (d: number, h = 0, told = "") => lookAtShows(fan.id, at(d, h), told).flatMap((g) => g.cards.map((c) => c.title.split(",")[0]));
    const six = ["gengar", "lugia", "mewtwo", "umbreon", "raikou", "entei"], Six = six.map((q) => q[0].toUpperCase() + q.slice(1));
    beforeEach(() => { for (const query of six.slice(4)) createWant(fan.id, { query }); });
    it("also cards that came after the first look of the day", () => {
      fill(...Six.slice(0, 2)); sweepWorth(s.id, NOW);
      expect(names(0)).toEqual([]);
      entries.push(...put(vault, s, ...Six.slice(2).map((n) => card(vault, n)))); sweepWorth(s.id, at(0, 1));
      expect(names(0, 1)).toEqual([]);
      gone(0, 1, 2, 3);
      expect(sweepWorth(s.id, at(0, 2))).toBe(1);
      expect(said()).toEqual(["4 cards you want are gone from Grand Rapids, 2 are left. See what changed."]);
      expect(names(0, 3).sort()).toEqual(Six.slice(0, 4).sort());
    });
    it("and nothing else: one that came last and that they never heard of is in neither", () => {
      fill(...Six.slice(0, 5)); sweepWorth(s.id, NOW);
      expect(names(0)).toEqual([]);
      entries.push(...put(vault, s, card(vault, "Entei"))); sweepWorth(s.id, at(0, 1));
      gone(1, 2, 3, 4, 5);
      sweepWorth(s.id, at(0, 2));
      expect(said()).toEqual(["4 cards you want are gone from Grand Rapids, 1 is left. See what changed."]);
      expect(names(0, 3).sort()).toEqual(Six.slice(1, 5).sort());
    });
    it("on any later day, by its link, and its numbers go on from the same list", () => {
      fill(...Six); sweepWorth(s.id, NOW); names(0);
      gone(0, 1, 2, 3); sweepWorth(s.id, at(1));
      expect(names(2)).toHaveLength(4);
      expect(names(5)).toEqual([]);
      expect(names(5, 1, s.slug).sort()).toEqual(Six.slice(0, 4).sort());
      gone(4);
      correctMyWorth(fan.id, at(6));
      expect(said()).toEqual(["5 cards you want are gone from Grand Rapids, 1 is left. See what changed."]);
      expect(names(6, 1, s.slug).sort()).toEqual(Six.slice(0, 5).sort());
    });
  });
  describe("a card that is back", () => {
    const want = () => alerts(fan, "want").map((n) => n.text), back = () => want().filter((t) => t.startsWith("Back again: "));
    let ids: number[];
    beforeEach(() => { ids = ["Gengar", "Lugia", "Mewtwo"].map((n) => card(vault, n)); entries = put(vault, s, ...ids); for (const u of [blue, third]) put(u, s, card(u, "Pikachu")); sweepWorth(s.id, NOW); });
    const again = (...i: number[]) => { addCardsToCase(vault.id, s.id, i.map((n) => ids[n])); };
    it("is told again to whoever was told that it is gone, once a day", () => {
      expect(want()).toHaveLength(3);
      removeManyFromCase(vault.id, [entries[0], entries[1]]); again(0, 1);
      // Nobody had said anything.
      expect(want()).toHaveLength(3);
      removeManyFromCase(vault.id, [entries[0], entries[1]]); sweepWorth(s.id, at(1));
      expect(said()).toHaveLength(1);
      again(0);
      expect(back()).toEqual([expect.stringMatching(/^Back again: Skyridge Gengar will be at Grand Rapids with Vintage Vault.* You want “gengar”\.$/)]);
      removeFromCase(vault.id, entries[0]); again(0);
      expect(back()).toHaveLength(1);
      removeFromCase(vault.id, entries[0]); lookAtShows(fan.id, at(1, 1)); again(0);
      expect(back()).toHaveLength(1);
    });
    it("is told to whoever had it on hold when the table left, and not when Undo gives the hold back", () => {
      const r = requestReservation(fan.id, entries[0]); confirmReservation(vault.id, r.id);
      removeFromCase(vault.id, entries[0]); backIntoCase(vault.id, s.id, [ids[0]]);
      expect(back()).toEqual([]);
      leaveShow(vault.id, s.id);
      put(vault, s, ...ids);
      expect(back()).toEqual([expect.stringContaining("Gengar")]);
    });
    it("is told when a sale is undone, and only to whoever knew of it", () => {
      createWant(blue.id, { query: "gengar" });
      setStatus(vault.id, entries[0], "sold"); setStatus(vault.id, entries[1], "sold");
      setStatus(vault.id, entries[1], "available");
      expect(back()).toEqual([]);
      setStatus(vault.id, entries[1], "sold"); sweepWorth(s.id, at(1));
      setStatus(vault.id, entries[0], "available");
      expect(back()).toEqual([expect.stringContaining("Gengar")]);
      expect(alerts(blue, "want")).toEqual([]);
    });
  });
});
