import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import type { CardLocation, Show, User } from "@/lib/types";
import {
  addCardsToCase, bringToNext, bulkUpdateCase, confirmReservation, createShow, createWant, finishStop, getCase, getOverlap, getRegistration, getWalk, recordAsk, registerForShow,
  requestBring, requestReservation, saveImport, saveShowMap, setLocation, setStatus, setWantPaused, shoppingList, showRecap, showTable, startSet, stampCode, stampWithCode, updateSet, walkToBuy,
} from ".";
import { MIN_PEOPLE, pullOf, type Wish } from "./demand";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit";
const today = () => showToday(ZONE);
const plus = (n: number) => new Date(Date.parse(`${today()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
type Over = Partial<Parameters<typeof imported>[0]>;

let organizer: User, me: User;
let room: Show, next: Show;

function own(user: User, cards: [name: string, over?: Over][], intent = "for_sale"): number[] {
  const { cardIds } = saveImport(user.id, "generic", cards.map(([name, over]) => imported({ name, dedupe_key: `${name}${JSON.stringify(over ?? {})}`, intent, ...over } as Parameters<typeof imported>[0])));
  return cardIds;
}
function vendor(name: string, show: Show, booth: string, cards: [name: string, over?: Over][], location: CardLocation = "on_floor", intent = "for_sale") {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  const ids = own(user, cards, intent);
  addCardsToCase(user.id, show.id, ids, location);
  const entries = getCase(getRegistration(user.id, show.id)!.id);
  return { user, ids, sc: Object.fromEntries(entries.map((e) => [e.name, e.show_card_id])) as Record<string, number> };
}
/** People coming to a show who want this. */
const crowd = (n: number, query: string, show = next) => Array.from({ length: n }, (_, i) => {
  const u = makeUser(`Fan ${i}`);
  createWant(u.id, { query, show_id: show.id });
  return u;
});
const search = (n: number, q: string, show = next, from = 0) => { for (let i = 0; i < n; i++) recordAsk({ showId: show.id, visit: `v${from + i}`, q }); };
const list = () => shoppingList(me.id, room.id);
const names = () => list().buy.map((f) => [f.pick.card.name, f.people]);

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org");
  me = makeUser("Me");
  room = createShow(organizer.id, { name: "Today Show", starts_on: today(), ends_on: plus(1), timezone: ZONE });
  next = createShow(organizer.id, { name: "Next Show", starts_on: plus(20), ends_on: plus(21), timezone: ZONE });
  registerForShow(me.id, room.id, "A1");
  registerForShow(me.id, next.id, "Z9");
});

describe("what to buy", () => {
  it("lists what three people at the next show want and no case there has", () => {
    vendor("Pulls", room, "B7", [["Umbreon"], ["Pidgey"], ["Snorlax"]]);
    crowd(2, "umbreon");
    crowd(2, "snorlax");
    expect(names()).toEqual([]);
    crowd(1, "umbreon");
    const [f] = list().buy;
    expect(f).toMatchObject({ people: 3, ways: ["want"], pick: { card: { name: "Umbreon", booth: "B7" } } });
    expect(list().buy).toHaveLength(1);
    // The next show gets one. For the people it answers, the demand is met.
    vendor("There", next, "C1", [["Umbreon"]]);
    expect(names()).toEqual([]);
  });

  it("does not take a personal collection card or one left at home for an answer, and never sends anyone to buy one", () => {
    crowd(3, "umbreon");
    vendor("Keeper", next, "C1", [["Umbreon"]], "on_floor", "pc");
    vendor("Homebody", next, "C2", [["Umbreon"]], "off_site");
    expect(names()).toEqual([]);
    vendor("PC", room, "B1", [["Umbreon"]], "on_floor", "pc");
    vendor("Away", room, "B2", [["Umbreon"]], "off_site");
    expect(names()).toEqual([]);
    const { user, sc } = vendor("Real", room, "B3", [["Umbreon"]], "behind_case");
    expect(names()).toEqual([["Umbreon", 3]]);
    // Held for somebody else, then held for me, then sold.
    const other = makeUser();
    const r = requestReservation(other.id, sc.Umbreon, "", "");
    confirmReservation(user.id, r.id);
    expect(names()).toEqual([]);
    setStatus(user.id, sc.Umbreon, "available");
    confirmReservation(user.id, requestReservation(me.id, sc.Umbreon, "", "").id);
    expect(names()).toEqual([["Umbreon", 3]]);
    setStatus(user.id, sc.Umbreon, "sold");
    expect(names()).toEqual([]);
  });

  it("counts a person once however many ways they want a card, and never adds searches to people", () => {
    vendor("Pulls", room, "B7", [["Umbreon", { set_name: "Neo Discovery", card_number: "13/75" }], ["Espeon", { set_name: "Neo Discovery", card_number: "1/75" }]]);
    const [a, b] = crowd(2, "umbreon");
    createWant(a.id, { query: "umbreon neo discovery", show_id: next.id });
    createWant(b.id, { query: "neo discovery umbreon", show_id: next.id });
    const { sc } = vendor("Homebody", next, "C2", [["Umbreon", { set_name: "Neo Discovery", card_number: "13/75" }]], "off_site");
    requestBring(a.id, sc.Umbreon);
    startSet(a.id, "pokemon:neo discovery");
    startSet(b.id, "pokemon:neo discovery");
    // Two people, in four ways; and two searches that may well be theirs.
    search(2, "umbreon neo");
    expect(names()).toEqual([]);
    search(1, "umbreon", next, 2);
    expect(names()).toEqual([["Umbreon", 3]]);
    expect(list().buy[0].ways).toEqual(["ask"]);
    crowd(3, "umbreon");
    expect(list().buy[0]).toMatchObject({ people: 5, ways: ["want", "ask"] });
    // The two who build the set are not enough to say anybody builds it.
    expect(list().buy.map((f) => f.pick.card.name)).toEqual(["Umbreon"]);
  });

  it("knows gaps in sets, by printing and count, for people who are coming", () => {
    vendor("Pulls", room, "B7", [["Umbreon", { set_name: "Neo Discovery", card_number: "13/75" }]]);
    const builders = [makeUser(), makeUser(), makeUser()];
    for (const b of builders) startSet(b.id, "pokemon:neo discovery");
    expect(names()).toEqual([]);
    for (const b of builders) createWant(b.id, { query: "something else", show_id: next.id });
    expect(list().buy[0]).toMatchObject({ people: 3, ways: ["set"] });
    const first = startSet(builders[0].id, "pokemon:neo discovery");
    updateSet(builders[0].id, first.id, { printing: "first" });
    expect(names()).toEqual([]);
  });

  it("counts only people with something to do at that show, and not me or paused wants", () => {
    vendor("Pulls", room, "B7", [["Umbreon"]]);
    const far = Array.from({ length: 3 }, (_, i) => makeUser(`Far ${i}`));
    for (const u of far) createWant(u.id, { query: "umbreon" });
    createWant(me.id, { query: "umbreon", show_id: next.id });
    expect(names()).toEqual([]);
    registerForShow(far[0].id, next.id);
    registerForShow(far[1].id, next.id);
    expect(names()).toEqual([]);
    const [extra] = crowd(1, "umbreon");
    expect(names()).toEqual([["Umbreon", 3]]);
    const { id } = getDb().prepare("SELECT id FROM wants WHERE user_id = ?").get(extra.id) as { id: number };
    setWantPaused(extra.id, id, true);
    expect(names()).toEqual([]);
  });

  it("does not count the person whose card it is", () => {
    const { user } = vendor("Pulls", room, "B7", [["Umbreon"]]);
    createWant(user.id, { query: "umbreon", show_id: next.id });
    crowd(2, "umbreon");
    expect(names()).toEqual([]);
  });

  it("puts cards that serve the same people on one line, nearest first, and counts steps from my table", () => {
    const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
    saveShowMap(organizer.id, room.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
    vendor("Far", room, "F12", [["Umbreon", { grader: "PSA", grade: "9" }]]);
    vendor("Near", room, "A3", [["Umbreon"]]);
    vendor("Lost", room, "TBA", [["Umbreon", { variant: "Holo" }]]);
    vendor("Other", room, "C4", [["Gengar"]]);
    crowd(4, "umbreon");
    crowd(3, "gengar");
    const l = list();
    expect(l.from).toEqual({ label: "A1", own: true });
    expect(l.buy.map((f) => [f.pick.card.name, f.pick.card.booth, f.people])).toEqual([["Umbreon", "A3", 4], ["Gengar", "C4", 3]]);
    expect(l.buy[0].others.map((o) => o.card.booth)).toEqual(["F12", "TBA"]);
    expect(l.buy[0].pick.steps).toBe(10);
    expect(l.buy[0].others[0].steps).toBeGreaterThan(20);
    expect(l.buy[0].others[1].steps).toBeNull();
  });

  it("is for vendors in the room, and for a later show of theirs", () => {
    const other = makeUser();
    expect(() => shoppingList(other.id, room.id)).toThrow(/not a vendor/);
    registerForShow(other.id, room.id);
    expect(shoppingList(other.id, room.id)).toMatchObject({ next: null, buy: [], bring: [] });
    // A show they have nothing to do with is not looked into.
    expect(shoppingList(other.id, room.id, next.id).next).toBeNull();
    const last = createShow(organizer.id, { name: "Last Show", starts_on: plus(40), timezone: ZONE });
    registerForShow(me.id, last.id);
    expect(list().shows.map((s) => s.name)).toEqual(["Next Show", "Last Show"]);
    expect(shoppingList(me.id, room.id, last.id).next?.name).toBe("Last Show");
    expect(shoppingList(me.id, next.id).next?.name).toBe("Last Show");
  });
});

describe("with full rooms", () => {
  it("stays fast with thousands of cards at both shows", () => {
    const names = Array.from({ length: 400 }, (_, i) => `Mon${i.toString(36)}x`);
    const stock = (from: number, n: number): [string, Over][] =>
      Array.from({ length: n }, (_, i) => [names[(from + i) % 400], { set_name: `Set ${(from + i) % 23}`, card_number: `${i % 150}/150`, grade: String((from + i) % 10), grader: "PSA" }]);
    for (let v = 0; v < 4; v++) vendor(`Here ${v}`, room, `B${v}`, stock(v * 31, 500));
    // Nobody at the next show has the last hundred names.
    for (let v = 0; v < 4; v++) vendor(`There ${v}`, next, `C${v}`, stock(v * 7, 500).map(([, o], i) => [names[i % 300], o]));
    own(me, stock(5, 800).map(([n, o]) => [n, { ...o, grader: "BGS" }]));
    const people = Array.from({ length: 60 }, () => makeUser());
    people.forEach((p, i) => {
      for (let k = 0; k < 10; k++) createWant(p.id, { query: names[250 + ((i * 7 + k * 41) % 150)], show_id: next.id });
    });
    for (let i = 0; i < 300; i++) recordAsk({ showId: next.id, visit: `v${i % 200}`, q: names[(i * 13) % 400] });
    const start = performance.now();
    const l = list();
    const took = performance.now() - start;
    expect(l.bring.length).toBeGreaterThan(0);
    expect(l.buy.length + l.bring.length).toBeLessThanOrEqual(60);
    expect(l.buy.every((f) => f.people >= 3)).toBe(true);
    // Measured at 0.07 s with twice the cards and 1,500 wants; the limit only catches work that grows with cards times people.
    expect(took).toBeLessThan(3000);
  }, 60_000);
});

describe("what I own already", () => {
  it("says to bring it and not to buy one, until it is in that case", () => {
    vendor("Pulls", room, "B7", [["Umbreon"]]);
    const fans = crowd(3, "umbreon");
    const [mine] = own(me, [["Umbreon", { grader: "PSA", grade: "8" }]]);
    expect(names()).toEqual([]);
    expect(list().bring).toMatchObject([{ people: 3, pick: { card: { id: mine, show_card_id: null } } }]);
    expect(bringToNext(me.id, next.id, mine)).toEqual({ told: 3 });
    expect(list()).toMatchObject({ buy: [], bring: [] });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'want' AND user_id = ?").get(fans[0].id)).toEqual({ n: 1 });
    const entry = getCase(getRegistration(me.id, next.id)!.id)[0];
    setLocation(me.id, entry.show_card_id, "off_site");
    expect(list().bring[0].pick.card.show_card_id).toBe(entry.show_card_id);
    expect(() => bringToNext(makeUser().id, next.id, mine)).toThrow();
  });

  it("leaves out personal collection, sold and held cards, and does not say to buy the very card I keep", () => {
    vendor("Pulls", room, "B7", [["Umbreon"], ["Umbreon", { variant: "Holo" }]]);
    crowd(3, "umbreon");
    own(me, [["Umbreon"]], "pc");
    expect(list().bring).toEqual([]);
    expect(list().buy.map((f) => [f.pick.card.variant, f.others.length])).toEqual([["Holo", 0]]);
    const [sold] = own(me, [["Umbreon", { grader: "CGC", grade: "9" }]]);
    addCardsToCase(me.id, room.id, [sold]);
    const sc = getCase(getRegistration(me.id, room.id)!.id)[0].show_card_id;
    expect(list().bring).toHaveLength(1);
    bulkUpdateCase(me.id, [sc], { status: "reserved" });
    expect(list().bring).toEqual([]);
    bulkUpdateCase(me.id, [sc], { status: "sold" });
    expect(list().bring).toEqual([]);
    expect(names()).toEqual([["Umbreon", 3]]);
  });

  it("still helps when the room has closed", () => {
    crowd(3, "umbreon");
    vendor("Pulls", room, "B7", [["Umbreon"]]);
    own(me, [["Gengar"]]);
    crowd(3, "gengar");
    const after = shoppingList(me.id, room.id, undefined, plus(3));
    expect(after).toMatchObject({ phase: "past", buy: [] });
    expect(after.bring[0].pick.card.name).toBe("Gengar");
  });
});

describe("on the walk", () => {
  it("says what it is for, and only takes cards that can be bought", () => {
    const { sc } = vendor("Pulls", room, "B7", [["Umbreon"]]);
    const pc = vendor("PC", room, "B8", [["Lugia"]], "on_floor", "pc");
    expect(walkToBuy(me.id, room.id, next.id, [sc.Umbreon, pc.sc.Lugia])).toEqual({ added: 1, full: false });
    expect(() => walkToBuy(me.id, room.id, next.id, [pc.sc.Lugia])).toThrow(/not for sale/);
    const [stop] = getWalk(me.id, room.id).stops;
    expect(stop.items[0]).toMatchObject({ reason: "saved", ask: "In the case: take a look. To buy for Next Show." });
    const secret = createShow(organizer.id, { name: "Not Mine", starts_on: plus(30), timezone: ZONE });
    expect(() => walkToBuy(me.id, room.id, secret.id, [sc.Umbreon])).toThrow(/not signed up/);
    // The vendor whose card it is does not read why.
    const seen = getOverlap(me.id, stop.show_vendor_id)!;
    expect(seen.here[0].tells).toBe("Wants to see it");
    finishStop(me.id, room.id, stop.show_vendor_id);
    expect(getWalk(me.id, room.id).stops).toHaveLength(0);
  });
});

describe("pullOf", () => {
  const wish = (way: Wish["way"], users: number[], askers: string[] = []): Wish => ({ way, users, askers: new Set(askers) });
  it("keeps quiet below the minimum and never counts the two crowds together", () => {
    expect(MIN_PEOPLE).toBe(3);
    expect(pullOf([wish("want", [1]), wish("set", [2]), wish("ask", [], ["a", "b"])])).toBeNull();
    expect(pullOf([wish("want", [1]), wish("set", [2]), wish("bring", [3])])).toEqual({ people: 3, score: 9, ways: [] });
    expect(pullOf([wish("want", [1]), wish("bring", [1]), wish("want", [2]), wish("want", [3])])).toEqual({ people: 3, score: 10, ways: ["want"] });
  });
});

describe("how it went", () => {
  const recap = (at?: string) => showRecap(me.id, room.id, at);
  let sc: Record<string, number>;
  beforeEach(() => {
    addCardsToCase(me.id, room.id, own(me, [["Charizard"], ["Blastoise"], ["Pidgey"], ["Gengar"]]));
    addCardsToCase(me.id, room.id, own(me, [["Lugia"]], "pc"));
    sc = Object.fromEntries(getCase(getRegistration(me.id, room.id)!.id).map((e) => [e.name, e.show_card_id]));
  });

  it("tells what went, what drew people and what sat there", () => {
    const fan = makeUser("Fan");
    requestReservation(fan.id, sc.Blastoise, "", "");
    createWant(fan.id, { query: "charizard" });
    const at = new Date();
    stampWithCode(fan.id, { showCardId: sc.Lugia }, stampCode(me.id, sc.Lugia, at).code, at);
    const reg = getRegistration(me.id, room.id)!.id;
    showTable(fan.id, reg, { booth: [sc.Charizard], bag: [] });
    showTable(fan.id, reg, { booth: [sc.Charizard], bag: [] }); // the same list again
    search(2, "pidgey", room);
    search(3, "gengar", room, 10);
    search(3, "connor mcdavid young guns", room, 20);
    getDb().prepare("UPDATE show_asks SET category = 'Hockey' WHERE instr(key, 'mcdavid') > 0").run();
    setStatus(me.id, sc.Gengar, "sold");
    const r = recap();
    expect(r).toMatchObject({ phase: "live", sold: 1, traded: 0, missed: [{ category: "Hockey", people: 3 }] });
    expect(r.gone).toMatchObject([{ card: { name: "Gengar" }, searches: 3 }]);
    expect(r.drew.map((d) => [d.card.name, d.holds, d.stamps, d.lists, d.searches])).toEqual([["Charizard", 0, 0, 1, 0], ["Blastoise", 1, 0, 0, 0], ["Lugia", 0, 1, 0, 0]]);
    // Two people searched for it, and that is not said.
    expect(r.quiet.map((c) => c.name)).toEqual(["Pidgey"]);
    expect(JSON.stringify(r)).not.toContain("Fan");
  });

  it("does not claim a sale made at another show, or lose cards that were packed up", () => {
    addCardsToCase(me.id, next.id, [getCase(getRegistration(me.id, room.id)!.id).find((e) => e.name === "Charizard")!.id]);
    const sold = (name: string, day: string) => {
      setStatus(me.id, sc[name], "sold");
      getDb().prepare("UPDATE show_cards SET updated_at = ? WHERE card_id = (SELECT card_id FROM show_cards WHERE id = ?)").run(`${day}T18:00:00.000Z`, sc[name]);
    };
    sold("Charizard", plus(20));
    sold("Blastoise", plus(3)); // marked in the hotel room
    getDb().prepare("UPDATE show_cards SET location = 'off_site' WHERE id = ?").run(sc.Pidgey);
    getDb().prepare("INSERT INTO pack_marks (show_card_id, back_day, prev_location, marked_at) VALUES (?, ?, 'on_floor', '')").run(sc.Pidgey, plus(1));
    getDb().prepare("UPDATE show_cards SET location = 'off_site' WHERE id = ?").run(sc.Gengar);
    const r = recap(plus(22));
    expect(r.gone.map((g) => g.card.name)).toEqual(["Blastoise"]);
    expect(r.quiet.map((c) => c.name)).toEqual(["Pidgey"]);
    expect(recap(plus(22)).searchesKept).toBe(true);
    expect(recap(plus(80)).searchesKept).toBe(false);
  });

  it("is only for the vendor, and only once the show has opened", () => {
    expect(() => showRecap(makeUser().id, room.id)).toThrow(/not a vendor/);
    expect(() => showRecap(me.id, next.id)).toThrow(/not opened/);
  });
});
