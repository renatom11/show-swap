import { saying } from "./same-day";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Card, Show, User } from "@/lib/types";
import {
  getCase,
  acceptLoop, finishLoop, joinLoop, loopBoard, saveLoopOffers,
  HANDOVER_CODE_MS, HANDOVER_HOLD_MS, NotAllowedError, NotFoundError, TAKE_BACK_MS, ValidationError,
  acceptTrade, tradeHappened, addCardsToCase, addCardsToList, arrival, bulkUpdateCase, cardJourney, claimDeal, claimWithCode, completeReservation, completeTrade, confirmReservation,
  countMyCards, createCard, createList, createShow, createWant, dealCards, deleteCard, finishWants, getCard, getCaseEntry, getList, getPassport, getStories, giveBack,
  handoverDesk, haveItAgain, holdByCode, listLists, listMyCards, listNotifications, listWants, passportLine, proposeTrade, publicPassport, readHandover, readHolds, redeemHolds,
  registerForShow, removeFromCase, requestReservation, saveImport, setNamedInPassports, setStatus, setStory, stampCode, stampWithCode, takeBack, takeByCode,
  unavailableCollectionCards, updateCard,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "./testkit";

let vendor: User, buyer: User, other: User, show: Show, card: Card, sc: number;
const TODAY = new Date().toISOString().slice(0, 10);
const NOW = new Date();
const later = (ms: number) => new Date(NOW.getTime() + ms);

function live(name: string, from = TODAY, to = TODAY): Show {
  return createShow(vendor.id, { name, starts_on: from, ends_on: to, timezone: "UTC" });
}
/** Two more vendors with a case, so it is not a small show. */
function fill(at: Show): void {
  for (const name of ["Paldea Pulls", "Hardwood Slabs"]) {
    const v = makeUser(name);
    registerForShow(v.id, at.id, name);
    put(v, at, createCard(v.id, { name: "Pikachu" }));
  }
}
function put(owner: User, at: Show, c: Card): number {
  addCardsToCase(owner.id, at.id, [c.id]);
  return (getDb().prepare("SELECT sc.id AS id FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.show_id = ? AND sc.card_id = ?").get(at.id, c.id) as { id: number }).id;
}
function code(showCardId = sc, at: Date = NOW, owner = vendor): string {
  const d = handoverDesk(owner.id, showCardId, at);
  if (d.state !== "code") throw new Error(`no code: ${d.state}`);
  return d.code;
}
/** Sold and taken by `who`: the id of their new card. */
function hand(who = buyer, showCardId = sc): number {
  setStatus(vendor.id, showCardId, "sold");
  const r = takeByCode(who.id, code(showCardId));
  if (!r.ok) throw new Error(r.message);
  return r.card_id;
}
const lastHandover = () => (getDb().prepare("SELECT MAX(id) AS id FROM handovers").get() as { id: number }).id;

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vintage Vault");
  buyer = makeUser("Casey");
  other = makeUser("Robin");
  show = live("Motor City");
  registerForShow(vendor.id, show.id, "A12");
  card = createCard(vendor.id, {
    name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo Unlimited", grader: "PSA", grade: "8",
    cert_number: "12345678", image_url: "https://example.com/z.jpg", notes: "paid 900 in 2019", market_cents: 90000, intent: "sale_or_trade",
  });
  sc = put(vendor, show, card);
});

describe("what goes along", () => {
  it("brings everything on the card and nothing of the old owner's", () => {
    updateCard(vendor.id, card.id, { intent: "pc" });
    setStory(vendor.id, card.id, "From my uncle");
    createList(vendor.id, "Grails", [card.id]);
    const got = getCard(hand())!;
    expect(got).toMatchObject({
      owner_id: buyer.id, name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo Unlimited",
      grader: "PSA", grade: "8", cert_number: "12345678", image_url: "https://example.com/z.jpg", quantity: 1, source: "manual",
      notes: "", market_cents: null, price_cents: null, intent: "pc", external_id: "", dedupe_key: "",
    });
    expect(getStories([got.id]).size).toBe(0);
    expect(getDb().prepare("SELECT 1 FROM list_cards WHERE card_id = ?").get(got.id)).toBeUndefined();
    expect(listMyCards(buyer.id, { q: "charizard base" }).map((c) => c.id)).toEqual([got.id]);
  });

  it("leaves the seller with a record of the sale and no card", () => {
    const list = createList(vendor.id, "Grails", [card.id]);
    hand();
    expect(listMyCards(vendor.id)).toEqual([]);
    expect(countMyCards(vendor.id)).toBe(0);
    expect(getList(vendor.id, list.id).cards).toEqual([]);
    expect(listLists(vendor.id)[0].card_count).toBe(0);
    expect(getCaseEntry(sc)).toMatchObject({ status: "sold", name: "Charizard" });
    expect(() => updateCard(vendor.id, card.id, { quantity: 1 })).toThrow(/handed over/);
    registerForShow(vendor.id, live("Next").id);
    expect(addCardsToCase(vendor.id, show.id + 1, [card.id])).toMatchObject({ added: 0, skippedSold: 1 });
  });

  it("gives a vendor stock rather than personal collection", () => {
    registerForShow(buyer.id, show.id, "B1");
    expect(getCard(hand())!.intent).toBe("for_sale");
  });
});

describe("the code", () => {
  it("is only for the vendor, and only for a card that is sold or traded", () => {
    expect(() => handoverDesk(vendor.id, sc)).toThrow(/sold or traded first/);
    setStatus(vendor.id, sc, "sold");
    expect(() => handoverDesk(buyer.id, sc)).toThrow(NotAllowedError);
    expect(() => handoverDesk(vendor.id, 999)).toThrow(NotFoundError);
    expect(code()).toBe(code());
  });

  it("goes to the first of two people, and the same person can scan twice", () => {
    setStatus(vendor.id, sc, "sold");
    const c = code();
    const first = takeByCode(buyer.id, ` ${c.slice(0, 3).toLowerCase()} ${c.slice(3)} `, NOW);
    expect(first).toMatchObject({ ok: true, fresh: true });
    expect(takeByCode(other.id, c, NOW)).toMatchObject({ ok: false, why: "taken" });
    expect(takeByCode(buyer.id, c, NOW)).toEqual({ ...first, fresh: false });
    expect(holdByCode(c, [], NOW)).toMatchObject({ ok: false, why: "taken" });
    expect(countMyCards(other.id)).toBe(0);
    expect(countMyCards(buyer.id)).toBe(1);
    expect(handoverDesk(vendor.id, sc)).toMatchObject({ state: "done", left: 0, can_take_back: true });
  });

  it("runs out, and says so", () => {
    setStatus(vendor.id, sc, "sold");
    const c = code();
    const after = later(HANDOVER_CODE_MS + 1);
    expect(takeByCode(buyer.id, c, after)).toMatchObject({ ok: false, why: "old" });
    const next = code(sc, after);
    expect(next).not.toBe(c);
    expect(takeByCode(buyer.id, c, after)).toMatchObject({ ok: false, why: "old" });
    expect(takeByCode(buyer.id, next, after)).toMatchObject({ ok: true });
  });

  it("refuses the vendor's own scan, and too many guesses", () => {
    setStatus(vendor.id, sc, "sold");
    const c = code();
    expect(takeByCode(vendor.id, c, NOW)).toMatchObject({ ok: false, why: "own" });
    for (let i = 0; i < 12; i++) expect(takeByCode(other.id, "222222", NOW)).toMatchObject({ why: "wrong" });
    expect(takeByCode(other.id, c, NOW)).toMatchObject({ why: "wait" });
    expect(takeByCode(buyer.id, c, NOW)).toMatchObject({ ok: true });
  });

  it("covers a card listed at two shows once", () => {
    const next = live("Next");
    registerForShow(vendor.id, next.id);
    const sc2 = saying({ do: "later" }, () => put(vendor, next, card));
    setStatus(vendor.id, sc, "sold");
    const [a, b] = [code(sc), code(sc2)];
    expect(takeByCode(buyer.id, a, NOW)).toMatchObject({ ok: true });
    expect(takeByCode(other.id, b, NOW)).toMatchObject({ ok: false, why: "taken" });
    expect(handoverDesk(vendor.id, sc2).state).toBe("done");
  });
});

describe("signed out", () => {
  let hold: string, c: string;
  beforeEach(() => {
    setStatus(vendor.id, sc, "sold");
    c = code();
    const r = holdByCode(c, [], NOW);
    if (!r.ok) throw new Error(r.message);
    hold = r.hold;
  });

  it("keeps the card for that browser until they sign in", () => {
    expect(readHandover(c, { userId: null, holds: [hold] }, NOW)).toMatchObject({ ok: true, state: "kept" });
    expect(readHandover(c, { userId: null }, NOW)).toMatchObject({ ok: false, why: "taken" });
    expect(takeByCode(other.id, c, NOW)).toMatchObject({ ok: false, why: "taken" });
    expect(holdByCode(c, [hold], NOW)).toEqual({ ok: true, hold });
    expect(handoverDesk(vendor.id, sc, NOW).state).toBe("held");
    expect(readHolds([hold, "junk", `${hold}0`], NOW).map((h) => h.hold)).toEqual([hold]);
    const ids = redeemHolds(buyer.id, [hold, hold, "1-00000000000000000000000000000000"], NOW);
    expect(ids).toHaveLength(1);
    expect(getCard(ids[0])).toMatchObject({ owner_id: buyer.id, name: "Charizard" });
    expect(redeemHolds(other.id, [hold], NOW)).toEqual([]);
  });

  it("is over after a day, when the vendor shows a new code, and when the sale is undone", () => {
    expect(redeemHolds(buyer.id, [hold], later(HANDOVER_HOLD_MS + 1))).toEqual([]);
    expect(handoverDesk(vendor.id, sc, NOW, true).state).toBe("code");
    expect(redeemHolds(buyer.id, [hold], NOW)).toEqual([]);
    const again = holdByCode(code(), [], NOW);
    setStatus(vendor.id, sc, "available");
    expect(redeemHolds(buyer.id, [again.ok ? again.hold : ""], NOW)).toEqual([]);
    expect(countMyCards(buyer.id)).toBe(0);
  });

  it("does nothing when the vendor signs in on that phone", () => {
    expect(redeemHolds(vendor.id, [hold], NOW)).toEqual([]);
    expect(redeemHolds(buyer.id, [hold], NOW)).toHaveLength(1);
  });
});

describe("a sale by mistake", () => {
  it("before the handover: available again, and the code is worth nothing", () => {
    setStatus(vendor.id, sc, "sold");
    const c = code();
    setStatus(vendor.id, sc, "available");
    expect(takeByCode(buyer.id, c, NOW)).toMatchObject({ ok: false, why: "off" });
    setStatus(vendor.id, sc, "sold");
    expect(code()).not.toBe(c);
  });

  it("after the handover: the case cannot sell it a second time by accident", () => {
    hand();
    expect(() => setStatus(vendor.id, sc, "available")).toThrow(/handed over/);
    const spare = put(vendor, show, createCard(vendor.id, { name: "Pikachu" }));
    setStatus(vendor.id, spare, "sold");
    expect(bulkUpdateCase(vendor.id, [sc, spare], { status: "available" })).toBe(1);
    expect(getCaseEntry(sc)!.status).toBe("sold");
    expect(getCaseEntry(spare)!.status).toBe("available");
  });

  it("the vendor takes it back at the table and hands it to the right person", () => {
    const wrong = hand(other);
    expect(() => takeBack(buyer.id, lastHandover())).toThrow(NotFoundError);
    takeBack(vendor.id, lastHandover());
    expect(getCard(wrong)).toBeNull();
    expect(listNotifications(other.id)[0].text).toMatch(/took back Charizard|took back .*Charizard/);
    expect(takeByCode(buyer.id, code(), new Date())).toMatchObject({ ok: true });
    takeBack(vendor.id, lastHandover());
    setStatus(vendor.id, sc, "available");
    expect(listMyCards(vendor.id)).toHaveLength(1);
  });

  it("not later, and not once the buyer has done something with it", () => {
    const id = hand();
    const h = lastHandover();
    expect(() => takeBack(vendor.id, h, new Date(Date.now() + TAKE_BACK_MS + 5000))).toThrow(/a while/);
    addCardsToList(buyer.id, createList(buyer.id, "Mine").id, [id]);
    expect(() => takeBack(vendor.id, h)).toThrow(ValidationError);
    expect(getCard(id)).not.toBeNull();
  });

  it("the buyer gives it back in one step", () => {
    const id = hand();
    expect(cardJourney(buyer.id, id).from).toMatchObject({ name: "Vintage Vault", show_name: "Motor City", can_give_back: true });
    expect(() => giveBack(other.id, id)).toThrow(NotFoundError);
    giveBack(buyer.id, id);
    expect(getCard(id)).toBeNull();
    expect(getCaseEntry(sc)!.status).toBe("available");
    expect(listMyCards(vendor.id)).toMatchObject([{ id: card.id, quantity: 1, notes: "paid 900 in 2019" }]);
    expect(getPassport(card.id)!.moves).toBe(0);
  });

  it("gives it back even when the seller had deleted their entry, with its earlier history", () => {
    const passed = getCard(hand())!;
    deleteCard(vendor.id, card.id);
    giveBack(buyer.id, passed.id);
    const [back] = listMyCards(vendor.id);
    expect(back).toMatchObject({ name: "Charizard", quantity: 1 });
    expect(getPassport(back.id)).toMatchObject({ shows: 1, moves: 0 });
  });

  it("the seller has it again without waiting for anybody, and the buyer is told", () => {
    const id = hand();
    haveItAgain(vendor.id, lastHandover());
    expect(getCaseEntry(sc)!.status).toBe("available");
    expect(countMyCards(vendor.id)).toBe(1);
    expect(getCard(id)).not.toBeNull();
    expect(listNotifications(buyer.id)[0]).toMatchObject({ kind: "handover", href: `/cards/${id}` });
    expect(() => haveItAgain(buyer.id, lastHandover())).toThrow(NotFoundError);
  });
});

describe("several copies", () => {
  let three: Card, entry: number;
  beforeEach(() => {
    three = createCard(vendor.id, { name: "Pikachu", quantity: 3 });
    entry = put(vendor, show, three);
  });

  it("takes one, and the rest go back on show", () => {
    const id = hand(buyer, entry);
    expect(getCard(id)!.quantity).toBe(1);
    expect(getCard(three.id)!.quantity).toBe(2);
    expect(getCaseEntry(entry)!.status).toBe("available");
    expect(handoverDesk(vendor.id, entry)).toMatchObject({ state: "done", left: 2 });
    hand(other, entry);
    hand(buyer, entry);
    expect(getCard(three.id)!.quantity).toBe(0);
    expect(getCaseEntry(entry)!.status).toBe("sold");
    expect(countMyCards(buyer.id)).toBe(2);
    expect(countMyCards(vendor.id)).toBe(1); // the Charizard
  });

  it("puts one back when it is undone", () => {
    hand(buyer, entry);
    takeBack(vendor.id, lastHandover());
    // As with a single card it stays marked sold, for a new code. Undo puts it back.
    expect(getCard(three.id)!.quantity).toBe(2);
    setStatus(vendor.id, getCase(getCaseEntry(entry)!.show_vendor_id).find((e) => e.status === "sold")!.show_card_id, "available");
    expect(getCard(three.id)!.quantity).toBe(3);
    giveBack(buyer.id, hand(buyer, entry));
    expect(getCard(three.id)!.quantity).toBe(3);
  });

  it("has no passport for the pile, and one that starts here for the copy", () => {
    expect(getPassport(three.id)).toBeNull();
    expect(getPassport(hand(buyer, entry))!.pages.map((p) => p.kind)).toEqual(["show", "move"]);
  });
});

describe("straight from a deal", () => {
  function reserved(): number {
    const r = requestReservation(buyer.id, sc);
    confirmReservation(vendor.id, r.id);
    return r.id;
  }

  it("offers a completed reservation to the person who made it, once", () => {
    const id = reserved();
    expect(dealCards(buyer.id)).toEqual([]);
    completeReservation(vendor.id, id, "sold");
    expect(dealCards(other.id)).toEqual([]);
    expect(dealCards(buyer.id)).toMatchObject([{ deal: `r:${id}`, ref: id, kind: "reservation", name: "Charizard", card_id: null }]);
    expect(() => claimDeal(other.id, `r:${id}`)).toThrow(NotFoundError);
    const got = claimDeal(buyer.id, `r:${id}`);
    expect(got.fresh).toBe(true);
    expect(claimDeal(buyer.id, `r:${id}`)).toEqual({ card_id: got.card_id, fresh: false });
    expect(dealCards(buyer.id)[0].card_id).toBe(got.card_id);
    expect(handoverDesk(vendor.id, sc).state).toBe("done");
    giveBack(buyer.id, got.card_id);
    expect(dealCards(buyer.id)).toEqual([]);
  });

  it("does not offer a hold that ended without a sale", () => {
    const id = reserved();
    completeReservation(vendor.id, id, "available");
    expect(dealCards(buyer.id)).toEqual([]);
  });

  it("knows the buyer when they used the code instead, and shuts out whoever did not buy it", () => {
    const id = reserved();
    completeReservation(vendor.id, id, "sold");
    const desk = handoverDesk(vendor.id, sc);
    expect(desk).toMatchObject({ state: "code", known: "Casey" });
    const r = takeByCode(buyer.id, desk.state === "code" ? desk.code : "", new Date());
    expect(claimDeal(buyer.id, `r:${id}`)).toEqual({ card_id: r.ok && r.card_id, fresh: false });
    takeBack(vendor.id, lastHandover());
    takeByCode(other.id, code(), new Date());
    expect(dealCards(buyer.id)).toEqual([]);
    expect(() => claimDeal(buyer.id, `r:${id}`)).toThrow(/Somebody else/);
  });

  it("moves both sides of a trade, and the attendee's own card leaves their collection", () => {
    const mine = createCard(buyer.id, { name: "Typhlosion", notes: "secret" });
    const t = proposeTrade(buyer.id, { attendeeCards: [mine.id], vendorCards: [sc], note: "" });
    acceptTrade(vendor.id, t.id);
    completeTrade(vendor.id, t.id);
    expect([dealCards(vendor.id), countMyCards(buyer.id)]).toEqual([[], 1]);
    tradeHappened(buyer.id, t.id, true);
    const [toBuyer] = dealCards(buyer.id);
    const [toVendor] = dealCards(vendor.id);
    expect(toBuyer).toMatchObject({ kind: "trade", ref: t.id, name: "Charizard" });
    expect(toVendor).toMatchObject({ kind: "trade", ref: t.id, name: "Typhlosion" });
    expect(dealCards(buyer.id)).toHaveLength(1); // not once more for the hold behind the trade
    const got = claimDeal(vendor.id, toVendor.deal).card_id;
    expect(getCard(got)).toMatchObject({ owner_id: vendor.id, notes: "" });
    expect(countMyCards(buyer.id)).toBe(0);
    expect(unavailableCollectionCards([mine.id]).has(mine.id)).toBe(true);
    // The table was the vendor's, so they are named. The other person is not.
    expect(getPassport(got)!.pages).toMatchObject([{ kind: "move", from: "a collector", to: "Vintage Vault", show_name: "Motor City" }]);
    claimDeal(buyer.id, toBuyer.deal);
    expect(countMyCards(buyer.id)).toBe(1);
  });
});

describe("a trade loop", () => {
  it("offers everyone the card they got, and nobody else's", () => {
    const second = makeUser("Paldea Pulls");
    registerForShow(second.id, show.id, "B07");
    const [typhlosion, gengar, umbreon] = [createCard(buyer.id, { name: "Typhlosion", intent: "for_trade" }), createCard(vendor.id, { name: "Gengar", intent: "for_trade" }), createCard(second.id, { name: "Umbreon", intent: "for_trade" })];
    createWant(vendor.id, { query: "typhlosion" });
    createWant(second.id, { query: "gengar" });
    createWant(buyer.id, { query: "umbreon" });
    put(vendor, show, gengar);
    put(second, show, umbreon);
    saveLoopOffers(buyer.id, show.id, [typhlosion.id]);
    const { id } = joinLoop(buyer.id, show.id, loopBoard(buyer.id, show.id).found[0].key);
    acceptLoop(vendor.id, id!);
    acceptLoop(second.id, id!);
    expect(dealCards(buyer.id)).toEqual([]);
    finishLoop(vendor.id, id!);
    expect([buyer, vendor, second].map((who) => dealCards(who.id).map((d) => d.name))).toEqual([[], [], ["Gengar"]]); // each gives their own
    finishLoop(buyer.id, id!); finishLoop(second.id, id!);
    for (const [who, name] of [[buyer, "Umbreon"], [vendor, "Typhlosion"], [second, "Gengar"]] as const) {
      const offers = dealCards(who.id);
      expect(offers).toMatchObject([{ kind: "loop", ref: id, name, card_id: null }]);
      expect(getCard(claimDeal(who.id, offers[0].deal).card_id)).toMatchObject({ owner_id: who.id, name });
    }
    expect(listMyCards(buyer.id).map((c) => c.name)).toEqual(["Umbreon"]);
  });
});

describe("the seller imports again", () => {
  const file = (n = 1) => [imported({ name: "Gengar", dedupe_key: "gengar", quantity: n })];
  let gengar: Card, entry: number;
  function start(n = 1) {
    saveImport(vendor.id, "collectr", file(n));
    gengar = listMyCards(vendor.id, { q: "gengar" })[0];
    entry = put(vendor, show, gengar);
  }
  const mine = () => listMyCards(vendor.id, { q: "gengar" }).map((c) => c.quantity);

  it("leaves a handed-over card out, again and again, even after its entry was deleted", () => {
    start();
    hand(buyer, entry);
    const r = saveImport(vendor.id, "collectr", file());
    expect(r).toMatchObject({ created: 0, updated: 0, cardIds: [], leftOut: [{ title: "Gengar", show_name: "Motor City", copies: 1 }] });
    deleteCard(vendor.id, gengar.id);
    expect(saveImport(vendor.id, "collectr", file()).leftOut).toHaveLength(1);
    expect(mine()).toEqual([]);
  });

  it("does not touch the same card in somebody else's file", () => {
    start();
    hand(buyer, entry);
    expect(saveImport(other.id, "collectr", file())).toMatchObject({ created: 1, leftOut: [] });
    expect(saveImport(buyer.id, "collectr", file())).toMatchObject({ created: 1, leftOut: [] });
  });

  it("counts a new copy bought since", () => {
    start();
    hand(buyer, entry);
    expect(saveImport(vendor.id, "collectr", file(2))).toMatchObject({ created: 1, leftOut: [{ copies: 1 }] });
    expect(mine()).toEqual([1]);
    expect(saveImport(vendor.id, "collectr", file(2))).toMatchObject({ created: 0, updated: 1 });
    expect(mine()).toEqual([1]);
  });

  it("takes one off a pile until the file has caught up, as they say", () => {
    start(3);
    hand(buyer, entry);
    expect(saveImport(vendor.id, "collectr", file(3)).leftOut).toMatchObject([{ copies: 1 }]);
    expect(mine()).toEqual([2]);
    expect(saveImport(vendor.id, "collectr", file(2), "", false, "yes").leftOut).toEqual([]);
    expect(mine()).toEqual([2]);
    expect(saveImport(vendor.id, "collectr", file(3)).leftOut).toEqual([]);
    expect(mine()).toEqual([3]);
  });

  it("listens when they say they have it again", () => {
    start();
    hand(buyer, entry);
    const { leftOut } = saveImport(vendor.id, "collectr", file());
    haveItAgain(vendor.id, leftOut[0].handover_id);
    expect(mine()).toEqual([1]);
    expect(saveImport(vendor.id, "collectr", file())).toMatchObject({ updated: 1, leftOut: [] });
    hand(buyer, entry);
    deleteCard(vendor.id, gengar.id);
    haveItAgain(vendor.id, lastHandover());
    expect(saveImport(vendor.id, "collectr", file())).toMatchObject({ created: 1, leftOut: [] });
  });
});

describe("the passport", () => {
  /** A show that is over, with the card in the case at the time. */
  function past(name: string, day: string, owner = vendor, c = card, booth = "C3"): number {
    const s = createShow(owner.id, { name, starts_on: day, ends_on: day, timezone: "UTC" });
    getDb().prepare("UPDATE shows SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(s.id); // Not all of them listed today.
    registerForShow(owner.id, s.id, booth);
    const id = put(owner, s, c);
    getDb().prepare("UPDATE show_cards SET added_at = ? WHERE id = ?").run(`${day}T09:00:00.000Z`, id);
    return id;
  }

  it("lists shows in date order, and skips the ones it was not at", () => {
    past("Ann Arbor", "2025-03-01");
    past("Toledo", "2024-06-01");
    const home = past("Lansing", "2025-01-01");
    getDb().prepare("UPDATE show_cards SET location = 'off_site' WHERE id = ?").run(home);
    const faked = past("Faked", "2020-01-01");
    getDb().prepare("UPDATE show_cards SET added_at = ? WHERE id = ?").run(new Date().toISOString(), faked);
    past("To come", "2090-01-01");
    const p = getPassport(card.id)!;
    expect(p.pages.map((x) => x.show_name)).toEqual(["Toledo", "Ann Arbor", "Motor City"]);
    expect(p).toMatchObject({ shows: 3, moves: 0, people: null });
    getDb().prepare("INSERT INTO passport_pages (card_id, kind, at, show_name) VALUES (?, 'show', '2022-06-01', 'Fair'), (?, 'show', '2023-06-01', 'Fair')").run(card.id, card.id);
    expect(getPassport(card.id)!.shows).toBe(5); // the same fair, a year apart
    getDb().prepare("DELETE FROM passport_pages").run();
    expect(passportLine(p)).toBe("This Charizard has been to 3 small shows.");
    expect(p.pages[0]).toEqual({ kind: "show", at: "2024-06-01", show_name: "Toledo", slug: expect.any(String), timezone: "UTC", booth: "C3", vendor: "Vintage Vault", people: null, small: true });
  });

  it("calls a show small until three vendors had a case there, and says so after the show is gone", () => {
    past("Toledo", "2024-06-01");
    fill(show);
    const line = () => passportLine(getPassport(card.id)!);
    expect(line()).toBe("This Charizard has been to 2 shows, one of them small.");
    expect(getPassport(card.id)!.pages).toMatchObject([{ show_name: "Toledo", small: true }, { show_name: "Motor City", small: false }]);
    // Cards put into the cases of a show that was over long ago do not make it a bigger one.
    const toledo = getDb().prepare("SELECT * FROM shows WHERE name = 'Toledo'").get() as Show;
    fill(toledo);
    getDb().prepare("UPDATE show_cards SET added_at = ? WHERE show_vendor_id IN (SELECT id FROM show_vendors WHERE show_id = ? AND user_id <> ?)").run(new Date().toISOString(), toledo.id, vendor.id);
    expect(getPassport(card.id)!.small).toBe(1);
    const id = hand();
    getDb().prepare("DELETE FROM shows").run();
    expect(getPassport(id)).toMatchObject({ shows: 2, small: 1 });
  });

  it("does not count people who came to small shows in the total", () => {
    updateCard(vendor.id, card.id, { intent: "pc" });
    for (const n of [1, 2, 3]) stampWithCode(makeUser(`P${n}`).id, { showCardId: sc }, stampCode(vendor.id, sc).code);
    expect(getPassport(card.id)).toMatchObject({ shows: 1, small: 1, people: null, pages: [{ people: 3 }] });
    fill(show);
    expect(getPassport(card.id)).toMatchObject({ shows: 1, small: 0, people: 3 });
  });

  it("travels with the card and grows, while the seller's own goes on without it", () => {
    past("Toledo", "2024-06-01");
    const id = hand();
    const p = getPassport(id)!;
    expect(p.pages.map((x) => `${x.kind} ${x.show_name}`)).toEqual(["show Toledo", "show Motor City", "move Motor City"]);
    expect(p.pages[2]).toMatchObject({ from: "Vintage Vault", to: "a collector" });
    // The buyer shows it at their own table, and sells it on.
    registerForShow(buyer.id, show.id, "D4");
    const sc2 = put(buyer, show, getCard(id)!);
    setStatus(buyer.id, sc2, "traded");
    const r = takeByCode(other.id, code(sc2, new Date(), buyer), new Date());
    const third = getPassport(r.ok ? r.card_id : 0)!;
    expect(third.pages.map((x) => (x.kind === "show" ? x.vendor : `${x.from} > ${x.to}`))).toEqual(["Vintage Vault", "Vintage Vault", "Vintage Vault > a collector", "Casey", "Casey > a collector"]);
    expect(third).toMatchObject({ shows: 2, moves: 2 });
    expect(() => giveBack(buyer.id, id)).toThrow(/handed this card on/);
    expect(getPassport(card.id)!.moves).toBe(1);
  });

  it("outlives the seller's entry, their account and the show", () => {
    const id = hand();
    removeFromCase(vendor.id, sc);
    deleteCard(vendor.id, card.id);
    getDb().prepare("DELETE FROM shows WHERE id = ?").run(show.id);
    getDb().prepare("DELETE FROM users WHERE id = ?").run(vendor.id);
    expect(getPassport(id)!.pages).toMatchObject([{ show_name: "Motor City", slug: null, vendor: "Vintage Vault" }, { kind: "move", from: "Vintage Vault" }]);
  });

  it("counts people once across owners, and only in public from three on", () => {
    fill(show);
    updateCard(vendor.id, card.id, { intent: "pc" });
    const fans = [other, makeUser("P2"), makeUser("P3")];
    const stamp = (u: User, owner: User, entry: number) => expect(stampWithCode(u.id, { showCardId: entry }, stampCode(owner.id, entry).code)).toMatchObject({ ok: true });
    stamp(fans[0], vendor, sc);
    stamp(fans[1], vendor, sc);
    expect(getPassport(card.id)!.people).toBeNull();
    const id = hand();
    registerForShow(buyer.id, show.id, "D4");
    updateCard(buyer.id, id, { intent: "pc" });
    const sc2 = put(buyer, show, getCard(id)!);
    stamp(fans[0], buyer, sc2);
    expect(getPassport(id)!.people).toBeNull();
    stamp(fans[2], buyer, sc2);
    expect(getPassport(id)!.people).toBe(3);
    expect(passportLine(getPassport(id)!)).toBe("This Charizard has been to one show and 3 people have stood in front of it.");
    expect(claimWithCode({ showCardId: sc }, "222222").ok).toBe(false);
  });

  it("names people who ask to be named, for as long as they ask", () => {
    const id = hand();
    const to = () => (getPassport(id)!.pages.at(-1) as { to: string }).to;
    setNamedInPassports(buyer.id, true);
    expect(to()).toBe("Casey");
    setNamedInPassports(buyer.id, false);
    expect(to()).toBe("a collector");
  });

  it("never holds an email, an id, an amount or a note", () => {
    // A time is always different, and any digits can be in it.
    const p = getPassport(hand())!, text = JSON.stringify(p).replace(/"\d{4}-\d\d-\d\dT[\d:.]+Z"/g, '""');
    for (const secret of ["example.com", "Casey", "900", "2019", "from_id", "to_id", "sold"]) expect(text).not.toContain(secret);
  });
});

describe("what it does for the buyer", () => {
  it("fills the pocket of a set they are building, and answers a want", () => {
    getDb().prepare("INSERT INTO set_chases (user_id, set_key, name, created_at) SELECT ?, set_key, 'Base Set', '' FROM card_slots WHERE card_id = ?").run(buyer.id, card.id);
    const want = createWant(buyer.id, { query: "charizard base set" });
    createWant(buyer.id, { query: "blastoise" });
    const id = hand();
    const a = arrival(buyer.id, id);
    expect(a.fills).toMatchObject([{ name: "Base Set", number: "4", missing: 101 }]);
    expect(a.wants.map((w) => w.id)).toEqual([want.id]);
    expect(a.others).toBe(0);
    expect(() => arrival(vendor.id, id)).toThrow(NotFoundError);
    expect(finishWants(buyer.id, id, listWants(buyer.id).map((w) => w.id))).toBe(1);
    expect(listWants(buyer.id).map((w) => w.query)).toEqual(["blastoise"]);
  });

  it("keeps a second copy apart, and does not say it fills a pocket that was full", () => {
    const old = createCard(buyer.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo Unlimited", notes: "mine" });
    getDb().prepare("INSERT INTO set_chases (user_id, set_key, name, created_at) SELECT ?, set_key, 'Base Set', '' FROM card_slots WHERE card_id = ?").run(buyer.id, card.id);
    const id = hand();
    expect(arrival(buyer.id, id)).toMatchObject({ fills: [], others: 1 });
    expect(getCard(old.id)).toMatchObject({ quantity: 1, notes: "mine" });
    expect(countMyCards(buyer.id)).toBe(2);
  });
});

it("says nothing to visitors about what changed hands at a show that is still on, until it is over", () => {
  const got = hand();
  const theirs = getPassport(got)!;
  expect(theirs.pages.map((p) => p.kind)).toEqual(["show", "move"]);
  expect(publicPassport(got)!.pages).toEqual([]);
  // The new owner puts it out at the same show: visitors read of that table alone.
  registerForShow(buyer.id, show.id, "Z9");
  put(buyer, show, getCard(got)!);
  expect(publicPassport(got)!.pages).toMatchObject([{ kind: "show", booth: "Z9" }]);
  expect(publicPassport(got)!.moves).toBe(0);
  expect(publicPassport(got, later(3 * 24 * 3600_000))!.pages.map((p) => p.kind)).toEqual(expect.arrayContaining(["show", "move"]));
});
