import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { readPlace } from "@/lib/search/place";
import type { Show, User } from "@/lib/types";
import {
  NotAllowedError, ValidationError, addCardsToCase, addFound, addMissingList, addToWalk, boxesFor, boxesToSay, changeBoxes, createShow, digBoxesAt, digTables, dropDigBox, finishStop, getWalk, listMyCards, myBuiltSets,
  claimDesk, createUser, decide, getDesk, report, undoDecision,
  myDigBoxes, pocketMine, registerForShow, reopenStop, restartWalk, saveDigBox, saveImport, sayBox, tickSlot, whatNow,
} from "./index";
import { plainBox } from "@/lib/boxes/plan";
import { freshDb, imported, makeUser } from "./testkit";

const TODAY = "2036-07-01", NOON = new Date("2036-07-01T17:00:00Z");
let show: Show, vendor: User, fan: User, table: number;
const box = (says: string, over: Partial<Parameters<typeof saveDigBox>[1]> = {}) => ({ key: "b1", says, sort: "set", ...over });
const count = (t: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

beforeEach(() => {
  freshDb();
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: TODAY, timezone: "America/Detroit" });
  vendor = makeUser("Vic"); fan = makeUser("Fay");
  table = registerForShow(vendor.id, show.id, "C04").id;
});

describe("a box nobody lists", () => {
  it("is said by a vendor, once for every show, and changed or taken off", () => {
    saveDigBox(vendor.id, box("Evolving Skies, Neo Genesis and 90s basketball", { name: "White box" }));
    expect(digBoxesAt(show.id)).toMatchObject([{ show_vendor_id: table, booth: "C04", vendor: "Vic", boxes: [{ name: "White box", says: ["Evolving Skies", "Neo Genesis", "90s basketball"], sort: "set" }] }]);
    saveDigBox(vendor.id, box("Jungle", { sort: "none" }));
    expect(myDigBoxes(vendor.id)).toMatchObject([{ says: ["Jungle"], sort: "none", name: "" }]);
    expect(count("dig_boxes")).toBe(1);
    dropDigBox(vendor.id, "b1");
    expect(count("dig_boxes")).toBe(0);
    expect(digBoxesAt(show.id)).toEqual([]);
  });
  it("carries no price, and a dollar box is one", () => {
    for (const bad of [box("Jungle", { name: "Dollar box" }), box("Jungle, $1 each"), box("Quarter bin")]) expect(() => saveDigBox(vendor.id, bad)).toThrow(/price/);
    for (const bad of [box(" , "), box("x".repeat(60)), box(Array.from({ length: 21 }, (_, i) => `Set ${i}`).join(","))]) expect(() => saveDigBox(vendor.id, bad)).toThrow(ValidationError);
    for (let i = 0; i < 8; i++) saveDigBox(vendor.id, box("Jungle", { key: `k${i}` }));
    expect(() => saveDigBox(vendor.id, box("Jungle", { key: "k9" }))).toThrow(/8 boxes/);
  });
  it("is offered from a private one, whose name and rule stay private when they say a price", () => {
    const ids = saveImport(vendor.id, "generic", [["Zubat", "57/64", "Jungle"], ["Abra", "43/102", "Base Set"]].map(([name, card_number, set_name]) => imported({ name, card_number, set_name }))).cardIds;
    addCardsToCase(vendor.id, show.id, ids);
    const plain = plainBox("p1");
    changeBoxes(vendor.id, [{ op: "save", box: { ...plain, name: "Dollar box", sort: "set", rule: { ...plain.rule, form: "raw" } } }]);
    expect(boxesToSay(vendor.id, show.id)).toMatchObject([{ from: "p1", name: "Dollar box", cards: 2, box: { name: "", says: ["Base Set", "Jungle"], sort: "set" } }]);
    expect(digBoxesAt(show.id)).toEqual([]);
    sayBox(vendor.id, show.id, "p1");
    expect(JSON.stringify(digBoxesAt(show.id))).not.toMatch(/dollar/i);
    expect(boxesToSay(vendor.id, show.id)).toEqual([]);
    expect(() => sayBox(vendor.id, show.id, "p1")).toThrow(ValidationError);
  });
  it("answers a search that finds no card, and goes with the table", () => {
    saveDigBox(vendor.id, box("Evolving Skies, Jungle"));
    expect(boxesFor(show.id, "rattata evolving skies")).toMatchObject([{ table: { booth: "C04" }, says: ["Evolving Skies"] }]);
    expect(boxesFor(show.id, "rattata")).toEqual([]);
    // Somebody who asks for a dollar box is told of every table with boxes (src/lib/search/place.ts), and of no price.
    expect(boxesFor(show.id, "dollar box")).toEqual([]);
    for (const q of ["dollar box", "5 dollar box", "boxes to dig through"]) expect(readPlace(q, null, []), q).toMatchObject({ boxes: true });
    getDb().prepare("UPDATE show_vendors SET removed_at = 'now' WHERE id = ?").run(table);
    expect(boxesFor(show.id, "rattata evolving skies")).toEqual([]);
  });
});

describe("a list of missing numbers", () => {
  it("is the whole set as far as ShowSwap knows", () => {
    const set = addMissingList(fan.id, { name: "Evolving Skies", numbers: "4, 17, 23-30" });
    expect(set).toMatchObject({ set_key: "pokemon:evolving skies", name: "Evolving Skies", checklist: "4, 17, 23-30", total: null });
    expect(myBuiltSets(fan.id)[0].missing).toHaveLength(10);
    expect(addMissingList(fan.id, { name: "evolving skies", numbers: "5" })).toMatchObject({ id: set.id, added: 1 });
  });
  it("takes one number for one number, and a pasted list by its line of numbers", () => {
    addMissingList(fan.id, { name: "Jungle", numbers: "45" });
    addMissingList(fan.id, { name: "1989 Score football", numbers: "1989 Score: 2 of 5, missing 3\n1, 3, 5\n\n1 Joe\n3 Bo" });
    expect(myBuiltSets(fan.id).map((s) => [s.key, s.missing])).toEqual([["pokemon:jungle", ["45"]], ["football:1989:score", ["1", "3", "5"]]]);
    expect(() => addMissingList(fan.id, { name: "", numbers: "4" })).toThrow(/Which set/);
    expect(() => addMissingList(fan.id, { name: "Jungle 2", numbers: "abc def" })).toThrow(ValidationError);
    expect(() => addMissingList(fan.id, { name: "Jungle 2", numbers: " " })).toThrow(/Which numbers/);
  });
});

describe("the walk", () => {
  const stops = () => getWalk(fan.id, show.id, NOON).stops.map((s) => [s.booth, s.items.length, s.digs.length]);
  beforeEach(() => {
    saveDigBox(vendor.id, box("Evolving Skies, Neo Genesis", { name: "White box" }));
    addMissingList(fan.id, { name: "Evolving Skies", numbers: "4, 17, 23-30" });
  });
  it("stops at a box for a set they are building, and nowhere else", () => {
    const [stop] = getWalk(fan.id, show.id, NOON).stops;
    expect(stop).toMatchObject({ vendor_name: "Vic", booth: "C04", items: [], digs: [{ name: "White box", sort: "set", sets: [{ name: "Evolving Skies", missing: 10 }] }] });
    expect(getWalk(vendor.id, show.id, NOON).stops).toEqual([]);
    expect(whatNow(show, fan.id, { at: NOON } as never)).toBeTruthy();
    saveDigBox(vendor.id, box("Neo Genesis"));
    expect(stops()).toEqual([]);
  });
  it("is done, put back and started again like any other stop", () => {
    const walk = finishStop(fan.id, show.id, table, NOON);
    expect(walk.stops).toEqual([]);
    expect(walk.done).toMatchObject([{ vendor_name: "Vic", cards: ["a box with Evolving Skies, in number order"] }]);
    expect(reopenStop(fan.id, show.id, table, NOON).stops).toHaveLength(1);
    finishStop(fan.id, show.id, table, NOON);
    restartWalk(fan.id, show.id);
    expect(stops()).toEqual([["C04", 0, 1]]);
  });
  it("comes after the cards, takes no more than three tables for boxes, and those do not grow back", () => {
    const seller = makeUser("Sue"), reg = registerForShow(seller.id, show.id, "A01");
    const [added] = saveImport(seller.id, "generic", [imported({ name: "Lugia" })]).cardIds;
    addCardsToCase(seller.id, show.id, [added]);
    addToWalk(fan.id, (getDb().prepare("SELECT id FROM show_cards WHERE show_vendor_id = ?").get(reg.id) as { id: number }).id, NOON);
    saveDigBox(seller.id, box("Evolving Skies"));
    for (let i = 1; i < 5; i++) { const v = makeUser(`V${i}`); registerForShow(v.id, show.id, `D0${i}`); saveDigBox(v.id, box("Evolving Skies", { sort: i === 4 ? "none" : "set" })); }
    expect(stops()).toEqual([["A01", 1, 1], ["C04", 0, 1], ["D01", 0, 1], ["D02", 0, 1]]);
    finishStop(fan.id, show.id, table, NOON);
    expect(stops().map((s) => s[0])).toEqual(["A01", "D01", "D02"]);
  });
});

describe("digging", () => {
  beforeEach(() => {
    saveDigBox(vendor.id, box("Evolving Skies, 80s football"));
    addMissingList(fan.id, { name: "Evolving Skies", numbers: "4, 17, 23" });
  });
  const list = () => digTables(fan.id, show, NOON)[0]?.boxes[0].sets[0];
  it("marks a number found, takes it back, and puts what was found in the collection", () => {
    const { id } = list();
    tickSlot(fan.id, id, "17", true); tickSlot(fan.id, id, "23", true); tickSlot(fan.id, id, "23", false);
    getDb().prepare("UPDATE set_ticks SET at = ?").run(NOON.toISOString());
    expect(list()).toMatchObject({ sure: true, slots: ["4", "17", "23"], found: ["17"] });
    expect(pocketMine(fan.id, show.slug, NOON)?.digs?.[0]).toMatchObject({ show_vendor_id: table, booth: "C04" });
    expect(addFound(fan.id, show, [id], NOON)).toBe(1);
    expect(listMyCards(fan.id)).toMatchObject([{ name: "Evolving Skies 17", set_name: "Evolving Skies", card_number: "17", category: "Pokemon", intent: "pc", quantity: 1 }]);
    expect(count("set_ticks")).toBe(0);
    expect(list()).toMatchObject({ slots: ["4", "23"], found: [] });
    expect(addFound(fan.id, show, [id], NOON)).toBe(0);
  });
  it("makes one card of a number that two phones send, before and after it was added", () => {
    const set = addMissingList(fan.id, { name: "Jungle", numbers: "1, 2, 3" }), before = listMyCards(fan.id).length;
    const tick = () => { tickSlot(fan.id, set.id, "2", true); getDb().prepare("UPDATE set_ticks SET at = ? WHERE at <> ''").run(NOON.toISOString()); };
    tick(); tick();
    expect([addFound(fan.id, show, [set.id], NOON), addFound(fan.id, show, [set.id], NOON)]).toEqual([1, 0]);
    tick();
    expect(addFound(fan.id, show, [set.id], NOON)).toBe(0);
    expect(listMyCards(fan.id)).toHaveLength(before + 1);
  });
  it("leaves the tick where the card would not say its set", () => {
    const set = addMissingList(fan.id, { name: "Uncle Bob’s cards", numbers: "3, 4" });
    saveDigBox(vendor.id, box("Uncle Bob’s cards"));
    tickSlot(fan.id, set.id, "3", true);
    getDb().prepare("UPDATE set_ticks SET at = ?").run(NOON.toISOString());
    addFound(fan.id, show, [set.id], NOON);
    expect(list()).toMatchObject({ slots: ["4"], found: [] });
    expect(addFound(fan.id, show, [set.id], NOON)).toBe(0);
  });
  it("leaves out what was ticked before the show", () => {
    tickSlot(fan.id, list().id, "4", true);
    getDb().prepare("UPDATE set_ticks SET at = '2036-06-20T12:00:00Z'").run();
    expect(list()).toMatchObject({ slots: ["17", "23"], found: [] });
  });
  it("calls a set from the same years only that, and lets nobody touch another's list", () => {
    const score = addMissingList(fan.id, { name: "1989 Score football", numbers: "1-3" });
    expect(digTables(fan.id, show, NOON)[0].boxes[0].sets.map((s) => [s.name, s.sure])).toEqual([["Evolving Skies", true], ["1989 Score football", false]]);
    expect(() => tickSlot(vendor.id, score.id, "1", true)).toThrow(NotAllowedError);
    expect(() => addFound(vendor.id, show, [score.id], NOON)).toThrow();
    expect(digTables(fan.id, show, new Date("2036-08-01T12:00:00Z"))).toEqual([]);
  });
});

describe("words that strangers read", () => {
  it("take no links, phone numbers or rough words, on a box or a divider", () => {
    for (const bad of ["www.cheapslabs.com", "call 313 555 0142", "fuck you", "me@example.com"]) {
      expect(() => saveDigBox(vendor.id, box(`Neo Genesis, ${bad}`)), bad).toThrow(ValidationError);
      expect(() => saveDigBox(vendor.id, box("Neo Genesis", { name: bad })), bad).toThrow(ValidationError);
    }
    expect(myDigBoxes(vendor.id)).toEqual([]);
  });
  it("are left out when a private box is said in public", () => {
    const { cardIds } = saveImport(vendor.id, "generic", [imported({ name: "Mew", set_name: "Neo Genesis", card_number: "1" }), imported({ name: "Muk", set_name: "ig.me/slabs", card_number: "2" })]);
    addCardsToCase(vendor.id, show.id, cardIds);
    changeBoxes(vendor.id, [{ op: "save", box: { ...plainBox("white"), name: "313 555 0142" } }]);
    expect(boxesToSay(vendor.id, show.id).map((b) => [b.box.name, b.box.says])).toEqual([["", ["Neo Genesis"]]]);
  });
  it("go with a case that is taken down, stand on the desk, and come back with it", () => {
    saveDigBox(vendor.id, box("Neo Genesis", { name: "Come to the back door" }));
    const key = "0123456789abcdef0123456789abcdef", owner = createUser({ email: "boss@example.com", name: "Boss", password: "password1" });
    vi.stubEnv("SHOWSWAP_OWNERS", `boss@example.com=${key}`);
    try {
      claimDesk(owner.id, key);
      report(fan.id, "vendor", table, "look at the box");
      expect(JSON.stringify(getDesk(owner.id))).toMatch(/Come to the back door/);
      decide(owner.id, "vendor", table, "removed");
      expect(myDigBoxes(vendor.id)).toEqual([]);
      undoDecision(owner.id, "vendor", table);
      expect(myDigBoxes(vendor.id).map((b) => b.name)).toEqual(["Come to the back door"]);
    } finally { vi.unstubAllEnvs(); }
  });
});
