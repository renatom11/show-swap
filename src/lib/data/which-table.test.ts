// A shop with three tables: which card is on which (src/lib/booths.ts, ./which-table.ts), and what only the shop knows of a card (./shop-marks.ts).
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { whichOfMine } from "@/lib/booths";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import { importCsv, withoutPrices } from "@/lib/importers";
import { searchPocket } from "@/lib/pocket/find";
import { applyUpdate, unpack, type Parts, type PocketUpdate } from "@/lib/pocket/format";
import { cardSearchText } from "@/lib/db/text";
import { lookIn } from "@/lib/search/look";
import { skuFirst } from "@/lib/search/sku";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, asBefore, askedAtTable, whoHasIt, countMyCards, listMyCardIds, waysToPlaces, addToWalk, createWant, getHunt, joinHunt, startHunt, applyListToCase, cardsBySku, cardsCsv, casePlaces, createList, createShow, finishStop, leaveShow, setStatus, soldCsv, forgetPocket, getCase, getRegistration, getWalk, helpAct, helpDesk, listForRequester, requestReservation, joinHelp, listMyCards, moveToTable, noPlaceNoTable, noTableYet, myHelp, openHelp,
  pocketUpdate, registerForShow, saveImport, sayPlaces, searchShow, searchShowBooths, shopMarksOf, updateRegistration,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit", today = showToday(ZONE);
let organizer: User, sam: User, fan: User, show: Show, reg: number;
const FILE = `SKU,Title,Qty on hand,Grade,Loc,List price,Cost
SKU-10003,Gardevoir ex 245/198,2,NM,Binder 2,$25.00,$15.00
SKU-10000,Bulbasaur 166/165,3,LP,Binder 1,$101.00,$60.60
SKU-10010,Giratina V 186/196,1,BGS 9.5,Case A,$350.00,$210.00
SKU-10012,Sylveon V 184/203,1,Raw NM,Binder 1,$34.00,$20.40
SKU-10002,1989 Upper Deck Ken Griffey Jr #1,1,SGC 9,Sports,"$2,360.00","$1,416.00"
`;
const read = (file: string) => importCsv(withoutPrices(file).text);
const bring = (file = FILE) => { const r = read(file); return saveImport(sam.id, r.source, r.cards); };
const cased = () => Object.fromEntries(getCase(reg).map((e) => [e.name.split(" ")[0], e.booth]));
const idOf = (name: string) => getCase(reg).find((e) => e.name.startsWith(name))!.show_card_id;

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org"); sam = makeUser("Sam"); fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: today, ends_on: today, timezone: ZONE });
  registerForShow(sam.id, show.id, "E01, E02, E03");
  reg = getRegistration(sam.id, show.id)!.id;
});

describe("a file with a place for each card", () => {
  it("every place gets its table in one go, and the next file remembers it", () => {
    addCardsToCase(sam.id, show.id, bring().cardIds);
    expect(casePlaces(sam.id, reg)).toEqual([{ place: "Binder 1", cards: 2, table: "" }, { place: "Binder 2", cards: 1, table: "" }, { place: "Case A", cards: 1, table: "" }, { place: "Sports", cards: 1, table: "" }]);
    expect(sayPlaces(sam.id, reg, [{ place: "Binder 1", table: "E01" }, { place: "Binder 2", table: "E02" }, { place: "Case A", table: "e03" }, { place: "Sports", table: "" }])).toBe(4);
    expect(cased()).toEqual({ Bulbasaur: "E01", Sylveon: "E01", Gardevoir: "E02", Giratina: "E03", Upper: "E01, E02, E03" });
    const next = bring(`${FILE.replace("SKU-10000,Bulbasaur 166/165,3,LP,Binder 1", "SKU-10000,Bulbasaur 166/165,3,LP,Case A")}SKU-10099,Snorlax 143/165,1,,Binder 2,$1.00,$1.00\n`);
    addCardsToCase(sam.id, show.id, next.cardIds);
    expect(cased()).toMatchObject({ Bulbasaur: "E03", Snorlax: "E02", Sylveon: "E01" });
  });
  it("a card that was moved by hand stays there when the same file comes again", () => {
    addCardsToCase(sam.id, show.id, bring().cardIds);
    sayPlaces(sam.id, reg, [{ place: "Binder 1", table: "E01" }]);
    moveToTable(sam.id, [idOf("Sylveon")], "E03");
    bring();
    expect(cased()).toMatchObject({ Sylveon: "E03", Bulbasaur: "E01" });
  });
});

describe("cards that have no table yet", () => {
  it("are counted, and those without a place in the file get theirs in one go", () => {
    const { cardIds } = bring(), extra = saveImport(sam.id, "generic", read("Card Name\nMew\nLugia\n").cards).cardIds;
    addCardsToCase(sam.id, show.id, [...cardIds, ...extra]);
    const all = getCase(reg).length;
    expect([noTableYet(sam.id, reg), noPlaceNoTable(sam.id, reg)]).toEqual([all, 2]);
    expect(sayPlaces(sam.id, reg, [{ place: "Binder 1", table: "E01" }], "E02")).toBe(4);
    expect(cased()).toMatchObject({ Mew: "E02", Lugia: "E02", Bulbasaur: "E01" });
    expect([noTableYet(sam.id, reg), noPlaceNoTable(sam.id, reg)]).toEqual([all - 4, 0]);
    setStatus(sam.id, idOf("Giratina"), "sold");
    expect(noTableYet(sam.id, reg)).toBe(all - 5);
    expect(() => sayPlaces(sam.id, reg, [], "E09")).toThrow(/does not name/);
    expect(() => noTableYet(fan.id, reg)).toThrow();
  });
  it("are never spoken of to a shop with one table", () => {
    updateRegistration(sam.id, reg, { booth: "E01" });
    addCardsToCase(sam.id, show.id, bring().cardIds);
    expect([noTableYet(sam.id, reg), noPlaceNoTable(sam.id, reg)]).toEqual([0, 0]);
  });
});

describe("what visitors are told", () => {
  beforeEach(() => {
    addCardsToCase(sam.id, show.id, bring().cardIds, "on_floor", false, "E01");
    moveToTable(sam.id, [idOf("Gardevoir")], "E02");
  });
  it("the search names the card's own table, and the count by booth too", () => {
    expect(searchShow(show.id, { q: "gardevoir" }).map((e) => e.booth)).toEqual(["E02"]);
    const map = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: true, direction: "across" });
    expect(Object.keys(searchShowBooths(show.id, map, { q: "gardevoir" }).booths)).toEqual(["E02"]);
    expect(Object.keys(searchShowBooths(show.id, map, { q: "giratina" }).booths)).toEqual(["E01"]);
  });
  it("the walk leads to that table, and to two when there is a card at each", () => {
    addToWalk(fan.id, idOf("Gardevoir"));
    expect(getWalk(fan.id, show.id).stops.map((s) => s.booth)).toEqual(["E02"]);
    addToWalk(fan.id, idOf("Giratina"));
    const stops = getWalk(fan.id, show.id).stops;
    expect(stops.map((s) => [s.booth, s.show_vendor_id]).sort()).toEqual([["E01", reg], ["E02", reg]]);
    finishStop(fan.id, show.id, stops.find((s) => s.booth === "E02")!.id);
    expect(getWalk(fan.id, show.id).stops.map((s) => s.booth)).toEqual(["E01"]);
  });
  it("the saved copy on a phone says the same", () => {
    forgetPocket();
    const update = JSON.parse(pocketUpdate(show.slug, "", Date.now())!.body!) as PocketUpdate, saved = unpack(applyUpdate(null, update) as Parts);
    expect(searchPocket(saved, { q: "gardevoir" }).map((e) => e.booth)).toEqual(["E02"]);
    expect(JSON.stringify(update)).not.toMatch(/SKU|Binder|Case A/);
  });
  it("not said is a question, and the walk has one stop for it", () => {
    moveToTable(sam.id, [idOf("Gardevoir"), idOf("Giratina")], "");
    addToWalk(fan.id, idOf("Gardevoir")); addToWalk(fan.id, idOf("Giratina"));
    const stops = getWalk(fan.id, show.id).stops;
    expect(stops).toHaveLength(1);
    expect(JSON.stringify(stops)).toContain("E01, E02 or E03, ask there");
  });
  it("down to one table takes it all back and loses no card, and a number taken out is not said", () => {
    updateRegistration(sam.id, reg, { booth: "E01, E03" });
    expect(cased()).toMatchObject({ Gardevoir: "E01, E03", Giratina: "E01" });
    updateRegistration(sam.id, reg, { booth: "E05" });
    expect(new Set(Object.values(cased()))).toEqual(new Set(["E05"]));
    expect(getCase(reg)).toHaveLength(5);
    updateRegistration(sam.id, reg, { booth: "E01, E02, E03" });
    expect(getCase(reg).some((e) => e.at_table)).toBe(false);
  });
});

describe("whose word it is", () => {
  it("nobody else's, and only a table the shop has", () => {
    addCardsToCase(sam.id, show.id, bring().cardIds);
    const ids = [idOf("Gardevoir")];
    expect(() => moveToTable(fan.id, ids, "E02")).toThrow();
    expect(() => moveToTable(sam.id, ids, "E09")).toThrow(/does not name/);
    expect(() => casePlaces(fan.id, reg)).toThrow();
    expect(() => sayPlaces(fan.id, reg, [])).toThrow();
  });
  it("a list goes to the table that was picked", () => {
    const list = createList(sam.id, "Show stock", bring().cardIds);
    applyListToCase(sam.id, list.id, show.id, "on_floor", "E03");
    expect(new Set(Object.values(cased()))).toEqual(new Set(["E03"]));
  });
  it("a vendor with one table is asked nothing and told nothing", () => {
    updateRegistration(sam.id, reg, { booth: "E01" });
    addCardsToCase(sam.id, show.id, bring().cardIds, "on_floor", false, "E02");
    expect([casePlaces(sam.id, reg), getCase(reg).some((e) => e.at_table)]).toEqual([[], false]);
    expect(() => sayPlaces(sam.id, reg, [{ place: "Case A", table: "E01" }])).toThrow();
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM case_places").get()).toEqual({ n: 0 });
  });
});

describe("the shop's own number", () => {
  beforeEach(() => { addCardsToCase(sam.id, show.id, bring().cardIds); });
  it("finds the card for the vendor, whole or by its number, and never in part", () => {
    for (const q of ["SKU-10003", "sku 10003", "10003"]) expect(listMyCards(sam.id, { q }).map((c) => c.name), q).toEqual(["Gardevoir ex"]);
    for (const q of ["1000", "gardevoir ex 10003 nm", "3"]) expect(cardsBySku(sam.id, q), q).toEqual([]);
    expect(cardsBySku(fan.id, "10003")).toEqual([]);
    expect([...shopMarksOf(fan.id, listMyCards(sam.id).map((c) => c.id))]).toEqual([]);
  });
  it("is in their own download, and finds nothing for a visitor", () => {
    expect(cardsCsv(sam.id)).toMatch(/SKU,Location\r\n/);
    expect(cardsCsv(sam.id)).toContain("SKU-10003,Binder 2");
    expect(searchShow(show.id, { q: "SKU-10003" })).toEqual([]);
    saveImport(fan.id, "generic", [imported({ name: "Mew" })]);
    expect(cardsCsv(fan.id)).not.toMatch(/SKU|Location/);
  });
  it("whoever helps at the table sees it, and the table", () => {
    moveToTable(sam.id, [idOf("Gardevoir")], "E02");
    openHelp(sam.id, show.id);
    joinHelp(fan.id, show.id, myHelp(sam.id, show.id)!.code!.code);
    expect(helpDesk(fan.id, show.id)!.cards.find((c) => c.name.startsWith("Gardevoir"))).toMatchObject({ sku: "SKU-10003", table: "E02", condition: "NM" });
    expect(helpDesk(fan.id, show.id)!.cards.find((c) => c.name.startsWith("Giratina"))).toMatchObject({ table: "" });
  });
  it("and the binder, for the vendor and the helper, who find what lies there by saying it", () => {
    moveToTable(sam.id, [idOf("Bulbasaur"), idOf("Gardevoir")], "E02");
    openHelp(sam.id, show.id);
    joinHelp(fan.id, show.id, myHelp(sam.id, show.id)!.code!.code);
    const cards = helpDesk(fan.id, show.id)!.cards, at = (q: string) => skuFirst(cards, q, []).found.map((c) => c.name).sort();
    expect(cards.find((c) => c.name.startsWith("Bulbasaur"))).toMatchObject({ table: "E02", place: "Binder 1" });
    expect([at("E02"), at("table e02"), at("Binder 1"), at("e02, binder 1"), at("Case A"), at("Binder"), at("E0")]).toEqual([["Bulbasaur", "Gardevoir ex"], ["Bulbasaur", "Gardevoir ex"], ["Bulbasaur", "Sylveon V"], ["Bulbasaur"], ["Giratina V"], [], []]);
    // The hold they answer says it too. Never the person who asks.
    const r = requestReservation(organizer.id, idOf("Bulbasaur")), desk = helpDesk(fan.id, show.id)!;
    helpAct(fan.id, { help: desk.id, act: "hold", ref: r.id, say: "yes", sure: false, tap: "t1", ageMs: 0 });
    expect(helpDesk(fan.id, show.id)!.done[0].title).toContain("table E02, Binder 1");
    expect(JSON.stringify([listForRequester(organizer.id), searchShow(show.id, { q: "bulbasaur" })])).not.toContain("Binder");
  });
  it("one table: the place all the same, and nothing about tables", () => {
    updateRegistration(sam.id, reg, { booth: "E01" });
    openHelp(sam.id, show.id);
    joinHelp(fan.id, show.id, myHelp(sam.id, show.id)!.code!.code);
    const cards = helpDesk(fan.id, show.id)!.cards;
    expect([cards.some((c) => c.table !== undefined), cards.find((c) => c.name.startsWith("Giratina"))?.place]).toEqual([false, "Case A"]);
    expect(skuFirst(cards, "Case A", []).found.map((c) => c.name)).toEqual(["Giratina V"]);
    expect(JSON.stringify([searchShow(show.id, {}), searchShow(show.id, { q: "case a" })])).not.toMatch(/Case A|Binder/);
  });
});

describe("bins", () => {
  const SHEET = readFileSync(new URL("../importers/fixtures/own-sheet.csv", import.meta.url), "utf8");
  const names = (filters: Parameters<typeof listMyCards>[1]) => listMyCards(sam.id, filters).map((c) => c.name).sort();
  beforeEach(() => { updateRegistration(sam.id, reg, { booth: "F7" }); });
  it("one or a few of them go into the case without a second file", () => {
    bring(SHEET);
    expect(names({ q: "bin 12" })).toEqual(["MOSSCAT", "Otis Brandt", "Tor Lindqvist RC"]);
    const ids = listMyCardIds(sam.id, { q: "bins 10 to 13", notAtShow: show.id });
    expect([ids.length, countMyCards(sam.id, { q: "bins 10 to 13" }), waysToPlaces(sam.id)]).toEqual([6, 6, ["Bin 16", "Bin 16 to 19"]]);
    addCardsToCase(sam.id, show.id, ids);
    expect([names({ q: "bins 10 to 13", notAtShow: show.id }), getCase(reg).length]).toEqual([[], 6]);
    expect(whichOfMine("F7", "", shopMarksOf(sam.id, ids).get(ids[0]))).toMatch(/^Bin 1[0-3]/);
    for (const q of ["bin 10 11 12 13", "bins 10, 11, 12 and 13"]) expect(names({ q }), q).toEqual(names({ q: "bins 10 to 13" }));
    expect([names({ q: "bin 7 89 lindqvist" }), names({ q: "bin 7 88 lindqvist" })]).toEqual([["Lindqvist, Tor"], []]);
    // What is not in the case is found at the table too, with its bin. A bin is no card that somebody asked for.
    expect(whoHasIt(sam.id, show.id, "bin 7")).toMatchObject({ home: [{ name: "Lindqvist, Tor", place: "Bin 7" }], booths: [], own: true });
    expect(whoHasIt(sam.id, show.id, "halvorsen").home).toMatchObject([{ place: "Bin 16" }]);
    expect([askedAtTable(sam.id, show.id, "bin 7"), whoHasIt(sam.id, show.id, "bin 12").booths]).toEqual([false, []]);
    expect([names({ q: "bin 77" }), waysToPlaces(fan.id), listMyCards(fan.id, { q: "bin 12" })]).toEqual([[], [], []]);
    expect(JSON.stringify([searchShow(show.id, {}), searchShow(show.id, { q: "bin 12" })])).not.toMatch(/Bin \d/);
  });
  it("a name and a bin are the cards of that name in that bin, for the vendor and who helps, and nothing for anybody else", () => {
    bring(SHEET);
    const mine = ["lindqvist bin 12", "Lindqvist in bin 12", "bin 12 lindqvist", "lindqvist bins 10 to 13", "lindqvist bin 10 11 12", "lindqvist bins 10, 11 and 12", "bin 10 11 12 lindqvist", "bins 10, 12 lindqvist"];
    for (const q of mine) expect(names({ q }), q).toEqual(["Tor Lindqvist RC"]);
    expect([names({ q: "lindqvist '89 bin 7" }), names({ q: "pennington bin 12" }), names({ q: "pennington bin 77" })]).toEqual([["Lindqvist, Tor"], [], []]);
    expect(whoHasIt(sam.id, show.id, "lindqvist bin 12")).toMatchObject({ own: true, home: [{ name: "Tor Lindqvist RC", place: "Bin 12" }], booths: [] });
    addCardsToCase(sam.id, show.id, listMyCardIds(sam.id));
    openHelp(sam.id, show.id);
    joinHelp(fan.id, show.id, myHelp(sam.id, show.id)!.code!.code);
    const cards = helpDesk(fan.id, show.id)!.cards, text = (c: (typeof cards)[number]) => cardSearchText({ cert_number: "", ...c });
    for (const q of mine) expect(skuFirst(cards, q, [], (these, words) => lookIn(these, text, words, false).found).found.map((c) => c.name), q).toEqual(["Tor Lindqvist RC"]);
    // Nothing of it leaves the table: not to a visitor, nor to a vendor beside it, nor to the organizer.
    const guest = makeUser("Guest");
    registerForShow(guest.id, show.id, "G1");
    for (const q of [...mine, "bin 12"]) {
      expect([searchShow(show.id, { q }), whoHasIt(guest.id, show.id, q).booths, listMyCards(guest.id, { q }), askedAtTable(sam.id, show.id, q)], q).toEqual([[], [], [], false]);
      expect(JSON.stringify(whoHasIt(guest.id, show.id, q)), q).not.toMatch(/"place"|"own"/);
    }
    // A bin of theirs, and no such card in it: nobody is asked for one, and the organizer reads nothing.
    expect([whoHasIt(sam.id, show.id, "mewtwo bin 12").own, askedAtTable(sam.id, show.id, "mewtwo bin 12"), askedAtTable(sam.id, show.id, "mewtwo")]).toEqual([true, false, true]);
  });
  it("a card that was saved before its year was read is that card, with its year", () => {
    // As it was: "YR" was no year, and a line between the cards was a card.
    const { cards } = read(SHEET), old = saveImport(sam.id, "generic", cards.map((c) => ({ ...c, year: null, dedupe_key: c.old_key ?? c.dedupe_key })));
    addCardsToCase(sam.id, show.id, old.cardIds);
    const again = () => saveImport(sam.id, "generic", asBefore(sam.id, "generic", read(SHEET).cards));
    for (let i = 0; i < 2; i++) expect(again()).toMatchObject({ created: 0, updated: cards.length, cardIds: old.cardIds });
    expect(listMyCards(sam.id).map((c) => c.year).sort()).toEqual(cards.map((c) => c.year).sort());
    expect(names({ q: "lindqvist 1989" })).toEqual(["Lindqvist, Tor", "Tor Lindqvist RC"]);
  });
  it("two years of one card stay two cards, whatever the order of the file", () => {
    const file = (rows: string[]) => `Name,Set,#,YR\n${rows.join("\n")}\n`, a = "Mew,Topps,1,'89", b = "Mew,Topps,1,'90";
    const [first] = saveImport(sam.id, "generic", read(file([a])).cards.map((c) => ({ ...c, year: null, dedupe_key: c.old_key! }))).cardIds;
    const save = (rows: string[]) => saveImport(sam.id, "generic", asBefore(sam.id, "generic", read(file(rows)).cards));
    expect(save([a, b]).created).toBe(1);
    expect(save([b, a]).created).toBe(0);
    expect(listMyCards(sam.id).map((c) => [c.id === first, c.year]).sort()).toEqual([[false, 1990], [true, 1989]]);
  });
});

describe("friends who share the tables", () => {
  it("a shop with three tables is one of them, and it is seen to when its last table is", () => {
    addCardsToCase(sam.id, show.id, bring().cardIds);
    sayPlaces(sam.id, reg, [{ place: "Binder 1", table: "E01" }, { place: "Case A", table: "E03" }]);
    const mia = makeUser("Mia"), wants = ["Bulbasaur", "Giratina"].map((name) => createWant(fan.id, { query: name }).id);
    startHunt(fan.id, show.id, { name: "Fan", wants });
    joinHunt(mia.id, show.id, getHunt(fan.id, show.id)!.code!, { name: "Mia", wants: [] });
    const people = [fan, mia], count = (u: User) => getHunt(u.id, show.id)!.count, stops = (u: User) => getWalk(u.id, show.id).stops;
    const goes = people.find((u) => stops(u).length > 0)!, stays = people.find((u) => u !== goes)!;
    expect([stops(goes).map((s) => s.booth).sort(), stops(stays)]).toEqual([["E01", "E03"], []]);
    expect([count(goes), count(stays)]).toMatchObject([{ all: 1, mine: 1 }, { all: 1, mine: 0 }]);
    finishStop(goes.id, show.id, stops(goes)[0].id);
    expect([stops(goes).length, count(goes).mine, count(stays).all, stops(stays).length]).toEqual([1, 1, 1, 0]);
    finishStop(goes.id, show.id, stops(goes)[0].id);
    expect([stops(goes).length, stops(stays).length, count(goes).all, count(stays).all]).toEqual([0, 0, 0, 0]);
  });
});

describe("what went at a shop with three tables", () => {
  it("is on the list with its table and its number, before and after leaving, and is back on that table", () => {
    addCardsToCase(sam.id, show.id, bring().cardIds);
    sayPlaces(sam.id, reg, [{ place: "Binder 1", table: "E01" }, { place: "Case A", table: "E03" }]);
    for (const n of ["Bulbasaur", "Bulbasaur", "Giratina"]) setStatus(sam.id, getCase(reg).find((e) => e.name.startsWith(n) && e.status === "available")!.show_card_id, "sold");
    const list = () => soldCsv(sam.id, show)!.split("\r\n").map((l) => l.split(","));
    const said = () => { const rows = list(), at = (h: string) => rows[0].indexOf(h); return rows.filter((r) => r[at("Card")]).map((r) => [r[at("Card")], r[at("Copies")], r[at("Booth")], r[at("SKU")]].join("|")); };
    const want = ["Card|Copies|Booth|SKU", "Bulbasaur|2|E01|SKU-10000", "Giratina V|1|E03|SKU-10010"];
    expect(said().slice(0, 3)).toEqual(want.slice(0, 3));
    const gone = () => getCase(getRegistration(sam.id, show.id)!.id).filter((e) => e.status === "sold").map((e) => `${e.name} ${e.booth}`).sort();
    const before = gone();
    expect(before).toEqual(["Bulbasaur E01", "Bulbasaur E01", "Giratina V E03"]);
    leaveShow(sam.id, show.id);
    expect(said().slice(0, 3)).toEqual(want.slice(0, 3));
    registerForShow(sam.id, show.id, "E01, E02, E03");
    expect(gone()).toEqual(before);
    // Undone, it is with the others on that table.
    reg = getRegistration(sam.id, show.id)!.id;
    setStatus(sam.id, getCase(reg).find((e) => e.name === "Bulbasaur")!.show_card_id, "available");
    expect(getCase(reg).find((e) => e.name === "Bulbasaur" && e.status === "available")).toMatchObject({ booth: "E01" });
  });
});
