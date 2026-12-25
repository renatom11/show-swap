// Who may add a card to their collection after a deal, and what a deal does to the giver's own cases.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Card, Show, User } from "@/lib/types";
import * as D from "@/lib/data";
import { freshDb, imported, makeUser } from "./testkit";

let vendor: User, x: User, y: User, show: Show, card: Card, sc: number;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const put = (owner: User, c: Card, loc: "on_floor" | "off_site" = "on_floor") => {
  D.addCardsToCase(owner.id, show.id, [c.id], loc);
  return (getDb().prepare("SELECT sc.id AS id FROM show_cards sc JOIN show_vendors sv ON sv.id=sc.show_vendor_id WHERE sv.show_id=? AND sc.card_id=?").get(show.id, c.id) as { id: number }).id;
};
const mk = (o: User, name: string, more: object = {}) => D.createCard(o.id, { name, intent: "for_trade", ...more } as never);
const take = (who: User, id: number) => {
  const d = D.handoverDesk(vendor.id, id);
  if (d.state !== "code") throw new Error(d.state);
  return D.takeByCode(who.id, d.code);
};
beforeEach(() => {
  freshDb();
  vendor = makeUser("Vault"); x = makeUser("Xan"); y = makeUser("Yuri");
  show = D.createShow(vendor.id, { name: "Big", starts_on: day(0), ends_on: day(1), timezone: "UTC" });
  D.registerForShow(vendor.id, show.id, "A1");
  card = mk(vendor, "Charizard");
  sc = put(vendor, card);
});

describe("a hold that ended without a sale", () => {
  const visitedOnly = () => {
    const r = D.requestReservation(x.id, sc); D.confirmReservation(vendor.id, r.id); D.completeReservation(vendor.id, r.id, "available");
    return r.id;
  };
  it("does not let the visitor take the card the vendor later sells to somebody else", () => {
    const r = visitedOnly();
    D.setStatus(vendor.id, sc, "sold"); // sold to Yuri, a walk-in
    const offered = D.dealCards(x.id).map((d) => d.deal);
    let got: unknown = null, yuri: unknown = null;
    try { got = D.claimDeal(x.id, `r:${r}`); } catch { /* right */ }
    try { yuri = take(y, sc); } catch (e) { yuri = String(e); }
    expect({ offered, got, yuri }).toMatchObject({ offered: [], got: null, yuri: { ok: true } });
  });
  it("does not name them on the vendor's screen as the buyer", () => {
    visitedOnly(); D.setStatus(vendor.id, sc, "sold");
    expect(D.handoverDesk(vendor.id, sc)).toMatchObject({ known: null });
  });
  it("same with several copies, after one was handed to somebody else", () => {
    D.updateCard(vendor.id, card.id, { quantity: 3 });
    const r = visitedOnly();
    D.setStatus(vendor.id, sc, "sold"); expect(take(y, sc).ok).toBe(true);
    try { D.claimDeal(x.id, `r:${r}`); } catch { /* right */ }
    expect(D.getCard(card.id)!.quantity).toBe(2);
  });
});

it("one purchase of one copy gives one card, whether by code or by the button", () => {
  D.updateCard(vendor.id, card.id, { quantity: 3 });
  const r = D.requestReservation(x.id, sc); D.confirmReservation(vendor.id, r.id); D.completeReservation(vendor.id, r.id, "sold");
  expect(take(x, sc).ok).toBe(true);
  try { D.claimDeal(x.id, `r:${r.id}`); } catch { /* right */ }
  expect({ left: D.getCard(card.id)!.quantity, theirs: D.countMyCards(x.id) }).toEqual({ left: 2, theirs: 1 });
});

describe("a dealer trades a card with another dealer", () => {
  let mine: Card, mineSc: number, t: number;
  beforeEach(() => {
    D.registerForShow(x.id, show.id, "B2");
    mine = mk(x, "Typhlosion"); mineSc = put(x, mine);
    t = D.proposeTrade(x.id, { attendeeCards: [mine.id], vendorCards: [sc], note: "" }).id;
    D.acceptTrade(vendor.id, t);
  });
  it("completed: the card they gave is not for sale in their public case, once they have said so too", () => {
    D.completeTrade(vendor.id, t);
    expect(D.getCaseEntry(mineSc)!.status).toBe("available");
    D.tradeHappened(x.id, t, true);
    expect(D.getCaseEntry(mineSc)!.status).toBe("traded");
  });
  it("completed and in the other collection: nobody can still have it held at the old booth", () => {
    D.completeTrade(vendor.id, t); D.tradeHappened(x.id, t, true);
    D.claimDeal(vendor.id, D.dealCards(vendor.id)[0].deal);
    expect(D.getCard(mine.id)!.quantity).toBe(0);
    let held = "refused";
    try { held = D.confirmReservation(x.id, D.requestReservation(y.id, mineSc).id).status; } catch { /* right */ }
    expect({ status: D.getCaseEntry(mineSc)!.status, held }).toEqual({ status: "traded", held: "refused" });
  });
});

it("a card held for somebody in the owner's own case is not free to promise in a trade", () => {
  D.registerForShow(x.id, show.id, "B2");
  const mine = mk(x, "Typhlosion"); const mineSc = put(x, mine);
  D.confirmReservation(x.id, D.requestReservation(y.id, mineSc).id);
  let status = "refused";
  try { status = D.acceptTrade(vendor.id, D.proposeTrade(x.id, { attendeeCards: [mine.id], vendorCards: [sc], note: "" }).id).status; } catch { /* right */ }
  expect(status).toBe("refused");
});

it("wrong codes from one anonymous client do not lock every signed-out buyer out", () => {
  D.setStatus(vendor.id, sc, "sold");
  const d = D.handoverDesk(vendor.id, sc); if (d.state !== "code") throw new Error();
  for (let i = 0; i < 500; i++) D.readHandover("ZZZZ", { userId: null });
  expect(D.readHandover(d.code, { userId: null })).toMatchObject({ ok: true });
});

it("a no-show whose held card is sold by hand to a walk-in is not offered the card", () => {
  D.confirmReservation(vendor.id, D.requestReservation(x.id, sc).id);
  D.setStatus(vendor.id, sc, "sold"); // the case page's own button
  expect(D.dealCards(x.id)).toEqual([]);
});

describe("the outcome of a hold", () => {
  const sold = () => {
    const r = D.requestReservation(x.id, sc); D.confirmReservation(vendor.id, r.id); D.completeReservation(vendor.id, r.id, "sold");
    return `r:${r.id}`;
  };
  it("is kept, and is empty when the vendor did not say", () => {
    const a = D.requestReservation(x.id, sc).id;
    D.confirmReservation(vendor.id, a);
    D.setStatus(vendor.id, sc, "sold");
    expect(D.getReservation(a)).toMatchObject({ status: "completed", outcome: "" });
    D.setStatus(vendor.id, sc, "available");
    D.completeReservation(vendor.id, D.confirmReservation(vendor.id, D.requestReservation(y.id, sc).id).id, "traded");
    expect(D.dealCards(y.id)).toHaveLength(1);
    expect(D.handoverDesk(vendor.id, sc)).toMatchObject({ known: "Yuri" });
  });
  it("gives no claim on rows from before it was kept, and the code still works for them", () => {
    sold();
    getDb().prepare("UPDATE reservations SET outcome = ''").run();
    expect(D.dealCards(x.id)).toEqual([]);
    expect(take(x, sc)).toMatchObject({ ok: true });
  });
  it("ends when the single card goes back on sale and then to somebody else", () => {
    const deal = sold();
    D.setStatus(vendor.id, sc, "available");
    D.setStatus(vendor.id, sc, "sold");
    expect(D.dealCards(x.id)).toEqual([]);
    expect(() => D.claimDeal(x.id, deal)).toThrow(D.NotFoundError);
    expect(D.handoverDesk(vendor.id, sc)).toMatchObject({ known: null });
  });
  it("stays when there are more copies and the rest go back on show", () => {
    D.updateCard(vendor.id, card.id, { quantity: 3 });
    const deal = sold();
    D.setStatus(vendor.id, sc, "available");
    expect(D.claimDeal(x.id, deal).fresh).toBe(true);
    expect(D.getCard(card.id)!.quantity).toBe(2);
  });
});

describe("several copies and one person", () => {
  const buy = () => {
    const r = D.requestReservation(x.id, sc); D.confirmReservation(vendor.id, r.id); D.completeReservation(vendor.id, r.id, "sold");
    return `r:${r.id}`;
  };
  beforeEach(() => { D.updateCard(vendor.id, card.id, { quantity: 4 }); });
  it("the button first, then a second purchase by code: two cards", () => {
    const deal = buy();
    D.claimDeal(x.id, deal);
    expect(D.handoverDesk(vendor.id, sc)).toMatchObject({ state: "done", left: 3 });
    D.setStatus(vendor.id, sc, "sold");
    expect(D.handoverDesk(vendor.id, sc)).toMatchObject({ known: null });
    expect(take(x, sc)).toMatchObject({ ok: true, fresh: true });
    expect([D.countMyCards(x.id), D.getCard(card.id)!.quantity]).toEqual([2, 2]);
  });
  it("two holds, one code: the code was for the first, and the second is still theirs to add", () => {
    const first = buy();
    const got = take(x, sc);
    const second = buy();
    expect(D.claimDeal(x.id, first)).toEqual({ card_id: got.ok && got.card_id, fresh: false });
    expect(D.claimDeal(x.id, second).fresh).toBe(true);
    expect(D.countMyCards(x.id)).toBe(2);
  });
  it("a code the vendor took back does not leave the button behind, and a new code works", () => {
    const deal = buy();
    take(x, sc);
    D.takeBack(vendor.id, (getDb().prepare("SELECT MAX(id) AS id FROM handovers").get() as { id: number }).id);
    expect(D.dealCards(x.id)).toEqual([]);
    expect(() => D.claimDeal(x.id, deal)).toThrow(/left your cards/);
    D.setStatus(vendor.id, sc, "sold");
    expect(take(x, sc).ok).toBe(true);
    expect(D.countMyCards(x.id)).toBe(1);
  });
  it("a trade picked up by code before the vendor marks it done", () => {
    const mine = mk(x, "Typhlosion");
    const t = D.proposeTrade(x.id, { attendeeCards: [mine.id], vendorCards: [sc], note: "" }).id;
    D.acceptTrade(vendor.id, t);
    D.setStatus(vendor.id, sc, "traded");
    expect(take(x, sc).ok).toBe(true);
    D.completeTrade(vendor.id, t);
    expect(D.dealCards(x.id)).toMatchObject([{ kind: "trade", card_id: expect.any(Number) }]);
    expect(D.countMyCards(x.id, { q: "charizard" })).toBe(1);
  });
});

describe("a card given away at somebody else's table", () => {
  let mine: Card, mineSc: number;
  const traded = () => { const t = trade(); D.completeTrade(vendor.id, t); D.tradeHappened(x.id, t, true); };
  const trade = () => { const t = D.proposeTrade(x.id, { attendeeCards: [mine.id], vendorCards: [sc], note: "" }).id; D.acceptTrade(vendor.id, t); return t; };
  beforeEach(() => { D.registerForShow(x.id, show.id, "B2"); mine = mk(x, "Typhlosion"); mineSc = put(x, mine); });
  it("tells whoever has it on hold, and closes a hold of the person who got it", () => {
    const theirs = D.confirmReservation(x.id, D.requestReservation(vendor.id, mineSc).id).id;
    const t = trade();
    const held = D.confirmReservation(x.id, D.requestReservation(y.id, mineSc).id).id;
    D.completeTrade(vendor.id, t); D.tradeHappened(x.id, t, true);
    expect([D.getReservation(held)!.status, D.getReservation(theirs)!.status]).toEqual(["declined", "completed"]);
    expect(D.listNotifications(y.id)).toMatchObject([{ kind: "hold", href: "/reservations", text: "Xan was holding Typhlosion for you at Big. It has been traded, so your hold has ended." }]);
    expect(D.listNotifications(vendor.id).filter((n) => n.kind === "hold")).toEqual([]);
  });
  it("leaves several copies on show, until the last one goes", () => {
    D.updateCard(x.id, mine.id, { quantity: 2 });
    traded();
    expect(D.getCaseEntry(mineSc)!.status).toBe("available");
    D.claimDeal(vendor.id, D.dealCards(vendor.id)[0].deal);
    expect([D.getCard(mine.id)!.quantity, D.getCaseEntry(mineSc)!.status, D.unavailableCollectionCards([mine.id]).size]).toEqual([1, "available", 0]);
  });
  it("is not taken from them once they say that they still have it, and put it in a case again", () => {
    D.removeFromCase(x.id, mineSc);
    traded();
    D.notSold(x.id, mine.id); // marked traded: no case takes it before its owner says that they have it
    mineSc = put(x, mine);
    expect(D.dealCards(vendor.id)).toEqual([]);
    expect(D.getCaseEntry(mineSc)!.status).toBe("available");
  });
});

describe("a finished trade and the card nobody has added yet", () => {
  const gone = (id: number) => D.unavailableCollectionCards([id]).get(id);
  const file = (quantity: number) => D.saveImport(x.id, "collectr", [imported({ name: "Typhlosion", dedupe_key: "typhlosion", quantity })]).cardIds[0];
  const tradeAway = (id: number) => { const t = D.proposeTrade(x.id, { attendeeCards: [id], vendorCards: [sc], note: "" }).id; D.acceptTrade(vendor.id, t); D.completeTrade(vendor.id, t); D.tradeHappened(x.id, t, true); };
  it("still counts after the same import again and a bulk edit, until its owner says how many they have", () => {
    const id = file(1);
    tradeAway(id);
    file(1);
    D.bulkSetIntent(x.id, [id], "for_trade");
    D.updateCard(x.id, id, { notes: "went at the show" });
    expect(gone(id)).toBe("has already been traded");
    D.updateCard(x.id, id, { quantity: 1 });
    expect(gone(id)).toBeUndefined();
  });
  it("is over once the file counts one fewer", () => {
    const id = file(2);
    tradeAway(id);
    expect(gone(id)).toBeUndefined();
    file(1);
    expect(gone(id)).toBeUndefined();
  });
});

it("a hold in the owner's own case is no obstacle when it is for the person who gets the card", () => {
  D.registerForShow(x.id, show.id, "B2");
  const mine = mk(x, "Typhlosion");
  D.confirmReservation(x.id, D.requestReservation(vendor.id, put(x, mine)).id);
  expect(D.unavailableCollectionCards([mine.id]).get(mine.id)).toBe("is held for someone else in your case");
  expect(D.acceptTrade(vendor.id, D.proposeTrade(x.id, { attendeeCards: [mine.id], vendorCards: [sc], note: "" }).id).status).toBe("accepted");
});

it("after a lot of wrong codes, a wrong one signed out is told that signing in gets around it", () => {
  for (let i = 0; i < 500; i++) D.readHandover("ZZZZZZZZ", { userId: null });
  expect(D.readHandover("ZZZZZZZZ", { userId: null })).toMatchObject({ ok: false, why: "wait", message: expect.stringMatching(/Sign in/) });
  D.setStatus(vendor.id, sc, "sold");
  const d = D.handoverDesk(vendor.id, sc);
  expect(d).toMatchObject({ code: expect.stringMatching(/^[2-9A-HJKMNP-TW-Z]{8}$/) });
  expect(D.holdByCode(d.state === "code" ? d.code : "")).toMatchObject({ ok: true });
});
