// A vendor's own sheet, typed as people write cards: the year alone, in front or behind (DOT-1, DOT-2, DOT-5).
import { isOnly } from "@/lib/search/surname";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers({ host: "x" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import { askedAbout } from "@/app/cards/import/OwnList";
import { POST as preview } from "@/app/cards/import/preview/route";
import { POST as save } from "@/app/cards/import/save/route";
import { NO_FIXES, type ImportPreview, type ImportSaved } from "@/app/cards/import/types";
import { addCardsToCase, addToWalk, answerReadAgain, createShow, getCard, getCase, getRegistration, keepOne, leaveTwice, requestReservation, setStatus, twiceFor, twoAgain, updateCard, listMyCards, myDigBoxes, readAgainFor, saveDigBox, digBoxesAt, registerForShow, saveImport, saySports, searchShow, surnameOnly, todayIso, withoutSport } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { readAgain } from "@/lib/db/read-again";
import { yearInName } from "@/lib/tables/year";
import type { Show, User } from "@/lib/types";
import { importCsv } from "./index";
import { boxesOf, ownList, withFixes, type Fixes } from "./own-list";
import { plainList } from "./plain-list";

const DOT = `71 Topps Clemente VG
Gretzky 80-81 OPC (creased)
3x Yaz 67
misc. Tigers team bag
68 Topps Kaline EX
Al Kaline 1965 Topps
70 Topps Gibson VG-EX
69 Topps Mickey Mantle (off center)
Pete Rose 73
72 Topps Aaron
Bobby Orr 71-72 OPC
Gordie Howe 68-69 Topps
74 Topps Winfield rookie
75 Topps Brett RC VG
75 Yount RC
2x Reggie Jackson 74
Nolan Ryan 72 Topps
Seaver 70
76 Topps Eckersley
78 Topps Trammell/Molitor RC
Morris 78 rookie
80 Topps Rickey Henderson
Yzerman 84-85 OPC
Ken Dryden 72-73
Phil Esposito 70-71 OPC
Lafleur 73
Fidrych 77 (2)
Willie Horton 66
Norm Cash 64 - pinhole
Mickey Lolich 65
Denny McLain 66 RC
Frank Robinson 67 Topps G
Brooks 67
Carew 69
Bench 70 Topps
Stargell 71
Marcel Dionne 72-73 OPC RC
Bobby Clarke 71-72
83 Topps Gwynn
83 Boggs
84 Mattingly Topps
4 monster boxes $1 each card
6 old wax packs
86 Topps wax pack
86-87 OPC wax pack`;
const read = (text: string, fixes: Partial<Fixes> = {}) => {
  const list = plainList(text, true)!, own = ownList(list), f = { ...NO_FIXES, ...fixes }, fixed = withFixes(own, f);
  return { list, own, fixed, boxes: boxesOf(own, f), brief: importCsv(fixed.text, "generic").cards.map((c) => [c.year ?? "", c.name, c.set_name, c.variant, c.condition, c.quantity].join("|")) };
};
const OLD = "71 Topps Clemente\n";
const last = (line: string, fixes: Partial<Fixes> = {}) => read(OLD + line, fixes).brief[1];

describe("the 45 lines of a sheet from the attic", () => {
  it("have their year wherever it stands, and nobody makes up a brand", () => {
    const { brief, fixed, own, list } = read(DOT);
    expect(brief).toHaveLength(44);
    for (const line of ["1967|Yaz||||3", "1973|Pete Rose||||1", "1975|Yount||Rookie||1", "1974|Reggie Jackson||||2", "1970|Seaver||||1", "1978|Morris||Rookie||1", "1972|Ken Dryden||||1", "1977|Fidrych||||2", "1964|Norm Cash - pinhole||||1", "1983|Boggs||||1", "1984|Mattingly|Topps|||1", "1967|Frank Robinson|Topps||GD|1", "1980|Gretzky (creased)|OPC|||1", "1971|Clemente|Topps||VG|1"]) expect(brief).toContain(line);
    expect(fixed.lines.filter((l) => !l.pack && !l.year)).toEqual([]);
    expect([list.skipped, own.lines.filter((l) => l.ask), fixed.lines.filter((l) => l.hard)]).toEqual([[], [], []]);
  });
  it("one question covers the 18 without a brand, all of them or some", () => {
    const { own, fixed } = read(DOT);
    expect([own.maker, fixed.bare.length]).toEqual(["Topps", 18]);
    const all = fixed.bare.map((l) => l.said), some = read(DOT, { brand: { name: "Topps", lines: all.filter((l) => l !== "Lafleur 73") } });
    expect(read(DOT, { brand: { name: "Topps", lines: all } }).fixed.lines.filter((l) => !l.set && !l.pack)).toEqual([]);
    expect(some.brief).toEqual(expect.arrayContaining(["1967|Yaz|Topps|||3", "1973|Lafleur||||1", "1980|Gretzky (creased)|OPC|||1"]));
  });
  it("the box is no card, and the packs are packs", () => {
    const { boxes, fixed, brief, own } = read(DOT);
    expect(boxes).toEqual([{ said: "4 monster boxes $1 each card", line: "4 monster boxes", name: "4 monster boxes", kind: "box", says: "" }]);
    expect(own.lines.filter((l) => l.priced).map((l) => l.said)).toEqual(["4 monster boxes $1 each card"]);
    expect(fixed.lines.filter((l) => l.pack).map((l) => l.name)).toEqual(["Misc. Tigers team bag", "Old Wax Packs", "Wax pack", "Wax pack"]);
    expect(brief.join()).not.toMatch(/monster|card/i);
    expect(read(DOT, { boxes: { "4 monster boxes $1 each card": false } }).brief).toContain("|Monster Boxes||||4");
  });
});

describe("what is a year and what is not", () => {
  it("takes what stands in front or behind, with two numbers or a season", () => {
    expect([last("'33 Ruth"), last("1975 Yount"), last("Yount 1975"), last("Rose, 73, VG"), last("Dryden 72-73"), last("Koufax 55 (GD)")]).toEqual(["1933|Ruth||||1", "1975|Yount||||1", "1975|Yount||||1", "1973|Rose|||VG|1", "1972|Dryden||||1", "1955|Koufax|||GD|1"]);
  });
  it.each(["99 Wayne Gretzky", "Wayne Gretzky 99", "66 Lemieux", "23 Jordan", "Mike Trout 11", "72 Fisk", "Mantle Topps 75"])("asks about %s, and leaves the number until somebody says", (line) => {
    const { own } = read(OLD + line);
    expect(own.lines[1].ask).toBeTruthy();
    expect(last(line)).toMatch(/^\|.*\d\d/);
    expect(last(line, { years: { [line]: true } })).toMatch(/^(19|20)\d\d\|\D+\|/);
    expect(last(line, { years: { [line]: false } })).toBe(last(line));
  });
  it("leaves jersey signs, grades, sets and counts alone", () => {
    for (const line of ["#75 Hank Aaron", "Willie Mays PSA 8", "Charizard Base Set 2", "3x Kaline", "Hank Aaron 755", "Team 10-33 Rose"]) expect([line, read(OLD + line).own.lines[1].ask, last(line).split("|")[0]]).toEqual([line, undefined, ""]);
  });
  it("in a list without old sports cards every such number is asked about", () => {
    expect(read("umbreon vmax alt evolving skies\nLillie 66").own.lines[1].ask).toMatchObject({ year: 1966 });
    expect(yearInName("Yaz 67", false)).toMatchObject({ ask: true });
  });
  it("G, F, P, GD, FR and PR at the end are how it is kept, where a year or a maker stands", () => {
    expect(["67 Topps Robinson G", "Brooks Robinson 70 P", "1971 Topps Munson F", "Kaline 68 GD", "Kaline 68 FR", "Kaline 68 PR", "Kaline 68 EX"].map((l) => last(l).split("|")[4])).toEqual(["GD", "PR", "FR", "GD", "FR", "PR", "EX"]);
    expect([last("Dialga G"), last("Kenny G")]).toEqual(["|Dialga G||||1", "|Kenny G||||1"]);
  });
  it("boxes to dig through, and sealed ones that are not", () => {
    expect(read("Dollar boxes: 1950s Topps, commons\n4 long white boxes, a dollar a card\nBinder of 1987 Topps\n71 Topps Clemente").boxes.map(({ name, kind, says }) => [name, kind, says])).toEqual([["", "box", "1950s Topps, commons"], ["4 long white boxes", "box", ""], ["", "binder", "1987 Topps"]]);
    for (const line of ["Hobby box 1990 Score", "86 Topps wax box", "Box topper Sol Ring", "Boxing Ali 65"]) expect(read(`${line}\n71 Topps Clemente`).boxes, line).toEqual([]);
  });
  it("a line is put right where it stands, whatever was read or answered", () => {
    expect(last("Yaz 67", { edits: { "Yaz 67": { name: "Carl Yastrzemski", year: "1968", set: "Topps", condition: "VG" } }, brand: { name: "Fleer", lines: ["Yaz 67"] } })).toBe("1968|Carl Yastrzemski|Topps||VG|1");
    expect(read("Yaz\n71 Topps Clemente").fixed.lines.map((l) => l.hard)).toEqual([true, false]);
  });
  it("takes no time over a line of nonsense", () => {
    const t = Date.now();
    for (const line of ["a 1 ".repeat(75), " ".repeat(290) + "x", "75 ".repeat(99) + "x", "a,".repeat(149)]) read(`${line}\nx`);
    expect(Date.now() - t).toBeLessThan(3000);
  });
});

describe("saved, and found", () => {
  let dot: User, show: Show;
  const send = async <T,>(route: typeof save, body: unknown) => (await route(new Request("http://x/", { method: "POST", body: JSON.stringify(body) }))).json() as Promise<T>;
  const FIND: [string, string][] = [["1975 yount", "Yount"], ["75 yount", "Yount"], ["1967 yaz", "Yaz"], ["yaz 67", "Yaz"], ["1984 mattingly", "Mattingly"], ["1973 pete rose", "Pete Rose"], ["pete rose 73", "Pete Rose"], ["1983 boggs", "Boggs"], ["83 boggs", "Boggs"]];
  beforeEach(() => {
    freshDb();
    asks.who = dot = makeUser("Dot");
    show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
    registerForShow(dot.id, show.id, "F17");
  });
  it("a visitor finds each card by its name and year, and the box is with the boxes", async () => {
    const { fixed, boxes } = read(DOT), body = { csv: fixed.text, source: "generic", answers: {}, lines: true, typed: true, show: show.id, put: true, boxes };
    const p = await send<ImportPreview>(preview, { ...body, all: true });
    expect([p.count, p.rows.length]).toEqual([44, 44]);
    expect(p.rows.map((r) => r.at)).toEqual(fixed.lines.map((l) => l.at));
    const s = await send<ImportSaved>(save, body);
    expect([s.put?.added, s.boxes, s.boxError]).toEqual([44, ["4 monster boxes"], undefined]);
    for (const [q, name] of FIND) expect(searchShow(show.id, { q }).map((c) => c.name), q).toContain(name);
    expect(searchShow(show.id, { q: "monster" })).toEqual([]);
    expect(myDigBoxes(dot.id)).toMatchObject([{ name: "4 monster boxes", says: ["Mixed cards"], sort: "" }]);
    await send(save, body);
    expect(myDigBoxes(dot.id)).toHaveLength(1);
  });
  it("boxes that are on the page already are asked about, and stay there once with the words they chose", async () => {
    const LIST = "4 monster boxes $1 each card\n75 Yount RC\n83 Boggs\nDollar boxes: 1950s Topps", ONE = "4 monster boxes $1 each card";
    const go = async (text: string, fixes: Partial<Fixes> = {}) => { const { fixed, boxes } = read(text, fixes), body = { csv: fixed.text, source: "generic", answers: {}, lines: true, typed: true, show: show.id, put: true, boxes, all: true, sheet: { words: [], sports: [], again: [], counts: [], boxes: [] } }; const had = (await send<ImportPreview>(preview, body)).boxes!; return { asks: askedAbout({ lines: read(text, fixes).own.lines, bare: [], sports: [], counts: [], had, boxes }).filter((k) => k.startsWith("box")), had, saved: () => send<ImportSaved>(save, body) }; };
    saveDigBox(dot.id, { key: "mine", name: "4 long white boxes", says: "Baseball and hockey", sort: "name" });
    const first = await go(LIST, { same: { [ONE]: { key: "mine", name: "4 monster boxes", says: "Baseball, hockey, Tigers" } } });
    expect([first.asks.length, first.had.map((h) => h.name)]).toEqual([2, ["4 long white boxes"]]);
    expect((await first.saved()).boxes).toEqual(["4 monster boxes", "1950s Topps"]);
    const both = [{ key: "mine", name: "4 monster boxes", says: ["Baseball", "hockey", "Tigers"], sort: "name" }, { name: "", says: ["1950s Topps"] }];
    expect(myDigBoxes(dot.id)).toMatchObject(both);
    // Next week, and after they gave it another name themselves: nothing is asked and nothing is there twice.
    saveDigBox(dot.id, { key: "mine", name: "White boxes", says: "Baseball", sort: "name" });
    const again = await go(LIST);
    expect(again.asks).toEqual([]);
    await again.saved();
    expect(myDigBoxes(dot.id)).toMatchObject([{ key: "mine", name: "White boxes", says: ["Baseball"] }, both[1]]);
    // What they wrote on their list is nobody else's business.
    expect(JSON.stringify(digBoxesAt(show.id))).not.toContain("monster");
    // Another number is asked about again. "No" keeps both, and a price is no name.
    const five = "5 monster boxes", more = await go(`${five}\n75 Yount RC`, { same: { [five]: null } });
    expect(more.asks).toHaveLength(1);
    await more.saved();
    expect(myDigBoxes(dot.id).map((b) => b.name)).toEqual(["White boxes", "", "5 monster boxes"]);
    await (await go("6 monster boxes\n75 Yount RC", { same: { "6 monster boxes": { key: "mine", name: "$1 box", says: "" } } })).saved();
    expect(myDigBoxes(dot.id)[0]).toMatchObject({ name: "White boxes", says: ["Baseball"] });
    expect(myDigBoxes(dot.id)).toHaveLength(3);
  });
  it("cards from before are offered once, and only to whom a number is a year", () => {
    const pat = makeUser("Pat"), rows = ["Yaz 67", "75 Yount", "83 Boggs", "Wayne Gretzky 99"].map((name) => imported({ name, category: "", dedupe_key: name }));
    saveImport(dot.id, "generic", [...rows, imported({ name: "Clemente", category: "", set_name: "Topps", year: 1971, dedupe_key: "c" }), imported({ name: "Frank Robinson G", category: "", set_name: "Topps", year: 1967, dedupe_key: "g" })]);
    saveImport(pat.id, "generic", [imported({ name: "Lillie 66", category: "", dedupe_key: "l" }), imported({ name: "Umbreon", category: "Pokemon", dedupe_key: "u" })]);
    getDb().exec("DELETE FROM db_state WHERE key = 'read_again_year'");
    readAgain(getDb() as Parameters<typeof readAgain>[0]);
    expect(readAgainFor(pat.id)).toBeNull();
    const { offers } = readAgainFor(dot.id)!;
    expect(offers.map((o) => `${o.is.name}, ${o.is.about}`)).toEqual(["Yaz, 1967", "Yount, 1975", "Boggs, 1983", "Frank Robinson, 1967 Topps, GD"]);
    expect(answerReadAgain(dot.id, "yes", offers.map((o) => o.key))).toHaveLength(4);
    expect(listMyCards(dot.id, { q: "1967 yaz" }).map((c) => [c.name, c.year])).toEqual([["Yaz", 1967]]);
    expect(listMyCards(dot.id, { q: "robinson" })[0]).toMatchObject({ name: "Frank Robinson", condition: "GD", set_name: "Topps" });
    readAgain(getDb() as Parameters<typeof readAgain>[0]);
    expect(readAgainFor(dot.id)).toBeNull();
  });
});

describe("the same list a week later, and the sport of the cards", () => {
  let dot: User, show: Show;
  const send = async <T,>(route: typeof save, body: unknown) => (await route(new Request("http://x/", { method: "POST", body: JSON.stringify(body) }))).json() as Promise<T>;
  /** As the page sends it. */
  const page = (text: string, fixes: Partial<Fixes> = {}, sheet: object = {}) => {
    const { own, fixed } = read(text, fixes);
    return { csv: fixed.text, source: "generic", answers: {}, lines: true, typed: true, show: show.id, put: true, all: true, sheet: { words: own.lines.filter((l) => l.kind !== "box").map((l) => [l.at, l.words]), sports: [], again: [], counts: [], ...sheet } };
  };
  const mine = () => listMyCards(dot.id, {}).map((c) => [c.year ?? "", c.name, c.set_name, c.category, c.quantity].join("|")).sort();
  const twice = async (text: string, fixes: Partial<Fixes> = {}) => { const body = page(text, fixes), p = await send<ImportPreview>(preview, body); return send<ImportSaved>(save, { ...body, sheet: { ...body.sheet, sports: p.sports ?? [] } }); };
  beforeEach(() => {
    freshDb();
    asks.who = dot = makeUser("Dot");
    show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
    registerForShow(dot.id, show.id, "F17");
    const pat = makeUser("Pat"), card = (name: string, category: string) => imported({ name, category, set_name: "Topps", dedupe_key: `${name} ${category}` });
    registerForShow(pat.id, show.id, "A1");
    const ids = saveImport(pat.id, "generic", [card("Roberto Clemente", "Baseball"), card("Al Kaline", "Baseball"), card("Wayne Gretzky", "Hockey"), card("Hank Aaron", "Baseball"), card("Aaron Rodgers", "Football"), card("Lou Gehrig", "Baseball"), card("Gehrig", "Pokemon")]).cardIds;
    addCardsToCase(pat.id, show.id, ids);
  });
  it("adds only what is new, whatever was answered or put right the first time", async () => {
    const all = read(DOT).fixed.bare.map((l) => l.said);
    await twice(DOT, { brand: { name: "Topps", lines: all }, edits: { "3x Yaz 67": { name: "Carl Yastrzemski", year: "1967", set: "Topps", condition: "" } } });
    const before = mine(), body = page(`Ted Williams 54\n${DOT}\n76 Topps Fisk\nWillie Mays`), p = await send<ImportPreview>(preview, body);
    expect(before).toHaveLength(44);
    expect([p.newCount, p.known!.length, p.known!.filter((k) => k.gone)]).toEqual([3, 44, []]);
    expect(p.known!.find((k) => k.at === 3)).toMatchObject({ name: "Carl Yastrzemski", have: 3, says: 3 });
    expect(await send<ImportSaved>(save, body)).toMatchObject({ created: 3, updated: 0, put: { added: 3, alreadyInCase: 44 } });
    expect(mine().filter((c) => !before.includes(c)).sort()).toEqual(["1954|Ted Williams|||1", "1976|Fisk|Topps||1", "|Willie Mays|||1"].sort());
    // Nothing new at all, for the next show.
    const next = createShow(makeUser("Org2").id, { name: "Next", starts_on: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), timezone: "UTC" });
    registerForShow(dot.id, next.id, "B2");
    // On the same day as the first one it is asked before they go in, with what the form below needs to go on.
    const same = createShow(makeUser("Org3").id, { name: "Same day", starts_on: todayIso(), timezone: "UTC" });
    registerForShow(dot.id, same.id, "C3");
    const asked = await send<ImportSaved>(save, { ...page(DOT), show: same.id });
    expect([asked.put, asked.same?.n, asked.ids?.length, getCase(getRegistration(dot.id, same.id)!.id)]).toEqual([undefined, 44, 44, []]);
    expect(await send<ImportSaved>(save, { ...page(DOT), show: next.id })).toMatchObject({ created: 0, put: { added: 44 } });
    expect(mine()).toHaveLength(47);
  });
  it("another number of copies is asked about and changes with a yes, and what was sold comes back only when they say so", async () => {
    await twice("3x Yaz 67\n83 Boggs\n71 Topps Clemente");
    const id = listMyCards(dot.id, { q: "boggs" })[0].id;
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE card_id = ?").run(id);
    const text = "2x Yaz 67\n83 Boggs\n71 Topps Clemente", p = await send<ImportPreview>(preview, page(text));
    expect(p.known!.map((k) => [k.name, k.have, k.says, k.gone])).toEqual([["Yaz", 3, 2, false], ["Boggs", 1, 1, true], ["Clemente", 1, 1, false]]);
    await send(save, page(text));
    expect(listMyCards(dot.id, { q: "yaz" })[0].quantity).toBe(3);
    await send(save, page(text, {}, { counts: [0] }));
    expect(listMyCards(dot.id, { q: "yaz" })[0].quantity).toBe(2);
    expect((await send<ImportPreview>(preview, page(text, {}, { again: [1] }))).known).toHaveLength(2);
  });
  it("cards from before lines were noted down are not doubled either", async () => {
    await twice("Yaz 67\nTed Williams\n71 Topps Clemente");
    getDb().exec("DELETE FROM list_lines");
    expect(await twice("Yaz 67\nTed Williams\n71 Topps Clemente")).toMatchObject({ created: 0 });
    getDb().exec("DELETE FROM list_lines");
    expect((await send<ImportPreview>(preview, page("71 Topps Clemente\nYaz 67", { brand: { name: "Topps", lines: ["Yaz 67"] } }))).question).toMatchObject({ id: "same", must: true });
    expect(await twice("71 Topps Clemente\nYaz 68")).toMatchObject({ created: 1 });
  });
  it("takes the sport from names that agree, leaves the others open, and saves only what was shown", async () => {
    const text = "71 Topps Clemente VG\nAl Kaline 1965 Topps\nGretzky 80-81 OPC (creased)\n72 Topps Aaron\nBobby Orr 71-72 OPC\n70 Topps Gehrig", p = await send<ImportPreview>(preview, page(text));
    expect(p.sports).toEqual([[0, "Baseball"], [1, "Baseball"], [2, "Hockey"], [3, ""], [4, ""], [5, ""]]);
    expect(p.rows.map((r) => r.category)).toEqual(["Baseball", "Baseball", "Hockey", "", "", ""]);
    await send(save, page(text, {}, { sports: [[0, "Baseball"], [2, "Hockey"], [4, "Hockey"]] }));
    expect(mine()).toEqual(["1965|Al Kaline|Topps||1", "1970|Gehrig|Topps||1", "1971|Bobby Orr|OPC|Hockey|1", "1971|Clemente|Topps|Baseball|1", "1972|Aaron|Topps||1", "1980|Gretzky (creased)|OPC|Hockey|1"]);
    const at = (category: string) => searchShow(show.id, { category }).filter((c) => c.owner_id === dot.id).map((c) => c.name).sort();
    expect([at("Baseball"), at("Hockey")]).toEqual([["Clemente"], ["Bobby Orr", "Gretzky (creased)"]]);
    // What one vendor says of a whole list is no proof for the next one.
    const ed = makeUser("Ed");
    asks.who = ed;
    registerForShow(ed.id, show.id, "C3");
    expect((await send<ImportPreview>(preview, page("Bobby Orr 71-72 OPC"))).sports).toEqual([[0, ""]]);
    // A remark in brackets hides nobody from the full name.
    expect(surnameOnly(show.id, "wayne gretzky", searchShow(show.id, { q: "wayne gretzky" }))!.cards.map((c) => c.name)).toEqual(["Gretzky (creased)"]);
    // Cards from before: only what has none, and never over another.
    const reg = getRegistration(dot.id, show.id)!, none = withoutSport(reg.id, dot.id), orr = listMyCards(dot.id, { q: "orr" })[0].id;
    expect(none.map((c) => c.name)).toEqual(["Aaron", "Al Kaline", "Gehrig"]);
    expect(saySports(dot.id, new Map([...none.map((c) => [c.id, "Baseball"] as const), [orr, "Football"]]))).toBe(3);
    expect([withoutSport(reg.id, dot.id), listMyCards(dot.id, { q: "orr" })[0].category]).toEqual([[], "Hockey"]);
  });
  it("a card game is asked nothing, and a sport stays when a file says another", async () => {
    for (const text of ["umbreon vmax alt evolving skies\nmew vmax alt\niono sir", "4 Lightning Bolt\nThoughtseize\nSol Ring"]) expect((await send<ImportPreview>(preview, page(text))).sports, text).toBeUndefined();
    const csv = (category: string) => ({ csv: `Name,Year,Set,Card Number,Category\nHowe,1968,Topps,29,${category}\n`, source: "generic", answers: {} });
    await send(save, csv("Hockey"));
    await send(save, csv("Baseball"));
    expect(mine()).toEqual(["1968|Howe|Topps|Hockey|1"]);
    expect((await send<ImportPreview>(preview, csv(""))).sports).toBeUndefined();
  });
});

it("a remark beside a surname is no part of the name, and another name is", () => {
  const only = (name: string, set_name = "") => isOnly({ name, category: set_name ? "" : "Basketball", set_name }, "bird");
  expect(["Bird", "Bird (creased)", "Bird [pinhole]", "Bird - corner wear"].map((n) => only(n))).toEqual([true, true, true, true]);
  expect(["Sue Bird", "Bird Man", "Larry Bird (creased)", "Mark Fidrych (The Bird)", "Magic - Bird"].map((n) => only(n))).toEqual([false, false, false, false, false]);
  expect([only("Bird (creased)", "OPC"), only("Bird (creased)", "Jungle")]).toEqual([true, false]);
});

describe("the same list on a table that was saved before lines were read as they are now", () => {
  let dot: User, show: Show;
  const send = async <T,>(route: typeof save, body: unknown) => (await route(new Request("http://x/", { method: "POST", body: JSON.stringify(body) }))).json() as Promise<T>;
  /** What the reader of then made of DOT: name, year, set, variant, condition, copies. Everything else is read as it was. */
  const THEN: [string, number | null, string, string, string, number][] = [
    ["Yaz 67", null, "", "", "", 3], ["misc. Tigers team bag", null, "", "", "", 1], ["Pete Rose 73", null, "", "", "", 1], ["75 Yount", null, "", "Rookie", "", 1], ["Reggie Jackson 74", null, "", "", "", 2], ["Seaver 70", null, "", "", "", 1],
    ["Morris 78", null, "", "Rookie", "", 1], ["Ken Dryden 72-73", null, "", "", "", 1], ["Lafleur 73", null, "", "", "", 1], ["Fidrych 77", null, "", "", "", 2], ["Willie Horton 66", null, "", "", "", 1], ["Norm Cash 64 - pinhole", null, "", "", "", 1],
    ["Mickey Lolich 65", null, "", "", "", 1], ["Denny McLain 66", null, "", "Rookie", "", 1], ["Frank Robinson G", 1967, "Topps", "", "", 1], ["Brooks 67", null, "", "", "", 1], ["Carew 69", null, "", "", "", 1], ["Stargell 71", null, "", "", "", 1],
    ["Bobby Clarke 71-72", null, "", "", "", 1], ["83 Boggs", null, "", "", "", 1], ["84 Mattingly", null, "Topps", "", "", 1], ["Monster Boxes Card", null, "", "", "", 4], ["Old Wax Packs", null, "", "", "", 6],
    ["Clemente", 1971, "Topps", "", "VG", 1], ["Kaline", 1968, "Topps", "", "EX", 1], ["Al Kaline", 1965, "Topps", "", "", 1], ["Gretzky (creased)", 1980, "OPC", "", "", 1], ["wax pack", 1986, "Topps", "", "", 1], ["wax pack", 1986, "OPC", "", "", 1],
  ];
  const LIST = DOT.split("\n").filter((l) => /Yaz|Tigers|Rose|Yount|Reggie|Seaver|Morris|Dryden|Lafleur|Fidrych|Horton|Cash|Lolich|McLain|Robinson|Brooks|Carew|Stargell|Clarke|Boggs|Mattingly|monster|wax|Clemente|Kaline|Gretzky/.test(l)).join("\n");
  const page = (text: string, fixes: Partial<Fixes> = {}, sheet: object = {}) => {
    const { own, fixed } = read(text, fixes);
    return { csv: fixed.text, source: "generic", answers: {}, lines: true, typed: true, show: show.id, put: true, all: true, boxes: boxesOf(own, { ...NO_FIXES, ...fixes }), sheet: { words: own.lines.filter((l) => l.kind !== "box").map((l) => [l.at, l.words]), boxes: own.lines.filter((l) => l.kind === "box").map((l) => l.bare), sports: [], again: [], counts: [], ...sheet } };
  };
  const cards = () => listMyCards(dot.id, {}), one = (name: string) => cards().filter((c) => c.name === name), id = (name: string) => one(name)[0].id;
  const entry = (card: number) => getDb().prepare("SELECT id, status FROM show_cards WHERE card_id = ?").get(card) as { id: number; status: string } | undefined;
  const pasteNaively = () => { // as the import did before it knew old names
    const list = importCsv(read(LIST, { brand: { name: "Topps", lines: read(LIST).fixed.bare.map((l) => l.said) } }).fixed.text, "generic").cards.filter((c) => !(c.set_name === "Topps" && [1971, 1965, 1968].includes(c.year!) && /Clemente|Kaline/.test(c.name)) && !/creased|wax|Wax|bag/.test(c.name));
    getDb().prepare("UPDATE cards SET created_at = '2020-01-01T00:00:00.000Z', updated_at = '2020-01-01T00:00:00.000Z' WHERE owner_id = ?").run(dot.id);
    const ids = saveImport(dot.id, "generic", list).cardIds;
    addCardsToCase(dot.id, show.id, ids);
    ids.forEach((c, i) => getDb().prepare("INSERT INTO list_lines (user_id, words, card_id) VALUES (?, ?, ?)").run(dot.id, `line ${i}`, c));
    getDb().exec("DELETE FROM db_state WHERE key LIKE 'read_again%'");
    readAgain(getDb() as Parameters<typeof readAgain>[0]);
    return ids.length;
  };
  beforeEach(() => {
    freshDb();
    asks.who = dot = makeUser("Dot");
    show = createShow(makeUser("Org").id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
    registerForShow(dot.id, show.id, "F17");
    addCardsToCase(dot.id, show.id, saveImport(dot.id, "generic", THEN.map(([name, year, set_name, variant, condition, quantity], i) => imported({ name, year, set_name, variant, condition, quantity, category: "", card_number: "", dedupe_key: `then ${i}` }))).cardIds);
  });
  it("reads the old cards better where they are, with brand and sport, and adds none", async () => {
    const yount = id("75 Yount"), monster = id("Monster Boxes Card"), ids = cards().map((c) => c.id).sort(), brand = { name: "Topps", lines: read(LIST).fixed.bare.map((l) => l.said) };
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE card_id = ?").run(yount);
    updateCard(dot.id, id("Yaz 67"), { quantity: 2 });
    const body = page(LIST, { brand }), p = await send<ImportPreview>(preview, body);
    expect([p.count, p.newCount, p.known!.length, p.boxed!.map((b) => b.name)]).toEqual([0, 0, THEN.length - 1, ["Monster Boxes Card"]]);
    expect(p.known!.filter((k) => k.gone).map((k) => k.name)).toEqual(["Yount"]);
    expect(p.known!.find((k) => k.name === "Yaz")).toMatchObject({ have: 2, says: 3, old: true, about: "1967 Topps" });
    expect(p.known!.find((k) => k.name === "Clemente")!.old).toBeUndefined();
    const sports = p.known!.filter((k) => k.name === "Lafleur").map((k) => [k.at, "Hockey"]);
    expect(await send<ImportSaved>(save, { ...body, sheet: { ...body.sheet, sports } })).toMatchObject({ created: 0, boxes: ["4 monster boxes"] });
    expect(cards().map((c) => c.id).sort()).toEqual(ids.filter((c) => c !== monster));
    expect(one("Yaz")).toMatchObject([{ year: 1967, set_name: "Topps", quantity: 2 }]);
    expect(one("Lafleur")).toMatchObject([{ year: 1973, category: "Hockey" }]);
    expect(one("Frank Robinson")).toMatchObject([{ condition: "GD" }]);
    expect(entry(yount)!.status).toBe("sold");
    // And known by its line from now on.
    expect((await send<ImportPreview>(preview, page(LIST))).known).toHaveLength(THEN.length - 1);
    await send(save, page(LIST, {}, { counts: [read(LIST).own.lines.findIndex((l) => /Yaz/.test(l.said))] }));
    expect(one("Yaz")[0].quantity).toBe(3);
    expect(readAgainFor(dot.id)).toBeNull();
  });
  it("the pairs that are there already become one each with one tap, and two again with Undo", () => {
    const yount = id("75 Yount");
    updateCard(dot.id, id("Yaz 67"), { quantity: 2 });
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE card_id = ?").run(yount);
    const pasted = pasteNaively(), all = () => JSON.stringify(cards().map((c) => ({ ...c, updated_at: "", mine_at: "" })).sort((a, b) => a.id - b.id)), before = all(), entries = () => getDb().prepare("SELECT id, card_id, status FROM show_cards ORDER BY id").all(), was = entries();
    const { pairs } = twiceFor(dot.id)!, ids = pairs.map((p) => p.old);
    expect([pairs.length, pairs.filter((p) => p.sold).map((p) => p.name), pairs.filter((p) => p.was !== p.list).map((p) => [p.name, p.was, p.list])]).toEqual([pasted, ["Yount"], [["Yaz", 2, 3]]]);
    expect(readAgainFor(dot.id)).toBeNull();
    expect(keepOne(dot.id, ids, "was")).toEqual({ one: pasted, both: 0 });
    expect(one("Boggs")).toMatchObject([{ id: ids[pairs.findIndex((p) => p.name === "Boggs")], year: 1983, set_name: "Topps" }]);
    expect([one("Yaz").map((c) => c.quantity), cards().filter((c) => /Yount/.test(c.name)).map((c) => c.id), entry(yount)!.status]).toEqual([[2], [yount], "sold"]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM list_lines").get()).toEqual({ n: pasted });
    expect(twiceFor(dot.id)).toEqual({ pairs: [], undo: pasted });
    expect(twoAgain(dot.id)).toBe(pasted);
    expect([all(), entries()]).toEqual([before, was]);
    expect(twiceFor(dot.id)!.pairs).toHaveLength(pasted);
    keepOne(dot.id, ids, "list");
    expect(one("Yaz")[0].quantity).toBe(3);
    leaveTwice(dot.id);
    expect(twiceFor(dot.id)).toBeNull();
  });
  it("whatever somebody waits for stays, on either of the two, and both where both have something", () => {
    pasteNaively();
    const fan = makeUser("Fan"), { pairs } = twiceFor(dot.id)!, old = (name: string) => pairs.find((p) => p.name === name)!.old, now = (name: string) => one(name)[0].id;
    const boggs = now("Boggs"), carew = now("Carew"), rose = old("Pete Rose"), seaver = now("Seaver");
    requestReservation(fan.id, entry(boggs)!.id, "please");
    requestReservation(fan.id, entry(rose)!.id, "please");
    requestReservation(fan.id, entry(carew)!.id, "please");
    addToWalk(fan.id, entry(old("Carew"))!.id);
    expect(keepOne(dot.id, pairs.map((p) => p.old), "was")).toEqual({ one: pairs.length - 1, both: 1 });
    expect([one("Boggs").map((c) => c.id), one("Pete Rose").map((c) => c.id), getCard(carew)?.id, getCard(old("Carew"))?.id, getCard(seaver)]).toEqual([[boggs], [rose], carew, old("Carew"), null]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE status = 'pending'").get()).toEqual({ n: 3 });
    // What was sold since is not two again.
    setStatus(dot.id, entry(old("Stargell"))!.id, "sold");
    expect(twoAgain(dot.id)).toBe(pairs.length - 2);
  });
  it("two cards that somebody wrote down as two are no pair", () => {
    saveImport(dot.id, "generic", [imported({ name: "Hodges", year: 1955, set_name: "Topps", category: "", dedupe_key: "h1" }), imported({ name: "Hodges", year: 1956, set_name: "Topps", category: "", dedupe_key: "h2" })]);
    getDb().exec("DELETE FROM db_state WHERE key = 'read_again_twice'");
    readAgain(getDb() as Parameters<typeof readAgain>[0]);
    expect(twiceFor(dot.id)).toBeNull();
  });
});

describe("what only a person writes (GRACE-14)", () => {
  const read = (text: string, said: Partial<Fixes> = {}) => importCsv(withFixes(ownList(plainList(text, true)!), { ...NO_FIXES, ...said }).text, "generic").cards;
  const short = (text: string, said?: Partial<Fixes>) => read(text, said).map((c) => [c.name, c.year, c.set_name, c.variant, `${c.grader} ${c.grade}`.trim(), c.quantity, c.notes]);
  it("keeps the brand when something else stands behind the comma", () => {
    expect(short("Michael Jordan Fleer 86, in plastic case, says PSA 6\nGeorge Brett 1976 Topps, corner bent")).toEqual([
      ["Michael Jordan", 1986, "Fleer", "", "PSA 6", 1, "in plastic case"], ["George Brett", 1976, "Topps", "corner bent", "", 1, ""],
    ]);
  });
  it("counts copies, and leaves '3 in one' and a card called X alone", () => {
    expect(read("Barry Sanders Lions 1991, 4 of them\nHank Aaron 1957 Topps x 4\nHank Aaron 1958 Topps, four of these\nLou Whitaker, Tigers, 3 cards\nLarry Bird and Magic Johnson 1980, 3 in one\nCharizard X 4").map((c) => c.quantity)).toEqual([4, 4, 4, 3, 1, 1]);
  });
  it("asks whose grade it is, and never makes it the set", () => {
    const lines = ["Walter Payton 1976 in hard case, 7", "Walter Payton 1977 plastic case 7", "Walter Payton 1978 Topps slab 7"], own = ownList(plainList(lines.join("\n"), true)!);
    expect(own.lines.map((l) => l.grade)).toEqual(["7", "7", "7"]);
    expect(short(lines.join("\n"), { graders: { [lines[1]]: "PSA", [lines[2]]: "" } })).toEqual([
      ["Walter Payton", 1976, "", "", "", 1, "Graded 7, no company said"], ["Walter Payton", 1977, "", "", "PSA 7", 1, ""], ["Walter Payton", 1978, "Topps", "", "", 1, "Graded 7, no company said"],
    ]);
  });
  it("a year with a question mark is that year, and says that nobody is sure, until somebody is", () => {
    expect(short("Johnny Bench 1973?\nJohnny Bench 1974 (?)\nMickey Mantle?\nPikachu PSA 10?").map((c) => [c[0], c[1], c[6]])).toEqual([["Johnny Bench", 1973, "not sure of the year"], ["Johnny Bench", 1974, "not sure of the year"], ["Mickey Mantle?", null, ""], ["Pikachu ?", null, ""]]);
    expect(short("Johnny Bench 1973?", { edits: { "Johnny Bench 1973?": { name: "Johnny Bench", year: "1974", set: "", condition: "" } } })[0]).toEqual(["Johnny Bench", 1974, "", "", "", 1, ""]);
  });
  it("Leaf behind a year is who made it, and nothing else that begins like that", () => {
    expect(short("Frank Thomas 1990 leaf\nToronto Maple Leafs 1967\nLeafeon 2009\nCharizard 2004 leaf green\nVenusaur 2004 leaf").map((c) => [c[0], c[2]])).toEqual([["Frank Thomas", "Leaf"], ["Toronto Maple Leafs", ""], ["Leafeon", ""], ["Charizard leaf green", ""], ["Venusaur leaf", ""]]);
  });
  it("takes about 20 cards as a lot", () => {
    const own = ownList(plainList("about 20 Topps 1988, players I don't know\naround the horn 1988 Topps", true)!);
    expect(own.lines.map((l) => l.kind)).toEqual(["pack", "card"]);
    expect(short("about 20 Topps 1988, players I don't know")).toEqual([["Lot of about 20 cards", 1988, "Topps", "", "", 1, "players I don't know"]]);
  });
});
