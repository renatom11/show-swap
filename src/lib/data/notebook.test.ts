// The words of somebody who collects old sets from a notebook, in all the places that go by the name of a set.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { readWants } from "@/lib/wants/paste";
import type { Show, User } from "@/lib/types";
import { addCardsToCase, addMissingList, createCard, createShow, createWants, getRoom, listMySets, listNotifications, myBuiltSets, readSet, registerForShow, searchShow, wantLines, type CardInput } from "./index";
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
