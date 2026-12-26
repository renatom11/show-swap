import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { figureSays } from "@/lib/pricing/types";
import type { User } from "@/lib/types";
import {
  acceptTrade, addBought, boughtTaps, addCardsToCase, addToSell, askAhead, askedAhead, buyIt, claimDeal, completeTrade, createCard, createShow, createWant, dealCards, deleteCard, getMyCard, getOverlap, getShow, getTradeUp, gotAt, handoverDesk, keptFigures, loopBoard, loopOptions, joinLoop,
  makeLot, marketValues, ownValues, proposeTrade, registerForShow, saveBuying, saveLoopOffers, sellLot, sellMine, sellOps, sellPlan, setStatus, startTradeUp, takeBack, takeByCode, unbuyIt, unsell, updateCard, withoutValue,
} from ".";
import { cameFrom } from "./came-from";
import { freshDb, makeUser, numberComesAgain } from "./testkit";

const TAP = "abcdefgh1234";
let fan: User, dwayne: User, vault: User, org: User, show: number, regD: number, regV: number, sold: number;
const card = (u: User, name: string, dollars: number | null, over = {}) => {
  const { id } = createCard(u.id, { name, category: "Pokemon", set_name: "Neo Genesis", card_number: `${name.length}/111`, condition: "NM", intent: "sale_or_trade", ...over });
  if (dollars !== null) getDb().prepare("UPDATE cards SET source = 'collectr', market_cents = ?, market_from = 'collectr 2026-12-20' WHERE id = ?").run(dollars * 100, id);
  return id;
};
const inCase = (u: User, id: number, at = show) => { addCardsToCase(u.id, at, [id]); return (getDb().prepare("SELECT MAX(id) AS id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id; };
/** Bought at Dwayne's table, and put into My cards. */
const buy = () => { buyIt(fan.id, sold, { tap: TAP }); const id = addBought(fan.id, TAP); getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE id = ?").run(id); return id; };
const hall = () => { const id = createShow(org.id, { name: "Hall", starts_on: showToday(null) }).id; return id; };

beforeEach(() => {
  freshDb();
  org = makeUser("Org"); dwayne = makeUser("Dwayne"); vault = makeUser("Vault"); fan = makeUser("Reggie");
  show = hall();
  regD = registerForShow(dwayne.id, show, "D21").id; regV = registerForShow(vault.id, show, "A1").id;
  sold = inCase(dwayne, card(dwayne, "Umbreon", 295));
  // He sells one and looks for more of them.
  createWant(dwayne.id, { query: "umbreon" });
});

describe("a card does not go back to the table it was bought at", () => {
  it("on the sell round, which names another table, or says that no other one wants it", () => {
    const id = buy(), own = card(fan, "Umbreon", 100);
    expect([boughtTaps(fan.id, show, sold), boughtTaps(dwayne.id, show, sold)]).toEqual([[TAP], []]); // what the card's own page goes by
    addToSell(fan.id, show, [id, own]);
    let p = sellPlan(fan.id, show)!;
    expect(p.tables.map((t) => [t.id, t.cards])).toEqual([[regD, [`c${own}`]]]);
    expect(p.bag).toEqual([{ key: `c${id}`, why: "You bought it at booth D21, and no other table here says it wants it" }]);
    // Nor when it is named in a question to that table.
    expect(() => askAhead(fan.id, regD, [`c${id}`])).toThrow("Choose at least one card");
    createWant(vault.id, { query: "umbreon" });
    p = sellPlan(fan.id, show)!;
    expect(p.tables.find((t) => t.id === regV)!.cards).toContain(`c${id}`);
    expect(p.tables.filter((t) => t.id === regD).flatMap((t) => [...t.cards, ...t.also, ...(t.named ?? [])])).not.toContain(`c${id}`);
    expect(p.bag).toEqual([]);
  });
  it("nor after a sale on the round that was undone: the purchase and its figure are there again", () => {
    const id = buy(), plan = () => sellPlan(fan.id, show)!, was = { got: gotAt(fan.id, [id]), figure: keptFigures(fan.id, [id]) };
    addToSell(fan.id, show, [id]);
    const { tables, bag } = plan();
    expect([was.got.size, was.figure.size]).toEqual([1, 1]);
    sellOps(fan.id, show, [{ op: "sold", at: 1, things: [{ key: `c${id}`, n: 1 }] }]);
    expect(gotAt(fan.id, [id]).size).toBe(0);
    sellOps(fan.id, show, [{ op: "undo", at: 1 }]);
    expect({ got: gotAt(fan.id, [id]), figure: keptFigures(fan.id, [id]) }).toEqual(was);
    expect(plan()).toMatchObject({ tables, bag });
    // A second tap on "Add to my cards" makes no second one.
    expect(addBought(fan.id, TAP)).toBe(id);
    // Another person's card took its number in the meantime.
    sellOps(fan.id, show, [{ op: "sold", at: 2, things: [{ key: `c${id}`, n: 1 }] }]);
    numberComesAgain("cards");
    expect(card(vault, "New", null)).toBe(id);
    sellOps(fan.id, show, [{ op: "undo", at: 2 }]);
    const now = addBought(fan.id, TAP);
    expect(now).not.toBe(id);
    expect([gotAt(fan.id, [now]).size, keptFigures(fan.id, [now]).size, plan().bag[0]?.key]).toEqual([1, 1, `c${now}`]);
  });
  it("nor after any other sale that was undone: Sold it, out of a case, handed over", () => {
    buyIt(fan.id, sold, { tap: TAP, n: 3 });
    const id = addBought(fan.id, TAP), saw = () => [gotAt(fan.id, [id]), keptFigures(fan.id, [id]), getMyCard(fan.id, id).quantity, cameFrom([fan.id], show).has(id)], was = saw();
    expect(was[2]).toBe(3);
    sellMine(fan.id, id, 3, 3); unsell(fan.id, id, 3);
    expect(saw()).toEqual(was);
    registerForShow(fan.id, show, "C1");
    const entry = inCase(fan, id), sell = () => setStatus(fan.id, entry, "sold", undefined, true, undefined, false, true);
    for (let i = 0; i < 3; i++) sell();
    unsell(fan.id, id, 3);
    expect(saw()).toEqual(was);
    updateCard(fan.id, id, { quantity: 1, intent: "sale_or_trade" });
    sell();
    const desk = handoverDesk(fan.id, entry);
    expect(takeByCode(vault.id, desk.state === "code" ? desk.code : "")).toMatchObject({ ok: true });
    takeBack(fan.id, (getDb().prepare("SELECT id FROM handovers WHERE status = 'done'").get() as { id: number }).id); unsell(fan.id, id);
    expect(saw()).toEqual([was[0], was[1], 1, true]);
    sellLot(fan.id, makeLot(fan.id, show, { name: "Two", showCardIds: [entry, inCase(fan, card(fan, "Espeon", null))] }), "other");
    unsell(fan.id, id);
    expect(saw()).toEqual([was[0], was[1], 1, true]);
  });
  it("nor when that table says it buys the kind, and at a later show it may", () => {
    getDb().prepare("DELETE FROM wants").run();
    saveBuying(dwayne.id, { says: { kinds: ["pokemon:old"] } });
    const id = buy(), later = hall();
    addToSell(fan.id, show, [id]);
    expect(sellPlan(fan.id, show)).toMatchObject({ tables: [], loose: [] });
    const reg = registerForShow(dwayne.id, later, "C3").id;
    addToSell(fan.id, later, [id]);
    expect(sellPlan(fan.id, later)!.tables.map((t) => t.id)).toEqual([reg]);
  });
  it("on the way up to another card, which says why", () => {
    const id = buy(), dream = inCase(dwayne, card(dwayne, "Charizard", 300));
    startTradeUp(fan.id, show, { dream, have: [id] });
    expect(getTradeUp(fan.id, show)).toMatchObject({ steps: [], none: { why: "No table here says it looks for Umbreon. You bought Umbreon at booth D21, so it does not go back there" } });
    // Another Umbreon of theirs may.
    startTradeUp(fan.id, show, { dream, have: [id, card(fan, "Umbreon", 290, { card_number: "8/111" })] });
    expect(getTradeUp(fan.id, show)!.steps.flatMap((s) => s.give.map((g) => g.card.id))).not.toContain(id);
    expect(getTradeUp(fan.id, show)!.steps).toHaveLength(1);
  });
  it("on the list for that table, and in a trade of two or three", () => {
    const id = buy();
    createWant(fan.id, { query: "charizard" });
    inCase(dwayne, card(dwayne, "Charizard", 300));
    saveLoopOffers(fan.id, show, [id]);
    expect(getOverlap(fan.id, regD)!.bag).toEqual([]);
    expect(loopBoard(fan.id, show).found).toEqual([]);
    expect(loopOptions(fan.id, show).find((o) => o.id === id)).toMatchObject({ wanted: 0, gets: null });
    const own = card(fan, "Umbreon", 295);
    saveLoopOffers(fan.id, show, [id, own]);
    const [found] = loopBoard(fan.id, show).found;
    expect(found.key.split(".")).toContain(String(own));
    expect(() => joinLoop(fan.id, show, found.key.replace(String(own), String(id)))).toThrow("no longer possible");
    expect(getOverlap(fan.id, regD)!.bag.map((c) => c.card_id)).toEqual([own]);
    // The same for the table: it is not told of one it sold.
    expect(loopBoard(dwayne.id, show).found.flatMap((l) => l.key.split("."))).not.toContain(String(id));
  });
  it("nor one that came in a trade there", () => {
    const give = card(fan, "Gengar", 300), t = proposeTrade(fan.id, { attendeeCards: [give], vendorCards: [sold] });
    acceptTrade(dwayne.id, t.id); completeTrade(dwayne.id, t.id);
    const got = claimDeal(fan.id, dealCards(fan.id)[0].deal).card_id;
    expect(cameFrom([fan.id], show).get(got)).toMatchObject({ at: "booth D21", how: "got", users: new Set([dwayne.id]) });
    expect([cameFrom([dwayne.id], show).size, cameFrom([], show).size]).toEqual([0, 0]);
  });
});

describe("the figure of a card that was bought", () => {
  const FIGURE = { cents: 29500, source: "import", kept: true, from: "collectr 2026-12-20" };
  it("stays as it stood in the vendor's file, also when that file or the case moves on", () => {
    const id = buy(), theirs = (getDb().prepare("SELECT card_id AS id FROM show_cards WHERE id = ?").get(sold) as { id: number }).id;
    getDb().prepare("UPDATE cards SET market_cents = 100 WHERE id = ?").run(theirs);
    expect(ownValues([id], fan.id)[id]).toEqual(FIGURE);
    deleteCard(dwayne.id, theirs);
    expect(ownValues([id], fan.id)[id]).toEqual(FIGURE);
    expect(keptFigures(fan.id, [id]).get(id)).toMatchObject({ source: "import", basis: "From the file the vendor brought in, not checked by ShowSwap", from: "collectr 2026-12-20" });
    expect(withoutValue(fan.id, [id])).toEqual([]);
    // Not written on the card, where it would be their own.
    expect(getMyCard(fan.id, id)).toMatchObject({ market_cents: null, source: "manual" });
    expect(figureSays(ownValues([id], fan.id)[id]!)).toBe("from Collectr (a vendor’s file, Dec 20, 2026), not checked by ShowSwap");
    expect(figureSays({ source: "import", kept: true })).toBe("only from a vendor’s own file. Nobody has checked it.");
    expect(gotAt(fan.id, [id]).get(id)).toMatchObject({ tap: TAP, at: "booth D21", show: "Hall" });
  });
  it("is for its owner alone: no other account gets it, nor a table that the card is offered to", () => {
    const id = buy();
    expect([ownValues([id])[id], ownValues([id], dwayne.id)[id], marketValues([id])[id]]).toEqual([null, null, null]);
    createWant(vault.id, { query: "umbreon" });
    addToSell(fan.id, show, [id]);
    expect(sellPlan(fan.id, show)!.cards[`c${id}`].value).toEqual(FIGURE);
    askAhead(fan.id, regV, [`c${id}`]);
    expect(askedAhead(vault.id, getShow(show)!)[0].cards[0].value).toBeNull();
    expect(gotAt(dwayne.id, [id]).size).toBe(0);
  });
  it("gives way to a better one, and goes when the card is written over as another one", () => {
    const id = buy();
    updateCard(fan.id, id, { grader: "PSA", grade: "9" });
    expect(ownValues([id], fan.id)[id]).toBeNull();
    updateCard(fan.id, id, { grader: "", grade: "" });
    expect(ownValues([id], fan.id)[id]).toEqual(FIGURE);
    getDb().prepare("UPDATE cards SET source = 'collectr', market_cents = 5000 WHERE id = ?").run(id);
    expect(ownValues([id], fan.id)[id]).toEqual({ cents: 5000, source: "import" });
  });
  it("comes with what a price site said, with its day, and Undo still takes the card out again", () => {
    const theirs = card(dwayne, "Latias ex", null, { set_name: "Surging Sparks", card_number: "239/191" }), at = new Date(Date.now() - 3600_000).toISOString(), db = getDb();
    const key = JSON.stringify(["latias ex", "pokemon", "surging sparks", "239/191", null, "", "NM", "", ""]);
    db.prepare("INSERT INTO card_price_checks (card_id, source, outcome, lookup_key, checked_at) VALUES (?, 'tcgplayer', 'hit', ?, ?)").run(theirs, key, at);
    db.prepare("INSERT INTO card_prices (card_id, source, cents, basis, fetched_at) VALUES (?, 'tcgplayer', 9200, 'Market price', ?)").run(theirs, at);
    buyIt(fan.id, inCase(dwayne, theirs), { tap: TAP });
    const id = addBought(fan.id, TAP);
    expect(db.prepare("SELECT cents, fetched_at FROM card_prices WHERE card_id = ?").get(id)).toEqual({ cents: 9200, fetched_at: at });
    unbuyIt(fan.id, TAP);
    expect(() => getMyCard(fan.id, id)).toThrow("not found");
    expect(boughtTaps(fan.id, show, sold)).toEqual([]);
  });
});
