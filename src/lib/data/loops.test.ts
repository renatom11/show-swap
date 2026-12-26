import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { signsOf } from "@/lib/hold-words";
import type { Intent, Show, User } from "@/lib/types";
import { freshDb, imported, makeUser } from "./testkit";
import { findLoops, loopKey, parseLoopKey, scoreLoop, type LoopCard } from "./loop-find";
import {
  MAX_ASKED, MAX_OPEN_LOOPS, acceptLoop, acceptTrade, addCardsToCase, addMissingList, bulkSetIntent, cancelReservation, completeReservation, confirmReservation, createShow, createWant, declineReservation,
  deleteCard, deleteWant, finishLoop, getCase, getCaseEntry, getLoop, getRegistration, getWalk, joinLoop, leaveLoop, leaveShow, listForRequester, listForVendor, listNotifications, loopBoard, loopOptions,
  loopsTheySaid, loopsWaitingCount, packList, passOnLoop, proposeTrade, registerForShow, removeFromCase, requestReservation, saveImport, saveLoopOffers, setLocation, setLoopsPaused, setStatus, todayIso, updateCard, walkOverview,
  applyPackTicks, dealCards, newsOf, notSold, unavailableCollectionCards, wentOf, type LoopView, type PackDo,
} from "./index";

let org: User, fan: User, a: User, b: User, show: Show;
const day = (n: number) => new Date(Date.parse(`${todayIso(new Date(), "UTC")}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** One card owned by `who`, worth `dollars` (0 = unknown). */
function card(who: User, name: string, dollars: number, intent: Intent = "for_trade", quantity = 1): number {
  const { cardIds } = saveImport(who.id, "collectr", [imported({ name, intent, quantity, market_cents: dollars ? dollars * 100 : null, dedupe_key: `${name}-${Math.random()}` })]);
  return cardIds[0];
}
const showCard = (vendor: User, cardId: number, s = show) => getCase(getRegistration(vendor.id, s.id)!.id).find((e) => e.id === cardId)!.show_card_id;

/** Fan gives Typhlosion to A, A gives Gengar to B, B gives Umbreon to the fan. */
let typhlosion: number, gengar: number, umbreon: number;
function threeWay(): void {
  typhlosion = card(fan, "Typhlosion", 200);
  gengar = card(a, "Gengar", 210);
  umbreon = card(b, "Umbreon", 220);
  createWant(a.id, { query: "typhlosion" });
  createWant(b.id, { query: "gengar" });
  createWant(fan.id, { query: "umbreon" });
  addCardsToCase(a.id, show.id, [gengar]);
  addCardsToCase(b.id, show.id, [umbreon]);
  saveLoopOffers(fan.id, show.id, [typhlosion]);
}
const start = (): LoopView => joinLoop(fan.id, show.id, loopBoard(fan.id, show.id).found[0].key);
function agreed(): LoopView {
  const l = start();
  acceptLoop(a.id, l.id!);
  return acceptLoop(b.id, l.id!);
}
const alerts = (u: User) => listNotifications(u.id).filter((n) => n.kind === "loop").map((n) => n.text);

beforeEach(() => {
  freshDb();
  org = makeUser("Org");
  fan = makeUser("Casey");
  a = makeUser("Vintage Vault");
  b = makeUser("Paldea Pulls");
  show = createShow(org.id, { name: "Big Show", starts_on: day(-1), ends_on: day(2), timezone: "UTC" });
  registerForShow(a.id, show.id, "A12");
  registerForShow(b.id, show.id, "B07");
});

describe("finding loops", () => {
  it("sees a three-way loop from every person's own point of view, under one key", () => {
    threeWay();
    const mine = loopBoard(fan.id, show.id).found;
    expect(mine).toHaveLength(1);
    expect(mine[0].people.map((p) => [p.name, p.gives.name])).toEqual([["You", "Typhlosion"], ["Vintage Vault", "Gengar"], ["Paldea Pulls", "Umbreon"]]);
    expect(mine[0].balance).toEqual({ even: true, lines: ["About even by the numbers here, all the way round.", "The numbers for Typhlosion, Gengar and Umbreon are only from their owners’ own files. Nobody has checked them."] });
    // The most valuable card stays where it is.
    expect(mine[0].meet).toMatchObject({ vendor_name: "Paldea Pulls", booth: "B07", me: false, when: "" });
    const theirs = loopBoard(a.id, show.id).found;
    expect(theirs[0].key).toBe(mine[0].key);
    expect(theirs[0].people.map((p) => p.name)).toEqual(["You", "Paldea Pulls", "Another collector"]);
  });

  it("counts what is missing from a set of theirs as something they look for", () => {
    const give = card(fan, "Typhlosion", 100);
    const [get, other] = saveImport(a.id, "generic", [["Blastoise", "9/165"], ["Alakazam", "65/165"]].map(([name, card_number]) => imported({ name, set_name: "151", card_number, dedupe_key: name, market_cents: 10_000 }))).cardIds;
    getDb().prepare("UPDATE cards SET intent = 'for_trade' WHERE owner_id = ?").run(a.id);
    addCardsToCase(a.id, show.id, [get, other]);
    createWant(a.id, { query: "typhlosion" });
    saveLoopOffers(fan.id, show.id, [give]);
    expect(loopBoard(fan.id, show.id)).toMatchObject({ wants: 0, found: [] });
    addMissingList(fan.id, { name: "151", numbers: "9, 25" });
    const board = loopBoard(fan.id, show.id);
    expect(board.wants).toBe(2);
    expect(board.found.map((l) => l.people.map((p) => p.gives.name))).toEqual([["Typhlosion", "Blastoise"]]);
    expect(joinLoop(fan.id, show.id, board.found[0].key).id).not.toBeNull();
    // The vendor hears of the trade, and not of the set.
    expect(JSON.stringify(loopBoard(a.id, show.id))).not.toMatch(/missing from|Fills|your 151/);
  });

  it("sees a straight swap", () => {
    const x = card(fan, "Typhlosion", 100);
    addCardsToCase(a.id, show.id, [card(a, "Gengar", 100)]);
    createWant(a.id, { query: "typhlosion" });
    createWant(fan.id, { query: "gengar" });
    saveLoopOffers(fan.id, show.id, [x]);
    const [l] = loopBoard(fan.id, show.id).found;
    expect(l.people.map((p) => p.name)).toEqual(["You", "Vintage Vault"]);
  });

  it("leaves an attendee out until they mark a card, and says what marking would close", () => {
    threeWay();
    saveLoopOffers(fan.id, show.id, []);
    const board = loopBoard(fan.id, show.id);
    expect(board.found).toEqual([]);
    expect(board.hint).toEqual({ give: "Typhlosion", get: "Umbreon", size: 3 });
    expect(loopBoard(a.id, show.id).found).toEqual([]);
    const [first] = loopOptions(fan.id, show.id);
    expect(first).toMatchObject({ id: typhlosion, gets: "Umbreon", wanted: 1, marked: false });
  });

  it("never proposes a card that is not open to trade, not there, held, gone or promised", () => {
    threeWay();
    const found = () => loopBoard(fan.id, show.id).found.length;
    const sc = showCard(a, gengar);
    for (const intent of ["pc", "for_sale"] as const) {
      bulkSetIntent(a.id, [gengar], intent);
      expect(found(), intent).toBe(0);
      bulkSetIntent(a.id, [gengar], "sale_or_trade");
      expect(found()).toBe(1);
    }
    setLocation(a.id, sc, "off_site");
    expect(found()).toBe(0);
    setLocation(a.id, sc, "behind_case");
    for (const s of ["reserved", "sold", "traded"] as const) {
      setStatus(a.id, sc, s);
      expect(found(), s).toBe(0);
      setStatus(a.id, sc, "available");
    }
    expect(found()).toBe(1);
    // Promised to somebody at another show.
    const next = createShow(org.id, { name: "Next Show", starts_on: day(20), ends_on: day(20), timezone: "UTC" });
    registerForShow(a.id, next.id, "1");
    addCardsToCase(a.id, next.id, [gengar]);
    expect(found()).toBe(1);
    confirmReservation(a.id, requestReservation(org.id, showCard(a, gengar, next)).id);
    expect(found()).toBe(0);
  });

  it("does not use an attendee's card that is pc or promised in a trade", () => {
    threeWay();
    updateCard(fan.id, typhlosion, { intent: "pc" });
    expect(loopBoard(a.id, show.id).found).toEqual([]);
    updateCard(fan.id, typhlosion, { intent: "for_trade" });
    const other = card(a, "Snorlax", 50);
    addCardsToCase(a.id, show.id, [other]);
    acceptTrade(a.id, proposeTrade(fan.id, { attendeeCards: [typhlosion], vendorCards: [showCard(a, other)] }).id);
    expect(loopBoard(fan.id, show.id).found).toEqual([]);
    expect(loopOptions(fan.id, show.id)[0].unavailable).toBe("is promised in another trade");
  });

  it("wants a vendor in the loop, because it needs a booth to meet at", () => {
    const x = card(fan, "Typhlosion", 100);
    const y = card(org, "Gengar", 100);
    createWant(org.id, { query: "typhlosion" });
    createWant(fan.id, { query: "gengar" });
    saveLoopOffers(fan.id, show.id, [x]);
    saveLoopOffers(org.id, show.id, [y]);
    expect(loopBoard(fan.id, show.id).found).toEqual([]);
  });

  it("says who has the lighter side and what has no value, and drops what is not a trade any more", () => {
    threeWay();
    updateCard(fan.id, typhlosion, { market_cents: 12_000 });
    const [l] = loopBoard(fan.id, show.id).found;
    expect(l.balance.even).toBe(false);
    expect(l.balance.lines).toEqual(["Your side is lighter: your card is worth less by the numbers here than the one you get.", "Vintage Vault gives a heavier card than they get.", "The numbers for Typhlosion, Gengar and Umbreon are only from their owners’ own files. Nobody has checked them."]);
    expect(JSON.stringify(l.balance)).not.toMatch(/\$|\d/);
    updateCard(fan.id, typhlosion, { market_cents: null });
    expect(loopBoard(fan.id, show.id).found[0].balance.lines).toEqual(["Typhlosion has no market value yet, so check that one yourself."]);
    updateCard(fan.id, typhlosion, { market_cents: 5_000 });
    expect(loopBoard(fan.id, show.id).found).toEqual([]);
  });

  it("puts the fairer loop first", () => {
    threeWay();
    const better = card(b, "Umbreon", 201);
    const worse = card(b, "Umbreon", 300);
    addCardsToCase(b.id, show.id, [better, worse]);
    expect(loopBoard(fan.id, show.id).found[0].people[2].gives.value?.cents).toBe(20_100);
  });

  it("does not suggest a swap again after 'not for me', to them or to anybody it needs", () => {
    threeWay();
    passOnLoop(fan.id, show.id, loopBoard(fan.id, show.id).found[0].key);
    expect(loopBoard(fan.id, show.id).found).toEqual([]);
    expect(loopBoard(b.id, show.id).found).toEqual([]);
    expect(alerts(b).some((t) => /not|no/i.test(t) && /Casey/.test(t))).toBe(false);
  });

  it("lets a vendor stay out of it at one show", () => {
    threeWay();
    const l = start();
    setLoopsPaused(b.id, show.id, true);
    expect(getLoop(fan.id, l.id!).status).toBe("off");
    expect(loopBoard(b.id, show.id)).toMatchObject({ paused: true, found: [] });
    expect(() => setLoopsPaused(fan.id, show.id, true)).toThrow(/not a vendor/);
  });

  it("works for a show that is still to come and is quiet about one that is over", () => {
    threeWay();
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(10), day(11), show.id);
    expect(loopBoard(fan.id, show.id).found).toHaveLength(1);
    const l = agreed();
    expect(l.meet?.when).toMatch(/^11:00 AM on /);
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-9), day(-8), show.id);
    expect(loopBoard(fan.id, show.id)).toMatchObject({ phase: "past", found: [] });
    expect(() => saveLoopOffers(fan.id, show.id, [])).toThrow(/ended/);
  });
});

describe("ownership and privacy", () => {
  it("checks every card and person of a key that comes from a browser", () => {
    threeWay();
    const { key } = loopBoard(fan.id, show.id).found[0];
    expect(() => joinLoop(org.id, show.id, key)).toThrow(/no longer possible/);
    const stray = card(org, "Ditto", 200);
    for (const bad of ["", "1", "x.y", key.split(".").reverse().join("."), loopKey([typhlosion, gengar, stray]), loopKey([typhlosion, umbreon, gengar])]) {
      expect(() => joinLoop(fan.id, show.id, bad), bad).toThrow(/no longer possible/);
    }
    deleteWant(b.id, (getDb().prepare("SELECT id FROM wants WHERE user_id = ?").get(b.id) as { id: number }).id);
    expect(() => joinLoop(fan.id, show.id, key)).toThrow(/no longer possible/);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM loops").get()).toEqual({ n: 0 });
  });

  it("is invisible to anyone who is not in it", () => {
    threeWay();
    const l = start();
    for (const act of [getLoop, acceptLoop, leaveLoop, finishLoop]) expect(() => act(org.id, l.id!)).toThrow(/not found/);
  });

  it("marks only your own cards, and not personal collection", () => {
    threeWay();
    expect(() => saveLoopOffers(fan.id, show.id, [gengar])).toThrow(/not yours/);
    expect(() => saveLoopOffers(fan.id, show.id, [card(fan, "Togepi", 5, "pc")])).toThrow(/personal collection/);
    expect(() => saveLoopOffers(a.id, show.id, [gengar])).toThrow(/case at this show/);
  });

  it("keeps an attendee's name back until everybody is in, and never says who has answered", () => {
    threeWay();
    const l = start();
    const seen = acceptLoop(a.id, l.id!);
    expect(seen.yes).toBe(2);
    expect(JSON.stringify(seen)).not.toContain("Casey");
    expect(JSON.stringify(getLoop(b.id, l.id!))).not.toContain("Casey");
    expect([...alerts(a), ...alerts(b)].join()).not.toContain("Casey");
    acceptLoop(b.id, l.id!);
    expect(getLoop(a.id, l.id!).people.map((p) => p.name)).toContain("Casey");
  });

  it("tells the others nothing about who turned it down", () => {
    threeWay();
    const l = start();
    acceptLoop(a.id, l.id!);
    leaveLoop(b.id, l.id!);
    const view = getLoop(fan.id, l.id!);
    expect(view.status).toBe("off");
    expect(view.ended_text).toBe("A three-way trade at Big Show did not come together. Nothing was held.");
    for (const who of [fan, a]) {
      expect(alerts(who)[0]).toBe("A three-way trade at Big Show did not come together. Nothing was held.");
      expect(alerts(who).join()).not.toMatch(/Paldea|declined|said no/);
    }
    expect(alerts(b).join()).not.toMatch(/did not come together/);
    // And nobody is asked the same again.
    expect(loopBoard(fan.id, show.id).found).toEqual([]);
  });
});

describe("agreeing", () => {
  it("holds nothing until the last yes, then holds every case card for whoever gets it", () => {
    threeWay();
    const l = start();
    expect(l).toMatchObject({ status: "open", mine: true, yes: 1 });
    expect(loopsWaitingCount(a.id, show.id)).toBe(1);
    acceptLoop(a.id, l.id!);
    expect(listForVendor(a.id)).toEqual([]);
    expect(getCaseEntry(showCard(a, gengar))!.status).toBe("available");
    const done = acceptLoop(b.id, l.id!);
    expect(done.status).toBe("agreed");
    expect(done.meet).toMatchObject({ booth: "B07", me: true });
    expect(done.meet!.when).toMatch(/(AM|PM)/);
    expect(listForVendor(a.id).map((r) => [r.status, r.requester_id, r.card_id])).toEqual([["confirmed", b.id, gengar]]);
    expect(listForVendor(b.id).map((r) => [r.status, r.requester_id, r.card_id])).toEqual([["confirmed", fan.id, umbreon]]);
    expect(getCaseEntry(showCard(b, umbreon))!.status).toBe("reserved");
    expect(alerts(fan)[0]).toMatch(/^Everyone is in for the trade at Big Show\. Meet at booth B07, Paldea Pulls, .* Bring your Typhlosion; you leave with Umbreon\.$/);
    expect(alerts(b).join()).not.toMatch(/Everyone is in/);
  });

  it("joins two people who say yes to the same suggestion at the same moment", () => {
    threeWay();
    const { key } = loopBoard(fan.id, show.id).found[0];
    const one = joinLoop(fan.id, show.id, key);
    const two = joinLoop(a.id, show.id, key);
    expect(two.id).toBe(one.id);
    expect(two.yes).toBe(2);
    expect(joinLoop(a.id, show.id, key).yes).toBe(2);
    expect(joinLoop(b.id, show.id, key).status).toBe("agreed");
    // A late tap on a finished answer changes nothing.
    expect(acceptLoop(b.id, one.id!).status).toBe("agreed");
    expect(listForRequester(fan.id)).toHaveLength(1);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM loops").get()).toEqual({ n: 1 });
  });

  it("lets only one of two loops around the same card go through", () => {
    threeWay();
    // A second fan with the same kind of card, for the same Umbreon.
    const other = makeUser("Riley");
    const twin = card(other, "Typhlosion", 205);
    createWant(other.id, { query: "umbreon" });
    saveLoopOffers(other.id, show.id, [twin]);
    const one = start();
    const two = joinLoop(other.id, show.id, loopBoard(other.id, show.id).found[0].key);
    expect(two.id).not.toBe(one.id);
    acceptLoop(a.id, one.id!);
    acceptLoop(a.id, two.id!);
    expect(acceptLoop(b.id, one.id!).status).toBe("agreed");
    const late = acceptLoop(b.id, two.id!);
    expect(late.status).toBe("off");
    expect(getLoop(other.id, two.id!).ended_text).toMatch(/is now held for someone else/);
    expect(listForRequester(other.id)).toEqual([]);
    expect(getLoop(fan.id, one.id!).status).toBe("agreed");
  });

  it("breaks other loops with an attendee's card once it is promised, and keeps it out of trades", () => {
    threeWay();
    // The same Typhlosion straight to a third vendor, too.
    const c = makeUser("Hoops");
    registerForShow(c.id, show.id, "C03");
    createWant(c.id, { query: "typhlosion" });
    createWant(fan.id, { query: "mew" });
    addCardsToCase(c.id, show.id, [card(c, "Mew", 205)]);
    const swap = loopBoard(fan.id, show.id).found.find((l) => l.people.length === 2 && l.people[1].gives.name === "Mew")!;
    const three = loopBoard(fan.id, show.id).found.find((l) => l.people.length === 3)!;
    const two = joinLoop(fan.id, show.id, swap.key);
    const one = joinLoop(fan.id, show.id, three.key);
    acceptLoop(a.id, one.id!);
    acceptLoop(b.id, one.id!);
    expect(getLoop(fan.id, two.id!).ended_text).toMatch(/Typhlosion is no longer available/);
    const snorlax = card(a, "Snorlax", 200);
    addCardsToCase(a.id, show.id, [snorlax]);
    expect(() => proposeTrade(fan.id, { attendeeCards: [typhlosion], vendorCards: [showCard(a, snorlax)] })).toThrow(/promised in a three-way trade/);
  });

  it("uses a hold somebody already has, and leaves it when the loop is called off", () => {
    threeWay();
    const l = start();
    const r = requestReservation(fan.id, showCard(b, umbreon), "Mine!", "2pm");
    confirmReservation(b.id, r.id);
    // Held for the person who gets it: that is no obstacle.
    acceptLoop(a.id, l.id!);
    expect(acceptLoop(b.id, l.id!).status).toBe("agreed");
    expect(listForRequester(fan.id).map((x) => [x.id, x.eta])).toEqual([[r.id, "2pm"]]);
    leaveLoop(a.id, l.id!);
    expect(listForRequester(fan.id)[0].status).toBe("confirmed");
    expect(getCaseEntry(showCard(a, gengar))!.status).toBe("available");
  });

  it("limits how many loops one person starts and how many questions one person gets", () => {
    createWant(a.id, { query: "typhlosion" });
    createWant(fan.id, { query: "gengar" });
    const ids = Array.from({ length: 8 }, () => card(fan, "Typhlosion", 100));
    addCardsToCase(a.id, show.id, Array.from({ length: 8 }, () => card(a, "Gengar", 100)));
    saveLoopOffers(fan.id, show.id, ids);
    for (let i = 0; i < MAX_OPEN_LOOPS; i++) start();
    expect(() => start()).toThrow(/waiting for answers/);
    expect(loopsWaitingCount(a.id)).toBe(MAX_OPEN_LOOPS);
    const other = makeUser("Riley");
    createWant(other.id, { query: "gengar" });
    saveLoopOffers(other.id, show.id, [card(other, "Typhlosion", 100)]);
    for (let i = MAX_OPEN_LOOPS; i < MAX_ASKED; i++) joinLoop(other.id, show.id, loopBoard(other.id, show.id).found[0].key);
    expect(loopBoard(other.id, show.id).found).toEqual([]);
  });
});

describe("breaking", () => {
  it.each<[string, () => void, RegExp]>([
    ["the card sells", () => void setStatus(a.id, showCard(a, gengar), "sold"), /Gengar has been sold/],
    ["it is held for somebody else", () => void confirmReservation(a.id, requestReservation(org.id, showCard(a, gengar)).id), /Gengar is now held for someone else/],
    ["it leaves the case", () => removeFromCase(a.id, showCard(a, gengar)), /Gengar is no longer in the case/],
    ["it goes home", () => void setLocation(a.id, showCard(a, gengar), "off_site"), /Gengar is not at the show/],
    ["the vendor leaves the show", () => leaveShow(a.id, show.id), /Gengar is no longer in the case/],
    ["the owner deletes it", () => deleteCard(fan.id, typhlosion), /Typhlosion is no longer available/],
  ])("ends an open and an agreed loop when %s", (_what, act, text) => {
    threeWay();
    const open = start();
    act();
    expect(getDb().prepare("SELECT status FROM loops WHERE id = ?").get(open.id)).toEqual({ status: "off" });
    expect(getLoop(fan.id, open.id!).ended_text).toMatch(text);
    expect(alerts(fan)[0]).toMatch(text);
    // The people who were only asked get no second alert: the question itself changed.
    expect(alerts(b).filter((t) => text.test(t))).toHaveLength(1);
    expect(alerts(b).filter((t) => /needs your yes/.test(t))).toHaveLength(0);

    freshDb();
    org = makeUser("Org"); fan = makeUser("Casey"); a = makeUser("Vintage Vault"); b = makeUser("Paldea Pulls");
    show = createShow(org.id, { name: "Big Show", starts_on: day(-1), ends_on: day(2), timezone: "UTC" });
    registerForShow(a.id, show.id, "A12");
    registerForShow(b.id, show.id, "B07");
    threeWay();
    const l = agreed();
    act();
    expect(getDb().prepare("SELECT status FROM loops WHERE id = ?").get(l.id)).toEqual({ status: "off" });
    // The other hold the loop made is released, and the card can be found again.
    expect(getCaseEntry(showCard(b, umbreon))!.status).toBe("available");
    expect(listForRequester(fan.id)[0].status).toBe("declined");
    for (const who of [fan, a, b]) expect(alerts(who)[0]).toMatch(text);
    expect(alerts(fan)[0]).toMatch(/Your Typhlosion is no longer promised/);
  });

  it("breaks when a hold it made is ended by either side, and a pending request from a stranger does not matter", () => {
    threeWay();
    const l = agreed();
    requestReservation(org.id, showCard(a, gengar));
    expect(getLoop(fan.id, l.id!).status).toBe("agreed");
    cancelReservation(fan.id, listForRequester(fan.id)[0].id);
    expect(getLoop(a.id, l.id!).ended_text).toMatch(/Umbreon is no longer held for this trade/);
    expect(listForRequester(b.id)[0].status).toBe("declined");
    // A card came back: it may be suggested again.
    expect(loopBoard(fan.id, show.id).found).toHaveLength(1);
    const again = agreed();
    declineReservation(a.id, listForVendor(a.id, { status: "confirmed" })[0].id);
    expect(getLoop(b.id, again.id!).status).toBe("off");
  });

  it("runs out of time, on reading, and tells whoever was waiting", () => {
    threeWay();
    const l = start();
    vi.useFakeTimers({ now: Date.now() + 3 * 3600_000 + 1000, toFake: ["Date"] });
    try {
      expect(loopsWaitingCount(a.id)).toBe(0);
      expect(acceptLoop(a.id, l.id!)).toMatchObject({ status: "off", ended_text: "A three-way trade at Big Show ran out of time before everyone answered. Nothing was held." });
      expect(alerts(fan)[0]).toMatch(/ran out of time/);
      expect(listForVendor(a.id)).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says who stopped it once everybody knows each other", () => {
    threeWay();
    const l = agreed();
    leaveLoop(fan.id, l.id!);
    expect(alerts(a)[0]).toMatch(/^Casey stopped your three-way trade at Big Show\. Your Gengar is no longer promised\.$/);
    expect(getCaseEntry(showCard(a, gengar))!.status).toBe("available");
    expect(leaveLoop(b.id, l.id!).status).toBe("off");
  });

  it("does not let a failure half way leave cards held", () => {
    threeWay();
    const l = start();
    acceptLoop(a.id, l.id!);
    getDb().exec("CREATE TRIGGER boom BEFORE UPDATE OF status ON loops WHEN new.status = 'agreed' BEGIN SELECT RAISE(ABORT, 'boom'); END");
    expect(() => acceptLoop(b.id, l.id!)).toThrow(/boom/);
    getDb().exec("DROP TRIGGER boom");
    expect(getCaseEntry(showCard(a, gengar))!.status).toBe("available");
    expect(getLoop(b.id, l.id!)).toMatchObject({ status: "open", mine: false, yes: 2 });
    expect(acceptLoop(b.id, l.id!).status).toBe("agreed");
  });
});

describe("at the table", () => {
  it("'back in the box' on the last day leaves an agreed loop standing", () => {
    getDb().prepare("UPDATE shows SET ends_on = ? WHERE id = ?").run(day(0), show.id);
    threeWay();
    const l = agreed();
    const tick = (d: PackDo, clock: number) => applyPackTicks(b.id, show.id, [{ cardId: umbreon, do: d, device: "d", clock, ageMs: 0 }]);
    const status = () => getLoop(fan.id, l.id!).status;
    tick("back", 1);
    expect([getCaseEntry(showCard(b, umbreon))!.location, status()]).toEqual(["off_site", "agreed"]);
    tick("unback", 2);
    expect([getCaseEntry(showCard(b, umbreon))!.location, status()]).toEqual(["on_floor", "agreed"]);
    tick("back", 3);
    for (const who of [fan, a]) finishLoop(who.id, l.id!);
    expect(finishLoop(b.id, l.id!).status).toBe("done");
  });
  it("but leaving the card at home still ends it", () => {
    getDb().prepare("UPDATE shows SET ends_on = ? WHERE id = ?").run(day(0), show.id);
    threeWay();
    const l = agreed();
    for (const [i, d] of (["back", "home"] as const).entries()) applyPackTicks(b.id, show.id, [{ cardId: umbreon, do: d, device: "d", clock: i, ageMs: 0 }]);
    expect(getLoop(fan.id, l.id!).status).toBe("off");
  });

  it("takes the attendee's card out of a case they have at another show, and tells who had it on hold there", () => {
    threeWay();
    const next = createShow(org.id, { name: "Next Show", starts_on: day(20), ends_on: day(20), timezone: "UTC" });
    registerForShow(fan.id, next.id, "C3");
    addCardsToCase(fan.id, next.id, [typhlosion]);
    const l = agreed();
    const sc = showCard(fan, typhlosion, next);
    confirmReservation(fan.id, requestReservation(org.id, sc).id);
    expect(getLoop(fan.id, l.id!).status).toBe("agreed");
    finishLoop(a.id, l.id!);
    expect(getCaseEntry(sc)!.status).toBe("reserved"); // only another person has said so
    finishLoop(fan.id, l.id!);
    expect(getCaseEntry(sc)!.status).toBe("traded");
    expect(listNotifications(org.id)[0].text).toMatch(/It has been traded, so your hold has ended/);
  });

  it("is in the line on top of every page once the last yes is in, with the tick, until OK or its end", () => {
    threeWay();
    const l = start();
    expect(newsOf(fan.id)).toMatchObject({ holds: [], waits: true });
    acceptLoop(a.id, l.id!); acceptLoop(b.id, l.id!);
    expect([fan, a, b].map((u) => newsOf(u.id).holds.flatMap((h) => signsOf(h.text)))).toEqual([[{ yes: true, label: "Trade agreed", card: "Umbreon, booth B07" }], [{ yes: true, label: "Trade agreed", card: "Typhlosion, booth B07" }], []]);
    leaveLoop(b.id, l.id!);
    expect(newsOf(fan.id).holds).toEqual([]);
  });
  it("says that somebody needs a table, and that it would go round only when it would", () => {
    const [x, y] = [makeUser("Bea"), makeUser("Carl")];
    typhlosion = card(fan, "Typhlosion", 200); gengar = card(x, "Gengar", 210); umbreon = card(y, "Umbreon", 220);
    createWant(fan.id, { query: "umbreon" }); createWant(x.id, { query: "typhlosion" });
    for (const [u, c] of [[fan, typhlosion], [x, gengar], [y, umbreon]] as const) saveLoopOffers(u.id, show.id, [c]);
    expect(loopBoard(fan.id, show.id)).toMatchObject({ found: [], hint: null });
    expect(loopBoard(fan.id, show.id).needsTable).toBeUndefined();
    createWant(y.id, { query: "gengar" });
    for (const u of [fan, x, y]) expect(loopBoard(u.id, show.id)).toMatchObject({ found: [], needsTable: true });
    registerForShow(y.id, show.id, "C1");
    addCardsToCase(y.id, show.id, [umbreon]);
    expect(loopBoard(fan.id, show.id).found).toHaveLength(1);
    expect(loopBoard(fan.id, show.id).needsTable).toBeUndefined();
  });
  it("marks each card traded once, when its own giver says so", () => {
    threeWay();
    const l = start();
    expect(() => finishLoop(a.id, l.id!)).toThrow(/said yes/);
    acceptLoop(a.id, l.id!);
    acceptLoop(b.id, l.id!);
    expect([finishLoop(a.id, l.id!).status, finishLoop(a.id, l.id!).status]).toEqual(["agreed", "agreed"]);
    // One has said it: nobody else's card has moved, and both are asked.
    expect([gengar, umbreon].map((c, i) => getCaseEntry(showCard([a, b][i], c))!.status)).toEqual(["traded", "reserved"]);
    expect(unavailableCollectionCards([typhlosion]).get(typhlosion)).toBe("is promised in a three-way trade");
    expect(wentOf(fan.id, [typhlosion]).get(typhlosion)?.as ?? null).toBeNull();
    expect([fan, a, b].map((p) => dealCards(p.id).map((d) => d.name))).toEqual([[], [], ["Gengar"]]);
    expect([fan, b].map((p) => newsOf(p.id).holds[0]?.text)).toEqual(Array(2).fill("Vintage Vault says you swapped the cards of your three-way trade at Big Show. Is that right?"));
    expect(getLoop(a.id, l.id!)).toMatchObject({ can_finish: false, says: "", left: expect.arrayContaining(["Casey", "Paldea Pulls"]) });
    const said = (u: User) => loopsTheySaid(u.id, show).map((x) => x.who).sort();
    expect([said(a), said(fan)]).toEqual([["Casey", "Paldea Pulls"], []]);
    expect(getLoop(fan.id, l.id!)).toMatchObject({ can_finish: true, says: "Vintage Vault" });
    expect([loopsWaitingCount(fan.id, show.id), loopsWaitingCount(a.id, show.id)]).toEqual([1, 0]);
    expect(() => leaveLoop(a.id, l.id!)).toThrow(/You have said/);
    expect([finishLoop(b.id, l.id!).status, finishLoop(fan.id, l.id!).status]).toEqual(["agreed", "done"]);
    expect([fan, a, b].map((p) => dealCards(p.id).map((d) => d.name))).toEqual([["Umbreon"], ["Typhlosion"], ["Gengar"]]);
    expect(newsOf(fan.id).holds.filter((h) => /Is that right/.test(h.text))).toEqual([]);
    for (const [v, c] of [[a, gengar], [b, umbreon]] as const) expect(getCaseEntry(showCard(v, c))!.status).toBe("traded");
    expect(listForRequester(fan.id)[0].status).toBe("completed");
    expect(alerts(a)[0]).toMatch(/you got Typhlosion\. Your Gengar is marked traded/);
    expect(() => leaveLoop(fan.id, l.id!)).toThrow(/already done/);
    // The card went, so it cannot be offered again until its owner touches it.
    expect(loopOptions(fan.id, show.id)[0]).toMatchObject({ marked: false, unavailable: "has been traded" });
  });
  it("ends when somebody says that it did not happen: their card never moved, and whoever had said yes is told how to have theirs back", () => {
    threeWay();
    const l = agreed();
    finishLoop(fan.id, l.id!);
    expect(dealCards(a.id).map((d) => d.name)).toEqual(["Typhlosion"]);
    expect(leaveLoop(b.id, l.id!).status).toBe("off");
    expect([gengar, umbreon].map((c, i) => getCaseEntry(showCard([a, b][i], c))!.status)).toEqual(["available", "available"]);
    expect(alerts(fan)[0]).toBe("Paldea Pulls says you did not swap Typhlosion and the other cards of your three-way trade at Big Show. See what to do now.");
    expect(alerts(a)[0]).toMatch(/^Paldea Pulls says you did not swap Gengar and /);
    // What they said about their own card stands until they take it back, and then nobody can take the card.
    notSold(fan.id, typhlosion);
    expect([dealCards(a.id), unavailableCollectionCards([typhlosion]).size, newsOf(a.id).holds.filter((h) => !h.apart)]).toEqual([[], 0, []]);
  });
  it("stays as it is for whoever does not answer, and takes no one back to the table who has", () => {
    threeWay();
    const l = agreed();
    finishLoop(fan.id, l.id!);
    const walk = getWalk(fan.id, show.id);
    expect([...walk.stops.flatMap((s) => s.items.map((i) => i.reason)), ...walk.aside.map((x) => x.title)].filter((x) => /loop|held|three-way/i.test(x))).toEqual([]);
    getDb().prepare("UPDATE loops SET updated_at = '2020-01-01T00:00:00.000Z'").run();
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-9), day(-8), show.id);
    expect(getLoop(b.id, l.id!)).toMatchObject({ status: "agreed", can_finish: true });
    expect(getCaseEntry(showCard(b, umbreon))!.status).not.toBe("traded");
  });

  it("accepts a card already marked traded on the reservations page", () => {
    threeWay();
    const l = agreed();
    completeReservation(a.id, listForVendor(a.id)[0].id, "traded");
    expect(getLoop(fan.id, l.id!).status).toBe("agreed");
    expect(finishLoop(b.id, l.id!).status).toBe("agreed");
    expect(finishLoop(fan.id, l.id!).status).toBe("done");
    expect(getCaseEntry(showCard(b, umbreon))!.status).toBe("traded");
  });

  it("is one stop on the walk, at the booth where everyone meets, and in the packing list", () => {
    threeWay();
    agreed();
    const walk = getWalk(fan.id, show.id);
    const stops = [...walk.stops.map((s) => s.booth)];
    if (walk.stops.length) {
      expect(stops).toEqual(["B07"]);
      expect(walk.stops[0].items[0]).toMatchObject({ reason: "loop", title: "Three-way trade: bring your Typhlosion" });
      expect(walk.stops[0].items[0].ask).toMatch(/^Meet Paldea Pulls and Vintage Vault here at .* You leave with Umbreon\.$/);
      expect(walk.bring).toEqual([{ name: "Typhlosion", vendor_name: "Paldea Pulls", booth: "B07", sure: true }]);
    } else expect(walk.aside[0].title).toBe("Three-way trade: bring your Typhlosion"); // agreed late in the day, for tomorrow
    // The host has nowhere to go. The other vendor walks over with the Gengar.
    expect(getWalk(b.id, show.id).stops).toEqual([]);
    expect(walkOverview(a.id, show.id).booths).toBe(walk.stops.length);
    const item = packList(a.id, show.id).items.find((i) => i.card_id === gengar)!;
    expect(item).toMatchObject({ group: "must", reasons: ["Three-way trade: it goes to Paldea Pulls"] });
  });
});

describe("alerts about new loops", () => {
  it("tells the people a new card closes a good loop for, once a day", () => {
    threeWay(); // the fan marking the Typhlosion closed it
    for (const who of [fan, a, b]) expect(alerts(who)).toHaveLength(1);
    expect(alerts(b)[0]).toBe("A three-way trade has opened up for you at Big Show: you give your Umbreon, you get Gengar. See if you like it.");
    addCardsToCase(b.id, show.id, [card(b, "Umbreon", 205)]);
    expect(alerts(b)).toHaveLength(1);
  });
  it("says nothing about a lopsided one or one with an unknown value", () => {
    threeWay();
    getDb().prepare("DELETE FROM notifications").run();
    saveLoopOffers(fan.id, show.id, []);
    saveLoopOffers(fan.id, show.id, [card(fan, "Typhlosion", 0), card(fan, "Typhlosion", 120)]);
    expect(loopBoard(fan.id, show.id).found.length).toBeGreaterThan(0);
    expect(alerts(b)).toEqual([]);
  });
});

describe("loop-find", () => {
  it("has one key for a loop, whoever looks at it", () => {
    expect(loopKey([7, 3, 9])).toBe("3.9.7");
    expect(loopKey([9, 7, 3])).toBe("3.9.7");
    expect(loopKey([3, 7, 9])).toBe("3.7.9");
    expect(parseLoopKey("3.9.7")).toEqual([3, 9, 7]);
    for (const bad of ["9.7.3", "3", "3.3", "3.9.7.8", "3.-9", "a.b"]) expect(parseLoopKey(bad), bad).toBeNull();
  });
  it("scores even over lopsided and known over unknown", () => {
    expect(scoreLoop([100, 100, 100])).toBeGreaterThan(scoreLoop([100, 130, 100]));
    expect(scoreLoop([100, 130, 100])).toBeGreaterThan(scoreLoop([100, null, 100]));
    expect(scoreLoop([100, 1000])).toBe(0);
  });
  it("stays fast when half the hall wants everything", () => {
    const names = Array.from({ length: 200 }, (_, i) => `name${i}`);
    const cards: LoopCard[] = Array.from({ length: 6000 }, (_, i) => ({
      card_id: i + 1, show_card_id: i + 1, owner_id: 1 + (i % 150), grader: "", grade: "", text: ` ${names[(i * 7) % 200]} set${i % 40} ${i % 100} `,
    }));
    const wants = Array.from({ length: 6000 }, (_, i) => ({
      id: i, user_id: 1 + (i % 300), query: names[(i * 13) % 200], form: "any" as const, min_grade: null, show_id: null, paused: 0, note: "", copies: 1, game: "", created_at: "", updated_at: "",
    }));
    const t = performance.now();
    const found = findLoops({
      viewer: 1, gives: cards.filter((c) => c.owner_id === 1), pool: cards, wants, vendors: new Set(cards.map((c) => c.owner_id)), passes: new Set(), hidden: new Set(),
      values: (ids) => Object.fromEntries(ids.map((id) => [id, { cents: 1000 + ((id * 7919) % 50_000) }])),
    });
    const ms = performance.now() - t;
    expect(found).toHaveLength(6);
    expect(ms).toBeLessThan(1500);
  });
});
