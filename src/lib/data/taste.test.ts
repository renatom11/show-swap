import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import type { ImportedCard } from "@/lib/importers/types";
import { showToday } from "@/lib/format";
import { Learner, traitsOf, type TasteCard } from "@/lib/taste";
import type { CardLocation, Show, User } from "@/lib/types";
import {
  MAX_ANSWERS, addCardsToCase, boothsLiked, canWarmUp, carryTaste, createShow, createWant, forgetAnswer, forgetTaste, getCase, getRegistration, getTaste, hasNoWants, leaveShow, listNotifications,
  readAnswers, registerForShow, removeFromCase, saveImport, saveRound, saveShowMap, searchShow, searchShowByTaste, setLocation, setStatus, tasteAtBooth, tasteOf, updateCard, warmUpDeck, warmUpResult, warmUpShow,
  type AnswerRef,
} from ".";
import { roomOf } from "./taste-room";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit";
const plus = (n: number) => new Date(Date.parse(`${showToday(ZONE)}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
let organizer: User, fan: User, vault: User, hoops: User;
let show: Show;

type Card = Partial<ImportedCard> & { name: string };
const holo = (name: string, set_name = "Base Set", year = 1999): Card => ({ name, set_name, year, variant: "Holo", card_number: "4/102" });
const modern = (name: string): Card => ({ name, set_name: "Evolving Skies", year: 2021, variant: "Alternate Art", card_number: "215" });
const player = (name: string, category: string, set_name = "Prizm", year = 2021): Card => ({ name, category, set_name, year, variant: "Silver", card_number: "1" });
const VAULT = [holo("Charizard"), holo("Blastoise"), holo("Mewtwo"), holo("Gengar", "Fossil"), holo("Dragonite", "Fossil"), holo("Lugia", "Neo Genesis", 2000), modern("Umbreon VMAX"), modern("Rayquaza VMAX"), modern("Gengar VMAX")];
const HOOPS = [player("Cade Cunningham", "Basketball"), player("Jalen Duren", "Basketball"), player("Luka Doncic", "Basketball"), player("Josh Allen", "Football"), player("Aidan Hutchinson", "Football"), player("Barry Sanders", "Football", "Score", 1989), player("Ken Griffey Jr.", "Baseball", "Upper Deck", 1989), player("Shohei Ohtani", "Baseball", "Topps Chrome", 2018)];

function fill(user: User, s: Show, booth: string, cards: Card[], location: CardLocation = "on_floor"): Record<string, number> {
  const reg = registerForShow(user.id, s.id, booth);
  const ids = saveImport(user.id, "generic", cards.map((c) => imported({ dedupe_key: `${s.id}:${c.name}:${c.set_name}:${c.grade ?? ""}`, ...c }))).cardIds;
  addCardsToCase(user.id, s.id, ids, location);
  return Object.fromEntries(getCase(reg.id).map((c) => [c.name, c.show_card_id]));
}
const makeShow = (name: string, from: number) => createShow(organizer.id, { name, venue: "Hall", city: "Detroit", region: "MI", timezone: ZONE, starts_on: plus(from), ends_on: plus(from + 1), description: "" } as Parameters<typeof createShow>[1]);
/** A whole round by somebody with this taste. */
function round(showId: number, viewer: number | null, likes: (c: TasteCard) => boolean): AnswerRef[] {
  const { deck, least, most } = warmUpDeck(showId, viewer);
  const l = new Learner(deck);
  while (l.answers.length < most) {
    const c = l.next(deck, l.answers.length >= least);
    if (!c) break;
    l.answer(c, likes(c));
  }
  return l.answers.map((a) => ({ id: a.card.id, liked: a.liked }));
}
const oldHolo = (c: TasteCard) => traitsOf(c).era[0]?.key === "era:pokemon:old";
let at: Record<string, number>;

beforeEach(() => {
  freshDb();
  organizer = makeUser("Olive"); fan = makeUser("Fern"); vault = makeUser("Vault"); hoops = makeUser("Hoops");
  show = makeShow("Big Show", 0);
  at = { ...fill(vault, show, "A1", VAULT), ...fill(hoops, show, "C5", HOOPS) };
});

describe("the deck", () => {
  it("has what can be looked at here, and never the person's own cards", () => {
    setStatus(vault.id, at.Mewtwo, "sold");
    const names = (viewer: number | null) => warmUpDeck(show.id, viewer).deck.map((c) => c.name);
    expect(names(null)).toHaveLength(VAULT.length + HOOPS.length - 1);
    expect(names(null)).not.toContain("Mewtwo");
    expect(names(vault.id)).not.toContain("Charizard");
  });
  it("leaves out what stays at home", () => {
    const other = makeUser("Home");
    fill(other, show, "D1", [holo("Zapdos")], "off_site");
    expect(warmUpDeck(show.id, null).deck.map((c) => c.name)).not.toContain("Zapdos");
  });
  it("shortens for a cold show, and does not play with next to nothing", () => {
    const cold = makeShow("Cold", 5);
    expect(warmUpDeck(cold.id, null)).toMatchObject({ most: 0, different: 0 });
    expect(canWarmUp(cold)).toBe(false);
    fill(vault, cold, "1", VAULT.slice(0, 6));
    const w = warmUpDeck(cold.id, null);
    expect(w.different).toBe(6);
    expect(w.most).toBeGreaterThan(0);
    expect(w.most).toBeLessThan(6);
    expect(canWarmUp(cold)).toBe(true);
  });
  it("sends people to the show that is on, not to one that is over or empty", () => {
    expect(warmUpShow()?.id).toBe(show.id);
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(plus(-5), plus(-4), show.id);
    makeShow("Empty", 2);
    expect(warmUpShow()).toBeNull();
  });
});

describe("what is kept in memory", () => {
  const names = () => warmUpDeck(show.id, null).deck.map((c) => c.name);
  it("never shows a card that is gone, and shows a new one at once", () => {
    const yes = readAnswers([{ id: at.Charizard, liked: true }, { id: at.Blastoise, liked: true }, { id: at.Gengar, liked: true }, { id: at["Josh Allen"], liked: false }]);
    const walk = () => warmUpResult(yes, show.id, null).booths.flatMap((b) => b.cards.map((c) => c.card.name));
    expect(names()).toContain("Charizard");
    expect(walk()).toContain("Charizard");
    const { likely } = warmUpResult(yes, show.id, null);
    setStatus(vault.id, at.Charizard, "sold");
    expect(names()).not.toContain("Charizard");
    expect(walk()).not.toContain("Charizard");
    expect(warmUpResult(yes, show.id, null).likely).toBe(likely - 1);
    expect(searchShowByTaste(yes, show.id, { limit: 100 }).entries.at(-1)!.name).toBe("Charizard");
    removeFromCase(vault.id, at.Mewtwo);
    expect(names()).not.toContain("Mewtwo");
    setLocation(vault.id, at.Blastoise, "off_site");
    expect(names()).not.toContain("Blastoise");
    setStatus(vault.id, at.Charizard, "available");
    fill(makeUser("Late"), show, "Z9", [holo("Venusaur")]);
    expect(names()).toEqual(expect.arrayContaining(["Charizard", "Venusaur"]));
  });
  it("follows a card that is corrected, a vendor who leaves and a photo that is taken down", () => {
    names();
    const card = getCase(getRegistration(vault.id, show.id)!.id).find((c) => c.name === "Lugia")!;
    getDb().prepare("UPDATE cards SET updated_at = '2000-01-01T00:00:00.000Z', image_url = 'https://example.com/a.jpg' WHERE id = ?").run(card.id);
    names();
    updateCard(vault.id, card.id, { name: "Ho-Oh" });
    expect(names()).toContain("Ho-Oh");
    expect(names()).not.toContain("Lugia");
    getDb().prepare("UPDATE cards SET image_url = '' WHERE id = ?").run(card.id);
    expect(warmUpDeck(show.id, null).deck.find((c) => c.name === "Ho-Oh")!.image_url).toBe("");
    leaveShow(hoops.id, show.id);
    expect(names().sort()).toEqual([...VAULT.map((c) => c.name).filter((n) => n !== "Lugia"), "Ho-Oh"].sort());
  });
  it("finds by a want exactly what is here while the statistics lag behind", () => {
    fill(makeUser("Bulk"), show, "D1", Array.from({ length: 400 }, (_, i) => holo(`Filler${i}`)));
    const room = () => roomOf(show.id);
    const index = room().index();
    const find = () => room().find({ user_id: fan.id, query: "gengar", form: "any", min_grade: null }).map((c) => c.name).sort();
    expect(find()).toEqual(["Gengar", "Gengar VMAX"]);
    setStatus(vault.id, at.Gengar, "sold");
    fill(makeUser("Late"), show, "Z9", [holo("Gengar", "Gym Heroes")]);
    expect(room().index()).toBe(index); // two in four hundred: not made again
    expect(find()).toEqual(["Gengar", "Gengar VMAX"]);
    expect(room().all.get(at.Gengar)!.status).toBe("sold");
    // The same objects for as long as nothing changes, new prices soon after.
    const [first] = room().here;
    getDb().prepare("UPDATE cards SET source = 'collectr', market_cents = 123400 WHERE id = ?").run(first.card_id);
    expect(room().here[0]).toBe(first);
    expect(roomOf(show.id, Date.now() + 6_000).here[0].cents).toBe(123400);
  });
  it("is for a few shows only", () => {
    const first = roomOf(show.id);
    expect(roomOf(show.id)).toBe(first);
    getDb().prepare("UPDATE shows SET created_at = '2020-01-01T00:00:00.000Z'").run(); // Five new ones a day is the most.
    for (let i = 0; i < 5; i++) { const s = makeShow(`Other ${i}`, 3); fill(makeUser(`V${i}`), s, "1", [holo("Zapdos")]); roomOf(s.id); }
    expect(roomOf(show.id)).not.toBe(first);
  });
});

describe("keeping answers", () => {
  it("keeps them for one person, and a second round at the show replaces the first", () => {
    saveRound(fan.id, show.id, [{ id: at.Charizard, liked: true }, { id: at["Luka Doncic"], liked: false }]);
    expect(getTaste(fan.id).map((a) => [a.card.name, a.liked])).toEqual([["Charizard", true], ["Luka Doncic", false]]);
    expect(getTaste(vault.id)).toEqual([]);
    saveRound(fan.id, show.id, [{ id: at.Gengar, liked: true }]);
    expect(getTaste(fan.id).map((a) => a.card.name)).toEqual(["Gengar"]);
  });
  it("takes only cards of that show, and not after it is over", () => {
    const next = makeShow("Next", 9);
    const there = fill(vault, next, "2", [holo("Zapdos")]);
    saveRound(fan.id, show.id, [{ id: there.Zapdos, liked: true }, { id: at.Charizard, liked: true }, { id: 999_999, liked: true }]);
    expect(getTaste(fan.id).map((a) => a.card.name)).toEqual(["Charizard"]);
    expect(() => saveRound(fan.id, show.id, [{ id: there.Zapdos, liked: true }])).toThrow(/left their cases/);
    expect(getTaste(fan.id)).toHaveLength(1);
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(plus(-5), plus(-4), show.id);
    expect(() => saveRound(fan.id, show.id, [{ id: at.Charizard, liked: true }])).toThrow(/over/);
  });
  it("still means something when the card has left its case", () => {
    saveRound(fan.id, show.id, [{ id: at.Charizard, liked: true }]);
    removeFromCase(vault.id, at.Charizard);
    expect(getTaste(fan.id)[0].card).toMatchObject({ name: "Charizard", set_name: "Base Set", year: 1999 });
  });
  it("does not mistake another card for it when the number is used again", () => {
    saveRound(fan.id, show.id, [{ id: at["Shohei Ohtani"], liked: true }]);
    getDb().prepare("UPDATE taste_answers SET show_card_id = ? WHERE user_id = ?").run(at["Josh Allen"], fan.id);
    expect(warmUpResult(getTaste(fan.id), show.id, fan.id).booths).toEqual([]);
  });
  it("comes along from the phone at sign-up, once each, with the newest winning", () => {
    saveRound(fan.id, show.id, [{ id: at.Charizard, liked: false }, { id: at.Gengar, liked: true }]);
    const phone = [{ id: at.Charizard, liked: true }, { id: at.Lugia, liked: false }, { id: 424_242, liked: true }, { id: at.Lugia, liked: true }];
    expect(carryTaste(fan.id, phone)).toBe(2);
    expect(carryTaste(fan.id, phone)).toBe(2);
    expect(Object.fromEntries(getTaste(fan.id).map((a) => [a.card.name, a.liked]))).toEqual({ Gengar: true, Charizard: true, Lugia: true });
    expect(carryTaste(fan.id, [])).toBe(0);
  });
  it("keeps no more than a few rounds", () => {
    const row = getDb().prepare("INSERT INTO taste_answers (user_id, show_card_id, show_id, liked, card, at) VALUES (?, ?, NULL, 1, '{}', '')");
    for (let i = 0; i < 80; i++) row.run(fan.id, 10_000 + i);
    saveRound(fan.id, show.id, [{ id: at.Charizard, liked: true }]);
    const kept = getDb().prepare("SELECT show_card_id FROM taste_answers WHERE user_id = ? ORDER BY id").pluck().all(fan.id) as number[];
    expect(kept).toHaveLength(MAX_ANSWERS);
    expect(kept.at(-1)).toBe(at.Charizard);
  });
  it("forgets one, or everything, and only their own", () => {
    for (const u of [fan, hoops]) saveRound(u.id, show.id, [{ id: at.Charizard, liked: true }, { id: at.Gengar, liked: true }]);
    forgetAnswer(fan.id, at.Charizard);
    expect(getTaste(fan.id).map((a) => a.card.name)).toEqual(["Gengar"]);
    forgetTaste(fan.id);
    expect(getTaste(fan.id)).toEqual([]);
    expect(tasteOf(getTaste(fan.id))).toBeNull();
    expect(getTaste(hoops.id)).toHaveLength(2);
  });
  it("goes with the account", () => {
    saveRound(fan.id, show.id, [{ id: at.Charizard, liked: true }]);
    getDb().prepare("DELETE FROM users WHERE id = ?").run(fan.id);
    expect(getDb().prepare("SELECT COUNT(*) FROM taste_answers").pluck().get()).toBe(0);
  });
  it("tells vendors nothing", () => {
    const before = [vault, hoops].map((v) => listNotifications(v.id).length);
    saveRound(fan.id, show.id, round(show.id, fan.id, oldHolo));
    warmUpResult(getTaste(fan.id), show.id, fan.id);
    expect([vault, hoops].map((v) => listNotifications(v.id).length)).toEqual(before);
    expect(hasNoWants(fan.id)).toBe(true);
  });
});

describe("the result", () => {
  it("walks to the booths that have their kind, and to no other", () => {
    const r = warmUpResult(readAnswers(round(show.id, null, oldHolo)), show.id, null);
    expect(r.portrait.kind).toBe("clear");
    expect(r.portrait.title).toMatch(/vintage/i);
    expect(r.booths.map((b) => b.vendor_name)).toEqual(["Vault"]);
    expect(r.booths[0].cards).toHaveLength(3);
    for (const c of r.booths[0].cards) expect(VAULT.slice(0, 6).map((v) => v.name)).toContain(c.card.name);
  });
  it("numbers the stops in walking order when there is a map", () => {
    const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
    saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
    const r = warmUpResult(readAnswers([{ id: at.Charizard, liked: true }, { id: at["Jalen Duren"], liked: true }]), show.id, null);
    expect(r.booths.map((b) => b.number)).toEqual([1, 2]);
    expect(r.walking).toBeGreaterThan(0);
    expect(r.booths.every((b) => b.directions.length > 0)).toBe(true);
  });
  it("respects a no, and never sends anybody to a sold card or their own booth", () => {
    const likes = round(show.id, null, oldHolo);
    setStatus(vault.id, likes.find((a) => a.liked)!.id, "sold");
    const gone = likes.find((a) => a.liked)!.id;
    const r = warmUpResult(readAnswers(likes), show.id, null);
    const on = r.booths.flatMap((b) => b.cards.map((c) => c.card.show_card_id));
    expect(on).not.toContain(gone);
    for (const a of likes.filter((x) => !x.liked)) expect(on).not.toContain(a.id);
    expect(warmUpResult(readAnswers(likes), show.id, vault.id).booths).toEqual([]);
  });
  it("names personal collection only when they said yes to that very card", () => {
    fill(makeUser("Shy"), show, "E3", [{ ...holo("Zapdos", "Fossil"), intent: "pc" }]);
    const zapdos = getDb().prepare("SELECT sc.id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.name = 'Zapdos'").pluck().get() as number;
    const others = [at.Charizard, at.Blastoise, at.Gengar].map((id) => ({ id, liked: true })), no = [at["Luka Doncic"], at["Rayquaza VMAX"]].map((id) => ({ id, liked: false }));
    const names = (refs: AnswerRef[]) => warmUpResult(readAnswers(refs), show.id, null).booths.map((b) => b.vendor_name);
    expect(names([...others, ...no])).not.toContain("Shy");
    expect(names([...others, ...no, { id: zapdos, liked: true }])).toContain("Shy");
  });
  it("offers names they were not shown after a round without a yes", () => {
    const r = warmUpResult(readAnswers([at.Charizard, at.Gengar].map((id) => ({ id, liked: false }))), show.id, null);
    expect(r.portrait.kind).toBe("none");
    expect(r.booths).toEqual([]);
    expect(r.others.length).toBeGreaterThan(3);
    expect(r.others.map((o) => o.name)).not.toContain("Charizard");
  });
  it("suggests wants that find something, and says which are on the list already", () => {
    const refs = round(show.id, fan.id, (c) => traitsOf(c).who[0]?.key === "gengar" || oldHolo(c));
    const first = warmUpResult(readAnswers(refs), show.id, fan.id).ideas;
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThanOrEqual(3);
    for (const i of first) { expect(i.matches).toBeGreaterThan(0); expect(i.have).toBe(false); }
    createWant(fan.id, { query: first[0].query, form: first[0].form });
    const then = warmUpResult(readAnswers(refs), show.id, fan.id).ideas;
    expect(then[0]).toMatchObject({ query: first[0].query, have: true });
    // Somebody else's list says nothing about it.
    expect(warmUpResult(readAnswers(refs), show.id, hoops.id).ideas[0].have).toBe(false);
  });
  it("does not suggest what a want in other words finds already", () => {
    const refs = [{ id: at.Charizard, liked: true }, { id: at["Luka Doncic"], liked: false }];
    const first = warmUpResult(readAnswers(refs), show.id, fan.id).ideas;
    expect(first).toHaveLength(1);
    createWant(fan.id, { query: "charizard" });
    // "charizard base set" would add nothing to it. What is left is only the want they have.
    expect(first[0].query).toBe("charizard base set");
    expect(warmUpResult(readAnswers(refs), show.id, fan.id).ideas.map((i) => [i.query, i.have])).toEqual([["charizard", true]]);
  });
});

describe("their kind first", () => {
  it("hides nothing: the same cards, page by page, in another order", () => {
    setStatus(vault.id, at.Dragonite, "sold");
    const taste = readAnswers(round(show.id, null, oldHolo));
    const all = searchShow(show.id, { limit: 100 }).map((e) => e.show_card_id).sort();
    const pages = [0, 5, 10, 15].flatMap((offset) => searchShowByTaste(taste, show.id, { limit: 5, offset }).entries);
    expect(pages.map((e) => e.show_card_id).sort()).toEqual(all);
    expect(searchShowByTaste(taste, show.id).total).toBe(all.length);
    expect(VAULT.slice(0, 6).map((v) => v.name)).toContain(pages[0].name);
    // What is gone stays last, whoever likes it.
    expect(pages.at(-1)!.name).toBe("Dragonite");
  });
  it("keeps to the search it is given", () => {
    const taste = readAnswers(round(show.id, null, oldHolo));
    const r = searchShowByTaste(taste, show.id, { category: "Football" });
    expect(r.entries.map((e) => e.name).sort()).toEqual(["Aidan Hutchinson", "Barry Sanders", "Josh Allen"]);
  });
  it("picks at most three of theirs at one booth, and nothing without a yes", () => {
    const taste = readAnswers(round(show.id, null, oldHolo));
    const reg = (u: User) => getRegistration(u.id, show.id)!.id;
    expect(tasteAtBooth(taste, show.id, reg(vault), fan.id)).toHaveLength(3);
    expect(tasteAtBooth(taste, show.id, reg(hoops), fan.id)).toEqual([]);
    expect(tasteAtBooth(taste.map((a) => ({ ...a, liked: false })), show.id, reg(vault), fan.id)).toEqual([]);
  });
});

describe("whose cards they said yes to", () => {
  it("names the vendors, the most first, by cards still to be had at this show", () => {
    const next = makeShow("Next Show", 30);
    const there = fill(vault, next, "Z9", [holo("Zapdos")]);
    const said = (ids: number[], liked = true) => readAnswers(ids.map((id) => ({ id, liked })));
    expect(boothsLiked([], show.id)).toEqual([]);
    expect(boothsLiked(said([at.Charizard], false), show.id)).toEqual([]);
    const yes = said([at["Luka Doncic"], at.Charizard, at.Gengar, there.Zapdos]);
    const [v, h] = [vault, hoops].map((u) => getRegistration(u.id, show.id)!.id);
    expect(boothsLiked(yes, show.id)).toEqual([v, h]);
    setStatus(hoops.id, at["Luka Doncic"], "sold");
    setLocation(vault.id, at.Gengar, "off_site");
    expect(boothsLiked(yes, show.id)).toEqual([v]);
  });
});
