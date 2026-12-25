// "griffey rookies" in one's own cards also reads one's own notes. Nobody else's search does.
import { beforeEach, expect, it } from "vitest";
import { addCardsToCase, askedAtTable, createShow, getCase, getRegistration, helpDesk, joinHelp, myHelp, openHelp, listMyCardIds, listMyCards, ownNotes, registerForShow, saveImport, searchShow, todayIso, updateCard, whoHasIt } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { cardSearchText } from "@/lib/db/text";
import { getDb } from "@/lib/db";
import { lookIn } from "@/lib/search/look";
import type { Show, User } from "@/lib/types";

let andre: User, fan: User, show: Show;
// Two say it in the variant, three in the name, and three only in a note.
const CARDS = [
  ["Ken Griffey Jr. RC", "Bowman", "220", "", ""], ["Ken Griffey Jr. RC", "Score", "100T", "", ""], ["Ken Griffey Jr. rookie", "Topps Traded", "41T", "", ""], ["Ken Griffey Jr.", "Bowman Tiffany", "220", "Rookie", ""], ["Ken Griffey Jr.", "Classic", "131", "RC", ""],
  ["Ken Griffey Jr.", "Upper Deck", "1", "", "RC!!"], ["Ken Griffey Jr.", "Fleer", "548", "", "rookie"], ["Ken Griffey Jr.", "Donruss", "33", "", "(rated rookie)"],
  ["Ken Griffey Jr.", "Topps", "50", "", "paid too much"], ["Barry Larkin", "Topps", "281", "", "rookie"],
];
const load = () => saveImport(andre.id, "generic", CARDS.map(([name, set_name, card_number, variant, file_note], i) => imported({ name, set_name, card_number, variant, file_note, year: 1989, category: "Baseball", dedupe_key: `k${i}` })));
const numbers = (q: string) => listMyCards(andre.id, { q }).map((c) => c.card_number);

beforeEach(() => {
  freshDb();
  [andre, fan] = [makeUser("Andre"), makeUser("Fan")];
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  registerForShow(andre.id, show.id, "F7");
  load();
});

it.each(["griffey rookies", "griffey rookie", "griffey rc", "1989 griffey rookies"])("%s: all eight in My cards, those with only a note last", (q) => {
  const found = numbers(q);
  expect(found.slice(0, 5).sort()).toEqual(["100T", "131", "220", "220", "41T"]);
  expect(found.slice(5).sort()).toEqual(["1", "33", "548"]);
  expect(listMyCardIds(andre.id, { q })).toHaveLength(8);
});

it("all eight at the table, in the case and at home, with no word of the note", () => {
  expect(whoHasIt(andre.id, show.id, "griffey rookies").home!.map((h) => h.noted ?? false)).toEqual([false, false, false, false, false, true, true, true]);
  expect(JSON.stringify(whoHasIt(andre.id, show.id, "griffey rookies"))).not.toMatch(/RC!!|rated/);
  expect(askedAtTable(andre.id, show.id, "larkin rookie")).toBe(false); // their own card, so nobody asked for it
  addCardsToCase(andre.id, show.id, listMyCardIds(andre.id), "on_floor");
  const items = getCase(getRegistration(andre.id, show.id)!.id), notes = ownNotes(andre.id, items.map((c) => c.id));
  const look = lookIn(items, cardSearchText, "griffey rookies", true, (c) => notes.get(c.id));
  expect([look.found.length, look.noted!.size, look.found.slice(5).every((c) => look.noted!.has(c)), look.meant]).toEqual([8, 3, true, ""]);
  expect(whoHasIt(andre.id, show.id, "griffey rookies").home).toEqual([]);
});

it("a visitor, a helper and another vendor find what they found before, and nothing that tells of a note", () => {
  addCardsToCase(andre.id, show.id, listMyCardIds(andre.id), "on_floor");
  const seen = searchShow(show.id, { q: "griffey rookies" });
  expect(seen).toHaveLength(5);
  expect(searchShow(show.id, { q: "larkin rookie" })).toEqual([]);
  expect(JSON.stringify(seen)).not.toMatch(/RC!!|rated|noted/);
  registerForShow(fan.id, show.id, "F8");
  const said = () => [whoHasIt(fan.id, show.id, "larkin rookie"), whoHasIt(fan.id, show.id, "griffey rookies"), searchShow(show.id, { q: "griffey" })], noted = said();
  expect(ownNotes(fan.id, listMyCardIds(andre.id)).size).toBe(0);
  openHelp(andre.id, show.id);
  joinHelp(fan.id, show.id, myHelp(andre.id, show.id)!.code!.code);
  expect(JSON.stringify(helpDesk(fan.id, show.id))).not.toMatch(/RC!!|rated|paid too|"note/);
  // The same as without any note at all.
  getDb().prepare("DELETE FROM file_notes").run();
  expect(said()).toEqual(noted);
  // What buyers read is no secret of the owner's, and still not what a visitor's search reads.
  updateCard(andre.id, listMyCards(andre.id, { q: "larkin" })[0].id, { notes: "clean corners" });
  expect([numbers("larkin corners"), searchShow(show.id, { q: "larkin corners" })]).toEqual([["281"], []]);
});
