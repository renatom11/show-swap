// "Want to buy it?" and "I bought it": what a vendor may read about a card somebody holds out, and what one tap makes of it.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { offerFromCopy } from "@/lib/offered/copy";
import { FEWEST } from "@/lib/offered/few";
import { NONE, type OfferAnswer, type Shape } from "@/lib/offered/match";
import { FEW_EARLY, FEW_NOTE, likeWords, ownWords, sumUp } from "@/lib/offered/words";
import type { PocketShow } from "@/lib/pocket/format";
import { BOUGHT } from "@/lib/tables/line";
import type { Card, Show, User } from "@/lib/types";
import type { CardInput } from "./cards";
import { FEWEST_PEOPLE } from "./small-groups";
import {
  MAX_BOUGHT, addCardsToCase, blockPerson, createCard, createShow, createWant, getCase, getRegistration, joinHelp, helpOffer, listMyCards, listNotifications, myHelp, offeredCard, offeredLines, offersOpen, openHelp, quickView, recordAsk, registerForShow,
  requestReservation, saveQuick, searchShow, setLocation, setShowHours, setStatus, startMissing,
} from "./index";
import { freshDb, makeNewcomer, makeUser } from "./testkit";

const TZ = "America/Detroit", today = () => showToday(TZ), day = (n: number) => new Date(Date.parse(`${today()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const BASE = { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo" } satisfies CardInput;
let org: User, me: User, them: User, show: Show;
const make = (from = 0, to = from, name = "Expo") => createShow(org.id, { name, starts_on: day(from), ends_on: day(to), timezone: TZ });
const list = (u: User, card: Partial<CardInput> = {}, where: "on_floor" | "behind_case" | "off_site" = "on_floor", s = show): Card => { const c = createCard(u.id, { ...BASE, ...card }); addCardsToCase(u.id, s.id, [c.id], where); return c; };
let n = 0;
const wanting = (query: string, count: number, o: object = {}) => Array.from({ length: count }, () => { const u = makeUser(`W${++n}`); createWant(u.id, { query, show_id: show.id, ...o }); return u; });
const look = (text: string, o: { of?: number; shape?: Shape; helper?: boolean } = {}): OfferAnswer => offeredCard(me.id, show, { text, of: o.of ?? 0, shape: o.shape ?? null }, o.helper);
const alerts = (u: User) => listNotifications(u.id).map((x) => x.text);
const buy = (key: string, text: string, o: object = {}) => saveQuick(me.id, show.id, [{ key: `${BOUGHT}line${key}`, text, ...o }]);
const mine = () => searchShow(show.id).filter((e) => e.vendor_id === me.id);

beforeEach(() => {
  freshDb();
  [org, me, them] = ["Org", "Me", "Them"].map((x) => makeUser(x));
  show = make();
  registerForShow(me.id, show.id, "A1"); registerForShow(them.id, show.id, "B07");
});

describe("who looks for it", () => {
  it("a number from three people on; one, two and nobody read the same", () => {
    expect(FEWEST).toBe(FEWEST_PEOPLE);
    list(them);
    const nobody = look("charizard base set");
    wanting("charizard base", 2);
    const two = look("charizard base set");
    expect(two).toEqual(nobody);
    expect(sumUp(two)).toBe("Hardly anybody here has said that they look for it, and 1 other table has one.");
    wanting("charizard base", 1);
    expect(look("charizard base set").people).toBe(3);
    expect(sumUp(look("charizard base set"))).toBe("3 people here look for it, and 1 other table has one.");
  });
  it("the number is the card's, whatever shape is tapped, and of the shape it says no number", () => {
    list(them);
    wanting("charizard base", 2); wanting("charizard base", 4, { form: "graded", min_grade: 8 }); wanting("charizard base psa 9", 1);
    const raw = look("charizard base set lp"), eight = look("charizard base set psa 8"), two = look("charizard base set psa 2");
    expect([raw, eight, two].map((a) => a.people)).toEqual([7, 7, 7]);
    expect([raw, eight, two].map((a) => a.like)).toEqual(["few", "some", "few"]);
    expect(look("charizard base set").like).toBe("");
    expect(likeWords(eight, { grader: "PSA", grade: "8", condition: "" })).toBe("At least 3 of them would take one in a slab, like this PSA 8.");
    expect(likeWords(raw, { grader: "", grade: "", condition: "LP" })).toBe("Fewer than 3 of them would take one that is not graded.");
  });
  it("neither the vendor's own wish, nor accounts made at the table, nor a block moves it", () => {
    list(them);
    createWant(me.id, { query: "charizard base" });
    for (let i = 0; i < 4; i++) createWant(makeNewcomer().id, { query: "charizard base" });
    expect(look("charizard base set").people).toBe(0);
    const three = wanting("charizard base", 3);
    blockPerson(me.id, three[0].id);
    expect(look("charizard base set").people).toBe(3);
  });
  it("counts nothing as asked for: a card that is offered is nobody's wish", () => {
    for (let i = 0; i < 5; i++) look("lugia aquapolis");
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM show_asks").get()).toEqual({ n: 0 });
  });
  it("searches count too, and a card nobody has listed is still a card", () => {
    for (let i = 0; i < 4; i++) recordAsk({ showId: show.id, visit: `v${i}`, q: "lugia aquapolis" });
    const a = look("Lugia Aquapolis");
    expect(a).toMatchObject({ people: 4, tables: { n: 0 }, card: { of: 0, name: "Lugia Aquapolis" }, market: null });
    expect(sumUp(a)).toBe("4 people here look for it, and no other table lists one.");
    expect(sumUp(look("erika gym heroes"))).toBe("Hardly anybody here has said that they look for it, and no other table lists one.");
    expect(FEW_NOTE).not.toMatch(/\b[12]\b|good|bad|deal|pay/i);
  });
  it("ten cards on one line are not counted together", () => {
    wanting("pikachu jungle", 3);
    expect(look("one two three four five six seven eight nine ten pikachu jungle").people).toBe(0);
  });
  it("the next show they have a table at, and only that", () => {
    list(them);
    const later = make(30, 31, "Later"), sooner = make(10, 11, "Sooner");
    expect(look("charizard base set").next).toBeNull();
    registerForShow(me.id, later.id, "1"); registerForShow(me.id, sooner.id, "1");
    wanting("charizard base", 3, { show_id: sooner.id });
    expect(look("charizard base set").next).toEqual({ name: "Sooner", people: 3 });
  });
});

describe("which card, and who has it", () => {
  it("one printing is that one, several are asked about, and a lone word is never taken for a card", () => {
    list(them); const b = list(them, { variant: "1st Edition Holo" });
    const several = look("charizard base set");
    expect(several.card).toBeNull();
    expect(several.picks.map((p) => p.line)).toEqual(["1999 Base Set · #4/102 · Holo", "1999 Base Set · #4/102 · 1st Edition Holo"]);
    const id = getCase(getRegistration(them.id, show.id)!.id).find((e) => e.id === b.id)!.show_card_id;
    expect(look("charizard base set", { of: id })).toMatchObject({ card: { of: id }, tables: { n: 1 } });
    expect(look("charizard base set", { of: NONE })).toMatchObject({ card: { of: 0, name: "Charizard Base Set" }, tables: { n: 0 } });
    list(them, { name: "Umbreon VMAX", set_name: "Evolving Skies", card_number: "215/203", year: 2021, variant: "" });
    expect(look("umbreon").picks).toHaveLength(1);
    expect(look("umbreon vmax").card).toMatchObject({ name: "Umbreon VMAX" });
  });
  it("counts tables and not cards, names three, and leaves out what cannot be had here", () => {
    list(them, { grader: "PSA", grade: "9" }); list(them, { condition: "LP" });
    const others = ["C1", "C2", "C3", "C4", "C5"].map((booth) => { const u = makeUser(booth); registerForShow(u.id, show.id, booth); return u; });
    list(others[0], { condition: "NM" }); list(others[1], {}, "off_site"); list(others[2], { intent: "pc" });
    const sold = list(others[3]); setStatus(others[3].id, getCase(getRegistration(others[3].id, show.id)!.id).find((e) => e.id === sold.id)!.show_card_id, "sold");
    const held = list(others[4]); setStatus(others[4].id, getCase(getRegistration(others[4].id, show.id)!.id).find((e) => e.id === held.id)!.show_card_id, "reserved");
    const a = look("charizard base set");
    expect(a.tables.n).toBe(3);
    expect(a.tables.list.map((t) => [t.booth, t.shape, t.held])).toEqual([["B07", "PSA 9", false], ["C1", "NM", false], ["C5", "", true]]);
    blockPerson(me.id, others[0].id);
    expect(look("charizard base set").tables.n).toBe(2);
  });
  it("says what they have themselves, and where", () => {
    list(me, { grader: "PSA", grade: "8" }, "behind_case"); createCard(me.id, { ...BASE, condition: "NM" });
    const a = look("charizard base set");
    expect(a.tables.n).toBe(0);
    expect(ownWords(a.own)).toBe("You have 2: PSA 8, behind your case; NM, not in this case.");
    expect(ownWords(a.own, () => "White box: row 2")).toContain("PSA 8, White box: row 2");
  });
  it("shows the reference of a copy like it, or says whose it is", () => {
    const nine = list(them, { grader: "PSA", grade: "9" });
    const put = (id: number, cents: number) => {
      const key = JSON.stringify(["charizard", "pokemon", "base set", "4/102", 1999, "holo", "", "psa", "9"]);
      getDb().prepare("INSERT INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at) VALUES (?, 'ebay', 'hit', ?, ?)").run(id, key, new Date().toISOString());
      getDb().prepare("INSERT INTO card_prices (card_id, source, cents, basis, url, fetched_at) VALUES (?, 'ebay', ?, 'Median of 14 listings', '', ?)").run(id, cents, new Date().toISOString());
    };
    put(nine.id, 90000);
    expect(look("charizard base set psa 9").market).toMatchObject({ for: "", quotes: [{ cents: 90000, source: "ebay" }] });
    expect(look("charizard base set lp").market).toMatchObject({ for: "PSA 9" });
    expect(look("charizard base set psa 9").links.length).toBeGreaterThan(0);
  });
  it("only for a table at a show that is not over", () => {
    expect(() => offeredCard(org.id, show, { text: "lugia", of: 0, shape: null })).toThrow("not a vendor");
    const past = make(-3); registerForShow(me.id, past.id, "1");
    expect(() => offeredCard(me.id, past, { text: "lugia", of: 0, shape: null })).toThrow("over");
  });
  it("a copy on the phone answers the same but for people", () => {
    list(them, { grader: "PSA", grade: "9" });
    const live = look("charizard base set"), e = searchShow(show.id)[0];
    const copy = { show: {}, vendors: [], map: null, cards: [{ ...e, booth: "B07", value: null, lot: 0 }] } as unknown as PocketShow;
    const saved = offerFromCopy(copy, getRegistration(me.id, show.id)!.id, { text: "charizard base set", of: 0, shape: null });
    expect(saved).toMatchObject({ card: live.card, tables: live.tables, people: null });
    expect(sumUp(saved)).toBe("1 other table has one.");
    expect(offerFromCopy(copy, 0, { text: "charizard base set", of: 0, shape: null }, [e.show_vendor_id]).tables.n).toBe(0);
  });
  it("a line for each card somebody asks about before they come over", () => {
    list(them); wanting("charizard base", 3);
    const [a, b] = offeredLines(me.id, show, [{ ...BASE, grader: "", grade: "", condition: "NM" }, { ...BASE, name: "Mew", card_number: "8", grader: "", grade: "", condition: "" }]);
    expect(a).toMatchObject({ people: 3, tables: { n: 1 } });
    expect(b).toMatchObject({ people: 0, tables: { n: 0 } });
  });
  it("a helper reads who has it and how many look, and no value, no other show and nothing from home", () => {
    const sam = makeUser("Sam");
    openHelp(me.id, show.id); joinHelp(sam.id, show.id, myHelp(me.id, show.id)!.code!.code);
    list(them); createCard(me.id, { ...BASE }); wanting("charizard base", 3);
    const later = make(10); registerForShow(me.id, later.id, "1");
    expect(helpOffer(sam.id, show.id, { text: "charizard base set", of: 0, shape: null })).toMatchObject({ people: 3, tables: { n: 1 }, own: [], market: null, links: [], next: null });
    expect(() => helpOffer(them.id, show.id, { text: "charizard base set", of: 0, shape: null })).toThrow("not helping");
  });
});

describe("I bought it", () => {
  it("is in the collection, in the case and in the search at once, with everything that is printed on it", () => {
    const theirs = list(them, { grader: "PSA", grade: "9", cert_number: "11112222" }), of = searchShow(show.id)[0].show_card_id;
    const [fan] = wanting("charizard base", 1);
    expect(alerts(fan)).toHaveLength(0);
    expect(buy("1", "Charizard 1999 Base Set #4/102 Holo", { of, condition: "LP" }).lines).toEqual({ "b-line1": {} });
    expect(mine()).toMatchObject([{ ...BASE, condition: "LP", grader: "", grade: "", cert_number: "", location: "on_floor", status: "available" }]);
    expect(mine()[0].id).not.toBe(theirs.id);
    expect(alerts(fan)).toHaveLength(1);
    expect(alerts(fan)[0]).toContain("booth A1");
  });
  it("is one card, however often it is sent, and one alert", () => {
    const [fan] = wanting("lugia aquapolis", 1);
    for (let i = 0; i < 3; i++) buy("1", "Lugia Aquapolis PSA 7");
    expect(mine()).toHaveLength(1);
    expect(mine()[0]).toMatchObject({ grader: "PSA", grade: "7" });
    expect(alerts(fan)).toHaveLength(1);
  });
  it("goes behind the case and back, and a line that is sent again does not move a card", () => {
    buy("1", "Lugia Aquapolis", { behind: true });
    expect(mine()[0].location).toBe("behind_case");
    buy("1", "Lugia Aquapolis", { behind: false });
    expect(mine()[0].location).toBe("on_floor");
    setLocation(me.id, mine()[0].show_card_id, "behind_case");
    buy("2", "Mew"); buy("1", "Lugia Aquapolis");
    expect(mine().find((c) => c.name.startsWith("Lugia"))!.location).toBe("behind_case");
  });
  it("can be undone, also before it arrived, but not under somebody's hold", () => {
    buy("1", "Lugia Aquapolis"); buy("1", "Lugia Aquapolis", { gone: true });
    expect([mine(), listMyCards(me.id)]).toEqual([[], []]);
    buy("2", "Mew", { gone: true }); buy("2", "Mew");
    expect(mine()).toEqual([]);
    buy("3", "Snorlax Jungle");
    requestReservation(them.id, mine()[0].show_card_id, "");
    setStatus(me.id, mine()[0].show_card_id, "reserved");
    expect(buy("3", "Snorlax Jungle", { gone: true }).lines["b-line3"].error).toMatch(/hold/);
    expect(mine()).toHaveLength(1);
  });
  it("a number that is another listing by now does not decide which card it is", () => {
    list(them, { name: "Blastoise", card_number: "2/102" });
    buy("1", "Charizard Base Set", { of: searchShow(show.id)[0].show_card_id });
    expect(mine()[0]).toMatchObject({ name: "Charizard", set_name: "Base Set" });
  });
  it("a stack of forty is no forty alerts, and has nothing to do with the forty of the quick table", () => {
    const [fan] = wanting("charizard", 1), [exact] = wanting("umbreon", 1);
    list(them, { name: "Mew", card_number: "151/165", set_name: "151", variant: "" });
    const before = alerts(fan).length;
    for (let i = 0; i < 41; i++) expect(buy(`s${i}`, `${i === 39 ? "Umbreon" : "Charizard"} card ${i} Pokemon`).lines[`b-lines${i}`]).toEqual({});
    expect(mine()).toHaveLength(41);
    expect(alerts(fan).length - before).toBeLessThanOrEqual(6);
    expect(alerts(fan)[0]).toContain("More cards that match");
    expect(alerts(exact)).toHaveLength(1);
    expect(saveQuick(me.id, show.id, [{ key: "line-1", text: "Lugia" }]).lines["line-1"]).toEqual({});
    expect(quickView(me.id, show, getRegistration(me.id, show.id)!).lines.map((l) => l.key)).toEqual(["line-1"]);
    expect(MAX_BOUGHT).toBeGreaterThan(300);
  });
  it("a slab: a notice comes first, their own is not doubled, and one that was sold and bought back is a new card", () => {
    const lost = createCard(them.id, { ...BASE, grader: "PSA", grade: "9", cert_number: "55556666" });
    getDb().prepare("UPDATE cards SET created_at = ? WHERE id = ?").run(new Date(Date.now() - 60 * 86_400_000).toISOString(), lost.id);
    startMissing(them.id, lost.id, { last_on: today(), show_id: show.id });
    expect(buy("1", "Charizard Base Set PSA 9", { cert: "55556666", grader: "PSA" }).lines["b-line1"].error).toMatch(/notice/);
    expect(mine()).toEqual([]);
    list(me, { grader: "PSA", grade: "8", cert_number: "77778888" });
    expect(buy("2", "Charizard Base Set PSA 8", { cert: "77778888" }).lines["b-line2"].error).toMatch(/already/);
    setStatus(me.id, mine()[0].show_card_id, "sold");
    expect(buy("3", "Charizard Base Set PSA 8", { cert: "77778888" }).lines["b-line3"]).toEqual({});
    expect(mine().filter((e) => e.status === "available")).toHaveLength(1);
  });
  it("keeps no price and nobody's name", () => {
    expect(buy("1", "Lugia Aquapolis $40").lines["b-line1"].error).toMatch(/price/);
    buy("2", "Lugia Aquapolis");
    expect(JSON.stringify(getDb().prepare("SELECT * FROM quick_tables").all())).not.toMatch(/40|Lugia/);
  });
});

describe("before the doors", () => {
  const at = (s: Show, time: string, d = s.starts_on) => new Date(`${d}T${time}:00-05:00`);
  beforeEach(() => {
    show = createShow(org.id, { name: "Winter Expo", starts_on: "2027-01-16", ends_on: "2027-01-17", timezone: TZ });
    setShowHours(org.id, show.id, [{ opens: 600, closes: 1020 }, { opens: 600, closes: 960 }]);
    registerForShow(me.id, show.id, "A1"); registerForShow(them.id, show.id, "B07");
  });
  it("is open from the day before, and not in the weeks before or after the end", () => {
    const open = (time: string, d: string) => offersOpen(show, at(show, time, d));
    expect([open("12:00", "2027-01-10"), open("23:59", "2027-01-14"), open("00:01", "2027-01-15"), open("08:00", "2027-01-16"), open("20:00", "2027-01-17"), open("00:01", "2027-01-18")]).toEqual([false, false, true, true, true, false]);
  });
  it("speaks of people who are coming until the doors have opened for the first time", () => {
    const ask = (when: Date) => offeredCard(me.id, show, { text: "charizard base set", of: 0, shape: null }, false, when);
    list(them);
    const none = ask(at(show, "15:00", "2027-01-15"));
    expect(sumUp(none)).toBe("Hardly anybody who is coming has said that they look for it, and 1 other table has one.");
    expect(none.early).toBe(true);
    wanting("charizard base", 3);
    expect(sumUp(ask(at(show, "15:00", "2027-01-15")))).toBe("3 people who are coming look for it, and 1 other table has one.");
    expect(sumUp(ask(at(show, "09:30")))).toContain("who are coming");
    expect(sumUp(ask(at(show, "10:30")))).toContain("3 people here look for it");
    expect(sumUp(ask(at(show, "08:00", "2027-01-17")))).toContain("people here");
    expect(FEW_EARLY).not.toMatch(/hall/);
  });
  it("whoever looks for a card that is bought then hears that it will be there, not that it is", () => {
    show = make(1);
    registerForShow(me.id, show.id, "A1");
    const [fan] = wanting("lugia aquapolis", 1);
    expect(buy("1", "Lugia Aquapolis").lines["b-line1"]).toEqual({});
    expect(alerts(fan)).toHaveLength(1);
    expect(alerts(fan)[0]).toMatch(/will be at Expo/);
    for (let i = 0; i < 9; i++) buy(`x${i}`, `Lugia Aquapolis ${i}`);
    expect(alerts(fan).join(" ")).not.toMatch(/ is at | now /);
  });
});
