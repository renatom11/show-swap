// The words of somebody who collects old sets from a notebook, in all the places that go by the name of a set.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { LongList } from "@/app/wants/LongList";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { readWants } from "@/lib/wants/paste";
import type { Show, User, Want } from "@/lib/types";
import { addCardsToCase, addMissingList, createCard, createShow, createWant, createWants, getRoom, listMySets, listNotifications, myBuiltSets, readSet, registerForShow, searchShow, wantLines, worthOf, type CardInput } from "./index";
import { freshDb, makeUser } from "./testkit";

let walt: User, barn: User, show: Show;
const card = (name: string, over: Partial<CardInput>) => createCard(barn.id, { name, intent: "for_sale", ...over }).id;
const put = (...ids: number[]) => addCardsToCase(barn.id, show.id, ids);
beforeEach(() => {
  freshDb();
  walt = makeUser("Walt"); barn = makeUser("Barn Find");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) });
  registerForShow(barn.id, show.id, "E12");
});
const payton = () => card("Walter Payton", { category: "Football", set_name: "Topps", card_number: "148", year: 1976 });

describe("65 Topps FB, 76 Topps football, 1976 Topps football", () => {
  const WAYS = ["76 Topps FB", "76 Topps football", "1976 Topps football", "Topps 1976 football", "'76 Topps FB"];
  it("are one set in a search, in My sets and on the want list", () => {
    put(payton(), card("Some Pitcher", { category: "Baseball", set_name: "Topps", card_number: "148", year: 1976 }), card("Other Back", { category: "Football", set_name: "Topps", card_number: "148", year: 1977 }));
    for (const w of ["76 Topps FB", "76 Topps football", "1976 Topps football"]) expect(searchShow(show.id, { q: `${w} 148` }).map((c) => c.name)).toEqual(["Walter Payton"]);
    for (const w of WAYS) {
      const u = makeUser(`Fan of ${w}`);
      addMissingList(u.id, { name: w, numbers: "148, 150" });
      const sets = myBuiltSets(u.id);
      expect([w, sets[0].key, sets[0].name.toLowerCase(), getRoom(u.id, show.id, sets).holes]).toEqual([w, "football:1976:topps", "1976 topps football", 1]);
      createWants(u.id, readWants(`${w}:\n148, 150`).wants);
      const lines = wantLines(getDb().prepare("SELECT * FROM wants WHERE user_id = ? ORDER BY id").all(u.id) as never);
      expect([w, lines.here.map((l) => l.want.query.toLowerCase()), lines.none.length]).toEqual([w, ["1976 topps football #148"], 1]);
    }
  });
  it("tell of a card that comes in, by its number and never by its grade", () => {
    createWants(walt.id, readWants("71 Topps baseball\n5, 250").wants);
    put(card("Hank Aaron", { category: "Baseball", set_name: "1971 Topps", card_number: "400", year: 1971, grader: "PSA", grade: "5" }), card("Willie Mays", { category: "", set_name: "1971 Topps", card_number: "250", year: 1971 }), card("Joe Greene", { category: "Football", set_name: "1971 Topps", card_number: "250", year: 1971 }));
    expect(listNotifications(walt.id).filter((n) => n.kind === "want").map((n) => n.text)).toEqual([expect.stringContaining("Willie Mays")]);
  });
  it("a set that was saved before that is found from now on", () => {
    put(payton());
    const { id } = addMissingList(walt.id, { name: "1976 Topps football", numbers: "148" });
    getDb().prepare("UPDATE set_chases SET set_key = 'other:76 topps fb', name = '76 Topps FB' WHERE id = ?").run(id);
    expect(listMySets(walt.id).chasing.map((s) => [s.key, s.name])).toEqual([["football:1976:topps", "1976 Topps football"]]);
    expect(myBuiltSets(walt.id)[0].key).toBe("football:1976:topps");
  });
});

describe("before a set is saved", () => {
  it("says when it is none that anybody knows, and which sport is missing", () => {
    put(payton());
    expect(readSet(walt.id, "76 Topps")).toMatchObject({ key: "football:1976:topps", known: true, ask: "" });
    expect(readSet(walt.id, "76 Topps FB")).toMatchObject({ known: true, ask: "" });
    expect(readSet(walt.id, "Evolving Skies")).toMatchObject({ known: true, ask: "" });
    expect(addMissingList(walt.id, { name: "76 Topps", numbers: "148" }).name).toBe("1976 Topps football");
    // Understood, and no card of it here yet.
    expect(readSet(walt.id, "65 Topps FB")).toMatchObject({ key: "football:1965:topps", known: false, ask: "" });
    expect(readSet(walt.id, "71 Topps").ask).toBe("Write the sport too, like “1971 Topps baseball”: without it we can’t find the cards.");
    expect(readSet(walt.id, "Evolvin Skys").ask).toMatch(/^We know no set or card called “Evolvin Skys”:/);
    // Never a no.
    expect(addMissingList(walt.id, { name: "Evolvin Skys", numbers: "4" }).name).toBe("Evolvin Skys");
  });
  it("reads a name behind a number", () => {
    const numbers = (name: string, text: string) => { addMissingList(walt.id, { name, numbers: text }); return myBuiltSets(walt.id).at(-1)!.slots; };
    expect(numbers("65 Topps FB", "122 Namath")).toEqual(["122"]);
    expect(numbers("71 Topps baseball", "#400 Hank Aaron, 250 Bench\n5")).toEqual(["5", "250", "400"]);
    expect(numbers("72 Topps baseball", "1 to 4, not 3 Rose")).toEqual(["1", "2", "4"]);
    expect(() => numbers("73 Topps baseball", "5, Namath")).toThrow(/Could not read/);
  });
});

describe("the same card, with and without the sport", () => {
  const wants = (u = walt) => getDb().prepare("SELECT * FROM wants WHERE user_id = ? ORDER BY id").all(u.id) as Want[], paste = (text: string, u = walt) => createWants(u.id, readWants(text).wants);
  const seaver = () => card("Tom Seaver", { category: "Baseball", set_name: "Topps", card_number: "5", year: 1971 });
  it("is one want, and the longer form takes the place of the shorter one", () => {
    put(seaver());
    const [{ id }] = paste("71 Topps: 5, 250").map((r) => r as { id: number });
    expect(paste("71 Topps baseball: 5, 400")[0]).toEqual({ id });
    expect(wants().map((w) => w.query)).toEqual(["1971 Topps baseball #5", "1971 Topps #250", "1971 Topps baseball #400"]);
    expect(paste("1971 Topps #5\n71 Topps BB #250\n1971 Topps baseball #5")).toEqual([
      { why: "“1971 Topps #5” is already on your want list, as “1971 Topps baseball #5”" }, { id: expect.any(Number) }, { why: "“1971 Topps baseball #5” is already on your want list" }]);
    expect(() => createWant(walt.id, { query: "1971 Topps #400" })).toThrow(/as “1971 Topps baseball #400”/);
    // For a customer it is another want.
    expect(createWants(walt.id, [{ query: "1971 Topps #5", note: "Dana" }])).toEqual([{ id: expect.any(Number) }]);
  });
  it("is found on the list by a pasted list that asks for more, and says the sport from then on", () => {
    put(seaver());
    const [{ id }] = paste("71 Topps: 5, 250").map((r) => r as { id: number }), again = (text: string, rule: "higher" | "add") => createWants(walt.id, readWants(text).wants, rule);
    expect(again("71 Topps baseball: 5", "higher")).toEqual([{ id, now: 1 }]);
    expect(wants().map((w) => [w.query, w.copies])).toEqual([["1971 Topps baseball #5", 1], ["1971 Topps #250", 1]]);
    expect(again("71 Topps: 5", "add")).toEqual([{ id, now: 2 }]);
    expect(wants().map((w) => [w.query, w.copies])).toEqual([["1971 Topps baseball #5", 2], ["1971 Topps #250", 1]]);
  });
  it("stays two wants where the set is in two sports, or nobody has a card of it", () => {
    paste("71 Topps baseball: 5\n71 Topps: 5\n65 Topps football: 69\n65 Topps: 69");
    expect(wants()).toHaveLength(4);
    const other = makeUser("Other"), third = makeUser("Third");
    put(seaver());
    paste("71 Topps football: 7\n71 Topps baseball: 5\n71 Topps: 5", other);
    expect(wants(other)).toHaveLength(3);
    put(card("Joe Greene", { category: "Football", set_name: "Topps", card_number: "245", year: 1971 }));
    paste("71 Topps baseball: 5\n71 Topps: 5", third);
    expect(wants(third)).toHaveLength(2);
  });
  it("counts once and tells once where it stood there twice before", () => {
    // Nobody had a card of that set then.
    paste("71 Topps: 5, 100\n71 Topps baseball: 5, 100, 250");
    expect(wants()).toHaveLength(5);
    put(seaver(), card("Pete Rose", { category: "Baseball", set_name: "Topps", card_number: "100", year: 1971 }));
    expect(listNotifications(walt.id).filter((n) => n.kind === "want").map((n) => n.text)).toEqual([expect.stringContaining("Pete Rose"), expect.stringContaining("Tom Seaver")]);
    const lines = wantLines(wants());
    expect(lines.here.map((l) => [l.want.query, l.twin])).toEqual([["1971 Topps #5", "1971 Topps baseball #5"], ["1971 Topps #100", "1971 Topps baseball #100"], ["1971 Topps baseball #5", undefined], ["1971 Topps baseball #100", undefined]]);
    expect(renderToStaticMarkup(createElement(LongList, { lines, whom: "" }))).toContain("Here: 2</h2>");
    expect(worthOf(walt.id).shows.get(show.id)!.facts).toMatchObject({ cards: 2, wants: 2 });
  });
});

describe("lists of an older day", () => {
  const old = (key: string, name: string, checklist: string) => Number(getDb().prepare("INSERT INTO set_chases (user_id, set_key, name, checklist, created_at) VALUES (?, ?, ?, ?, '')").run(walt.id, key, name, checklist).lastInsertRowid);
  it("join the right set with their numbers", () => {
    put(payton());
    const fb = old("other:76 topps fb", "76 Topps FB", "148, 220"); old("football::76 topps", "76 Topps football", "148, 300");
    const { id } = getDb().prepare("INSERT INTO set_chases (user_id, set_key, name, checklist, created_at) VALUES (?, 'football:1976:topps', '1976 Topps football', '148-148', '') RETURNING id").get(walt.id) as { id: number };
    getDb().prepare("INSERT INTO set_ticks (chase_id, slot, at) VALUES (?, '220', '')").run(fb);
    const sets = listMySets(walt.id).chasing;
    expect(sets.map((s) => [s.id, s.name, s.slots, s.missing])).toEqual([[id, "1976 Topps football", ["148", "220", "300"], ["148", "300"]]]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM set_chases").get()).toEqual({ n: 1 });
  });
  it("take more numbers when the set is typed again", () => {
    addMissingList(walt.id, { name: "76 Topps football", numbers: "148", note: "Dad" });
    expect(addMissingList(walt.id, { name: "76 Topps FB", numbers: "148, 220" })).toMatchObject({ added: 1, note: "Dad" });
    expect(addMissingList(walt.id, { name: "76 Topps FB", numbers: "220" }).added).toBe(0);
    expect(myBuiltSets(walt.id).map((s) => s.missing)).toEqual([["148", "220"]]);
  });
});
