// How people ask at a table, against one sheet of cards: every question with the right answer. Each is asked in the show, in My cards, at the
// vendor's own table and in the copy on a phone. The answers were written before the rules; do not bend one to fit a rule.
import { beforeAll, describe, expect, it } from "vitest";
import { addCardsToCase, askEveryShow, askedAtTable, askingAt, createShow, createWant, getShow, listMyCards, listWants, meantAmongMine, meantAtShow, organizerAsks, pocketUpdate, registerForShow, saveImport, searchShow, whoHasIt, saying } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { readAgain } from "@/lib/db/read-again";
import { cardSearchText } from "@/lib/db/text";
import { showToday } from "@/lib/format";
import { askPocket, meantInPocket, searchPocket } from "@/lib/pocket/find";
import { unpack, type PocketUpdate } from "@/lib/pocket/format";
import type { Show, User } from "@/lib/types";
import "./all";
import { searchFor, understand } from "./ask";
import { leftOut } from "./correct";
import { askedOf } from "./either";
import { lookIn } from "./look";
import { EITHER } from "./match";
import { isEnough } from "./meaning";
import { askedFor, kindAsked } from "./spoken";

type Row = [key: string, name: string, set: string, number: string, year: number | null, category: string, condition: string, slab?: string, variant?: string, note?: string];
const SHEET: Row[] = [
  ["ud1", "Ken Griffey Jr", "Upper Deck", "1", 1989, "Baseball", "M"], ["don33", "Ken Griffey Jr.", "Donruss", "33", 1989, "Baseball", "off ctr"], ["bow", "Ken Griffey Junior", "Bowman", "220", 1989, "", "", "PSA 9"],
  ["top93", "Ken Griffey Jr", "Topps", "179", 1993, "Baseball", "NM", "", "", "nice"], ["griffsr", "Ken Griffey Sr", "Topps", "128", 1980, "Baseball", "EX"],
  ["rip", "Cal Ripken Jr", "Topps Traded", "98T", 1982, "Baseball", "NM-MT", "", "Rookie"], ["ryan", "Nolan Ryan", "Topps", "595", 1976, "Baseball", "VG"], ["puck", "Kirby Puckett", "Donruss", "182", 1987, "Baseball", "Good"],
  ["mj", "Michael Jordan", "Fleer", "57", 1986, "Basketball", "", "PSA 8", "Rookie"], ["shaq", "Shaquille O'Neal", "Hoops", "442", 1992, "Basketball", "Near Mint"], ["bird", "Larry Bird", "Topps", "34", 1980, "Basketball", "Poor"],
  ["barry", "Barry Sanders", "Score", "257", 1989, "Football", "Excellent", "", "Rookie"], ["brady", "Tom Brady", "Bowman", "236", 2000, "Football", "", "BGS 9.5"],
  ["yzer", "Steve Yzerman", "O-Pee-Chee", "67", 1984, "Hockey", "Very Good"], ["gretz", "Wayne Gretzky", "O-Pee-Chee", "18", 1979, "", "poor"],
  ["zard", "Charizard", "Base Set", "4/102", 1999, "Pokemon", "Mint"], ["zardG", "Charizard", "Base Set 2", "4/130", 2000, "Pokemon", "", "CGC 7"], ["zardEx", "Charizard ex", "Obsidian Flames", "125/197", 2023, "Pokemon", "NM"],
  ["pika", "Pikachu", "Jungle", "60/64", 1999, "Pokemon", "LP", "", "1st Edition"], ["mewtwo", "Mewtwo", "Base Set", "10/102", 1999, "Pokemon", "HP"], ["lotus", "Black Lotus", "Unlimited", "", 1993, "Magic", "DMG"],
  ["luffy", "Monkey D. Luffy", "Romance Dawn", "OP01-003", 2022, "One Piece", "NM"], ["stone", "Steve Austin", "Raw Deal", "9", 1999, "Wrestling", "", "PSA 10"],
  ["isi", "Isiah Thomas", "Fleer", "109", 1986, "Basketball", "NM"], ["isiRc", "Isiah Thomas RC", "Star", "261", 1984, "Basketball", "EX"], ["hurt", "Frank Thomas", "Leaf", "300", 1990, "Baseball", "Mint"], ["kobe", "Kobe Bryant", "Topps Chrome", "138", 1996, "Basketball", "", "PSA 8", "Rookie"],
  ["bron", "LeBron James", "Upper Deck", "3", 2005, "Basketball", "NM"], ["rai", "Raichu", "Fossil", "14/62", 1999, "Pokemon", "NM", "", "1st Ed"], ["cab", "Miguel Cabrera", "Topps", "10", 2008, "Baseball", "NM"],
];
const G89 = "ud1 don33 bow", JR = `${G89} top93`;
/** [what they ask, the cards]. */
const ASKED: [string, string][] = [
  // Junior and Senior
  ["got any Ken Griffey Junior?", JR], ["Griffey Junior", JR], ["griffey jr", JR], ["Griffey Jr.", JR], ["junior griffey", JR], ["ripken junior", "rip"], ["Cal Ripken Jr", "rip"], ["griffey senior", "griffsr"], ["Ken Griffey Sr.", "griffsr"], ["junior 1989", G89],
  // How it is kept
  ["mint griffey", "ud1"], ["mint charizard", "zard"], ["charizard mint", "zard"], ["near mint griffey", "top93"], ["near mint charizard", "zardEx"], ["near mint shaq", "shaq"], ["excellent barry sanders", "barry"], ["very good yzerman", "yzer"],
  ["good puckett", "puck"], ["poor larry bird", "bird"], ["poor gretzky", "gretz"], ["lightly played pikachu", "pika"], ["heavily played mewtwo", "mewtwo"], ["damaged lotus", "lotus"], ["got a mint one of griffey", "ud1"], ["ripken near mint", "rip"],
  // Slabs and loose cards
  ["graded griffey", "bow"], ["slabbed griffey", "bow"], ["got any graded griffeys", "bow"], ["raw griffey", "ud1 don33 top93 griffsr"], ["ungraded griffey jr", "ud1 don33 top93"], ["griffey slab", "bow"], ["graded charizard", "zardG"], ["raw charizard", "zard zardEx"], ["graded brady", "brady"], ["griffey psa 9", "bow"], ["psa 9 mint griffey", "bow"], ["graded jordan", "mj"], ["raw deal", "stone"], ["graded", "bow mj brady zardG stone kobe"],
  // Off center
  ["off center griffey", "don33"], ["off centre griffey", "don33"], ["griffey off ctr", "don33"], ["griffey oc", "don33"], ["off-center griffey", "don33"],
  // Years
  ["griffey 80s", `${G89} griffsr`], ["80s griffey", `${G89} griffsr`], ["1980s griffey", `${G89} griffsr`], ["eighties griffey", `${G89} griffsr`], ["griffey 90s", "top93"], ["griffey 80's", `${G89} griffsr`], ["griffey 89", G89], ["griffey '93", "top93"], ["seventies nolan ryan", "ryan"], ["90s charizard", "zard"], ["jordan 57", "mj"], ["80s topps", "griffsr rip bird"],
  // Sports and games
  ["hockey", "yzer"], ["any hockey?", "yzer"], ["pokemon", "zard zardG zardEx pika mewtwo rai"], ["do you have pokemon cards", "zard zardG zardEx pika mewtwo rai"], ["football", "barry brady"], ["nba", "mj shaq bird isi isiRc kobe bron"], ["basketball", "mj shaq bird isi isiRc kobe bron"], ["80s basketball", "mj bird isi isiRc"], ["graded football", "brady"], ["magic", "lotus"], ["one piece", "luffy"], ["mint pokemon", "zard"], ["nhl", "yzer"],
  // As before
  ["Barry Sanders rookie", "barry"], ["gretzky opc", "gretz"], ["charizard 4", "zard zardG"], ["charizard ex", "zardEx"], ["pikachu 1st ed", "pika"], ["shaq", "shaq"], ["ud griffey", "ud1"], ["luffy op01", "luffy"], ["jungle pikachu", "pika"],
  // Names as they are heard, nicknames, two at once
  ["Isaiah Thomas", "isi isiRc"], ["got any Isaiah Thomas?", "isi isiRc"], ["isaiah thomas rookie", "isiRc"], ["isaiah thomas 86", "isi"], ["Isiah Thomas", "isi isiRc"], ["Griffy", `${JR} griffsr`], ["griffy jr", JR], ["ken griffy", `${JR} griffsr`], ["graded griffy", "bow"], ["Yserman", "yzer"],
  ["MJ", "mj"], ["mj rookie", "mj"], ["big hurt", "hurt"], ["Kobe or LeBron", "kobe bron"], ["Kobe and LeBron", "kobe bron"], ["Kobe/LeBron", "kobe bron"], ["Kobe, LeBron", "kobe bron"], ["do you have Kobe or LeBron?", "kobe bron"], ["Isaiah Thomas or Griffy", `isi isiRc ${JR} griffsr`],
  ["first edition raichu", "rai"], ["1st edition raichu", "rai"], ["1st ed raichu", "rai"], ["first edition pikachu", "pika"], ["1st ed pikachu", "pika"], ["do you have any Nolan Ryan", "ryan"], ["psa 10", "stone"],
];
/** What no card says: [what they ask, the word that the page names, the rest that it shows]. */
const LEFT_OUT: [string, string, string][] = [
  ["griffey sparkly", "sparkly", `${JR} griffsr`], ["mint yzerman", "mint", "yzer"], ["graded pikachu", "graded", "pika"], ["seventies pikachu", "seventies", "pika"], ["hockey griffey", "hockey", `${JR} griffsr`], ["off center charizard", "off center", "zard zardG zardEx"],
  ["mint griffey sparkly", "sparkly", "ud1"], ["blingy charizard", "blingy", "zard zardG zardEx"], ["poor brady", "poor", "brady"], ["near mint jordan", "near mint", "mj"], ["90s barry sanders", "90s", "barry"],
];
/** Known names and sets that are not here: nothing is left out, and it counts as asked. */
const MISSING = ["ken caminiti", "griffey pinnacle finest 1997", "jordan love", "dark magician girl", "charizard bgs 9", "griffey 1997", "umbreon", "89 Griffey PSA 10", "Griffey 90 Leaf", "Topps Chrome Griffey", "Sammy Sosa", "86 topps jordan", "ohtani", "mickey mantle", "wemby", "Miggy", "Stevie Y", "zeke thomas"];

const ids = new Map<number, string>();
let sam: User, bo: User, fan: User, org: User, show: Show;
const say = (cards: readonly object[]) => cards.map((c) => ids.get("card_id" in c ? (c.card_id as number) : (c as { id: number }).id)).sort().join(" ");
const right = (keys: string) => keys.split(" ").filter(Boolean).sort().join(" ");
beforeAll(() => {
  freshDb();
  [sam, bo, fan, org] = [makeUser("Sam"), makeUser("Bo"), makeUser("Fan"), makeUser("Org")];
  const today = showToday("UTC");
  show = createShow(org.id, { name: "Big Show", starts_on: today, ends_on: today, timezone: "UTC" });
  registerForShow(sam.id, show.id, "A1"); registerForShow(bo.id, show.id, "B2");
  const made = saveImport(sam.id, "generic", SHEET.map(([key, name, set_name, card_number, year, category, condition, slab = "", variant = "", notes = ""]) =>
    imported({ name, set_name, card_number, year, category, condition, grader: slab.split(" ")[0], grade: slab.split(" ")[1] ?? "", variant, notes, dedupe_key: key }))).cardIds;
  made.forEach((id, i) => ids.set(id, SHEET[i][0]));
  addCardsToCase(sam.id, show.id, made);
});
const copy = () => unpack((JSON.parse(pocketUpdate(getShow(show.id)!.slug, "", Date.now())!.body!) as PocketUpdate).parts);
const keyOf = (c: { name: string; set_name: string; card_number: string }) => SHEET.find((r) => r[1] === c.name && r[2] === c.set_name && r[3] === c.card_number)![0];
const places: [string, (q: string) => { found: string; meant: string }][] = [
  ["at the vendor's own table", (q) => { const l = lookIn(listMyCards(sam.id), (c) => cardSearchText(c), askedOf(q)); return { found: say(l.found), meant: l.meant }; }],
  ["in My cards", (q) => { const w = askedFor(q), had = listMyCards(sam.id, { q: w }), m = had.length ? null : meantAmongMine(sam.id, q); return { found: say(m?.found ? listMyCards(sam.id, { q: m.q }) : had), meant: m?.q ?? "" }; }],
  ["in the show", (q) => { const w = askedFor(q), had = searchShow(show.id, { q: w }), u = had.length ? null : understand(q, false, askingAt(show.id)), m = meantAtShow(show.id, w); return { found: say(had.length ? had : u?.any ? searchShow(show.id, { q: searchFor(u) }) : m?.found ? searchShow(show.id, { q: m.q }) : []), meant: had.length ? "" : m?.q ?? "" }; }],
  ["in the copy on a phone", (q) => { const w = askedFor(q), c = copy(), had = searchPocket(c, { q: w }), any = had.length ? undefined : askPocket(c, { q }).asked.any, m = had.length ? null : any ? { q: any.join(EITHER), found: true } : meantInPocket(c, w); return { found: (m?.found ? searchPocket(c, { q: m.q }) : had).map(keyOf).sort().join(" "), meant: m?.q ?? "" }; }],
];

it("is a table worth its name", () => { expect(new Set(ASKED.map(([q]) => q)).size).toBeGreaterThanOrEqual(60); });
describe.each(places)("%s", (_, ask) => {
  it("every question has the right answer", () => {
    expect(ASKED.map(([q]) => `${q}: ${ask(q).found}`)).toEqual(ASKED.map(([q, a]) => `${q}: ${right(a)}`));
  });
  it("what no card says is named, and the rest is shown", () => {
    const got = LEFT_OUT.map(([q]) => { const a = ask(q); return `${q}: ${leftOut(askedFor(q), a.meant)} ${a.found}`; });
    expect(got).toEqual(LEFT_OUT.map(([q, word, rest]) => `${q}: “${word}” ${right(rest)}`));
  });
  it("a card that is not here is not another one", () => { expect(MISSING.map((q) => [q, ask(q).found])).toEqual(MISSING.map((q) => [q, ""])); });
});

it("the page of all shows has the same answers, and reads a slab and a decade as a filter that it names", () => {
  const every = (q: string) => { const a = askEveryShow(q, 50, showToday("UTC")); return { found: say(a.found.flatMap((f) => f.entries)), meant: a.asked.meant?.q ?? "", wishes: a.asked.wishes }; };
  expect(ASKED.map(([q]) => `${q}: ${every(q).found}`)).toEqual(ASKED.map(([q, a]) => `${q}: ${right(a)}`));
  const filters = ["graded pikachu", "seventies pikachu", "90s barry sanders"];
  for (const q of filters) expect(every(q), q).toMatchObject({ found: "", wishes: q.startsWith("graded") ? { graded: true } : q.startsWith("90s") ? { from: 1990, to: 1999 } : { from: 1970, to: 1979 } });
  for (const [q, word, rest] of LEFT_OUT.filter(([q]) => !filters.includes(q))) expect([leftOut(askedFor(q), every(q).meant), every(q).found], q).toEqual([`“${word}”`, right(rest)]);
  // A grade that is not here: this page shows the card in its other grades, and says so.
  for (const q of MISSING.filter((q) => !/bgs|psa/i.test(q))) expect(every(q).found, q).toBe("");
});
it("a want finds the same", () => {
  for (const query of ["Ken Griffey Junior", "ripken junior", "graded charizard", "mint charizard"]) createWant(fan.id, { query });
  expect(Object.fromEntries(listWants(fan.id).map((w) => [w.query, say(w.matches)]))).toEqual({ "Ken Griffey Junior": right(JR), "ripken junior": "rip", "graded charizard": "zardG", "mint charizard": "zard" });
});
it("whoever stands at another table hears who has it, and the organizer reads nothing of a word that was not understood", () => {
  for (const q of ["Ken Griffey Junior", "mint charizard", "off center griffey", "hockey", "griffey sparkly"]) expect(whoHasIt(bo.id, show.id, q).booths.map((b) => b.vendor), q).toEqual(["Sam"]);
  const before = organizerAsks(org.id, show.id);
  for (const q of ["griffey sparkly", "mint yzerman", "seventies pikachu", "soccer", "any lorcana?"]) expect(askedAtTable(bo.id, show.id, q), q).toBe(false);
  expect(organizerAsks(org.id, show.id)).toEqual(before);
  // Understood, and it counts as a question for a Pikachu, which is here.
  expect(askedAtTable(bo.id, show.id, "graded pikachu")).toBe(true);
  expect(organizerAsks(org.id, show.id).missing).toEqual([]);
  for (const q of MISSING) expect(askedAtTable(bo.id, show.id, q), q).toBe(true);
  expect(["any hockey?", "pokemon cards", "hockey yzerman", "griffey"].map(kindAsked)).toEqual(["hockey", "pokemon", "", ""]);
});
it("what a vendor wrote for themselves stays theirs", () => {
  getDb().prepare("INSERT OR REPLACE INTO file_notes (card_id, note) SELECT id, 'mint, off center, graded once' FROM cards WHERE name = 'Black Lotus'").run();
  expect(say(listMyCards(sam.id, { q: "off center lotus" }))).toBe("lotus");
  for (const q of ["off center lotus", "graded lotus", "mint lotus"]) {
    expect(searchShow(show.id, { q }), q).toEqual([]);
    expect(searchPocket(copy(), { q }), q).toEqual([]);
    expect(whoHasIt(bo.id, show.id, q).meant, q).toBe("lotus");
  }
});
it("says how many there are at home, not how many it names", () => {
  const later = createShow(org.id, { name: "Next Show", starts_on: showToday("UTC"), ends_on: showToday("UTC"), timezone: "UTC" });
  registerForShow(sam.id, later.id, "A1");
  const at = (q: string) => { const r = whoHasIt(sam.id, later.id, q); return [r.home!.length, r.homeAll, listMyCards(sam.id, { q: r.meant ?? q }).length]; };
  expect([at("topps"), at("eighties"), at("1989"), at("charizard"), at("ken griffey junior")]).toEqual([[5, 7, 7], [5, 12, 12], [4, undefined, 4], [3, undefined, 3], [4, undefined, 4]]);
  // Also by a note of their own.
  getDb().prepare("INSERT OR REPLACE INTO file_notes (card_id, note) SELECT id, 'from the topps box' FROM cards WHERE name IN ('Pikachu', 'Black Lotus')").run();
  expect(at("topps")).toEqual([7, 9, 9]);
});
it("a card from before is found the same way once the site has started again", () => {
  getDb().prepare("UPDATE card_search SET text = substr(text, 1, instr(text, ' =')) WHERE instr(text, ' =') > 0").run();
  expect(say(listMyCards(sam.id, { q: "graded griffey" }))).toBe("");
  getDb().prepare("DELETE FROM db_state WHERE key = 'marked'").run();
  readAgain(getDb());
  expect(say(listMyCards(sam.id, { q: "graded griffey" }))).toBe("bow");
  expect(say(listMyCards(sam.id, { q: "mint griffey" }))).toBe("ud1");
});
it("at the table two letters are enough for a nickname, and the whole question is answered: the case, home and the room", () => {
  expect(["MJ", "mj ", "ud", "mo"].map(isEnough)).toEqual([true, true, false, false]);
  const next = createShow(org.id, { name: "Third Show", starts_on: showToday("UTC"), ends_on: showToday("UTC"), timezone: "UTC" }), of = (key: string) => [...ids].find(([, k]) => k === key)![0];
  registerForShow(sam.id, next.id, "A1"); registerForShow(bo.id, next.id, "B2");
  saying({ do: "later" }, () => addCardsToCase(sam.id, next.id, ["isi", "kobe"].map(of)));
  const at = (who: User, q: string) => { const r = whoHasIt(who.id, next.id, q); return [r.home!.map((c) => ids.get(c.card_id)).sort().join(" "), r.booths.map((b) => b.vendor).join(" "), r.meant ?? ""]; };
  expect(at(sam, "Isaiah Thomas")).toEqual(["isiRc", "", "isiah thomas"]);
  expect(at(bo, "Isaiah Thomas")).toEqual(["", "Sam", "isiah thomas"]);
  expect(at(sam, "Kobe or LeBron")).toEqual(["bron", "", "Kobe\nLeBron"]);
  expect(at(bo, "Kobe and LeBron")).toEqual(["", "Sam", "Kobe"]);
  expect([at(sam, "MJ")[0], at(sam, "michael jordan")[0], at(sam, "first edition raichu")[0], at(sam, "1st edition raichu")[0]]).toEqual(["mj", "mj", "rai", "rai"]);
  for (const q of ["Isaiah Thomas", "Kobe or LeBron", "Kobe and LeBron"]) expect([askedAtTable(sam.id, next.id, q), askedAtTable(bo.id, next.id, "Kobe or LeBron")], q).toEqual([false, false]);
  expect(organizerAsks(org.id, next.id).missing).toEqual([]);
  // The Isaiah Thomas who is spelled like that: he is the one shown, and the other is beside him.
  const [other] = saveImport(bo.id, "generic", [imported({ name: "Isaiah Thomas", set_name: "Prizm", year: 2013, category: "Basketball", dedupe_key: "isaiah" })]).cardIds;
  addCardsToCase(bo.id, next.id, [other]);
  ids.set(other, "isaiah");
  const u = understand("Isaiah Thomas", true, askingAt(next.id));
  expect([say(searchShow(next.id, { q: "Isaiah Thomas" })), u.meant, u.near, meantAtShow(next.id, "Isaiah Thomas")]).toEqual(["isaiah", null, "isiah thomas", null]);
  expect(whoHasIt(sam.id, next.id, "Isaiah Thomas")).toMatchObject({ booths: [{ vendor: "Bo" }], near: "isiah thomas", home: [{ name: "Isiah Thomas RC" }] });
  expect(askEveryShow("Isaiah Thomas", 20, showToday("UTC")).asked.near).toBe("isiah thomas");
  expect(whoHasIt(sam.id, next.id, "Isaiah Thomas").meant).toBeUndefined();
  expect(understand("griffey", true, askingAt(show.id)).near).toBeUndefined();
});
