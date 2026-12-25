import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { freshDb, imported, makeUser } from "./testkit";
import {
  acceptTrade, addCardsToCase, addToLot, addToWalk, answerSplit, answerSwap, applyPackTicks, breakUpLot, bulkUpdateCase, calledIds, cancelReservation, claimShare, completeReservation, confirmReservation,
  createShow, createWant, declineReservation, deleteCard, getCase, getCaseEntry, getLotPage, getRegistration, getWalk, groupsWaiting, holdLot, joinLoop, leaveShow, leaveSplit, letGroupGo, listMyCards,
  listForRequester, listForVendor, listNotifications, loopBoard, lotOfHolds, lotTags, makeLot, meetingChoices, mySplits, offerSwap, packList, passLotCard, proposeTrade, registerForShow, removeFromCase,
  renameLot, requestBring, requestReservation, MAX_LOTS, saveImport, saveLoopOffers, seekSplit, sellLot, setLocation, setMeeting, setStatus, stopSeeking, sweepLots, takeBackSwap, takeFromLot, draftTradeForCard, todayIso,
} from "./index";

let org: User, vendor: User, casey: User, sam: User, jo: User, other: User, show: Show;
let sc: number[]; // the lot's show cards, in order: Alpha .. 
let lot: number;
const day = (n: number) => new Date(Date.parse(`${todayIso(new Date(), "UTC")}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const NAMES = ["Alakazam", "Blastoise", "Chansey", "Dratini", "Electabuzz", "Flareon", "Gyarados", "Hitmonchan", "Jigglypuff", "Kabuto"];

const own = (who: User, name: string, quantity = 1) =>
  saveImport(who.id, "collectr", [imported({ name, quantity, intent: "sale_or_trade", dedupe_key: `${name}-${Math.random()}` })]).cardIds[0];
const inCase = (cardId: number, s = show, who = vendor) => getCase(getRegistration(who.id, s.id)!.id).find((e) => e.id === cardId)!.show_card_id;
const want = (who: User, ...names: string[]) => { for (const query of names) createWant(who.id, { query, show_id: show.id }); };
const alerts = (u: User) => listNotifications(u.id).filter((n) => n.kind === "lot").map((n) => n.text);
const page = (u: User | null) => getLotPage(u?.id ?? null, show.id, lot)!;
const split = (u: User) => page(u).split!;
const make = () => { lot = makeLot(vendor.id, show.id, { name: "First ten", showCardIds: sc }); };
const statuses = () => sc.map((id) => getCaseEntry(id)!.status);
const all = (s: string) => sc.map(() => s);
/** Casey wants the first four, Sam the next three, Jo one more. Two are left over. */
function three(): void {
  want(casey, ...NAMES.slice(0, 4));
  want(sam, ...NAMES.slice(4, 7));
  want(jo, NAMES[7]);
  make();
}
function agreed(): number {
  three();
  const id = split(casey).id;
  for (const u of [casey, sam, jo]) answerSplit(u.id, id, true);
  return id;
}
function held(): number {
  const id = agreed();
  holdLot(vendor.id, id);
  return id;
}
const cardOf = (i: number) => page(vendor).lot.cards[i].id;

// Late in the day groups meet tomorrow, which is no stop on today's walk.
afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${new Date().toISOString().slice(0, 10)}T11:00:00Z`) });
  freshDb();
  org = makeUser("Org");
  vendor = makeUser("Vintage Vault");
  casey = makeUser("Casey");
  sam = makeUser("Sam");
  jo = makeUser("Jo");
  other = makeUser("Robin");
  show = createShow(org.id, { name: "Big Show", starts_on: day(-1), ends_on: day(2), timezone: "UTC" });
  registerForShow(vendor.id, show.id, "A12");
  addCardsToCase(vendor.id, show.id, NAMES.map((name) => own(vendor, name)));
  sc = NAMES.map((name) => getCase(getRegistration(vendor.id, show.id)!.id).find((e) => e.name === name)!.show_card_id);
});

describe("a lot", () => {
  it("is the vendor's own cards, two or more, with a name", () => {
    expect(() => makeLot(other.id, show.id, { name: "x", showCardIds: sc })).toThrow(/Register/);
    registerForShow(other.id, show.id, "B1");
    expect(() => makeLot(other.id, show.id, { name: "x", showCardIds: sc })).toThrow(/your own case/);
    expect(() => makeLot(vendor.id, show.id, { name: "x", showCardIds: sc.slice(0, 1) })).toThrow(/two cards/);
    expect(() => makeLot(vendor.id, show.id, { name: " ", showCardIds: sc })).toThrow(/name/);
    expect(() => makeLot(vendor.id, show.id, { name: "x".repeat(61), showCardIds: sc })).toThrow(/60/);
    make();
    expect(page(null).lot).toMatchObject({ name: "First ten", size: 10, booth: "A12", status: "standing" });
    expect(lotTags(sc).size).toBe(10);
  });
  it("is made once by a double tap, and a card is in one lot at a time", () => {
    make();
    expect(makeLot(vendor.id, show.id, { name: "First ten", showCardIds: sc })).toBe(lot);
    expect(() => makeLot(vendor.id, show.id, { name: "Another", showCardIds: sc.slice(0, 3) })).toThrow(/goes together with 9 other cards/);
  });
  it("refuses cards that are held, gone or away, and says which", () => {
    confirmReservation(vendor.id, requestReservation(other.id, sc[0]).id);
    expect(make).toThrow("Alakazam is on hold. Release it first");
    setStatus(vendor.id, sc[0], "sold");
    expect(make).toThrow("Alakazam has been sold");
    setStatus(vendor.id, sc[0], "available");
    expect(make).toThrow("Alakazam is on hold. Release it first"); // Undo brings the hold back
    setStatus(vendor.id, sc[0], "available");
    setLocation(vendor.id, sc[1], "off_site");
    expect(make).toThrow(/Blastoise is not at the show/);
  });
  it("turns down requests that were waiting, and says why", () => {
    const r = requestReservation(other.id, sc[2]);
    make();
    expect(listForRequester(other.id)[0]).toMatchObject({ id: r.id, status: "declined" });
    expect(alerts(other)[0]).toMatch(/Chansey, which you asked Vintage Vault to hold .* now goes together with others/);
  });
  it("only its vendor changes it", () => {
    make();
    for (const act of [() => breakUpLot(casey.id, lot), () => sellLot(casey.id, lot, "other"), () => renameLot(casey.id, lot, { name: "x" }), () => takeFromLot(casey.id, lot, [sc[0]]), () => addToLot(casey.id, lot, [sc[0]])]) expect(act).toThrow(/another vendor/);
    renameLot(vendor.id, lot, { name: "Holos", note: "All from one binder" });
    expect(page(null).lot).toMatchObject({ name: "Holos", note: "All from one binder" });
  });
  it("is not there at another show's address", () => {
    make();
    const later = createShow(org.id, { name: "Later", starts_on: day(9), ends_on: day(9), timezone: "UTC" });
    expect(getLotPage(null, later.id, lot)).toBeNull();
  });
});

describe("many lots", () => {
  const pairs = (n: number) => {
    const ids = saveImport(vendor.id, "collectr", Array.from({ length: n * 2 }, (_, i) => imported({ name: `Extra ${i}`, intent: "sale_or_trade", dedupe_key: `extra-${i}` }))).cardIds;
    addCardsToCase(vendor.id, show.id, ids);
    const at = new Map(getCase(getRegistration(vendor.id, show.id)!.id).map((e) => [e.id, e.show_card_id]));
    return Array.from({ length: n }, (_, i) => [at.get(ids[2 * i])!, at.get(ids[2 * i + 1])!]);
  };
  it("are at most 30 for one vendor at one show", () => {
    const p = pairs(MAX_LOTS + 1);
    const made = p.slice(0, MAX_LOTS).map((showCardIds, i) => makeLot(vendor.id, show.id, { name: `Lot ${i}`, showCardIds }));
    const more = () => makeLot(vendor.id, show.id, { name: "One more", showCardIds: p[MAX_LOTS] });
    expect(more).toThrow("You have 30 lots at this show");
    breakUpLot(vendor.id, made[0]);
    expect(more).not.toThrow();
  });
  it("take turns: each visit looks at a few, and every one gets its group", () => {
    const p = pairs(20);
    p.forEach((showCardIds, i) => makeLot(vendor.id, show.id, { name: `Lot ${i}`, showCardIds }));
    // Both people want one card of each lot, which nobody knew when the lots were made.
    for (let i = 0; i < 20; i++) { want(casey, `extra ${2 * i}`); want(sam, `extra ${2 * i + 1}`); }
    getDb().prepare("UPDATE lots SET looked_at = ''").run();
    const groups = () => (getDb().prepare("SELECT COUNT(DISTINCT lot_id) AS n FROM lot_splits").get() as { n: number }).n;
    const looked = () => (getDb().prepare("SELECT COUNT(*) AS n FROM lots WHERE looked_at <> ''").get() as { n: number }).n;
    const seen: number[] = [];
    for (let visit = 0; visit < 3; visit++) { sweepLots(show.id); seen.push(looked()); }
    expect(seen).toEqual([8, 16, 20]);
    expect(groups()).toBeGreaterThan(0);
  });
  it("cannot have a card that is promised in a trade, even when it was put back on sale by hand", () => {
    const mine = own(casey, "Mine");
    const t = proposeTrade(casey.id, { attendeeCards: [mine], vendorCards: [sc[0]] });
    acceptTrade(vendor.id, t.id);
    setStatus(vendor.id, sc[0], "available");
    expect(make).toThrow(/Alakazam is promised in a trade you agreed to/);
    const lotless = sc[0];
    sc = sc.slice(1);
    make();
    expect(() => addToLot(vendor.id, lot, [lotless])).toThrow(/promised in a trade/);
  });
});

describe("while it stands, no card of it goes alone", () => {
  beforeEach(make);
  it("not by a hold, a status, the packing list or a trade", () => {
    expect(() => requestReservation(casey.id, sc[0])).toThrow(/Alakazam goes together with 9 other cards in the lot “First ten”/);
    expect(() => setStatus(vendor.id, sc[0], "sold")).toThrow(/break the lot up/);
    expect(() => bulkUpdateCase(vendor.id, sc.slice(0, 2), { status: "reserved" })).toThrow(/break the lot up/);
    expect(applyPackTicks(vendor.id, show.id, [{ cardId: getCaseEntry(sc[0])!.id, do: "sold", device: "d", clock: 1, ageMs: 0 }])[0]).toMatchObject({ outcome: "failed", message: expect.stringContaining("lot") });
    expect(() => proposeTrade(casey.id, { attendeeCards: [own(casey, "Typhlosion")], vendorCards: [sc[0]] })).toThrow(/goes together/);
    expect(statuses()).toEqual(all("available"));
  });
  it("not by asking to bring it", () => {
    setLocation(vendor.id, sc[0], "off_site");
    expect(() => requestBring(casey.id, sc[0])).toThrow(/goes together/);
  });
  it("not in a trade loop, and it is not on last call", () => {
    saveLoopOffers(casey.id, show.id, [own(casey, "Typhlosion")]);
    want(casey, "Alakazam");
    createWant(vendor.id, { query: "typhlosion" });
    expect(loopBoard(casey.id, show.id).found).toEqual([]);
    breakUpLot(vendor.id, lot);
    expect(loopBoard(casey.id, show.id).found).toHaveLength(1);
    expect(calledIds(show).size).toBe(0);
  });
  it("until it is broken up", () => {
    breakUpLot(vendor.id, lot);
    breakUpLot(vendor.id, lot);
    expect(requestReservation(casey.id, sc[0]).status).toBe("pending");
    expect(page(null).lot.status).toBe("off");
  });
  it("and the packing list says that they go together", () => {
    const text = JSON.stringify(packList(vendor.id, show.id));
    expect(text).toContain("Goes together in the lot “First ten”");
  });
});

it("ends a loop nobody has agreed to, and blocks a trade that was open, when their card goes into a lot", () => {
  const mine = own(casey, "Typhlosion");
  saveLoopOffers(casey.id, show.id, [mine]);
  want(casey, "Alakazam");
  createWant(vendor.id, { query: "typhlosion" });
  joinLoop(casey.id, show.id, loopBoard(casey.id, show.id).found[0].key);
  const t = proposeTrade(sam.id, { attendeeCards: [own(sam, "Raichu")], vendorCards: [sc[1]] });
  make();
  expect(loopBoard(casey.id, show.id).ended[0]?.ended_text ?? JSON.stringify(loopBoard(casey.id, show.id))).toMatch(/Alakazam.*goes together/);
  expect(() => acceptTrade(vendor.id, t.id)).toThrow(/Blastoise goes together/);
});

describe("finding a group", () => {
  it("tells each person numbers only, before anybody has said yes", () => {
    three();
    expect(alerts(casey)).toEqual(["A lot of 10 at A12 has 4 cards you want. Two other people want 4 of the rest. Want to split it?"]);
    expect(alerts(jo)).toEqual(["A lot of 10 at A12 has 1 card you want. Two other people want 7 of the rest. Want to split it?"]);
    const s = split(casey);
    expect(s).toMatchObject({ status: "asking", yes: 0, size: 3, people: [], left: [], when: "", swaps: [], counts: { size: 10, want: 4, get: 4, others: 2, rest: 4, left: 2 } });
    answerSplit(casey.id, s.id, true);
    // Neither who, nor which cards, anywhere in what a page is given.
    const seen = JSON.stringify([split(sam), alerts(sam), alerts(jo)]);
    for (const name of ["Casey", "Jo", "Sam", ...NAMES]) expect(seen).not.toContain(name);
  });
  it("tells the vendor and everybody else nothing until all have said yes", () => {
    three();
    const id = split(casey).id;
    answerSplit(casey.id, id, true);
    answerSplit(sam.id, id, true);
    expect(page(vendor).split).toBeNull();
    expect(page(other).split).toBeNull();
    expect(page(null).split).toBeNull();
    expect(alerts(vendor)).toEqual([]);
    expect(groupsWaiting(vendor.id, show.id)).toEqual([]);
    expect(() => holdLot(vendor.id, id)).toThrow(/no group/);
    expect(() => letGroupGo(vendor.id, id)).toThrow(/no group/);
  });
  it("counts saved cards, not cards somebody only looked at, and never the vendor's own wishes", () => {
    for (const id of sc.slice(0, 5)) addToWalk(casey.id, id);
    want(vendor, ...NAMES.slice(5));
    make();
    expect(page(casey).split).toBeNull();
    want(sam, NAMES[5]);
    sweepLots(show.id, new Date(Date.now() + 120_000));
    expect(split(casey).counts).toMatchObject({ want: 5, others: 1, rest: 1, left: 4 });
  });
  it("says when a card they want goes to somebody else, without saying which", () => {
    want(casey, ...NAMES.slice(0, 6));
    want(sam, ...NAMES.slice(2, 8));
    make();
    expect(alerts(casey)[0]).toBe("A lot of 10 at A12 has 6 cards you want. One other person wants 2 of the rest. You would get 4 of yours. Want to split it?");
  });
  it("does not look more than once a minute, and asks nobody twice", () => {
    make();
    want(casey, ...NAMES.slice(0, 4));
    want(sam, ...NAMES.slice(4, 8));
    sweepLots(show.id);
    expect(page(casey).split).toBeNull();
    sweepLots(show.id, new Date(Date.now() + 61_000));
    leaveSplit(sam.id, split(casey).id);
    sweepLots(show.id, new Date(Date.now() + 300_000));
    expect(split(casey).status).toBe("off");
    expect(mySplits(sam.id, show.id)).toEqual([]);
  });
});

describe("find me someone for the rest", () => {
  it("waits, and tells them when a partner turns up", () => {
    make();
    const mine = page(casey).lot.cards.slice(0, 3).map((c) => c.id);
    expect(seekSplit(casey.id, lot, mine)).toBe(false);
    expect(seekSplit(casey.id, lot, mine)).toBe(false);
    expect(page(casey)).toMatchObject({ seeking: mine, lot: { seekers: 1 } });
    expect(page(other).seeking).toBeNull();
    want(sam, NAMES[4], NAMES[5]);
    sweepLots(show.id, new Date(Date.now() + 61_000));
    expect(split(casey)).toMatchObject({ status: "asking", counts: { want: 3, rest: 2 } });
    expect(alerts(casey)[0]).toMatch(/^Somebody turned up for the rest\. A lot of 10 at A12/);
  });
  it("brings two people who both ask together at once", () => {
    make();
    const ids = page(casey).lot.cards.map((c) => c.id);
    seekSplit(casey.id, lot, ids.slice(0, 3));
    expect(seekSplit(sam.id, lot, ids.slice(3, 9))).toBe(true);
    expect(split(sam).counts).toMatchObject({ get: 6, left: 1 });
  });
  it("checks who asks for what", () => {
    make();
    const ids = page(casey).lot.cards.map((c) => c.id);
    expect(() => seekSplit(vendor.id, lot, ids.slice(0, 2))).toThrow(/your own lot/);
    expect(() => seekSplit(casey.id, lot, [])).toThrow(/Pick the cards/);
    expect(() => seekSplit(casey.id, lot, [99999])).toThrow(/Pick the cards/);
    expect(() => seekSplit(casey.id, lot, ids)).toThrow(/whole lot/);
    seekSplit(casey.id, lot, ids.slice(0, 2));
    stopSeeking(casey.id, lot);
    stopSeeking(casey.id, lot);
    expect(page(casey).seeking).toBeNull();
    breakUpLot(vendor.id, lot);
    expect(() => seekSplit(casey.id, lot, ids.slice(0, 2))).toThrow(/broken up/);
  });
  it("tells whoever waits when the lot is broken up or sold", () => {
    make();
    seekSplit(casey.id, lot, [cardOf(0)]);
    breakUpLot(vendor.id, lot);
    expect(alerts(casey)[0]).toMatch(/has been broken up\. Vintage Vault sells the cards one by one now/);
  });
});

describe("once everybody has said yes", () => {
  it("shows names, cards, a time and the booth to the group and the vendor, and holds nothing yet", () => {
    const id = agreed();
    for (const u of [casey, sam, jo, vendor]) {
      const s = split(u);
      expect(s.people.map((p) => [p.name, p.cards.length])).toEqual([["Casey", 4], ["Sam", 3], ["Jo", 1]]);
      expect(s).toMatchObject({ id, status: "agreed" });
      expect(s.left).toHaveLength(2);
      expect(s.when).toMatch(/ (today|on )/);
    }
    expect(page(other).split).toBeNull();
    expect(alerts(vendor)[0]).toMatch(/^Casey, Sam and Jo want to take your lot “First ten” between them/);
    expect(alerts(casey)[0]).toMatch(/you split “First ten” with Sam and Jo\. Meet at booth A12, Vintage Vault/);
    expect(statuses()).toEqual(all("available"));
    expect(groupsWaiting(vendor.id, show.id)).toMatchObject([{ lot_id: lot, status: "agreed" }]);
  });
  it("takes a yes twice as one, and nobody else's at all", () => {
    three();
    const id = split(casey).id;
    expect(answerSplit(casey.id, id, true)).toBe("asking");
    expect(answerSplit(casey.id, id, true)).toBe("asking");
    expect(split(casey).yes).toBe(1);
    expect(() => answerSplit(other.id, id, true)).toThrow(/not one of yours/);
    answerSplit(sam.id, id, true);
    expect(answerSplit(jo.id, id, true)).toBe("agreed");
    expect(answerSplit(jo.id, id, true)).toBe("agreed");
    expect(alerts(vendor)).toHaveLength(1);
  });
  it("holds the whole lot once the vendor says so, by the ordinary rules", () => {
    const id = agreed();
    expect(() => holdLot(casey.id, id)).toThrow(/another vendor/);
    holdLot(vendor.id, id);
    holdLot(vendor.id, id);
    expect(statuses()).toEqual(all("reserved"));
    expect(listForRequester(casey.id).map((r) => r.status)).toEqual(Array(4).fill("confirmed"));
    expect(listForVendor(vendor.id)).toHaveLength(8);
    expect(lotOfHolds(listForVendor(vendor.id).map((r) => r.id)).size).toBe(8);
    expect(alerts(casey)[0]).toMatch(/is holding “First ten” for your group/);
    // One card of it cannot be let go, sold or cancelled by itself.
    const r = listForRequester(casey.id)[0];
    expect(() => cancelReservation(casey.id, r.id)).toThrow(/lot/);
    expect(() => declineReservation(vendor.id, r.id)).toThrow(/lot/);
    expect(() => completeReservation(vendor.id, r.id, "sold")).toThrow(/lot/);
    expect(split(casey).status).toBe("held");
  });
  it("is one stop on each person's walk", () => {
    // Late in the day the meeting is tomorrow, and not a stop yet.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${day(0)}T10:00:00Z`) });
    const id = agreed();
    const stops = () => getWalk(casey.id, show.id).stops;
    expect(stops()).toHaveLength(1);
    expect(stops()[0].items.map((i) => i.key)).toEqual([`lot:${id}`]);
    expect(stops()[0].items[0]).toMatchObject({ title: "Split the lot “First ten”: 4 of 10 cards are yours", ask: expect.stringContaining("has not said yet") });
    holdLot(vendor.id, id);
    expect(stops()[0].items.map((i) => i.key)).toEqual([`lot:${id}`]);
    expect(stops()[0].items[0].ask).toMatch(/Meet Sam and Jo here at .* The lot is held/);
  });
  it("moves the time for everybody, holds included", () => {
    const id = held();
    const [first] = meetingChoices(show).slice(-1);
    expect(() => setMeeting(casey.id, id, "2020-01-01|600")).toThrow(/from the list/);
    expect(() => setMeeting(vendor.id, id, first.value)).toThrow(/not one of yours/);
    setMeeting(casey.id, id, first.value);
    setMeeting(casey.id, id, first.value);
    expect(split(sam).choice).toBe(first.value);
    expect(alerts(sam).filter((t) => t.includes("moved the time"))).toHaveLength(1);
    expect(alerts(vendor)[0]).toMatch(/Casey moved the time/);
    expect(new Set(listForVendor(vendor.id).map((r) => r.eta)).size).toBe(1);
    expect(split(casey).status).toBe("held");
  });
});

describe("who gets what", () => {
  const holders = (u: User) => split(u).people.map((p) => p.cards.length);
  for (const state of ["agreed", "held"] as const) {
    it(`passes, puts back and takes cards while ${state}`, () => {
      const id = state === "held" ? held() : agreed();
      const first = cardOf(0);
      passLotCard(casey.id, id, first, sam.id);
      passLotCard(casey.id, id, first, sam.id);
      expect(holders(jo)).toEqual([3, 4, 1]);
      expect(alerts(sam)[0]).toMatch(/Casey passed you Alakazam/);
      expect(() => passLotCard(casey.id, id, first, jo.id)).toThrow(/moved in the meantime/);
      passLotCard(sam.id, id, first, null);
      expect(split(jo).left).toContain(first);
      expect(() => passLotCard(casey.id, id, first, jo.id)).toThrow(/moved/);
      passLotCard(jo.id, id, first, jo.id);
      expect(() => passLotCard(casey.id, id, first, casey.id)).toThrow(/moved/);
      expect(() => passLotCard(jo.id, id, first, other.id)).toThrow(/not in your group/);
      expect(() => passLotCard(other.id, id, first, other.id)).toThrow(/not one of yours/);
      expect(holders(casey)).toEqual([3, 3, 2]);
      expect(split(casey).status).toBe(state);
      expect(statuses()).toEqual(all(state === "held" ? "reserved" : "available"));
      if (state === "held") expect(listForRequester(jo.id).filter((r) => r.status === "confirmed")).toHaveLength(2);
    });
    it(`swaps while ${state}, once, and only what was offered`, () => {
      const id = state === "held" ? held() : agreed();
      const [a, b] = [cardOf(0), cardOf(4)];
      offerSwap(casey.id, id, a, b);
      expect(split(sam).swaps).toMatchObject([{ from: casey.id, give: a, get: b }]);
      expect(split(jo).swaps).toEqual([]);
      const offer = { from: casey.id, give: a, get: b };
      expect(() => answerSwap(jo.id, id, offer, true)).toThrow(/not on offer/);
      expect(() => answerSwap(sam.id, id, { ...offer, give: cardOf(1) }, true)).toThrow(/not on offer/);
      answerSwap(sam.id, id, offer, true);
      answerSwap(sam.id, id, offer, true);
      expect(split(casey).people[0].cards).toContain(b);
      expect(split(casey).people[1].cards).toContain(a);
      expect(split(casey).swaps).toEqual([]);
      expect(split(casey).status).toBe(state);
      if (state === "held") expect(statuses()).toEqual(all("reserved"));
    });
  }
  it("drops an offer when one of its cards moves or it is taken back", () => {
    const id = agreed();
    offerSwap(casey.id, id, cardOf(0), cardOf(4));
    passLotCard(sam.id, id, cardOf(4), jo.id);
    expect(() => answerSwap(sam.id, id, { from: casey.id, give: cardOf(0), get: cardOf(4) }, true)).toThrow(/not on offer/);
    expect(() => offerSwap(casey.id, id, cardOf(4), cardOf(0))).toThrow(/moved/);
    offerSwap(casey.id, id, cardOf(0), cardOf(5));
    takeBackSwap(casey.id, id);
    expect(split(sam).swaps).toEqual([]);
  });
  it("not before everybody has said yes", () => {
    three();
    expect(() => passLotCard(casey.id, split(casey).id, cardOf(0), sam.id)).toThrow(/Not everybody/);
  });
});

describe("sold", () => {
  it("in one tap, and each person can add exactly their share", () => {
    const id = held();
    passLotCard(jo.id, id, cardOf(8), jo.id);
    expect(() => sellLot(vendor.id, lot, { splitId: id + 1 })).toThrow(/not on hold/);
    sellLot(vendor.id, lot, { splitId: id });
    sellLot(vendor.id, lot, { splitId: id });
    expect(statuses()).toEqual(all("sold"));
    expect(split(casey)).toMatchObject({ status: "done", to_add: 4, added: 0 });
    expect(claimShare(casey.id, id)).toBe(4);
    expect(claimShare(casey.id, id)).toBe(0);
    expect(listMyCards(casey.id).map((c) => c.name).sort()).toEqual(NAMES.slice(0, 4));
    expect(claimShare(jo.id, id)).toBe(2);
    expect(listMyCards(jo.id).map((c) => c.name).sort()).toEqual([NAMES[7], NAMES[8]]);
    expect(() => claimShare(other.id, id)).toThrow(/nothing for you/);
    expect(() => claimShare(vendor.id, id)).toThrow(/nothing for you/);
    // The one nobody claimed is in nobody's collection.
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM handovers").get()).toEqual({ n: 6 });
    expect(split(casey)).toMatchObject({ to_add: 0, added: 4 });
    expect(getWalk(casey.id, show.id).stops).toEqual([]);
    expect(() => leaveSplit(casey.id, id)).toThrow(/sold to your group/);
  });
  it("to somebody else at any time, and the group hears it", () => {
    const id = held();
    sellLot(vendor.id, lot, "other");
    sellLot(vendor.id, lot, "other");
    expect(statuses()).toEqual(all("sold"));
    expect(split(casey)).toMatchObject({ status: "off", ended: "lot" });
    expect(alerts(casey)[0]).toMatch(/is off: the lot has been sold to somebody else\.$/);
    expect(alerts(vendor).filter((t) => t.includes("is off"))).toEqual([]);
    expect(() => claimShare(casey.id, id)).toThrow(/nothing for you/);
    expect(() => sellLot(vendor.id, lot, { splitId: id })).not.toThrow();
    expect(listMyCards(casey.id)).toEqual([]);
  });
  it("only to a group whose hold stands", () => {
    const id = agreed();
    expect(() => sellLot(vendor.id, lot, { splitId: id })).toThrow(/not on hold/);
    expect(statuses()).toEqual(all("available"));
  });
  it("takes the same single cards out of a lot at another show", () => {
    const later = createShow(org.id, { name: "Later", starts_on: day(9), ends_on: day(9), timezone: "UTC" });
    registerForShow(vendor.id, later.id, "C1");
    const cards = sc.slice(0, 3).map((id) => getCaseEntry(id)!.id);
    addCardsToCase(vendor.id, later.id, cards);
    const there = makeLot(vendor.id, later.id, { name: "Same three", showCardIds: cards.map((c) => inCase(c, later)) });
    make();
    sellLot(vendor.id, lot, "other");
    expect(getLotPage(null, later.id, there)!.lot.status).toBe("off");
  });
});

describe("break-ups", () => {
  const off = (u: User) => split(u).ended_text;
  for (const state of ["asking", "agreed", "held"] as const) {
    const start = () => { if (state === "held") return held(); if (state === "agreed") return agreed(); three(); answerSplit(casey.id, split(casey).id, true); return split(casey).id; };
    const clean = () => {
      expect(getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE status IN ('pending','confirmed')").get()).toEqual({ n: 0 });
      expect(getDb().prepare("SELECT COUNT(*) AS n FROM lot_splits WHERE status IN ('asking','agreed','held')").get()).toEqual({ n: 0 });
      expect(sc.map((id) => getCaseEntry(id)?.status ?? "available").filter((s) => s === "reserved")).toEqual([]);
    };
    it(`${state}: somebody leaves`, () => {
      const id = start();
      leaveSplit(jo.id, id);
      // Casey and Sam still cover seven of ten, so the two are asked again at once.
      const again = split(casey);
      if (again.id !== id) { expect(again).toMatchObject({ status: "asking", size: 2 }); leaveSplit(sam.id, again.id); }
      expect(() => leaveSplit(jo.id, id)).not.toThrow();
      clean();
      expect(off(jo)).toBe("somebody cannot make it");
      expect(alerts(jo).filter((t) => t.includes("is off"))).toEqual([]);
      expect(page(casey).seeking).toHaveLength(4);
      expect(page(sam).seeking).toBeNull();
      expect(requestThrows(casey)).toBe(true); // the lot itself still stands
    });
    it(`${state}: the vendor breaks the lot up`, () => {
      start();
      breakUpLot(vendor.id, lot);
      clean();
      expect(off(casey)).toMatch(/broke the lot up/);
      expect(alerts(casey)[0]).toMatch(/is off: Vintage Vault broke the lot up/);
      expect(page(casey).seeking).toBeNull();
      expect(requestThrows(casey)).toBe(false);
    });
    it(`${state}: the vendor takes a card out, or puts one in`, () => {
      const id = start();
      takeFromLot(vendor.id, lot, [sc[0]]);
      takeFromLot(vendor.id, lot, [sc[0]]);
      expect(getDb().prepare("SELECT status, ended_text FROM lot_splits WHERE id = ?").get(id)).toEqual({ status: "off", ended_text: "Alakazam was taken out of the lot" });
      expect(page(null).lot.size).toBe(9);
      expect(requestReservation(other.id, sc[0]).status).toBe("pending");
      declineReservation(vendor.id, listForVendor(vendor.id).find((r) => r.status === "pending")!.id);
      addToLot(vendor.id, lot, [sc[0]]);
      expect(page(null).lot.size).toBe(10);
      expect(() => requestReservation(other.id, sc[0])).toThrow(/goes together/);
    });
    it(`${state}: a card leaves the case`, () => {
      const id = start();
      removeFromCase(vendor.id, sc[4]);
      expect(getDb().prepare("SELECT status, ended_text FROM lot_splits WHERE id = ?").get(id)).toEqual({ status: "off", ended_text: "Electabuzz is no longer in the case" });
      deleteCard(vendor.id, getCaseEntry(sc[5])!.id);
      expect(page(null).lot.size).toBe(8);
      expect(listNotifications(casey.id).filter((n) => n.kind === "hold")).toEqual([]);
    });
    it(`${state}: the vendor leaves the show`, () => {
      start();
      leaveShow(vendor.id, show.id);
      expect(getDb().prepare("SELECT COUNT(*) AS n FROM lots").get()).toEqual({ n: 0 });
      expect(getDb().prepare("SELECT COUNT(*) AS n FROM reservations").get()).toEqual({ n: 0 });
      const mine = listNotifications(casey.id).filter((n) => n.kind === "lot");
      expect(mine[0].text).toMatch(/Vintage Vault is no longer at the show/);
      expect(new Set(mine.map((n) => n.href))).toEqual(new Set([`/shows/${show.slug}`]));
      expect(listNotifications(casey.id).filter((n) => n.kind === "hold")).toEqual([]);
    });
    it(`${state}: a card is marked as not at the show`, () => {
      const id = start();
      setLocation(vendor.id, sc[2], "off_site");
      expect(getDb().prepare("SELECT status, ended_text FROM lot_splits WHERE id = ?").get(id)).toEqual({ status: "off", ended_text: "Chansey is not at the show" });
      clean();
    });
    it(`${state}: somebody in it is no longer here`, () => {
      const id = start();
      getDb().prepare("DELETE FROM users WHERE id = ?").run(jo.id);
      sweepLots(show.id);
      expect(getDb().prepare("SELECT status FROM lot_splits WHERE id = ?").get(id)).toEqual({ status: "off" });
    });
    it(`${state}: the show ends`, () => {
      const id = start();
      getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-3), day(-2), show.id);
      sweepLots(show.id);
      const s = getDb().prepare("SELECT status FROM lot_splits WHERE id = ?").get(id) as { status: string };
      expect(s.status).toBe(state === "held" ? "held" : "off");
      if (state === "held") {
        sellLot(vendor.id, lot, { splitId: id });
        expect(claimShare(casey.id, id)).toBe(4);
      } else expect(() => answerSplit(casey.id, id, true)).toThrow(/off/);
    });
  }
  const requestThrows = (u: User) => { try { requestReservation(u.id, sc[9]); return false; } catch { return true; } };

  it("time runs out: who said yes goes on waiting, who did not answer is not asked again", () => {
    three();
    const id = split(casey).id;
    answerSplit(casey.id, id, true);
    const later = new Date(Date.now() + 3 * 3_600_000);
    expect(() => answerSplit(sam.id, id, true, later)).toThrow(/This group is off/);
    expect(getDb().prepare("SELECT status, ended FROM lot_splits WHERE id = ?").get(id)).toEqual({ status: "off", ended: "expired" });
    sweepLots(show.id, new Date(later.getTime() + 120_000));
    expect(page(casey).seeking).toHaveLength(4);
    expect(split(casey).id).toBe(id);
  });
  it("the vendor cannot hold it: nothing is held, and that group is not asked about it again", () => {
    const id = agreed();
    expect(() => letGroupGo(casey.id, id)).toThrow(/another vendor/);
    letGroupGo(vendor.id, id);
    letGroupGo(vendor.id, id);
    expect(split(casey)).toMatchObject({ id, status: "off", ended: "vendor" });
    sweepLots(show.id, new Date(Date.now() + 300_000));
    expect(split(casey).id).toBe(id);
    expect(() => holdLot(vendor.id, id)).toThrow(/off/);
  });
  it("nobody came: the vendor lets a held lot go", () => {
    const id = held();
    letGroupGo(vendor.id, id);
    expect(statuses()).toEqual(all("available"));
    expect(alerts(casey)[0]).toMatch(/no longer holding the lot/);
    expect(getWalk(casey.id, show.id).stops.flatMap((s) => s.items).some((i) => i.reason === "lot")).toBe(false);
  });
  it("leaving and holding in the same moment end in one of the two, never in between", () => {
    const id = agreed();
    leaveSplit(sam.id, id);
    expect(() => holdLot(vendor.id, id)).toThrow(/off/);
    expect(statuses()).toEqual(all("available"));
    expect(() => passLotCard(casey.id, id, cardOf(0), jo.id)).toThrow(/off/);
  });
  it("a lot down to one card is a card", () => {
    make();
    takeFromLot(vendor.id, lot, sc.slice(1));
    expect(page(null).lot.status).toBe("off");
    expect(requestReservation(casey.id, sc[0]).status).toBe("pending");
  });
  it("on the last day a held lot can go in the box and is still held", () => {
    getDb().prepare("UPDATE shows SET ends_on = ? WHERE id = ?").run(day(0), show.id);
    held();
    expect(applyPackTicks(vendor.id, show.id, [{ cardId: getCaseEntry(sc[0])!.id, do: "back", device: "d", clock: 1, ageMs: 0 }])[0].outcome).toBe("saved");
    expect(getCaseEntry(sc[0])!.location).toBe("off_site");
    expect(split(casey).status).toBe("held");
  });
});

it("the trade options say why a card in a lot cannot be picked", () => {
  make();
  const options = JSON.stringify(draftTradeForCard(casey.id, sc[0]));
  expect(options).toContain("goes together with 9 other cards");
});
