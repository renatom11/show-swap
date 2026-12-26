// What somebody gave in a finished trade is not theirs any more from that moment, and nothing about it is lost.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import {
  acceptTrade, addCardsToCase, cancelTrade, promisedBy, sellOps, tradeHappened, getCase, addToSell, askAhead, askedAhead, asksAheadWaiting, claimDeal, completeTrade, countMyCards, createCard, createShow, dealCards, getCard, getShow, getTrade, giveBack, haveAgain,
  listMyCards, notSold, outOfCase, proposeTrade, registerForShow, saveBuying, sellNote, sellPlan, sellableIds, unavailableCollectionCards, updateCard, wentOf,
} from ".";
import { freshDb, makeUser } from "./testkit";

let fan: User, vault: User, show: number, reg: number, theirs: number;
const card = (u: User, name: string, over = {}) => createCard(u.id, { name, category: "Pokemon", set_name: "Jungle", intent: "for_trade", ...over }).id;
const trade = (...give: number[]) => {
  const t = proposeTrade(fan.id, { attendeeCards: give, vendorCards: [theirs], note: "" }).id;
  acceptTrade(vault.id, t); completeTrade(vault.id, t); tradeHappened(fan.id, t, true);
  return t;
};
const as = (id: number) => wentOf(fan.id, [id]).get(id)?.as ?? null;
const no = (id: number) => unavailableCollectionCards([id]).get(id);
beforeEach(() => {
  freshDb();
  vault = makeUser("Vault"); fan = makeUser("Casey");
  show = createShow(vault.id, { name: "Hall", starts_on: showToday(null) }).id;
  reg = registerForShow(vault.id, show, "A1").id;
  const lugia = card(vault, "Lugia");
  addCardsToCase(vault.id, show, [lugia]);
  theirs = (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(lugia) as { id: number }).id;
  saveBuying(vault.id, { says: { kinds: ["pokemon:old"], line: "" } });
});

describe("a card given in a finished trade", () => {
  it("is marked traded, still in My cards, and not to be offered or sold again", () => {
    const mine = card(fan, "Typhlosion"), kept = card(fan, "Vaporeon");
    trade(mine);
    expect([as(mine), as(kept)]).toEqual(["traded", null]);
    expect(listMyCards(fan.id).map((c) => c.id).sort()).toEqual([mine, kept].sort());
    expect(no(mine)).toMatch(/has .*been traded/);
    expect(sellableIds(fan.id)).toEqual([kept]);
    expect(addToSell(fan.id, show, [mine]).added).toBe(0);
  });
  it("leaves their selling list, and a question about it alone ends", () => {
    const mine = card(fan, "Typhlosion");
    addToSell(fan.id, show, [mine]);
    askAhead(fan.id, reg, [`c${mine}`]);
    expect([sellNote(fan.id, show), asksAheadWaiting(vault.id, getShow(show)!)]).toEqual([1, 1]);
    trade(mine);
    expect(sellNote(fan.id, show)).toBeNull();
    expect(Object.keys(sellPlan(fan.id, show)?.cards ?? {})).toEqual([]);
    expect([askedAhead(vault.id, getShow(show)!), asksAheadWaiting(vault.id, getShow(show)!)]).toEqual([[], 0]);
    // Another card, another question.
    const next = card(fan, "Vaporeon");
    addToSell(fan.id, show, [next]);
    expect(sellPlan(fan.id, show)!.tables.map((t) => t.ask)).toEqual([""]);
    askAhead(fan.id, reg, [`c${next}`]);
    expect(askedAhead(vault.id, getShow(show)!)[0].cards.map((c) => c.name)).toEqual(["Vaporeon"]);
  });
  it("keeps the question when it was about another card as well", () => {
    const a = card(fan, "Typhlosion"), b = card(fan, "Vaporeon");
    addToSell(fan.id, show, [a, b]);
    askAhead(fan.id, reg, [`c${a}`, `c${b}`]);
    trade(a);
    expect(sellPlan(fan.id, show)!.tables.map((t) => t.ask)).toEqual(["asked"]);
    expect(askedAhead(vault.id, getShow(show)!)[0].cards.map((c) => c.name)).toEqual(["Vaporeon"]);
  });
  it("comes back whole with “I still have it”, and by saying how many there are", () => {
    const mine = card(fan, "Typhlosion");
    addToSell(fan.id, show, [mine]);
    askAhead(fan.id, reg, [`c${mine}`]);
    trade(mine);
    expect(outOfCase(fan.id, mine)).toBe(mine);
    notSold(fan.id, mine);
    expect([as(mine), no(mine), sellNote(fan.id, show), asksAheadWaiting(vault.id, getShow(show)!)]).toEqual([null, undefined, 1, 1]);
  });
  it("stays marked when only its note is changed, and is theirs again when they say how many", () => {
    const mine = card(fan, "Typhlosion");
    trade(mine);
    updateCard(fan.id, mine, { notes: "went at the show" });
    expect(as(mine)).toBe("traded");
    updateCard(fan.id, mine, { quantity: 1 });
    expect([as(mine), no(mine)]).toEqual([null, undefined]);
  });
  it("takes one of several copies, and gives that one back", () => {
    const mine = card(fan, "Typhlosion", { quantity: 3 }), t = trade(mine);
    expect(getCard(mine)!.quantity).toBe(2);
    expect(wentOf(fan.id, [mine]).get(mine)).toMatchObject({ as: null, traded: 1 });
    expect([no(mine), countMyCards(fan.id)]).toEqual([undefined, 1]);
    expect(getTrade(fan.id, t).give.map((c) => c.name)).toEqual(["Typhlosion"]);
    notSold(fan.id, mine);
    expect([getCard(mine)!.quantity, wentOf(fan.id, [mine]).size]).toEqual([3, 0]);
  });
  it("is marked in their own case, where they have one", () => {
    registerForShow(fan.id, show, "C1");
    for (const quantity of [1, 2]) {
      const mine = card(fan, `Typhlosion ${quantity}`, { quantity });
      addCardsToCase(fan.id, show, [mine]);
      if (quantity === 2) { const more = card(vault, "Ho-Oh"); addCardsToCase(vault.id, show, [more]); theirs = (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(more) as { id: number }).id; }
      trade(mine);
      expect(wentOf(fan.id, [mine]).get(mine)).toMatchObject({ as: quantity === 1 ? "traded" : null, traded: 1 });
    }
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM sales_kept").get() as { n: number }).n).toBe(0);
  });
  it("can still be added to theirs by whoever got it, one card and one of several", () => {
    for (const quantity of [1, 2]) {
      const mine = card(fan, `Typhlosion ${quantity}`, { quantity });
      if (quantity === 2) { const more = card(vault, "Ho-Oh"); addCardsToCase(vault.id, show, [more]); theirs = (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(more) as { id: number }).id; }
      trade(mine);
      claimDeal(vault.id, dealCards(vault.id)[0].deal);
      const got = listMyCards(vault.id).filter((c) => c.name === `Typhlosion ${quantity}`);
      // The row of a card that went to somebody counts nothing, as after any handover. Of two, one is left.
      expect([got.length, getCard(mine)!.quantity, no(mine) !== undefined]).toEqual([1, quantity - 1, quantity === 1]);
      // Vault says that it went back, and only Casey's yes brings it home.
      giveBack(vault.id, got[0].id);
      expect([getCard(mine)!.quantity, no(mine) !== undefined]).toEqual([quantity - 1, quantity === 1]);
      haveAgain(fan.id, Number(getDb().prepare("SELECT MAX(id) FROM trades").pluck().get()), true);
      expect([getCard(mine)!.quantity, as(mine), no(mine)]).toEqual([quantity, null, undefined]);
    }
  });
});

describe("a card that is promised", () => {
  const agree = (...give: number[]) => { const t = proposeTrade(fan.id, { attendeeCards: give, vendorCards: [theirs], note: "" }).id; acceptTrade(vault.id, t); return t; };
  const sold = () => [sellNote(fan.id, show), Object.values(sellPlan(fan.id, show)?.cards ?? {}).map((c) => c.name), sellPlan(fan.id, show)?.promised ?? []];
  it("is marked for both from the agreement on, and offered to nobody else, until the trade is called off", () => {
    const mine = card(fan, "Typhlosion"), other = card(fan, "Vaporeon");
    addToSell(fan.id, show, [mine, other]);
    askAhead(fan.id, reg, [`c${mine}`, `c${other}`]);
    const t = agree(mine), { thread_id } = getTrade(fan.id, t);
    expect([...promisedBy(fan.id)]).toEqual([[mine, { n: 1, who: "Vault", href: `/inbox/${thread_id}#trade-${t}`, asks: 0 }]]);
    expect([...promisedBy(vault.id).values()].map((p) => p.who)).toEqual(["Casey"]);
    expect(sold()).toEqual([1, ["Vaporeon"], ["Typhlosion"]]);
    expect(askedAhead(vault.id, getShow(show)!)[0].cards.map((c) => c.name)).toEqual(["Vaporeon"]);
    expect(sellableIds(fan.id)).toEqual([other]);
    cancelTrade(vault.id, t);
    expect([promisedBy(fan.id).size, promisedBy(vault.id).size, sold(), sellableIds(fan.id)]).toEqual([0, 0, [2, ["Typhlosion", "Vaporeon"], []], [mine, other]]);
    expect(askedAhead(vault.id, getShow(show)!)[0].cards.map((c) => c.name)).toEqual(["Typhlosion", "Vaporeon"]);
  });
  it("is not promised in an offer nobody has answered, and is back after “No, we did not swap”", () => {
    const mine = card(fan, "Typhlosion");
    addToSell(fan.id, show, [mine]);
    const t = proposeTrade(fan.id, { attendeeCards: [mine], vendorCards: [theirs], note: "" }).id;
    expect([promisedBy(fan.id).size, sold()]).toEqual([0, [1, ["Typhlosion"], []]]);
    acceptTrade(vault.id, t);
    expect(sold()).toEqual([null, [], ["Typhlosion"]]);
    completeTrade(vault.id, t);
    expect([promisedBy(fan.id).get(mine)?.asks, as(mine), sold()]).toEqual([1, null, [null, [], ["Typhlosion"]]]);
    tradeHappened(fan.id, t, true);
    expect([promisedBy(fan.id).size, sold()]).toEqual([0, [null, [], []]]);
    tradeHappened(fan.id, t, false);
    expect(sold()).toEqual([1, ["Typhlosion"], []]);
  });
  it("leaves the other copies on the list, and no more than those can be sold off it", () => {
    const mine = card(fan, "Typhlosion", { quantity: 3 });
    addToSell(fan.id, show, [mine]);
    agree(mine);
    expect([promisedBy(fan.id).get(mine)?.n, sellPlan(fan.id, show)!.cards[`c${mine}`].count]).toEqual([1, 2]);
    sellOps(fan.id, show, [{ op: "sold", at: Date.now(), things: [{ key: `c${mine}`, n: 3 }] }]);
    expect([getCard(mine)!.quantity, sold()]).toEqual([1, [null, [], ["Typhlosion"]]]);
  });
  it("stays in their own case for everybody to see", () => {
    registerForShow(fan.id, show, "C1");
    const mine = card(fan, "Typhlosion");
    addCardsToCase(fan.id, show, [mine]);
    agree(mine);
    const theirCase = (getDb().prepare("SELECT id FROM show_vendors WHERE user_id = ?").get(fan.id) as { id: number }).id;
    expect(getCase(theirCase).map((c) => [c.name, c.status])).toEqual([["Typhlosion", "available"]]);
  });
});
