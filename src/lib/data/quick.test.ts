// "Your table in three minutes" and the knock before it: small numbers, booths that are taken, and lines that arrive twice or late.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { ShowInput } from "./shows";
import type { Show, User } from "@/lib/types";
import {
  BoothTakenError, addCardsToCase, assertBoothFree, boothHolder, createCard, createShow, createWant, deleteCard, getCard, getCase, getRegistration, moveToTable, setLocation, getShow, getVendor, hallOf, knockKinds, leaveShow, listMyCards, listNotifications, buyingRead, addToSell, myBuying, openQuickTable, quickView, sellPlan, updateCard,
  recordAsk, recordTableAsk, registerForShow, removeFromCase, requestReservation, saveQuick, saveQuickBuying, saveShowMap, searchShow, setPartial, setStatus, updateShow, wishedHere,
  saying,
} from "./index";
import { surnameOnly } from "./ask-shows";
import { sameCards } from "./import-same";
import { freshDb, makeNewcomer, makeUser } from "./testkit";
import { showToday } from "@/lib/format";
import { importCsv } from "@/lib/importers";
import { plainList } from "@/lib/importers/plain-list";
import type { Buying } from "@/lib/sell/kinds";
import { readWhole } from "@/lib/tables/card";
import { withName } from "@/lib/tables/line";
import { buyingFromLine } from "./quick";

let org: User, me: User, them: User, show: Show;
const TZ = "America/Detroit", today = () => showToday(TZ), day = (n: number) => new Date(Date.parse(`${today()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const make = (o: Partial<ShowInput> = {}) => createShow(org.id, { name: "Expo", starts_on: today(), ends_on: today(), timezone: TZ, ...o });
let v = 0;
const ask = (q: string, people = 1, at = new Date(), id = show.id) => { for (let i = 0; i < people; i++) recordAsk({ showId: id, visit: `v${++v}`, q }, at); };
const line = (key: string, text: string, o: object = {}) => ({ key: `line-${key}`, text, ...o });
const save = (...lines: object[]) => saveQuick(me.id, show.id, lines);
const mine = () => searchShow(show.id).filter((e) => e.vendor_id === me.id).map((e) => [e.name, e.set_name, e.grader, e.grade, e.condition].filter(Boolean).join("|"));
const alerts = (u: User) => listNotifications(u.id).map((n) => n.text);

beforeEach(() => {
  freshDb();
  [org, me, them] = ["Org", "Me", "Them"].map((n) => makeUser(n));
  show = make();
  registerForShow(them.id, show.id, "B07");
});

describe("what a table that is not here is told", () => {
  it("nothing below three different people, whoever repeats themselves", () => {
    ask("hockey gordie howe parkhurst", 2);
    for (let i = 0; i < 9; i++) recordAsk({ showId: show.id, visit: "v1", q: "hockey gordie howe parkhurst" });
    expect(knockKinds(show)).toEqual([]);
    for (let i = 0; i < 9; i++) recordAsk({ showId: show.id, visit: "same", q: "hockey gordie howe parkhurst" });
    expect(knockKinds(show)).toEqual([{ kind: "hockey", people: 3, today: 3 }]);
  });
  it("kinds of cards and how many people, never what anybody typed", () => {
    ask("hockey gordie howe", 2); ask("hockey connor mcdavid", 1); ask("nba kobe", 2);
    ask("lugia neo genesis", 2); ask("dark raichu team rocket", 2);
    expect(knockKinds(show)).toEqual([{ kind: "pokemon:old", people: 4, today: 4 }, { kind: "hockey", people: 3, today: 3 }]);
    expect(JSON.stringify(knockKinds(show))).not.toMatch(/howe|lugia|kobe/i);
  });
  it("the wider kind when its narrower ones have too few people", () => {
    ask("lugia neo genesis", 2); ask("pikachu", 1);
    expect(knockKinds(show).map((k) => k.kind)).toEqual(["pokemon"]);
  });
  it("only what is still not here, and only today's people as today's", () => {
    ask("hockey gordie howe", 3, new Date(Date.now() - 30 * 3600_000)); ask("nhl sidney crosby", 4);
    expect(knockKinds(show)).toEqual([{ kind: "hockey", people: 7, today: 4 }]);
    addCardsToCase(them.id, show.id, [createCard(them.id, { name: "Sidney Crosby Young Guns", category: "Hockey" }).id]);
    // "nhl" is on no card, so ask by name.
    ask("sidney crosby", 5);
    expect(knockKinds(show)[0]).toMatchObject({ kind: "hockey" });
    expect(knockKinds(show)[0].people).toBeLessThanOrEqual(7);
  });
  it("counts all tables together as one person, and nothing after the show", () => {
    registerForShow(me.id, show.id, "A1");
    recordTableAsk(me.id, show.id, "hockey gordie howe"); recordTableAsk(them.id, show.id, "hockey gordie howe"); ask("hockey gordie howe", 1);
    expect(knockKinds(show)).toEqual([]);
    ask("hockey gordie howe", 1);
    expect(knockKinds(show)[0].people).toBe(3);
    expect(knockKinds({ ...show, starts_on: day(-3), ends_on: day(-3) })).toEqual([]);
  });
  it("counts tables with cards, and all that are here, against the organizer's number before the map's", () => {
    expect(hallOf(show)).toEqual({ joined: 0, here: 1, tables: 0 });
    addCardsToCase(them.id, show.id, [createCard(them.id, { name: "Lugia" }).id]);
    saveShowMap(org.id, show.id, { cols: 10, rows: 10, booths: [{ label: "B07", x: 1, y: 1 }, { label: "B08", x: 2, y: 1 }], landmarks: [] });
    expect(hallOf(getShow(show.id)!)).toEqual({ joined: 1, here: 1, tables: 2 });
    updateShow(org.id, show.id, { table_count: 150 });
    expect(hallOf(getShow(show.id)!)).toEqual({ joined: 1, here: 1, tables: 150 });
    updateShow(org.id, show.id, { name: "Expo 2" });
    expect(getShow(show.id)!.table_count).toBe(150);
    for (const n of [-1, 1.5, NaN, 1e6]) expect(() => updateShow(org.id, show.id, { table_count: n })).toThrow(/number of tables/);
  });
});

describe("a booth that somebody has", () => {
  it("cannot be taken by the quick way, however it is written", () => {
    for (const b of ["B07", "b-7", "Booth B7", "B06-B08", "A1 / B07"]) expect(() => openQuickTable(me.id, show.id, b), b).toThrow(BoothTakenError);
    expect(getRegistration(me.id, show.id)).toBeNull();
    expect(openQuickTable(me.id, show.id, "B08").booth).toBe("B08");
    expect(boothHolder(show.id, "B7")).toMatchObject({ name: "Them", booth: "B07" });
  });
  it("is found through the map when both name several", () => {
    saveShowMap(org.id, show.id, { cols: 10, rows: 10, booths: ["B07", "B08", "B09"].map((label, x) => ({ label, x, y: 1 })), landmarks: [] });
    registerForShow(them.id, show.id, "B07-B08");
    expect(() => openQuickTable(me.id, show.id, "B08-B09")).toThrow(BoothTakenError);
    expect(openQuickTable(me.id, show.id, "B09").booth).toBe("B09");
  });
  it("is free again when that case was taken down, and nobody holds a table without a number", () => {
    expect(openQuickTable(me.id, show.id, "").booth).toBe("");
    expect(boothHolder(show.id, "TBA")).toBeNull();
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE user_id = ?").run(them.id);
    expect(boothHolder(show.id, "B07")).toBeNull();
  });
  it("a new account cannot say so on the other forms either; one that has been here can share a table", () => {
    expect(() => assertBoothFree(makeNewcomer().id, show.id, "B07")).toThrow(BoothTakenError);
    expect(() => assertBoothFree(me.id, show.id, "B07")).not.toThrow();
    expect(() => assertBoothFree(them.id, show.id, "B07", true)).not.toThrow();
  });
  it("opens nothing at a show that is over, and leaves a table alone that is there", () => {
    const old = make({ starts_on: day(-3), ends_on: day(-3) });
    expect(() => openQuickTable(me.id, old.id, "A1")).toThrow(/over/);
    const reg = openQuickTable(me.id, show.id, "A1");
    expect(openQuickTable(me.id, show.id, "Z9")).toEqual(reg);
    expect(openQuickTable(me.id, make({ starts_on: day(9), ends_on: day(9) }).id, "A1").booth).toBe("A1");
  });
});

describe("ten cards", () => {
  beforeEach(() => { openQuickTable(me.id, show.id, "A1"); });
  it("are in the case after the first one, which says that there is more", () => {
    expect(save(line("1", "charizard base psa 6"))).toEqual({ lines: { "line-1": { read: { name: "Charizard", about: "Base Set" } } }, shown: 1, mine: 1, room: 39, looked: 0, touched: [1] });
    expect(mine()).toEqual(["Charizard|Base Set|PSA|6"]);
    expect(getVendor(getRegistration(me.id, show.id)!.id)).toMatchObject({ partial: 1, card_count: 1 });
  });
  it("are one card each, however often a line is sent", () => {
    const lines = [line("1", "lugia neo genesis"), line("2", "lugia neo genesis"), line("3", "1986 fleer jordan")];
    save(...lines); save(...lines); save(lines[1]);
    expect(mine()).toEqual(["Jordan|Fleer", "Lugia|Neo Genesis", "Lugia|Neo Genesis"]);
    expect(listMyCards(me.id)).toHaveLength(3);
  });
  it("change with the line, and go when it goes, also when it says so twice", () => {
    save(line("1", "lugia neo genesis"));
    const [id] = listMyCards(me.id).map((c) => c.id);
    save(line("1", "lugia neo genesis", { grader: "PSA", grade: "9" }));
    expect(mine()).toEqual(["Lugia|Neo Genesis|PSA|9"]);
    save(line("1", "lugia neo genesis", { condition: "LP" }));
    expect(getCard(id)).toMatchObject({ condition: "LP", grade: "", grader: "" });
    save(line("1", "", { gone: true })); save(line("1", "", { gone: true }));
    // What was typed is theirs, whatever becomes of it at this show.
    expect(listMyCards(me.id).map((c) => c.id)).toEqual([id]);
    expect(mine()).toEqual([]);
    // An older request that comes last brings nothing back.
    expect(save(line("1", "lugia neo genesis")).shown).toBe(0);
    // Taken out before it was ever sent.
    expect(save(line("9", "x", { gone: true })).lines).toEqual({ "line-9": {} });
  });
  it("go out of this case and no other, and come back as they were", () => {
    const next = make({ name: "Great Lakes" }), here = getRegistration(me.id, show.id)!, there = openQuickTable(me.id, next.id, "A1, A2"), at = (sv: number) => getCase(sv).map((c) => [c.name, c.location, c.at_table]);
    saveQuick(me.id, next.id, [line("1", "1980 topps rickey henderson #482 psa 8"), line("2", "george brett")]);
    const [rickey] = listMyCards(me.id).filter((c) => /Rickey/.test(c.name));
    saying({ do: "later" }, () => addCardsToCase(me.id, show.id, [rickey.id]));
    updateCard(me.id, rickey.id, { notes: "small nick", variant: "Rookie" });
    const entry = () => getCase(there.id).find((c) => c.id === rickey.id);
    setLocation(me.id, entry()!.show_card_id, "behind_case"); moveToTable(me.id, [entry()!.show_card_id], "A2");
    const as = getCard(rickey.id);
    const out = saveQuick(me.id, next.id, [line("1", "", { gone: true })]);
    expect(out.lines["line-1"]).toEqual({ card: rickey.id });
    expect([at(there.id).length, at(here.id), listMyCards(me.id).length]).toEqual([1, [["Rickey Henderson", "on_floor", ""]], 2]);
    expect(quickView(me.id, next, there).lines.map((l) => l.key)).toEqual(["line-2"]);
    // The answer got lost, and it is said twice.
    for (let i = 0; i < 2; i++) expect(saveQuick(me.id, next.id, [line("1", "", { back: true })]).lines["line-1"].error).toBeUndefined();
    expect(entry()).toMatchObject({ location: "behind_case", at_table: "A2" });
    expect(getCard(rickey.id)).toEqual(as);
    expect(quickView(me.id, next, there).lines.map((l) => l.key)).toEqual(["line-1", "line-2"]);
    // Later, from "Add cards", it is the same card, and its line here is back as well.
    saveQuick(me.id, next.id, [line("1", "", { gone: true })]);
    saying({ do: "later" }, () => addCardsToCase(me.id, next.id, [rickey.id]));
    expect(quickView(me.id, next, there).lines.map((l) => l.key)).toEqual(["line-1", "line-2"]);
    // Deleted in My cards in between: nothing to put back, and that is said.
    saveQuick(me.id, next.id, [line("1", "", { gone: true })]); deleteCard(me.id, rickey.id);
    expect(saveQuick(me.id, next.id, [line("1", "", { back: true })]).lines["line-1"]).toEqual({ error: expect.stringMatching(/not in My cards/), out: true });
  });
  it("are put back also when they never got here, and a slab that is typed again is one card and one line", () => {
    save(line("1", "lugia", { gone: true }));
    expect(save(line("1", "lugia", { back: true })).shown).toBe(1);
    save(line("2", "mew psa 9", { cert: "12345678" })); save(line("2", "", { gone: true }));
    expect(save(line("3", "mew psa 9", { cert: "12345678" })).shown).toBe(2);
    expect(listMyCards(me.id)).toHaveLength(2);
    expect(quickView(me.id, show, getRegistration(me.id, show.id)!).lines.map((l) => l.key)).toEqual(["line-1", "line-3"]);
  });
  it("a purchase that is undone is in none of their cases: they did not buy it", () => {
    save({ key: "b-line1", text: "lugia" }); save({ key: "b-line1", text: "lugia", gone: true });
    expect(listMyCards(me.id)).toEqual([]);
  });
  it("do not come back when they were taken out of the case or of My cards elsewhere", () => {
    save(line("1", "lugia"), line("2", "mew"));
    const [a, b] = searchShow(show.id);
    removeFromCase(me.id, a.show_card_id); deleteCard(me.id, b.id);
    save(line("1", "lugia"), line("2", "mew"));
    expect(mine()).toEqual([]);
    expect(quickView(me.id, show, getRegistration(me.id, show.id)!).lines).toEqual([]);
  });
  it("leave a card alone that somebody holds or that is sold", () => {
    save(line("1", "lugia"), line("2", "mew"));
    const [a, b] = searchShow(show.id);
    requestReservation(them.id, a.show_card_id); setStatus(me.id, b.show_card_id, "sold");
    expect(save(line("2", "mew", { gone: true })).lines["line-2"].error).toMatch(/hold on it|sold/);
    expect(searchShow(show.id)).toHaveLength(2);
  });
  it("refuse a price, a line without a card and the forty-first, and take the others", () => {
    const r = save(line("1", "charizard $400"), line("2", "psa 9"), line("3", "mew"));
    expect([r.lines["line-1"].error, r.lines["line-2"].error, r.lines["line-3"]]).toEqual([expect.stringMatching(/price/), expect.stringMatching(/which card/), { read: { name: "Mew", about: "" } }]);
    expect(mine()).toEqual(["Mew"]);
    const many = save(...Array.from({ length: 45 }, (_, i) => line(`m${i}`, `card ${i}`)));
    expect(Object.values(many.lines).filter((l) => l.error)).toHaveLength(6);
    expect(many.shown).toBe(40);
  });
  it("say before the fortieth how many more fit, and which line is no card; what was sold makes room", () => {
    const first = save(...Array.from({ length: 38 }, (_, i) => line(`m${i}`, `card ${i}`)));
    expect(first.room).toBe(2);
    const reg = getRegistration(me.id, show.id)!;
    expect(quickView(me.id, show, reg).room).toBe(2);
    const r = save(line("a", "lugia"), line("b", "mew"), line("c", "charles barkley fleer"));
    expect([r.room, r.shown, r.lines["line-b"].error]).toEqual([0, 40, undefined]);
    expect(r.lines["line-c"]).toEqual({ error: expect.stringMatching(/takes 40 cards, not counting sold ones/), out: true });
    expect(searchShow(show.id, { q: "barkley" })).toEqual([]);
    // A card that is there and only cannot be changed is not one that was not added.
    const [lugia] = searchShow(show.id, { q: "lugia" });
    setStatus(me.id, lugia.show_card_id, "sold");
    expect(save(line("a", "lugia", { gone: true })).lines["line-a"]).toEqual({ error: expect.stringMatching(/sold/) });
    expect(quickView(me.id, show, reg).room).toBe(1);
    expect(save(line("c", "charles barkley fleer")).lines["line-c"].error).toBeUndefined();
    expect(searchShow(show.id, { q: "barkley" })).toHaveLength(1);
    // Out of the case, in My case or here, makes room as well, once.
    removeFromCase(me.id, searchShow(show.id, { q: "barkley" })[0].show_card_id);
    expect(save(line("c", "", { gone: true })).room).toBe(1);
  });
  it("read nothing but lines from what a phone sends", () => {
    for (const bad of [null, "x", [1, null, { key: "__proto__", text: "x" }, { key: "a", text: "x" }, { text: "x" }]]) expect(saveQuick(me.id, show.id, bad).shown).toBe(0);
    expect(() => saveQuick(org.id, show.id, [])).toThrow(/Join this show/);
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE user_id = ?").run(me.id);
    expect(() => save(line("1", "mew"))).toThrow(/taken down/);
  });
  it("put a slab in the case that is in My cards already, and only take it out of the case again", () => {
    const card = createCard(me.id, { name: "Charizard Base Set Holo", grader: "PSA", grade: "6", cert_number: "12345678" });
    save(line("1", "zard", { cert: "12345678", grader: "PSA" }));
    expect(mine()).toEqual(["Charizard Base Set Holo|PSA|6"]);
    expect(save(line("2", "zard", { cert: "12345678" })).lines["line-2"].error).toMatch(/already/);
    save(line("1", "", { gone: true }));
    expect(mine()).toEqual([]);
    expect(getCard(card.id)).not.toBeNull();
  });
  it("tell people whose want list they match, once, and that there is more at the table", () => {
    createWant(them.id, { query: "lugia" }); createWant(org.id, { query: "lugia", form: "graded", min_grade: 8 });
    save(line("1", "lugia neo genesis"));
    save(line("1", "lugia neo genesis", { grader: "PSA", grade: "9" })); save(line("1", "lugia neo genesis", { grader: "PSA", grade: "9" }));
    expect(alerts(them)).toEqual([expect.stringMatching(/They list only some of what is on their table/)]);
    expect(alerts(org)).toHaveLength(1);
    const full = makeUser("Full"); registerForShow(full.id, show.id, "C1");
    addCardsToCase(full.id, show.id, [createCard(full.id, { name: "Lugia" }).id]);
    expect(alerts(them).filter((t) => /only some/.test(t))).toHaveLength(1);
  });
  it("say what was looked for here today only from three people up, and not on another day", () => {
    ask("lugia", 2); recordTableAsk(me.id, show.id, "lugia");
    save(line("1", "lugia neo genesis"), line("2", "mew"));
    expect(save().looked).toBe(0);
    ask("lugia neo", 1);
    expect(save().looked).toBe(1);
    ask("mew", 5, new Date(Date.now() - 30 * 3600_000));
    expect(save().looked).toBe(1);
  });
  it("offer what people ask for and nobody has, without what was asked at this table", () => {
    ask("lugia aquapolis", 3); ask("mew", 2); recordTableAsk(me.id, show.id, "mew");
    expect(wishedHere(me.id, show).map((w) => [w.label, w.people])).toEqual([["Lugia Aquapolis", 3]]);
    save(line("1", "Lugia Aquapolis"));
    expect(wishedHere(me.id, show)).toEqual([]);
    expect(() => wishedHere(org.id, show)).toThrow(/Join/);
  });
});

describe("around it", () => {
  it("a case with cards in it does not become a part of one", () => {
    registerForShow(me.id, show.id, "A1");
    addCardsToCase(me.id, show.id, [createCard(me.id, { name: "Mew" }).id]);
    expect(save(line("1", "lugia")).shown).toBe(2);
    const reg = getRegistration(me.id, show.id)!;
    expect(reg.partial).toBe(0);
    setPartial(me.id, reg.id, true);
    expect(getRegistration(me.id, show.id)!.partial).toBe(1);
    expect(() => setPartial(them.id, reg.id, false)).toThrow();
    leaveShow(me.id, show.id);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM quick_tables").get()).toEqual({ n: 0 });
  });
  it("a phone that lost its list gets it back in words that read the same", () => {
    openQuickTable(me.id, show.id, "A1");
    save(line("1", "1999 charizard base set 4/102 psa 6"), line("2", "jordan fleer #57 lp"));
    const view = quickView(me.id, show, getRegistration(me.id, show.id)!);
    expect(view.lines.map((l) => [l.key, l.text, l.grade, l.condition])).toEqual([["line-1", "1999 Charizard Base Set 4/102", "6", ""], ["line-2", "Jordan Fleer #57", "", "LP"]]);
    const before = JSON.stringify(listMyCards(me.id));
    save(...view.lines);
    expect(JSON.stringify(listMyCards(me.id))).toBe(before);
  });
  it("one line of what I buy becomes kinds and names, next to what was there", () => {
    expect(saveQuickBuying(me.id, show, "Vintage Pokemon, Jordan and sealed")).toMatchObject({ kinds: ["pokemon:old"], names: ["Jordan"], sealed: true, line: "Vintage Pokemon, Jordan and sealed" });
    expect(saveQuickBuying(me.id, show, "charizard, lions")).toMatchObject({ kinds: ["pokemon:old"], names: ["Jordan", "charizard", "lions"] });
    expect(() => saveQuickBuying(me.id, show, "paying 80% of comps on hockey")).toThrow(/prices/);
    expect(() => saveQuickBuying(org.id, show, " , ")).toThrow(/few words/);
    expect(myBuying(me.id, show).says.line).toBe("charizard, lions");
  });
  it("a long log is not read for every card", () => {
    openQuickTable(me.id, show.id, "A1");
    for (let i = 0; i < 320; i++) ask(`hockey howe ${100 + (i % 40)}`);
    save(line("1", "lugia"));
    const spy = vi.spyOn(getDb(), "prepare");
    save(line("1", "lugia", { condition: "NM" })); knockKinds(show);
    expect(spy.mock.calls.filter(([sql]) => /FROM show_asks WHERE show_id = \? ORDER BY asked_at/.test(sql))).toHaveLength(0);
    spy.mockRestore();
  });
});

describe("one reading of a typed line", () => {
  const typed = (text: string, o: object = {}) => { const r = saveQuick(me.id, show.id, [line("1", text, o)]); return { who: r.lines["line-1"].who, card: listMyCards(me.id)[0] }; };
  const greninja = { name: "Greninja ex", set_name: "Twilight Masquerade", card_number: "198/167", condition: "NM", category: "Pokemon" };
  beforeEach(() => { openQuickTable(me.id, show.id, "A1"); });
  it("a surname alone is asked about, and nothing changes before the tap", () => {
    const first = typed("1955 Topps Clemente rc sgc 3");
    expect(first).toMatchObject({ who: ["Roberto Clemente"], card: { name: "Clemente", set_name: "Topps", year: 1955, variant: "Rookie", grader: "SGC", grade: "3" } });
    const tapped = typed(withName("1955 Topps Clemente rc sgc 3", first.who![0]));
    expect(tapped).toMatchObject({ who: undefined, card: { id: first.card.id, name: "Roberto Clemente", set_name: "Topps", year: 1955, variant: "Rookie", grader: "SGC", grade: "3" } });
    expect(searchShow(show.id, { q: "roberto clemente" }).map((e) => e.name)).toEqual(["Roberto Clemente"]);
  });
  it("several people of one name are a choice, and a name nobody here knows is no question", () => {
    addCardsToCase(them.id, show.id, ["DeAndre Jordan", "Michael Jordan", "Jordan Checklist"].map((name) => createCard(them.id, { name, category: "Basketball" }).id));
    const { who, card } = typed("1986 fleer jordan");
    expect(who).toEqual(expect.arrayContaining(["Michael Jordan", "DeAndre Jordan"]));
    expect(who).not.toContain("Jordan Checklist");
    expect(card.name).toBe("Jordan");
    for (const text of ["1972 topps zzyzx", "1986 fleer michael jordan", "pikachu", "iono"]) expect(typed(text).who, text).toBeUndefined();
  });
  it("a sport in the line is the kind of card, and the whole name leads to it, with the shape it is in", () => {
    openQuickTable(me.id, show.id, "A1");
    const { lines } = save(line("1", "1970 Topps Bradshaw football raw good"));
    expect(lines["line-1"].kinds).toBeUndefined();
    expect(listMyCards(me.id)[0]).toMatchObject({ name: "Bradshaw", category: "Football", set_name: "Topps", year: 1970, condition: "GD" });
    expect(surnameOnly(show.id, "terry bradshaw", [])).toMatchObject({ surname: "bradshaw", cards: [{ name: "Bradshaw", condition: "GD" }] });
    expect(searchShow(show.id, { q: "bradshaw football" })).toHaveLength(1);
    // The same list again, typed when the sport was still in the name, is no second card.
    updateCard(me.id, listMyCards(me.id)[0].id, { name: "Bradshaw football", card_number: "" });
    const { cards } = importCsv(plainList("1970 Topps Bradshaw football raw good", true)!.text, "generic");
    expect(sameCards(me.id, "generic", new Map(), cards).keys.size).toBe(1);
  });
  it("a series that is no sport and no game says so by itself", () => {
    for (const text of ["1962 mars attacks 36", "Wacky Packages 1973 Crust toothpaste", "garbage pail kids adam bomb 8a", "gpk nasty nick", "1977 topps star wars luke skywalker"]) {
      const r = saveQuick(me.id, show.id, [line("1", text)]);
      expect([text, listMyCards(me.id)[0].category, r.lines["line-1"].kinds]).toEqual([text, "Non-sport", undefined]);
      expect(readWhole(text).category).toBe("Non-sport");
    }
    expect(["star wars unlimited luke skywalker", "mars bar", "charizard", "1986 fleer jordan"].map((t) => readWhole(t).category)).not.toContain("Non-sport");
  });
  it("asks once what kind of card it is, where nothing says, and one name in common is only a guess", () => {
    addCardsToCase(them.id, show.id, [createCard(them.id, { name: "George Kittle", category: "Football" }), createCard(them.id, { name: "Vault Boy Magic", category: "Magic" }), createCard(them.id, { name: "Ken Griffey Jr.", category: "Baseball" })].map((c) => c.id));
    const kinds = (text: string, o: object = {}) => ({ kinds: saveQuick(me.id, show.id, [line("1", text, o)]).lines["line-1"].kinds, is: listMyCards(me.id)[0].category });
    expect(kinds("1975 topps george brett")).toEqual({ kinds: ["Football", "Baseball", "Basketball", "Hockey", "Non-sport"], is: "Football" });
    expect(kinds("1975 topps george brett", { kind: "Baseball" })).toEqual({ kinds: undefined, is: "Baseball" });
    expect(kinds("1975 topps george brett", { kind: "Baseball", condition: "EX" })).toEqual({ kinds: undefined, is: "Baseball" });
    // No Topps card from 1975 is a Magic card.
    const old = kinds("1975 topps vault");
    expect([old.is, ...old.kinds!]).not.toContain("Magic");
    expect(kinds("1989 upper deck ken griffey jr.")).toEqual({ kinds: undefined, is: "Baseball" });
    for (const text of ["charizard base psa 6", "umbreon", "blastoise 2/102"]) expect(kinds(text), text).toEqual({ kinds: undefined, is: "Pokemon" });
    // Anybody can send anything.
    expect(kinds("zzyzx", { kind: "<b>" }).is).toBe("");
  });
  it("the quick table, a pasted list and the form make the same card of a line", () => {
    const text = "greninja ex twilight masquerade 198/167 nm";
    expect(typed(text).card).toMatchObject(greninja);
    expect(readWhole(text)).toMatchObject(greninja);
    const { cards } = importCsv(plainList(`${text}\n2x ${text.replace("198", "199")}\numbreon`, true)!.text);
    expect(cards[0]).toMatchObject({ ...greninja, quantity: 1 });
    expect(cards[1]).toMatchObject({ ...greninja, card_number: "199/167", quantity: 2 });
  });
  it("what was filled in by hand stays when a line only gets its condition", () => {
    const { card } = typed("1957 Topps Unitas #138");
    updateCard(me.id, card.id, { category: "Football", variant: "Rookie" });
    const back = quickView(me.id, show, getRegistration(me.id, show.id)!).lines[0];
    saveQuick(me.id, show.id, [{ ...back, condition: "VG-EX" }]);
    expect(getCard(card.id)).toMatchObject({ category: "Football", variant: "Rookie", condition: "VG-EX", set_name: "Topps" });
  });
});

describe("what a sentence about buying turns down", () => {
  const read = (l: string) => buyingFromLine(l), dwayne = "Pre-1980 baseball and football, raw or graded, whole collections. No Pokemon";
  const pokemon = (b: Buying) => b.kinds.some((k) => k.startsWith("pokemon"));
  it("no Pokemon is none, and before 1980 is vintage", () => {
    const b = saveQuickBuying(me.id, show, dwayne);
    expect(b).toMatchObject({ kinds: ["football", "baseball", "sport:old"], names: [], form: "any" });
    expect(buyingRead(b)).toEqual({ buy: "Football · Baseball · Vintage sports, before 1980", not: "Pokemon" });
  });
  it("goes for what they said before as well", () => {
    saveQuickBuying(me.id, show, "Pokemon, Charizard, hockey");
    expect(saveQuickBuying(me.id, show, "no Pokemon")).toMatchObject({ kinds: ["hockey"], names: [] });
  });
  it.each(["everything but Pokemon", "Everything except pokemon and Magic", "all sports, no Pokemon", "No Pokemon, Magic or Yu-Gi-Oh. Football", "football, don't want Pokemon", "not buying Pokemon, football"])("%s", (l) => {
    expect(pokemon(read(l))).toBe(false);
    expect(read(l).kinds).toContain("football");
  });
  it("knows a no from a name, and a no to one thing from a no to the next", () => {
    expect(read("Nolan Ryan, Knott")).toMatchObject({ names: ["Nolan Ryan", "Knott"] });
    expect(read("No Pokemon, Jordan").names).toEqual(["Jordan"]);
    expect(pokemon(read("not only Pokemon but also Magic"))).toBe(true);
    expect(read("baseball, no slabs").form).toBe("raw");
    expect(read("Pokemon, not buying modern").kinds).toEqual(["pokemon:old", "pokemon:mid"]);
  });
  it("nobody with Pokemon to sell is sent there, and somebody with old football is", () => {
    registerForShow(me.id, show.id, "A1");
    saveQuickBuying(me.id, show, dwayne);
    const sent = (name: string, category: string, set_name: string, year: number) => { const u = makeUser(name); addToSell(u.id, show.id, [createCard(u.id, { name, category, set_name, year }).id]); return sellPlan(u.id, show.id)!.tables.map((t) => t.vendor); };
    expect(sent("Charizard", "Pokemon", "Base Set", 1999)).toEqual([]);
    expect(sent("Joe Burrow", "Football", "Prizm", 2020)).toEqual([]);
    expect(sent("Johnny Unitas", "Football", "Topps", 1957)).toHaveLength(1);
  });
});

describe("a year with nobody named who made the card", () => {
  beforeEach(() => { registerForShow(me.id, show.id, "A1"); });
  const read = () => listMyCards(me.id, {}).map((c) => [c.year ?? "", c.name, c.set_name, c.condition].join("|")).sort();
  it("is read as a pasted list reads it, and a number that can be something else stays in the name", () => {
    save(line("a", "75 Yount RC"), line("b", "71 Topps Clemente VG"), line("c", "83 Boggs"), line("d", "99 Wayne Gretzky"));
    expect(read()).toEqual(["1971|Clemente|Topps|VG", "1975|Yount||", "1983|Boggs||", "|99 Wayne Gretzky||"].sort());
    // Sent twice, and with its shape.
    save(line("c", "83 Boggs", { condition: "EX" }));
    expect(read()).toContain("1983|Boggs||EX");
  });
  it("is left alone where games are sold", () => {
    save(line("a", "Lillie 66", { kind: "Pokemon" }), line("b", "Umbreon 95", { kind: "Pokemon" }), line("c", "83 Boggs"));
    expect(listMyCards(me.id, {}).map((c) => c.year)).toEqual([null, null, null]);
  });
});

describe("a card typed earlier", () => {
  beforeEach(() => { openQuickTable(me.id, show.id, "A1"); });
  const text = "1952 Bowman Mickey Mantle", view = () => quickView(me.id, show, getRegistration(me.id, show.id)!).lines[0];
  it("reads on the quick table as it does in the case and for visitors", () => {
    const told = saveQuick(me.id, show.id, [line("1", text)]).lines["line-1"], id = listMyCards(me.id)[0].id;
    expect(told.read).toEqual({ name: "Mickey Mantle", about: "1952 Bowman" });
    // As a line was read before the maker came out of the name.
    updateCard(me.id, id, { name: "Bowman Mickey Mantle", set_name: "" });
    expect(view().read).toEqual({ name: "Bowman Mickey Mantle", about: "1952" });
    expect(mine()).toEqual(["Bowman Mickey Mantle"]);
  });
  it("keeps the name somebody gave it by hand, whatever is tapped on the phone that typed it", () => {
    save(line("1", text));
    const { id } = listMyCards(me.id)[0];
    updateCard(me.id, id, { name: "The Mick", quantity: 3 });
    save(line("1", text, { same: true, condition: "VG" }));
    expect(getCard(id)).toMatchObject({ name: "The Mick", set_name: "Bowman", condition: "VG", quantity: 3 });
    // Other words are other words.
    save(line("1", "1952 Bowman Willie Mays"));
    expect(getCard(id)!.name).toBe("Willie Mays");
  });
  it("4x is four copies, and what the label says beside the grade is a note buyers see", () => {
    const r = saveQuick(me.id, show.id, [line("1", "4x 2023 Prizm Paolo Banchero"), line("2", "1957 Topps Bart Starr PSA 5 MC")]);
    expect(r.lines["line-1"].read).toEqual({ name: "Paolo Banchero", about: "2023 Prizm, 4 copies" });
    expect(Object.fromEntries(listMyCards(me.id).map((c) => [c.name, [c.quantity, c.notes]]))).toEqual({ "Paolo Banchero": [4, ""], "Bart Starr": [1, "MC (miscut)"] });
    const back = quickView(me.id, show, getRegistration(me.id, show.id)!).lines, before = JSON.stringify(listMyCards(me.id));
    save(...back);
    expect(JSON.stringify(listMyCards(me.id))).toBe(before);
  });
});
