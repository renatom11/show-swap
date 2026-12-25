import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Card, CaseEntry, Intent, Show, User } from "@/lib/types";
import {
  NotAllowedError, NotFoundError, ValidationError,
  acceptTrade, tradeHappened, addCardsToCase, canProposeIn, cancelReservation, cancelTrade, completeReservation, completeTrade, confirmReservation,
  counterTrade, createCard, createShow, declineTrade, deleteCard, draftCounter, draftTradeForCard, draftTradeForThread, getCase,
  getCaseEntry, getMyOpenReservation, getMyOpenTradeFor, getOrCreateThread, getReservation, getThread, getTrade, listForVendor,
  listThreads, listTrades, proposeTrade, registerForShow, removeFromCase, requestReservation, sendMessage, setStatus, threadTrades,
  tradesWaitingCount, unreadCount, updateCard, withdrawTrade,
} from "@/lib/data";
import { freshDb, makeUser } from "./testkit";

let vendor: User, fan: User, stranger: User, show: Show;
let typhlosion: Card, mewtwo: Card, secret: Card;
const ids: Record<string, number> = {};
const entry = (name: string) => getCaseEntry(ids[name]) as CaseEntry;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2029-12-20T17:00:00Z"), toFake: ["Date"] }); // three weeks before the show
  freshDb();
  vendor = makeUser("Vintage Vault");
  fan = makeUser("Casey");
  stranger = makeUser("Stranger");
  show = createShow(vendor.id, { name: "Motor City", starts_on: "2030-01-10", ends_on: "2030-01-11" });
  const reg = registerForShow(vendor.id, show.id, "A12");
  const stock: [string, Intent][] = [["Lugia", "for_trade"], ["Charizard", "sale_or_trade"], ["Gengar", "for_sale"], ["Umbreon", "pc"]];
  addCardsToCase(vendor.id, show.id, stock.map(([name, intent]) => createCard(vendor.id, { name, intent }).id));
  for (const e of getCase(reg.id)) ids[e.name] = e.show_card_id;
  typhlosion = createCard(fan.id, { name: "Typhlosion", grader: "PSA", grade: "9", notes: "paid too much" });
  mewtwo = createCard(fan.id, { name: "Mewtwo" });
  secret = createCard(fan.id, { name: "Secret Grail" });
});

const propose = (give = [typhlosion.id], get = [ids.Lugia]) => proposeTrade(fan.id, { attendeeCards: give, vendorCards: get, note: "Both are clean" });

afterEach(() => vi.useRealTimers());

describe("proposing", () => {
  it("lands in the conversation about the card, as an unread message with a readable preview", () => {
    const t = propose([typhlosion.id, mewtwo.id]);
    expect(t).toMatchObject({ status: "pending", booth: "A12", i_proposed: true, version: 1, blocker: null, note: "Both are clean" });
    expect(t.give.map((c) => c.name)).toEqual(["Typhlosion", "Mewtwo"]);
    expect(t.get.map((c) => c.name)).toEqual(["Lugia"]);
    expect(getOrCreateThread(fan.id, vendor.id, { showCardId: ids.Lugia }).id).toBe(t.thread_id);
    expect(listThreads(vendor.id)[0]).toMatchObject({ unread: 1, last_body: "Trade proposal: my Typhlosion + 1 more for your Lugia" });
    expect(tradesWaitingCount(vendor.id)).toBe(1);
    expect(tradesWaitingCount(fan.id)).toBe(0);
    const theirs = getTrade(vendor.id, t.id);
    expect(theirs).toMatchObject({ i_proposed: false, i_am_vendor: true, other_name: "Casey" });
    expect(theirs.get.map((c) => c.name)).toEqual(["Typhlosion", "Mewtwo"]);
    const { messages } = getThread(vendor.id, t.thread_id);
    expect(threadTrades(vendor.id, t.thread_id)[messages[0].id]).toMatchObject({ event: "proposed", trade: { id: t.id } });
    expect(getMyOpenTradeFor(fan.id, ids.Lugia)?.id).toBe(t.id);
    expect(getMyOpenTradeFor(stranger.id, ids.Lugia)).toBeNull();
  });

  it("refuses other people's cards, cards not for trade, other cases and empty sides", () => {
    const theirs = createCard(stranger.id, { name: "Not yours" });
    expect(() => propose([theirs.id])).toThrow(NotAllowedError);
    expect(() => propose([typhlosion.id], [ids.Gengar])).toThrow(/not marked for trade/);
    expect(() => propose([typhlosion.id], [ids.Lugia, ids.Umbreon])).toThrow(/not marked for trade/);
    expect(() => propose([])).toThrow(ValidationError);
    expect(() => propose([typhlosion.id], [])).toThrow(ValidationError);
    expect(() => proposeTrade(vendor.id, { attendeeCards: [entry("Charizard").id], vendorCards: [ids.Lugia] })).toThrow(NotAllowedError);
    registerForShow(stranger.id, show.id, "B1");
    updateCard(stranger.id, theirs.id, { intent: "for_trade" });
    addCardsToCase(stranger.id, show.id, [theirs.id]);
    const other = getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(theirs.id) as { id: number };
    expect(() => propose([typhlosion.id], [ids.Lugia, other.id])).toThrow(/not in this vendor/);
    setStatus(vendor.id, ids.Lugia, "sold");
    expect(() => propose()).toThrow(/Lugia has been sold/);
    // Nothing is left behind by a refused proposal.
    expect(listThreads(vendor.id)).toHaveLength(0);
    expect(listTrades(fan.id)).toHaveLength(0);
  });

  it("allows one unanswered proposal per conversation and only the person who opened it", () => {
    const thread = getOrCreateThread(fan.id, vendor.id, { showCardId: ids.Lugia });
    expect(canProposeIn(fan.id, thread)).toBe(true);
    expect(canProposeIn(vendor.id, thread)).toBe(false);
    expect(canProposeIn(stranger.id, thread)).toBe(false);
    expect(() => proposeTrade(stranger.id, { threadId: thread.id, attendeeCards: [1], vendorCards: [1] })).toThrow(NotFoundError);
    const t = proposeTrade(fan.id, { threadId: thread.id, attendeeCards: [mewtwo.id], vendorCards: [ids.Charizard] });
    expect(t.thread_id).toBe(thread.id);
    expect(canProposeIn(fan.id, thread)).toBe(false);
    expect(() => propose()).toThrow(/already a proposal waiting/);
    withdrawTrade(fan.id, t.id);
    expect(propose().status).toBe("pending");
  });

  it("refuses a show that is over", () => {
    const t = propose();
    getDb().prepare("UPDATE shows SET starts_on = '2020-01-01', ends_on = '2020-01-01' WHERE id = ?").run(show.id);
    expect(() => acceptTrade(vendor.id, t.id)).toThrow("This show has ended");
    expect(getTrade(vendor.id, t.id).blocker).toBe("This show has ended");
    expect(declineTrade(vendor.id, t.id).status).toBe("declined");
    expect(() => propose()).toThrow("This show has ended");
  });
});

describe("privacy", () => {
  it("hides a trade from everyone else", () => {
    const t = propose();
    for (const fn of [getTrade, acceptTrade, declineTrade, withdrawTrade, cancelTrade, completeTrade, draftCounter]) {
      expect(() => fn(stranger.id, t.id)).toThrow(NotFoundError);
    }
    expect(() => threadTrades(stranger.id, t.thread_id)).toThrow(NotFoundError);
    expect(() => draftTradeForThread(stranger.id, t.thread_id)).toThrow(NotFoundError);
    expect(listTrades(stranger.id)).toEqual([]);
  });

  it("shows the vendor only the cards offered, without private notes, even when countering", () => {
    const t = propose();
    const draft = draftCounter(vendor.id, t.id);
    expect(draft.get.map((o) => o.name)).toEqual(["Typhlosion"]);
    expect(draft.collection_size).toBeNull();
    expect(JSON.stringify([draft, getTrade(vendor.id, t.id), threadTrades(vendor.id, t.thread_id)])).not.toMatch(/Secret|Mewtwo|paid too much/);
    expect(() => counterTrade(vendor.id, t.id, { attendeeCards: [secret.id], vendorCards: [ids.Lugia] })).toThrow(NotAllowedError);
    expect(getTrade(vendor.id, t.id).status).toBe("pending");
  });

  it("does not tell the vendor why the attendee's card is gone", () => {
    const t = propose();
    const second = proposeTrade(fan.id, { attendeeCards: [typhlosion.id], vendorCards: [ids.Charizard] });
    acceptTrade(vendor.id, second.id);
    expect(getTrade(vendor.id, t.id).blocker).toBe("Typhlosion is no longer available");
    expect(getTrade(fan.id, t.id).blocker).toBe("Typhlosion is promised in another trade");
    expect(() => acceptTrade(vendor.id, t.id)).toThrow(/no longer available/);
  });

  it("keeps what was offered when the card is edited or deleted later", () => {
    const t = propose();
    updateCard(fan.id, typhlosion.id, { grade: "10", name: "Renamed" });
    expect(getTrade(vendor.id, t.id).get[0]).toMatchObject({ name: "Typhlosion", grade: "9", gone: null });
    deleteCard(fan.id, typhlosion.id);
    expect(getTrade(vendor.id, t.id).get[0]).toMatchObject({ name: "Typhlosion", card_id: null });
    expect(() => acceptTrade(vendor.id, t.id)).toThrow(/Typhlosion/);
  });
});

describe("who may do what", () => {
  it("lets only the receiver answer and only the sender withdraw", () => {
    const t = propose();
    expect(() => acceptTrade(fan.id, t.id)).toThrow(NotAllowedError);
    expect(() => declineTrade(fan.id, t.id)).toThrow(NotAllowedError);
    expect(() => counterTrade(fan.id, t.id, { attendeeCards: [mewtwo.id], vendorCards: [ids.Lugia] })).toThrow(NotAllowedError);
    expect(() => withdrawTrade(vendor.id, t.id)).toThrow(NotAllowedError);
    expect(() => cancelTrade(fan.id, t.id)).toThrow(ValidationError);
    expect(() => completeTrade(vendor.id, t.id)).toThrow(ValidationError);
    expect(declineTrade(vendor.id, t.id).status).toBe("declined");
    expect(() => acceptTrade(vendor.id, t.id)).toThrow(/already declined/);
    expect(() => withdrawTrade(fan.id, t.id)).toThrow(/already declined/);
    expect(getMyOpenReservation(fan.id, ids.Lugia)).toBeNull();
  });
});

describe("accepting", () => {
  it("holds every vendor card with a confirmed reservation", () => {
    const t = propose([typhlosion.id], [ids.Lugia, ids.Charizard]);
    const done = acceptTrade(vendor.id, t.id);
    expect(done.status).toBe("accepted");
    expect(done.give.map((c) => c.hold)).toEqual(["held", "held"]);
    for (const name of ["Lugia", "Charizard"]) {
      expect(entry(name).status).toBe("reserved");
      expect(getMyOpenReservation(fan.id, ids[name])).toMatchObject({ status: "confirmed", note: "Agreed trade: Typhlosion for Lugia + 1 more" });
    }
    expect(unreadCount(fan.id)).toBe(1);
    expect(listThreads(fan.id)[0].last_body).toBe("Agreed to the trade. Meet at booth A12.");
  });

  it("changes nothing when a card sold in the meantime", () => {
    const t = propose([typhlosion.id], [ids.Lugia, ids.Charizard]);
    setStatus(vendor.id, ids.Charizard, "sold");
    expect(getTrade(fan.id, t.id).blocker).toBe("Charizard has been sold");
    expect(() => acceptTrade(vendor.id, t.id)).toThrow("Charizard has been sold. Send back different cards, or decline");
    expect(entry("Lugia").status).toBe("available");
    expect(listForVendor(vendor.id)).toHaveLength(0);
    expect(getTrade(vendor.id, t.id).status).toBe("pending");
    removeFromCase(vendor.id, ids.Lugia);
    expect(getTrade(vendor.id, t.id).give[0]).toMatchObject({ name: "Lugia", show_card_id: null, gone: "is no longer in the vendor’s case" });
  });

  it("uses a reservation the attendee already has, and leaves it when the trade is called off", () => {
    const mine = requestReservation(fan.id, ids.Lugia, "Look at corners", "Today at 2");
    confirmReservation(vendor.id, mine.id);
    const asked = requestReservation(fan.id, ids.Charizard, "", "Today at 3");
    const t = propose([typhlosion.id], [ids.Lugia, ids.Charizard]);
    acceptTrade(vendor.id, t.id);
    expect(getReservation(mine.id)).toMatchObject({ status: "confirmed", note: "Look at corners", eta: "Today at 2" });
    expect(getReservation(asked.id)).toMatchObject({ status: "confirmed", eta: "Today at 3" });
    cancelTrade(fan.id, t.id);
    expect(getReservation(mine.id)!.status).toBe("confirmed");
    expect(entry("Lugia").status).toBe("reserved");
    expect(getReservation(asked.id)!.status).toBe("cancelled");
    expect(entry("Charizard").status).toBe("available");
  });

  it("does not promise one attendee card in two trades, unless there are two copies", () => {
    const a = propose();
    const b = proposeTrade(fan.id, { attendeeCards: [typhlosion.id], vendorCards: [ids.Charizard] });
    acceptTrade(vendor.id, a.id);
    expect(() => acceptTrade(vendor.id, b.id)).toThrow(ValidationError);
    updateCard(fan.id, typhlosion.id, { quantity: 2 });
    expect(acceptTrade(vendor.id, b.id).status).toBe("accepted");
  });
});

describe("counter-offers", () => {
  it("keeps the chain and marks what changed", () => {
    const t = propose();
    const back = counterTrade(vendor.id, t.id, { attendeeCards: [typhlosion.id], vendorCards: [ids.Gengar], note: "Lugia stays" });
    expect(back).toMatchObject({ parent_id: t.id, version: 2, status: "pending", i_proposed: true, taken_out: ["Lugia"] });
    expect(back.give).toMatchObject([{ name: "Gengar", added: true }]);
    expect(back.get).toMatchObject([{ name: "Typhlosion", added: false }]);
    expect(getTrade(fan.id, t.id).status).toBe("countered");
    expect(() => acceptTrade(vendor.id, t.id)).toThrow(/counter-offer/);
    expect(listTrades(fan.id).map((x) => x.id)).toEqual([back.id]);
    expect(tradesWaitingCount(fan.id)).toBe(1);

    // The vendor put a for-sale card on the table, so the attendee may keep it, and may add from the whole collection.
    const again = counterTrade(fan.id, back.id, { attendeeCards: [typhlosion.id, mewtwo.id], vendorCards: [ids.Gengar, ids.Charizard] });
    expect(again).toMatchObject({ version: 3, taken_out: [] });
    expect(() => counterTrade(vendor.id, again.id, { attendeeCards: [typhlosion.id, mewtwo.id], vendorCards: [ids.Charizard, ids.Gengar] })).toThrow(/Nothing is different/);
    expect(draftCounter(vendor.id, again.id).get.map((o) => o.name).sort()).toEqual(["Mewtwo", "Typhlosion"]);
    acceptTrade(vendor.id, again.id);
    expect(entry("Gengar").status).toBe("reserved");
  });

  it("lets the attendee accept a counter-offer, unless the card went on hold for someone else", () => {
    const back = counterTrade(vendor.id, propose().id, { attendeeCards: [typhlosion.id], vendorCards: [ids.Charizard] });
    const r = requestReservation(stranger.id, ids.Charizard);
    confirmReservation(vendor.id, r.id);
    expect(getTrade(fan.id, back.id).blocker).toBe("Charizard is now held for someone else");
    expect(() => acceptTrade(fan.id, back.id)).toThrow(/held for someone else/);
    cancelReservation(stranger.id, r.id);
    expect(acceptTrade(fan.id, back.id).status).toBe("accepted");
    expect(getMyOpenReservation(fan.id, ids.Charizard)?.status).toBe("confirmed");
  });

  it("does not let a vendor counter with a card held for someone else, but lets them accept one", () => {
    const t = propose();
    for (const name of ["Charizard", "Lugia"]) confirmReservation(vendor.id, requestReservation(stranger.id, ids[name]).id);
    expect(() => counterTrade(vendor.id, t.id, { attendeeCards: [typhlosion.id], vendorCards: [ids.Charizard] })).toThrow(/holding Charizard for someone else/);
    expect(draftCounter(vendor.id, t.id).give.find((o) => o.name === "Charizard")?.unavailable).toBe("is held for someone else");
    expect(getTrade(vendor.id, t.id).give[0].hold).toBe("other");
    expect(acceptTrade(vendor.id, t.id).status).toBe("accepted");
  });
});

describe("after the handshake", () => {
  it("marks the vendor's cards traded and ends other holds on them", () => {
    const t = propose([typhlosion.id], [ids.Lugia, ids.Charizard]);
    acceptTrade(vendor.id, t.id);
    const other = requestReservation(stranger.id, ids.Lugia);
    const mine = getMyOpenReservation(fan.id, ids.Lugia)!;
    expect(() => completeTrade(fan.id, t.id)).toThrow(NotAllowedError);
    expect(completeTrade(vendor.id, t.id).status).toBe("completed");
    expect([entry("Lugia").status, entry("Charizard").status]).toEqual(["traded", "traded"]);
    expect(getReservation(mine.id)!.status).toBe("completed");
    expect(getReservation(other.id)!.status).toBe("declined");
    expect(() => cancelTrade(fan.id, t.id)).toThrow(/already done/);
    // The vendor alone has said so: it is promised, and still theirs.
    expect(draftTradeForCard(fan.id, ids.Lugia).give.find((o) => o.id === typhlosion.id)!.unavailable).toBe("is promised in another trade");
    tradeHappened(fan.id, t.id, true);
    // The card left the collection, until its owner says otherwise. An import or bulk edit (updated_at) says nothing.
    const option = () => draftTradeForCard(fan.id, ids.Lugia).give.find((o) => o.id === typhlosion.id)!;
    expect(option().unavailable).toBe("has already been traded");
    getDb().prepare("UPDATE cards SET updated_at = '2999-01-01' WHERE id = ?").run(typhlosion.id);
    expect(option().unavailable).toBe("has already been traded");
    updateCard(fan.id, typhlosion.id, { quantity: 1 });
    expect(option().unavailable).toBeNull();
  });

  it("finishes when a card was closed on the reservations page, or its hold was ended, but not when it went to someone else", () => {
    const t = propose([typhlosion.id], [ids.Lugia, ids.Charizard]);
    acceptTrade(vendor.id, t.id);
    completeReservation(vendor.id, getMyOpenReservation(fan.id, ids.Lugia)!.id, "traded");
    expect(getTrade(vendor.id, t.id).give[0]).toMatchObject({ gone: null, hold: "done" });
    cancelReservation(fan.id, getMyOpenReservation(fan.id, ids.Charizard)!.id);
    const theirs = requestReservation(stranger.id, ids.Charizard);
    confirmReservation(vendor.id, theirs.id);
    completeReservation(vendor.id, theirs.id, "sold");
    expect(() => completeTrade(vendor.id, t.id)).toThrow(/Charizard is marked sold to someone else/);
    setStatus(vendor.id, ids.Charizard, "available");
    completeTrade(vendor.id, t.id);
    expect(entry("Charizard").status).toBe("traded");
  });

  it("lets either side call it off and frees the cards", () => {
    for (const who of [fan, vendor]) {
      const t = propose();
      acceptTrade(vendor.id, t.id);
      cancelTrade(who.id, t.id);
      expect(entry("Lugia").status).toBe("available");
      expect(getMyOpenReservation(fan.id, ids.Lugia)).toBeNull();
    }
  });
});

describe("the form", () => {
  it("offers the attendee's collection and only the case cards open to trade", () => {
    const d = draftTradeForCard(fan.id, ids.Lugia);
    expect(d.give.map((o) => o.name).sort()).toEqual(["Mewtwo", "Secret Grail", "Typhlosion"]);
    expect(d.get.map((o) => o.name).sort()).toEqual(["Charizard", "Lugia"]);
    expect(d).toMatchObject({ selected_give: [], selected_get: [ids.Lugia], collection_size: 3, booth: "A12" });
    expect(draftTradeForCard(fan.id, ids.Gengar).selected_get).toEqual([]);
    expect(() => draftTradeForCard(vendor.id, ids.Lugia)).toThrow(NotAllowedError);
    const thread = getOrCreateThread(fan.id, vendor.id, { showId: show.id });
    sendMessage(fan.id, thread.id, "hi");
    expect(draftTradeForThread(fan.id, thread.id)).toMatchObject({ thread_id: thread.id, selected_get: [] });
    expect(() => draftTradeForThread(vendor.id, thread.id)).toThrow(NotAllowedError);
  });

  it("copes with a large collection (100 bound values per statement)", () => {
    for (let i = 0; i < 230; i++) createCard(fan.id, { name: `Common ${i}` });
    expect(draftTradeForCard(fan.id, ids.Lugia).give).toHaveLength(233);
  });
});
