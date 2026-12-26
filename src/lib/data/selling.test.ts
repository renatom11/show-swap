import { beforeEach, describe, expect, it } from "vitest";
import { showToday } from "@/lib/format";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import {
  addBought, buyIt, getCase, unbuyIt, addCardsToCase, addCardsToList, bulkDeleteCards, deleteCard, addSellLine, addToSell, answerAhead, askAhead, askedAhead, asksAheadWaiting, blockPerson, buyingIdeas, buyingOf, countMyCards, createCard, createList, createShow, createWant, deleteList, getMyCard, getShow, listMyCards, listNotifications, myBuying, notOnSell, peopleSelling,
  registerForShow, saveBuying, sayWhatItIs, sellNote, sellOps, sellPlan, sellableIds, sellMine, setBuyingFull, showToSellAt, sweepSelling, takeBackAsk, takeOffSell, unsell,
} from ".";
import { ANEW, GOES, LINKS, STAYS } from "./card-goes";
import { freshDb, makeNewcomer, makeUser } from "./testkit";

let fan: User, vault: User, lions: User, org: User;
let show: number, reg: number, regLions: number;
const card = (u: User, name: string, category = "Pokemon", set_name = "Jungle", over = {}) => createCard(u.id, { name, category, set_name, ...over }).id;
const plan = (u = fan) => sellPlan(u.id, show)!;
const s = () => getShow(show)!;
beforeEach(() => {
  freshDb();
  org = makeUser("Org"); vault = makeUser("Vault"); lions = makeUser("Honolulu"); fan = makeUser("Casey");
  show = createShow(org.id, { name: "Hall", starts_on: showToday(null) }).id;
  reg = registerForShow(vault.id, show, "A1").id; regLions = registerForShow(lions.id, show, "B1").id;
  addCardsToCase(vault.id, show, Array.from({ length: 10 }, (_, i) => card(vault, `Old ${i}`)));
  addCardsToCase(lions.id, show, Array.from({ length: 10 }, (_, i) => card(lions, `QB ${i}`, "Football", "Prizm", { year: 2021 })));
});

describe("the list", () => {
  it("matches what they brought with what vendors say and with their cases", () => {
    saveBuying(vault.id, { says: { kinds: ["pokemon:old"], line: "WOTC holos" } });
    addToSell(fan.id, show, [card(fan, "Vaporeon"), card(fan, "Barry Sanders", "Football", "Prizm", { year: 2021 }), card(fan, "Agumon", "Digimon", "BT1")]);
    const p = plan();
    expect(p.tables.map((t) => [t.vendor, t.why]).sort()).toEqual([["Honolulu", "deals"], ["Vault", "says"]]);
    expect(p.tables.find((t) => t.id === reg)!.quote).toBe("WOTC holos");
    expect(p.bag.map((b) => p.cards[b.key].name)).toEqual(["Agumon"]);
  });
  it("takes only their own cards, once, and none that is promised or in a case", () => {
    const mine = card(fan, "Vaporeon"), other = card(vault, "Not yours");
    expect(addToSell(fan.id, show, [mine, mine, other, 999]).added).toBe(1);
    expect(addToSell(fan.id, show, [mine]).added).toBe(0);
    registerForShow(fan.id, show, "C1");
    const cased = card(fan, "In my case");
    addCardsToCase(fan.id, show, [cased]);
    expect(addToSell(fan.id, show, [cased])).toEqual({ added: 0, left: "In my case is in your own case." });
    expect(plan().tables.map((t) => t.vendor)).not.toContain("Casey");
  });
  it("offers what is for sale or trade in one go, never their personal collection", () => {
    const a = card(fan, "A"), pc = card(fan, "B", "Pokemon", "Jungle", { intent: "pc" });
    expect(sellableIds(fan.id)).toEqual([a]);
    expect(addToSell(fan.id, show, [pc]).added).toBe(1); // ticked by hand is fine
  });
  it("takes a line, and asks when it cannot tell what it is", () => {
    addSellLine(fan.id, show, "  a binder of   Sword and Shield holos ");
    addSellLine(fan.id, show, "A binder of Sword and Shield holos");
    expect(Object.values(plan().cards).map((c) => c.name)).toEqual(["a binder of Sword and Shield holos"]);
    expect(() => addSellLine(fan.id, show, "things")).toThrow(/cannot tell/);
    addSellLine(fan.id, show, "things", "football");
    expect(() => addSellLine(fan.id, show, "Pokemon holos, $40 each")).toThrow(/price/);
  });
  it("reads a card that is only a name as the show's search would, and asks about the rest", () => {
    addToSell(fan.id, show, [card(fan, "vaporeon jungle", "", ""), card(fan, "qb 3 prizm", "", ""), card(fan, "charizard", "", ""), card(fan, "my best one", "", "")]);
    const p = plan(), name = (k: string) => p.cards[k].name, at = (id: number) => p.tables.find((t) => t.id === id)?.cards.map(name);
    expect(at(regLions)).toEqual(["qb 3 prizm"]);
    expect(at(reg)).toContain("vaporeon jungle");
    expect(p.asks!.map((a) => [name(a.key), a.years])).toEqual([["charizard", true], ["my best one", false]]);
    expect(p.bag).toEqual([]);
    const best = p.asks![1].key;
    expect(() => sayWhatItIs(vault.id, show, [[best, "football"]])).toThrow(/Choose/);
    expect(() => sayWhatItIs(fan.id, show, [[best, "gold bars"]])).toThrow(/Choose/);
    sayWhatItIs(fan.id, show, [[best, "football"]]);
    expect(plan().asks!.map((a) => name(a.key))).toEqual(["charizard"]);
    expect(plan().tables.find((t) => t.id === regLions)!.cards).toContain(best);
  });
  it("counts the cards for sale that are not on it, and forgets none that was taken off on purpose", () => {
    const [a, b, c] = ["A", "B", "C"].map((n) => card(fan, n)), left = () => notOnSell(fan.id, s());
    card(fan, "Kept", "Pokemon", "Jungle", { intent: "pc" });
    addToSell(fan.id, show, [a]);
    expect(left()).toEqual([b, c]);
    addToSell(fan.id, show, left());
    expect(left()).toEqual([]);
    takeOffSell(fan.id, show, [`c${b}`]);
    expect([left(), Object.keys(plan().cards)]).toEqual([[], [`c${a}`, `c${c}`]]);
    // Chosen by hand it is back, and no longer one that was taken off.
    addToSell(fan.id, show, [b]);
    expect(plan().cards[`c${b}`]).toBeDefined();
    takeOffSell(fan.id, show, null);
    addSellLine(fan.id, show, "a binder of Sword and Shield holos");
    const d = card(fan, "D"), gone = card(fan, "Gone", "Pokemon", "Jungle", { quantity: 0 }), cased = card(fan, "In my case");
    registerForShow(fan.id, show, "C1");
    addCardsToCase(fan.id, show, [cased]);
    expect([left(), gone > 0]).toEqual([[d], true]);
    deleteCard(fan.id, a);
    expect(getDb().prepare("SELECT list FROM selling_lists WHERE user_id = ?").pluck().get(fan.id)).not.toMatch(new RegExp(`"off":\\[[^\\]]*\\b${a}\\b`));
  });
  it("asks of an old card only which sport it is, and writes that on the card", () => {
    saveBuying(lions.id, { says: { kinds: ["football", "sport:old"], line: "Football of the seventies" } });
    const swann = card(fan, "Lynn Swann", "", "1977 Topps");
    addToSell(fan.id, show, [swann]);
    expect(plan()).toMatchObject({ tables: [], bag: [], asks: [{ key: `c${swann}`, years: false, sport: true }] });
    sayWhatItIs(fan.id, show, [[`c${swann}`, "football"]]);
    expect(plan()).toMatchObject({ asks: [], bag: [], tables: [{ id: regLions, cards: [`c${swann}`] }] });
    expect(getMyCard(fan.id, swann)!.category).toBe("Football");
    // On a new list nobody asks again.
    takeOffSell(fan.id, show, null);
    addToSell(fan.id, show, [swann]);
    expect(plan().asks).toEqual([]);
  });
  it("asks which sport where a table buys only one, takes the answer for a line too, and leaves what the card says", () => {
    saveBuying(lions.id, { says: { kinds: ["football"], line: "" } });
    addSellLine(fan.id, show, "1977 Topps Swann", "sport:old");
    const own = card(fan, "Mystery", "", ""), said = card(fan, "Old Pikachu", "Pokemon", "");
    expect(plan().asks).toEqual([{ key: "l1", years: false, sport: true }]);
    sayWhatItIs(fan.id, show, [["l1", "football"]]);
    expect(plan().tables.map((t) => t.cards)).toEqual([["l1"]]);
    addToSell(fan.id, show, [own, said]);
    sayWhatItIs(fan.id, show, [[`c${own}`, "sport:old"], [`c${said}`, "pokemon:old"]]);
    expect([own, said].map((id) => getMyCard(fan.id, id)!.category)).toEqual(["", "Pokemon"]);
  });
  it("says so when no table asks for a card", () => {
    saveBuying(lions.id, { says: { kinds: ["football"], line: "Football before 2000." } });
    addToSell(fan.id, show, [card(fan, "Joe Burrow", "Football", "2020 Panini Prizm", { grader: "PSA", grade: "10" })]);
    expect(plan()).toMatchObject({ tables: [], bag: [{ why: "No table here asks for this. The ones that buy Football say they want other cards" }] });
  });
  it("is gone after the show, with what was sent ahead", () => {
    addToSell(fan.id, show, [card(fan, "Vaporeon")]);
    askAhead(fan.id, reg, Object.keys(plan().cards));
    sweepSelling(new Date(Date.now() + 5 * 86_400_000));
    expect(getDb().prepare("SELECT (SELECT COUNT(*) FROM selling_lists) + (SELECT COUNT(*) FROM sell_asks) AS n").get()).toEqual({ n: 0 });
    expect(() => addToSell(fan.id, show, [1], new Date(Date.now() + 5 * 86_400_000))).toThrow(/over/);
  });
  it("finds the show somebody is at", () => {
    expect(showToSellAt(fan.id)?.id).toBe(show);
    const second = createShow(org.id, { name: "Other", starts_on: showToday(null) }).id;
    expect(showToSellAt(fan.id)).toBeNull();
    addSellLine(fan.id, second, "Pokemon");
    expect(showToSellAt(fan.id)?.id).toBe(second);
  });
});

describe("sold", () => {
  const sold = (at: number, ...things: [number, number][]) => [{ op: "sold", at, things: things.map(([id, n]) => ({ key: `c${id}`, n })) }];
  it("leaves the collection once, however often it is sent, and comes back whole", () => {
    const id = card(fan, "Vaporeon", "Pokemon", "Jungle", { notes: "from grandpa", grader: "PSA", grade: "9", cert_number: "12345678" }), list = createList(fan.id, "Show").id;
    addCardsToList(fan.id, list, [id]);
    getDb().prepare("INSERT INTO card_prices (card_id, source, cents, basis, fetched_at) VALUES (?, 'ebay', 5000, 'x', '2026-01-01')").run(id);
    addToSell(fan.id, show, [id, card(fan, "Jolteon")]);
    const before = getMyCard(fan.id, id);
    sellOps(fan.id, show, sold(1, [id, 1]));
    sellOps(fan.id, show, sold(1, [id, 1]));
    expect(listMyCards(fan.id).map((c) => c.name)).toEqual(["Jolteon"]);
    expect(plan().sold).toEqual([{ at: 1, names: ["Vaporeon"], count: 1 }]);
    sellOps(fan.id, show, [{ op: "undo", at: 1 }]);
    sellOps(fan.id, show, [{ op: "undo", at: 1 }]);
    expect(getMyCard(fan.id, id)).toEqual(before);
    expect(listMyCards(fan.id, { listId: list, q: "vaporeon" })).toHaveLength(1);
    expect(getDb().prepare("SELECT cents FROM card_prices WHERE card_id = ?").all(id)).toEqual([{ cents: 5000 }]);
    expect(countMyCards(fan.id)).toBe(2);
  });
  it("comes back with everything that named it: every table that does is thought of", () => {
    const db = getDb(), all = (sql: string, ...p: (string | number)[]) => db.prepare(sql).all(...p) as Record<string, string | number>[];
    const named = all("SELECT m.name || '.' || f.\"from\" AS x FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f WHERE m.type = 'table' AND f.\"table\" = 'cards'").map((r) => r.x as string).sort();
    const own = [...Object.entries(GOES), ...Object.entries(LINKS)].map(([t, { by }]) => `${t}.${by}`);
    // A new one? Say in ./card-goes.ts what becomes of it when a card is sold off the list, and of Undo.
    expect([...STAYS, ...ANEW, ...own].sort()).toEqual(named);

    const theirs = card(vault, "Theirs"), id = card(fan, "Vaporeon"), list = createList(fan.id, "Show").id, at = "2026-01-01T00:00:00.000Z";
    addCardsToList(fan.id, list, [id]);
    db.exec(`INSERT INTO card_prices (card_id, source, cents, basis, fetched_at) VALUES (${id}, 'ebay', 5000, 'x', '${at}');
      INSERT INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at) VALUES (${id}, 'alt', 'miss', 'k', '${at}');
      INSERT INTO file_notes (card_id, note) VALUES (${id}, 'from grandpa'); INSERT INTO shop_marks (card_id, owner_id, sku, place) VALUES (${id}, ${fan.id}, 'V-1', 'Case A');
      INSERT INTO loop_passes (user_id, show_id, give_card_id, get_card_id) VALUES (${fan.id}, ${show}, ${id}, ${theirs});
      INSERT INTO bought (user_id, tap, show_id, show_card_id, name, at, card_id) VALUES (${fan.id}, 'abcdefgh1234', ${show}, 1, 'Vaporeon', '${at}', ${id});
      INSERT INTO handovers (from_id, to_id, new_card_id, status, sold_at, created_at) VALUES (${vault.id}, ${fan.id}, ${id}, 'done', '${at}', '${at}');
      INSERT INTO lent_cards (show_id, owner_id, vendor_id, card_id, title, state, at) VALUES (${show}, ${fan.id}, ${vault.id}, ${id}, 'Vaporeon', 'back', '${at}');`);
    const hangs = (c: number) => own.map((x) => { const [t, by] = x.split("."); return [x, all(`SELECT * FROM ${t} WHERE ${by} = ?`, c).map((r) => ({ ...r, [by]: 0 }))]; }), before = hangs(id);
    expect(before.filter(([, rows]) => rows.length !== 1)).toEqual([]);
    addToSell(fan.id, show, [id]);
    sellOps(fan.id, show, sold(1, [id, 1]));
    expect(hangs(id).filter(([, rows]) => rows.length)).toEqual([]);
    const taken = id; // on an older database the number is another's by now
    getDb().prepare("INSERT INTO cards (id, owner_id, name) VALUES (?, ?, 'New')").run(id, vault.id);
    sellOps(fan.id, show, [{ op: "undo", at: 1 }]);
    expect(hangs(taken).filter(([, rows]) => rows.length)).toEqual([]);
    expect(hangs(listMyCards(fan.id)[0].id)).toEqual(before);
  });
  it("leaves out what is not there any more, and keeps the copies that were sold at home", () => {
    const id = card(fan, "Vaporeon"), list = createList(fan.id, "Show").id, three = card(fan, "Jolteon", "Pokemon", "Jungle", { quantity: 3 });
    addCardsToList(fan.id, list, [id]);
    sellMine(fan.id, three, 1, 3);
    addToSell(fan.id, show, [id, three]);
    sellOps(fan.id, show, sold(1, [id, 1], [three, 2]));
    deleteList(fan.id, list);
    createList(vault.id, "Theirs"); // with the number of the one that went
    sellOps(fan.id, show, [{ op: "undo", at: 1 }]);
    expect(getDb().prepare("SELECT * FROM list_cards").all()).toEqual([]);
    expect(getMyCard(fan.id, three).quantity).toBe(2);
    unsell(fan.id, three);
    expect(getMyCard(fan.id, three).quantity).toBe(3);
  });
  it("undoes a sale that was written down the way it was before", () => {
    const id = card(fan, "Vaporeon"), list = createList(fan.id, "Show").id, row = getMyCard(fan.id, id);
    addToSell(fan.id, show, [id]);
    getDb().prepare("DELETE FROM cards WHERE id = ?").run(id);
    getDb().prepare("UPDATE selling_lists SET list = json_set(list, '$.sales', json(?), '$.cards', json('[]'))").run(JSON.stringify([{ at: 1, lines: [], cards: [{ id, n: 1, name: "Vaporeon", row, lists: [list], prices: [], checks: [] }] }]));
    sellOps(fan.id, show, [{ op: "undo", at: 1 }]);
    expect(getMyCard(fan.id, id)).toEqual(row);
    expect(listMyCards(fan.id, { listId: list })).toHaveLength(1);
  });
  it("gets its own number again, which no new card has taken", () => {
    const id = card(fan, "Vaporeon");
    addToSell(fan.id, show, [id]);
    sellOps(fan.id, show, sold(1, [id, 1]));
    const next = card(vault, "New");
    expect(next).toBeGreaterThan(id);
    sellOps(fan.id, show, [{ op: "undo", at: 1 }]);
    expect(getMyCard(vault.id, next).name).toBe("New");
    expect(listMyCards(fan.id).map((c) => c.id)).toEqual([id]);
    expect(Object.values(plan().cards).map((c) => c.name)).toEqual(["Vaporeon"]);
  });
  it("goes off the list with a question about it when it is deleted, and the next card does not take its place", () => {
    saveBuying(vault.id, { says: { kinds: ["pokemon:old"], line: "WOTC holos" } });
    const [a, b, c] = ["Vaporeon", "Jolteon", "Flareon"].map((n) => card(fan, n)), told = () => listNotifications(vault.id).map((n) => n.text);
    addToSell(fan.id, show, [a, b, c]);
    askAhead(fan.id, reg, [`c${b}`, `c${c}`]);
    deleteCard(fan.id, c);
    expect(askedAhead(vault.id, s()).map((x) => x.cards.map((y) => y.name))).toEqual([["Jolteon"]]);
    answerAhead(vault.id, askedAhead(vault.id, s())[0].id, true);
    bulkDeleteCards(fan.id, [b]);
    expect([askedAhead(vault.id, s()), plan().tables.find((t) => t.id === reg)!.ask]).toEqual([[], ""]);
    expect(told()).toEqual(["Casey is not bringing the cards over that you said yes to. They are no longer offered.", "Somebody at Hall asked if they should bring 2 cards over. They are no longer offered."]);
    deleteCard(fan.id, a);
    const next = ["Luka", "LaMelo", "Wembanyama"].map((n) => card(fan, n, "Basketball", "Prizm"));
    expect(Math.min(...next)).toBeGreaterThan(c);
    expect(plan().cards).toEqual({});
    expect(getDb().prepare("SELECT 1 FROM selling_lists WHERE user_id = ?").get(fan.id)).toBeUndefined();
  });
  it("counts copies", () => {
    const id = card(fan, "Vaporeon", "Pokemon", "Jungle", { quantity: 4 });
    addToSell(fan.id, show, [id]);
    sellOps(fan.id, show, sold(1, [id, 3]));
    expect(plan().cards[`c${id}`].count).toBe(1);
    sellOps(fan.id, show, [...sold(2, [id, 9]), { op: "undo", at: 1 }]);
    expect(getMyCard(fan.id, id).quantity).toBe(3);
    sellOps(fan.id, show, [{ op: "undo", at: 2 }, { op: "undo", at: 2 }]);
    expect(getMyCard(fan.id, id).quantity).toBe(4);
  });
  it("does nothing to somebody else's card, or to one that went in the meantime", () => {
    const theirs = card(vault, "Not yours"), id = card(fan, "Vaporeon");
    addToSell(fan.id, show, [id]);
    getDb().prepare("DELETE FROM cards WHERE id = ?").run(id);
    sellOps(fan.id, show, sold(1, [theirs, 1], [id, 1]));
    expect(getMyCard(vault.id, theirs).quantity).toBe(1);
    expect(plan()).toMatchObject({ cards: {}, sold: [] });
  });
  it("keeps a card that is on hold in their own case, and says why", () => {
    const id = card(fan, "Vaporeon");
    addToSell(fan.id, show, [id]);
    registerForShow(fan.id, show, "C1");
    addCardsToCase(fan.id, show, [id]);
    expect(sellOps(fan.id, show, sold(1, [id, 1]))).toMatch(/Vaporeon is in your own case/);
    expect(getMyCard(fan.id, id).quantity).toBe(1);
  });
  it("matches what is left with the tables they have not been to", () => {
    const third = makeUser("Third"), r3 = registerForShow(third.id, show, "D1").id;
    addCardsToCase(third.id, show, Array.from({ length: 5 }, (_, i) => card(third, `Old ${i}`)));
    addToSell(fan.id, show, [card(fan, "Vaporeon")]);
    sellOps(fan.id, show, [{ op: "been", table: reg }, { op: "been", table: reg }, { op: "been", table: 12345 }]);
    expect(plan().tables.map((t) => t.id)).toEqual([r3]);
    expect(plan().done.map((d) => d.id)).toEqual([reg]);
    const keys = Object.keys(plan().cards);
    sellOps(fan.id, show, [{ op: "been", table: r3, keys }]);
    // The first page did not say what it had on the list, nor if that was "Skip".
    expect(plan().bag[0].why).toBe("You have crossed off every table here that might want it");
    sellOps(fan.id, show, [{ op: "back", table: reg }, { op: "been", table: reg, keys }]);
    expect(plan().bag[0].why).toMatch(/shown it to everybody/);
    sellOps(fan.id, show, [{ op: "back", table: reg }]);
    expect(plan().tables.map((t) => t.id)).toEqual([reg]);
  });
});

describe("a table they are done with", () => {
  const at = (id: number) => plan().tables.find((t) => t.id === id), why = (id: number) => plan().bag.find((b) => b.key === `c${id}`)?.why;
  const been = (over: object = {}) => sellOps(fan.id, show, [{ op: "been", table: reg, keys: Object.keys(plan().cards), ...over }]);
  it("is there again for the cards that came on the list later, and for no other", () => {
    const a = card(fan, "Vaporeon"), b = card(fan, "Jolteon");
    addToSell(fan.id, show, [a]);
    been();
    expect([plan().tables, why(a), plan().done]).toEqual([[], "You have shown it to everybody here who might want it", [{ id: reg, vendor: "Vault", booth: "A1", how: "been" }]]);
    addToSell(fan.id, show, [b]);
    expect([at(reg)!.cards, at(reg)!.also, at(reg)!.again, plan().done, why(b)]).toEqual([[`c${b}`], [], true, [], undefined]);
    addSellLine(fan.id, show, "a binder of WOTC holos");
    expect(at(reg)!.cards.sort()).toEqual([`c${b}`, "l1"]);
    been();
    expect([plan().tables, why(a), why(b), plan().bag.length]).toEqual([[], why(a), why(a), 3]);
    // Taken off and put on again: they have seen it.
    takeOffSell(fan.id, show, [`c${a}`]); addToSell(fan.id, show, [a]);
    expect(at(reg)).toBeUndefined();
  });
  it("was not shown a card that the phone did not have yet", () => {
    const a = card(fan, "Vaporeon"), b = card(fan, "Jolteon");
    addToSell(fan.id, show, [a, b]);
    been({ keys: [`c${a}`, "c999", 7] });
    expect(at(reg)!.cards).toEqual([`c${b}`]);
  });
  it("was shown nothing when they skipped it, and says so", () => {
    const a = card(fan, "Vaporeon"), b = card(fan, "Jolteon");
    addToSell(fan.id, show, [a]);
    been({ skip: true });
    expect([plan().tables, why(a), plan().done[0].how]).toEqual([[], "You skipped every table here that might want it", "skip"]);
    addToSell(fan.id, show, [b]);
    expect(at(reg)!.cards).toEqual([`c${b}`]);
    been();
    expect([why(a), why(b), plan().done[0].how]).toEqual(["You have crossed off every table here that might want it", "You have shown it to everybody here who might want it", undefined]);
    sellOps(fan.id, show, [{ op: "back", table: reg }]);
    expect(at(reg)!.cards).toHaveLength(2);
  });
  it("from before visits were written down claims nothing, and still knows what is new", () => {
    const a = card(fan, "Vaporeon"), b = card(fan, "Jolteon");
    addToSell(fan.id, show, [a]);
    getDb().prepare("UPDATE selling_lists SET list = json_set(list, '$.been', json(?))").run(`[${reg}]`);
    expect([plan().tables, why(a), plan().done]).toEqual([[], "You have crossed off every table here that might want it", [{ id: reg, vendor: "Vault", booth: "A1" }]]);
    addToSell(fan.id, show, [b]);
    expect(at(reg)!.cards).toEqual([`c${b}`]);
  });
  it("sees a card whose sale fell through, if it was sold when they were there", () => {
    const a = card(fan, "Vaporeon"), b = card(fan, "Jolteon"), r3 = registerForShow(makeUser("Third").id, show, "D1").id;
    addToSell(fan.id, show, [a, b]);
    const keys = Object.keys(plan().cards);
    sellOps(fan.id, show, [{ op: "sold", at: 1, things: [{ key: `c${a}`, n: 1 }] }, { op: "been", table: r3, keys }]);
    been();
    sellOps(fan.id, show, [{ op: "undo", at: 1 }]);
    expect(at(reg)!.cards).toEqual([`c${a}`]);
  });
});

describe("a sale that is over and done with", () => {
  const TAPS = ["abcdefgh0001", "abcdefgh0002"];
  /** Two cards bought here, added to My cards, and sold together with one of their own. */
  const soldTogether = () => {
    const ids = TAPS.map((tap, i) => {
      buyIt(fan.id, getCase(reg)[i].show_card_id, { tap });
      return addBought(fan.id, tap);
    }), own = card(fan, "Vaporeon");
    addToSell(fan.id, show, [...ids, own]);
    sellOps(fan.id, show, [{ op: "sold", at: 5, things: [...ids, own].map((id) => ({ key: `c${id}`, n: 1 })) }]);
    return ids;
  };
  const undo = () => sellOps(fan.id, show, [{ op: "undo", at: 5 }, { op: "undo", at: 5 }]), mine = () => listMyCards(fan.id).map((c) => c.name).sort();
  it("is undone as before while the purchases stand, once", () => {
    const [a] = soldTogether();
    expect(mine()).toEqual([]);
    expect([undo(), undo(), mine()]).toEqual(["", "", ["Old 0", "Old 1", "Vaporeon"]]);
    expect(addBought(fan.id, TAPS[0])).toBe(a);
  });
  it("goes with a purchase that is taken back, card by card", () => {
    soldTogether();
    unbuyIt(fan.id, TAPS[0]);
    expect(plan().sold).toEqual([{ at: 5, names: ["Old 1", "Vaporeon"], count: 2 }]);
    unbuyIt(fan.id, TAPS[1]);
    expect(plan().sold.map((s) => s.names)).toEqual([["Vaporeon"]]);
    // From a page that still shows all three.
    undo(); undo();
    expect(mine()).toEqual(["Vaporeon"]);
  });
  it("goes with a purchase of several, of which one was sold", () => {
    buyIt(fan.id, getCase(reg)[0].show_card_id, { tap: TAPS[0], n: 3 });
    const id = addBought(fan.id, TAPS[0]), n = getMyCard(fan.id, id).quantity;
    getDb().prepare("UPDATE cards SET quantity = 3 WHERE id = ?").run(id);
    addToSell(fan.id, show, [id]);
    sellOps(fan.id, show, [{ op: "sold", at: 5, things: [{ key: `c${id}`, n: 1 }] }]);
    unbuyIt(fan.id, TAPS[0]);
    expect([n > 0, plan().sold]).toEqual([true, []]);
    undo();
    expect(getMyCard(fan.id, id).quantity).toBe(2);
  });
  it("goes when they clear the money of the day, and a later one stays", () => {
    const own = card(fan, "Jolteon");
    soldTogether();
    addToSell(fan.id, show, [own]);
    sellOps(fan.id, show, [{ op: "sold", at: 9, things: [{ key: `c${own}`, n: 1 }] }, { op: "forget", at: 8 }]);
    expect(plan().sold.map((s) => s.at)).toEqual([9]);
    undo();
    expect(mine()).toEqual([]);
  });
  it("goes when they clear the whole list", () => {
    soldTogether();
    takeOffSell(fan.id, show, null);
    expect(plan().sold).toEqual([]);
    undo();
    expect(mine()).toEqual([]);
  });
  it("gives no card a second time that they have added again since, and says so", () => {
    soldTogether();
    addBought(fan.id, TAPS[0]);
    expect(undo()).toBe("Not put back: Old 0. That is in My cards again already, or you took the purchase back.");
    expect(mine()).toEqual(["Old 0", "Old 1", "Vaporeon"]);
    // A list from before a purchase took its sale along.
    unbuyIt(fan.id, TAPS[1]);
    getDb().prepare("UPDATE selling_lists SET list = json_set(list, '$.sales', json(?))").run(JSON.stringify([{ at: 5, lines: [], cards: [{ id: 9999, n: 1, name: "Old 1", back: { row: { ...getMyCard(fan.id, card(fan, "Other")), id: 9999, name: "Old 1" }, links: { bought: [TAPS[1]] } } }] }]));
    const before = mine();
    undo();
    expect(mine()).toEqual(before);
  });
});

describe("who can see it", () => {
  const visible = (u: User) => JSON.stringify([askedAhead(u.id, s()), peopleSelling(u.id, s()), listNotifications(u.id), sellPlan(u.id, show), sellNote(u.id, show)]);
  it("nobody, until they ask a table themselves, and then that table only", () => {
    const a = card(fan, "Vaporeon"), b = card(fan, "Dragonite");
    addToSell(fan.id, show, [a, b]);
    for (const u of [vault, lions, org]) expect(visible(u)).not.toMatch(/Vaporeon|Dragonite|Casey/);
    askAhead(fan.id, reg, [`c${a}`]);
    askAhead(fan.id, reg, [`c${b}`]); // a double tap
    expect(askedAhead(vault.id, s())).toMatchObject([{ name: "Casey", status: "asked", cards: [{ name: "Vaporeon" }] }]);
    expect(listNotifications(vault.id).map((n) => n.text)).toEqual(["Somebody at Hall has a card to sell and asks if they should bring it over."]);
    for (const u of [lions, org]) expect(visible(u)).not.toMatch(/Vaporeon|Casey/);
    // Sold somewhere else: no longer theirs to see.
    sellOps(fan.id, show, [{ op: "sold", at: 1, things: [{ key: `c${a}`, n: 1 }] }]);
    expect(askedAhead(vault.id, s())).toEqual([]);
  });
  it("can be taken back, and is answered once", () => {
    const id = card(fan, "Vaporeon");
    addToSell(fan.id, show, [id]);
    askAhead(fan.id, reg, [`c${id}`]);
    takeBackAsk(fan.id, reg);
    expect(askedAhead(vault.id, s())).toEqual([]);
    askAhead(fan.id, reg, [`c${id}`]);
    expect(listNotifications(vault.id)).toHaveLength(1); // no second alert for asking again
    const [ask] = askedAhead(vault.id, s());
    expect(asksAheadWaiting(vault.id, s())).toBe(1);
    expect(() => answerAhead(lions.id, ask.id, true)).toThrow(/taken that back/);
    answerAhead(vault.id, ask.id, true);
    answerAhead(vault.id, ask.id, false);
    expect(plan().tables[0].ask).toBe("yes");
    expect(listNotifications(fan.id).map((n) => n.text)).toEqual(["Vault, booth A1, says: bring it over."]);
  });
  it("not somebody who is blocked, either way", () => {
    const id = card(fan, "Vaporeon");
    addToSell(fan.id, show, [id]);
    blockPerson(vault.id, fan.id);
    expect(plan().tables).toEqual([]);
    expect(() => askAhead(fan.id, reg, [`c${id}`])).toThrow();
  });
  it("a count from three settled people up, for a vendor who asked", () => {
    const people = ["P1", "P2", "P3"].map((n) => makeUser(n));
    addSellLine(people[0].id, show, "Vintage Pokemon"); addSellLine(people[1].id, show, "Base Set commons"); addSellLine(people[1].id, show, "Lions rookies");
    addSellLine(makeNewcomer("New").id, show, "Vintage Pokemon");
    saveBuying(vault.id, { says: { kinds: ["pokemon:old"] }, counts: true });
    expect(peopleSelling(vault.id, s())).toEqual([]);
    addSellLine(people[2].id, show, "Jungle and Fossil holos: vintage Pokemon");
    expect(peopleSelling(vault.id, s())).toEqual([{ kind: "pokemon:old", people: 3 }]);
    expect(peopleSelling(lions.id, s())).toEqual([]); // did not ask
    expect(peopleSelling(fan.id, s())).toEqual([]); // no vendor
    takeOffSell(people[2].id, show, null);
    expect(peopleSelling(vault.id, s())).toEqual([]);
  });
});

describe("what a vendor says", () => {
  it("is kept from show to show, and full is for one day", () => {
    saveBuying(vault.id, { says: { kinds: ["pokemon:old"] } });
    setBuyingFull(vault.id, s(), true);
    addToSell(fan.id, show, [card(fan, "Vaporeon")]);
    expect(plan()).toMatchObject({ tables: [], bag: [{ why: "Vault would, but is not buying today" }] });
    expect(buyingOf(vault.id, s(), new Date(Date.now() + 2 * 86_400_000))).toMatchObject({ full: false, says: { kinds: ["pokemon:old"] } });
    saveBuying(vault.id, { says: { kinds: ["pokemon:old", "pokemon:mid"] } });
    expect(myBuying(vault.id, s()).full).toBe(true);
    setBuyingFull(vault.id, s(), false);
    expect(plan().tables).toHaveLength(1);
    expect(() => setBuyingFull(fan.id, s(), true)).toThrow(/not a vendor/);
    expect(() => saveBuying(vault.id, { says: { kinds: ["pokemon:old"], line: "Paying 80%" } })).toThrow(/prices/);
    expect(() => saveBuying(vault.id, { says: { line: "Anything nice" } })).toThrow(/Tap at least/);
  });
  it("is suggested from their own case, sales and want list, until they say it", () => {
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE id IN (SELECT id FROM show_cards WHERE show_vendor_id = ? ORDER BY id LIMIT 2)").run(reg);
    createWant(vault.id, { query: "crystal lugia" });
    const ideas = buyingIdeas(vault.id, show, myBuying(vault.id, s()).says);
    expect(ideas.map((i) => i.text)).toEqual(["Pokémon, 1999 to 2003: all 10 cards here, and 2 sold.", "Jungle: you sold 2 of them here.", "“crystal lugia” is on your want list."]);
    saveBuying(vault.id, { says: { kinds: ["pokemon:old"], names: ["Jungle", "Crystal Lugia"] } });
    expect(buyingIdeas(vault.id, show, myBuying(vault.id, s()).says)).toEqual([]);
  });
  it("on a want list counts only while visitors may know it", () => {
    createWant(lions.id, { query: "vaporeon" });
    addToSell(fan.id, show, [card(fan, "Vaporeon")]);
    expect(plan().tables.find((t) => t.id === regLions)).toMatchObject({ why: "wants", reason: "Vaporeon is on their want list" });
    getDb().prepare("INSERT INTO handshake_quiet (show_vendor_id) VALUES (?)").run(regLions);
    expect(plan().tables.map((t) => t.id)).toEqual([reg]);
  });
});

it("says of each table what the vendor's own words name, and no more", () => {
  saveBuying(lions.id, { says: { kinds: ["football"], names: ["Lions"], line: "Lions first. Rookies of anybody else, I will look." } });
  const [sanders, burrow] = [card(fan, "Barry Sanders", "Football", "Prizm", { year: 2021 }), card(fan, "Joe Burrow", "Football", "Prizm", { year: 2021 })];
  const named = () => { const t = plan().tables.find((x) => x.id === regLions)!; return t.named!.map((k) => plan().cards[k].name); };
  addToSell(fan.id, show, [sanders, burrow]);
  expect(named()).toEqual(["Barry Sanders"]);
  createWant(lions.id, { query: "Joe Burrow" });
  expect(named().sort()).toEqual(["Barry Sanders", "Joe Burrow"]);
});
