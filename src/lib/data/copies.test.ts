// Several copies of one card, and one of them goes: src/lib/data/copies.ts.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Card, Show, User } from "@/lib/types";
import * as D from "./index";
import { freshDb, imported, makeUser } from "./testkit";

let vendor: User, fan: User, other: User, show: Show, reg: number, card: Card, line: number;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const entries = () => D.getCase(reg);
const left = () => D.getCard(card.id)!.quantity;
const status = () => D.getCaseEntry(line)!.status;
const copies = () => entries().filter((e) => e.copy_of === card.id);
const count = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const ask = (u: User) => D.requestReservation(u.id, line).id;
const hold = (u: User) => D.confirmReservation(vendor.id, ask(u)).id;
const statusOf = (r: number) => D.getReservation(r)!.status;

beforeEach(() => {
  freshDb();
  vendor = makeUser("Marcus"); fan = makeUser("Casey"); other = makeUser("Yuri");
  show = D.createShow(vendor.id, { name: "Hall", starts_on: day(0), ends_on: day(1), timezone: "UTC" });
  reg = D.registerForShow(vendor.id, show.id, "A1").id;
  card = D.createCard(vendor.id, { name: "Haliburton", category: "Basketball", set_name: "Prizm", grader: "PSA", grade: "10", quantity: 5, intent: "sale_or_trade" });
  D.addCardsToCase(vendor.id, show.id, [card.id]);
  line = entries()[0].show_card_id;
});

describe("one of five is sold", () => {
  it("leaves four, on show for everybody, and Undo makes five again", () => {
    const went = D.setStatus(vendor.id, line, "sold");
    expect([left(), status(), went.status]).toEqual([4, "available", "sold"]);
    expect(D.listMyCards(vendor.id).map((c) => [c.id, c.quantity])).toEqual([[card.id, 4]]);
    // Visitors: the hall, the vendor's page, the counts. One line, and it is there to be had.
    expect(D.searchShow(show.id, { q: "haliburton" }).map((e) => [e.show_card_id, e.status, e.quantity])).toEqual([[line, "available", 4]]);
    expect(D.getVendorCase(reg)!.entries.map((e) => e.show_card_id)).toEqual([line]);
    expect([D.getVendor(reg)!.card_count, D.listMyShows(vendor.id)[0].card_count, D.countMyCards(vendor.id)]).toEqual([1, 1, 1]);
    // The vendor: the line, and the one that went.
    expect(entries().map((e) => [e.status, e.quantity])).toEqual([["available", 4], ["sold", 0]]);
    expect(D.showRecap(vendor.id, show.id)).toMatchObject({ sold: 1, gone: [{ card: { name: "Haliburton" } }] });
    expect(D.setStatus(vendor.id, went.id, "available").id).toBe(line);
    expect([left(), status(), entries().length, count("cards")]).toEqual([5, "available", 1, 1]);
    expect(D.showRecap(vendor.id, show.id).sold).toBe(0);
  });
  it("one after the other until the last one: then the line is sold", () => {
    for (const n of [4, 3, 2, 1]) { D.setStatus(vendor.id, line, n % 2 ? "sold" : "traded"); expect([left(), status()]).toEqual([n, "available"]); }
    D.setStatus(vendor.id, line, "sold");
    expect([left(), status()]).toEqual([1, "sold"]);
    expect(D.showRecap(vendor.id, show.id)).toMatchObject({ sold: 3, traded: 2 });
    expect(D.searchShow(show.id, { status: "available" })).toEqual([]);
    // The last one back, and then an earlier one.
    D.setStatus(vendor.id, line, "available");
    expect([left(), status()]).toEqual([1, "available"]);
    D.setStatus(vendor.id, copies()[0].show_card_id, "available");
    expect(left()).toBe(2);
  });
  it("back after the last one went too: a line of its own", () => {
    D.updateCard(vendor.id, card.id, { quantity: 2 });
    const first = D.setStatus(vendor.id, line, "sold");
    D.setStatus(vendor.id, line, "sold");
    expect(D.setStatus(vendor.id, first.id, "available").id).toBe(first.id);
    expect([status(), D.getCaseEntry(first.id)!.status, D.getCaseEntry(first.id)!.quantity]).toEqual(["sold", "available", 1]);
    expect(D.searchShow(show.id, { status: "available" }).map((e) => e.show_card_id)).toEqual([first.id]);
    expect(D.listMyCards(vendor.id).map((c) => c.quantity)).toEqual([1, 1]);
    // Deleting the line that was sold does not take it along.
    D.deleteCard(vendor.id, card.id);
    expect(D.getCaseEntry(first.id)!.status).toBe("available");
  });
  it("is one row in every case it is in, and one fewer in each of them", () => {
    const next = D.createShow(vendor.id, { name: "Next", starts_on: day(9), ends_on: day(9), timezone: "UTC" }), there = D.registerForShow(vendor.id, next.id, "B2").id;
    D.addCardsToCase(vendor.id, next.id, [card.id]);
    D.setStatus(vendor.id, line, "sold");
    expect(D.getCase(there).map((e) => [e.status, e.quantity])).toEqual([["available", 4]]);
  });
  it("was taken out of the case since: Undo puts the line back", () => {
    const went = D.setStatus(vendor.id, line, "sold");
    D.removeFromCase(vendor.id, line);
    D.setStatus(vendor.id, went.id, "available");
    expect(entries().map((e) => [e.id, e.status, e.quantity])).toEqual([[card.id, "available", 5]]);
  });
});

it("a single card is as it always was: not one row more", () => {
  const one = D.createCard(vendor.id, { name: "Single" });
  D.addCardsToCase(vendor.id, show.id, [one.id]);
  const sc = entries().find((e) => e.id === one.id)!.show_card_id, before = [count("cards"), count("show_cards")];
  expect(D.setStatus(vendor.id, sc, "sold")).toMatchObject({ id: sc, status: "sold" });
  expect([count("cards"), count("show_cards")]).toEqual(before);
  expect(D.setStatus(vendor.id, sc, "available")).toMatchObject({ id: sc, status: "available" });
  expect([D.getCard(one.id)!.quantity, ...[count("cards"), count("show_cards")]]).toEqual([1, ...before]);
});

describe("two phones at the same time", () => {
  it("the second tap on what the first one sold is asked about, and one more is one more", () => {
    D.setStatus(vendor.id, line, "sold", undefined, false, 5);
    expect(() => D.setStatus(vendor.id, line, "sold", undefined, false, 5)).toThrow(/changed on another phone just now: there are 4 left/);
    expect(left()).toBe(4);
    D.setStatus(vendor.id, line, "sold", undefined, false, 4);
    expect(left()).toBe(3);
    D.updateCard(vendor.id, card.id, { quantity: 1 });
    expect(() => D.setStatus(vendor.id, line, "sold", undefined, false, 2)).toThrow(/there is 1 left/);
  });
  it("the packing list and the scanner: sent twice is once, and each tap is one copy", () => {
    const tick = (what: "sold" | "unsold", clock: number, n?: number, device = "a") => ({ cardId: card.id, do: what, device, clock, ageMs: 0, n });
    const both = [tick("sold", 1, 5), tick("sold", 2, 4)];
    expect(D.applyPackTicks(vendor.id, show.id, both).map((r) => r.outcome)).toEqual(["saved", "saved"]);
    expect(D.applyPackTicks(vendor.id, show.id, both).map((r) => r.outcome)).toEqual(["saved", "saved"]);
    expect(left()).toBe(3);
    expect(D.applyPackTicks(vendor.id, show.id, [tick("sold", 1, 5, "b")])[0].outcome).toBe("failed");
    expect(D.packList(vendor.id, show.id)).toMatchObject({ sold: 2, items: [{ copies: 3, went: { n: 2 }, status: "available" }] });
    D.applyPackTicks(vendor.id, show.id, [tick("unsold", 3)]);
    expect([left(), copies().length]).toEqual([4, 1]);
    const r = hold(fan);
    expect(D.applyPackTicks(vendor.id, show.id, [{ ...tick("sold", 4, 4), held: true }])[0].outcome).toBe("saved");
    expect([left(), statusOf(r)]).toEqual([3, "completed"]);
    const back = [tick("unsold", 5, 3)];
    D.applyPackTicks(vendor.id, show.id, back); D.applyPackTicks(vendor.id, show.id, back);
    expect(left()).toBe(4);
  });
});

describe("a hold is for one copy", () => {
  it("others still see the card, until every copy is held", () => {
    D.updateCard(vendor.id, card.id, { quantity: 2 });
    const mine = hold(fan);
    expect(status()).toBe("available");
    const second = hold(other);
    expect(status()).toBe("reserved");
    D.cancelReservation(other.id, second);
    expect([status(), statusOf(mine)]).toEqual(["available", "confirmed"]);
    hold(other);
    D.declineReservation(vendor.id, mine);
    expect(status()).toBe("available");
  });
  it("stands when another copy goes, and a request does too", () => {
    const held = hold(fan), asked = ask(other);
    D.setStatus(vendor.id, line, "sold");
    expect([statusOf(held), statusOf(asked), status(), left()]).toEqual(["confirmed", "pending", "available", 4]);
  });
  it("ends when there is no copy left for it: the newest first", () => {
    D.updateCard(vendor.id, card.id, { quantity: 2 });
    const a = hold(fan), b = hold(other);
    D.setStatus(vendor.id, line, "sold");
    expect([statusOf(a), statusOf(b), status()]).toEqual(["confirmed", "completed", "reserved"]);
  });
  it("whoever had it on hold bought it: their copy goes, and Undo makes it a hold again", () => {
    const r = hold(fan), theirs = hold(other);
    const done = D.completeReservation(vendor.id, r, "sold");
    expect(done).toMatchObject({ show_card_id: copies()[0].show_card_id, status: "completed", outcome: "sold" });
    expect([left(), statusOf(theirs)]).toEqual([4, "confirmed"]);
    expect(D.dealCards(fan.id)).toMatchObject([{ kind: "reservation", card_id: null }]);
    D.setStatus(vendor.id, done.show_card_id, "available");
    expect(D.getReservation(r)).toMatchObject({ show_card_id: line, status: "confirmed", outcome: "" });
    expect([left(), D.dealCards(fan.id)]).toEqual([5, []]);
  });
  it("came and did not buy: free again", () => {
    D.updateCard(vendor.id, card.id, { quantity: 2 });
    hold(other);
    D.completeReservation(vendor.id, hold(fan), "available");
    expect([status(), left()]).toEqual(["available", 2]);
  });
  it("put aside by hand it stays so while others come and go; fewer copies can all be held", () => {
    D.setStatus(vendor.id, line, "reserved");
    D.declineReservation(vendor.id, hold(fan));
    expect([status(), aside()]).toEqual(["available", 1]);
    D.updateCard(vendor.id, card.id, { quantity: 1 });
    expect(status()).toBe("reserved");
    D.updateCard(vendor.id, card.id, { quantity: 3 });
    expect([status(), aside()]).toEqual(["available", 1]);
    D.setAside(vendor.id, line, 0);
    hold(fan);
    D.updateCard(vendor.id, card.id, { quantity: 1 });
    expect(status()).toBe("reserved");
    D.updateCard(vendor.id, card.id, { quantity: 3 });
    expect(status()).toBe("available");
  });
});

const aside = () => entries().find((e) => e.show_card_id === line)!.held;
/** What the vendor's row says: how many copies, and how many of them are on hold. */
const reads = () => { const e = entries().find((x) => x.show_card_id === line)!; return [e.quantity, e.held! + holds()]; };
const holds = () => (getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE show_card_id = ? AND status = 'confirmed'").get(line) as { n: number }).n;
/** What a customer finds in the search. */
const seen = () => D.searchShow(show.id, { q: "haliburton" }).map((e) => e.status);

describe("eight copies, and some are on hold", () => {
  const byHand = () => void D.setAside(vendor.id, line, aside()! + 1);
  const byAsking = () => void hold(makeUser(`Asker ${Math.random()}`));
  beforeEach(() => { D.updateCard(vendor.id, card.id, { quantity: 8 }); });
  for (const [how, put] of [["from the button", [byHand]], ["from a request", [byAsking]], ["both", [byHand, byAsking]]] as const) {
    it(`one, one sold to somebody else, all, and only the held one left: ${how}`, () => {
      put[0]();
      expect([reads(), status(), seen()]).toEqual([[8, 1], "available", ["available"]]);
      const went = D.setStatus(vendor.id, line, "sold");
      expect([reads(), status(), seen()]).toEqual([[7, 1], "available", ["available"]]);
      // Undo brings the copy back, and the hold is as it was.
      D.setStatus(vendor.id, went.id, "available");
      expect([reads(), status()]).toEqual([[8, 1], "available"]);
      for (let i = 1; i < 8; i++) put[i % put.length]();
      expect([reads(), status(), seen()]).toEqual([[8, 8], "reserved", ["reserved"]]);
      expect(() => D.setAside(vendor.id, line, aside()! + 1)).toThrow(/on hold already/);
    });
    it(`seven sold, and the held one is left: ${how}`, () => {
      put[0]();
      for (let i = 0; i < 7; i++) D.setStatus(vendor.id, line, "sold");
      expect([reads()[0], status(), seen()]).toEqual([1, "reserved", ["reserved"]]);
    });
  }
  it("the held one goes, and Undo puts it aside again", () => {
    D.setAside(vendor.id, line, 2);
    const went = D.setStatus(vendor.id, line, "sold", undefined, false, 8, true);
    expect(reads()).toEqual([7, 1]);
    D.setStatus(vendor.id, went.id, "available");
    expect(reads()).toEqual([8, 2]);
  });
  it("packing up and the scanner: the one put aside or another one, and both say how many are", () => {
    D.setAside(vendor.id, line, 2);
    const tap = (clock: number, held?: "aside") => D.applyPackTicks(vendor.id, show.id, [{ cardId: card.id, do: "sold", device: "phone", clock, ageMs: 0, n: left(), held }])[0].outcome;
    expect(D.packList(vendor.id, show.id).items[0]).toMatchObject({ copies: 8, aside: 2, reasons: ["You put 2 aside"] });
    expect([tap(1), reads(), tap(2, "aside"), reads()]).toEqual(["saved", [7, 2], "saved", [6, 1]]);
    expect(D.packList(vendor.id, show.id).items[0]).toMatchObject({ copies: 6, aside: 1 });
  });
  it("across the table: a free copy goes first, and what is held for somebody else stays", () => {
    D.createWant(fan.id, { query: D.getCard(card.id)!.name });
    const list = D.showTable(fan.id, reg, { booth: [line], bag: [] });
    D.setAside(vendor.id, line, 7);
    const r = hold(other);
    expect(() => D.sellAtTable(vendor.id, list, line)).toThrow("someone else");
    expect(() => D.holdAtTable(vendor.id, list, line)).toThrow("someone else");
    D.cancelReservation(other.id, r);
    D.setAside(vendor.id, line, 2);
    D.holdAtTable(vendor.id, list, line);
    expect(reads()).toEqual([8, 3]);
    D.sellAtTable(vendor.id, list, line);
    expect(reads()).toEqual([7, 2]);
  });
  it("across the table: when the vendor put all of them aside, theirs to sell, as with a single card", () => {
    D.createWant(fan.id, { query: D.getCard(card.id)!.name });
    const list = D.showTable(fan.id, reg, { booth: [line], bag: [] });
    D.setAside(vendor.id, line, 8);
    D.holdAtTable(vendor.id, list, line);
    expect([reads(), aside()]).toEqual([[8, 8], 7]);
    D.sellAtTable(vendor.id, list, line);
    expect([reads(), status()]).toEqual([[7, 7], "reserved"]);
  });
  it("there are never more on hold than there are: a yes when all are put aside, and fewer copies in My cards", () => {
    D.setAside(vendor.id, line, 8);
    const r = hold(fan);
    expect([reads(), aside(), status()]).toEqual([[8, 8], 7, "reserved"]);
    D.cancelReservation(fan.id, r);
    expect([reads(), status()]).toEqual([[8, 7], "available"]);
    D.updateCard(vendor.id, card.id, { quantity: 3 });
    expect([reads(), status()]).toEqual([[3, 3], "reserved"]);
  });
  it("a visitor's own pages do not carry how many are put aside", () => {
    D.setAside(vendor.id, line, 2);
    D.addToWalk(fan.id, line);
    expect(D.getCaseEntry(line)).not.toHaveProperty("held");
    expect(JSON.stringify(D.getWalk(fan.id, show.id))).not.toMatch(/"held"/);
    expect(D.asideOf(line)).toBe(2);
  });
  it("one put aside is let go, and the others stay", () => {
    D.setAside(vendor.id, line, 2); byAsking();
    D.setAside(vendor.id, line, 1);
    expect(reads()).toEqual([8, 2]);
    expect(() => D.setAside(other.id, line, 0)).toThrow();
  });
  it("a card there is one of is on hold or not, as ever", () => {
    D.updateCard(vendor.id, card.id, { quantity: 1 });
    D.setStatus(vendor.id, line, "reserved");
    expect(status()).toBe("reserved");
    expect(() => D.setAside(vendor.id, line, 1)).toThrow(/only one copy/);
    D.setStatus(vendor.id, line, "sold");
    D.setStatus(vendor.id, line, "available");
    expect([status(), left()]).toEqual(["available", 1]);
  });
});

describe("handing it to its buyer", () => {
  const code = (id: number) => { const d = D.handoverDesk(vendor.id, id); return d.state === "code" ? d.code : ""; };
  it("takes one copy, not two, and the way back works", () => {
    const went = D.setStatus(vendor.id, line, "sold").id;
    const got = D.takeByCode(fan.id, code(went));
    expect(got).toMatchObject({ ok: true });
    expect([left(), D.countMyCards(vendor.id), D.countMyCards(fan.id)]).toEqual([4, 1, 1]);
    expect(D.handoverDesk(vendor.id, went)).toMatchObject({ state: "done", left: 4 });
    expect(() => D.setStatus(vendor.id, went, "available")).toThrow(/buyer/);
    expect(D.getPassport(got.ok ? got.card_id : 0)!.pages.map((p) => p.kind)).toEqual(["show", "move"]);
    D.giveBack(fan.id, got.ok ? got.card_id : 0);
    expect([left(), copies().length, D.countMyCards(fan.id)]).toEqual([5, 0, 0]);
    expect(D.listNotifications(vendor.id).find((n) => n.kind === "handover")!.href).toBe(`/cards/${card.id}`);
  });
  it("two sales, two buyers, each their own code", () => {
    const a = D.setStatus(vendor.id, line, "sold").id, b = D.setStatus(vendor.id, line, "sold").id, ca = code(a), cb = code(b);
    expect([D.takeByCode(fan.id, ca), D.takeByCode(other.id, cb)]).toMatchObject([{ ok: true }, { ok: true }]);
    expect([left(), D.countMyCards(fan.id), D.countMyCards(other.id)]).toEqual([3, 1, 1]);
  });
  it("I have it again: back in the line", () => {
    const went = D.setStatus(vendor.id, line, "sold").id;
    D.takeByCode(fan.id, code(went));
    const h = (getDb().prepare("SELECT id FROM handovers").get() as { id: number }).id;
    expect(D.haveItAgain(vendor.id, h)).toEqual({ card_id: card.id });
    expect([left(), copies().length]).toEqual([5, 0]);
  });
});

describe("trades, lots and the table", () => {
  it("a trade takes one copy, by the hold or without it", () => {
    for (const drop of [false, true]) {
      const mine = D.createCard(fan.id, { name: "Luka", category: "Basketball", intent: "for_trade" }), n = left();
      const t = D.proposeTrade(fan.id, { attendeeCards: [mine.id], vendorCards: [line], note: "" }).id;
      D.acceptTrade(vendor.id, t);
      if (drop) D.declineReservation(vendor.id, (getDb().prepare("SELECT MAX(id) AS id FROM reservations").get() as { id: number }).id);
      D.completeTrade(vendor.id, t);
      expect([left(), status()]).toEqual([n - 1, "available"]);
      const deal = D.dealCards(fan.id).find((d) => d.ref === t)!;
      expect(D.claimDeal(fan.id, deal.deal).fresh).toBe(true);
      expect(D.claimDeal(fan.id, deal.deal).fresh).toBe(false);
      expect(left()).toBe(n - 1);
    }
  });
  it("a lot is sold with one of them", () => {
    const more = ["A", "B"].map((name) => D.createCard(vendor.id, { name, category: "Basketball" }).id);
    D.addCardsToCase(vendor.id, show.id, more);
    const ids = entries().map((e) => e.show_card_id);
    const lot = D.makeLot(vendor.id, show.id, { name: "Together", showCardIds: ids });
    expect(() => D.setStatus(vendor.id, line, "sold")).toThrow();
    D.sellLot(vendor.id, lot, "other");
    expect([left(), status()]).toEqual([4, "available"]);
    expect(D.showRecap(vendor.id, show.id).sold).toBe(3);
    D.setStatus(vendor.id, line, "sold");
    expect(left()).toBe(3);
  });
  it("a helper sells one, twice sent is once, and can take it back", () => {
    D.openHelp(vendor.id, show.id);
    D.joinHelp(fan.id, show.id, (getDb().prepare("SELECT code FROM table_helpers").get() as { code: string }).code);
    const help = D.helpDesk(fan.id, show.id)!.id, act = (a: "sold" | "back", ref: number, say = "", tap = "t1") => D.helpAct(fan.id, { help, act: a, ref, say, sure: false, tap, ageMs: 0 });
    act("sold", line, "5"); act("sold", line, "5");
    expect(left()).toBe(4);
    expect(() => act("sold", line, "5", "t2")).toThrow(/there are 4 left/);
    act("sold", line, "4", "t3");
    const desk = D.helpDesk(fan.id, show.id)!;
    expect(desk.done.map((d) => [d.did, d.mine])).toEqual([["sold", true], ["sold", true]]);
    expect(desk.cards.filter((c) => !c.copy).map((c) => [c.quantity, c.status])).toEqual([[3, "available"]]);
    act("back", desk.done[0].card);
    expect(left()).toBe(4);
    const r = hold(other);
    act("sold", line, "4", "t4");
    expect(statusOf(r)).toBe("confirmed");
    act("sold", line, "3 held", "t5");
    expect([statusOf(r), left()]).toEqual(["completed", 2]);
  });
});

describe("the other app does not know", () => {
  const file = (n: number) => [imported({ name: "Pikachu", quantity: n, dedupe_key: "p" })];
  const mine = () => D.listMyCards(vendor.id, { q: "pikachu" }).map((c) => c.quantity);
  beforeEach(() => {
    const [id] = D.saveImport(vendor.id, "collectr", file(5)).cardIds;
    D.addCardsToCase(vendor.id, show.id, [id]);
    D.setStatus(vendor.id, entries().find((e) => e.id === id)!.show_card_id, "sold");
  });
  it("the same file again does not bring the sold copy back", () => {
    expect(mine()).toEqual([4]);
    expect(D.saveImport(vendor.id, "collectr", file(5))).toMatchObject({ created: 0, updated: 1 });
    expect(mine()).toEqual([4]);
  });
  it("the sold one keeps the value the app gave the line", () => {
    const [id] = D.saveImport(vendor.id, "collectr", [imported({ name: "Mew", quantity: 2, market_cents: 900, dedupe_key: "m" })]).cardIds;
    D.addCardsToCase(vendor.id, show.id, [id]);
    const went = D.setStatus(vendor.id, entries().find((e) => e.id === id)!.show_card_id, "sold");
    expect(D.marketValues([went.card_id])[went.card_id]).toMatchObject({ cents: 900, source: "import" });
  });
  it("a file that has caught up, as its owner says, is believed from then on, and new copies count", () => {
    D.saveImport(vendor.id, "collectr", file(4), "", false, "yes");
    expect(mine()).toEqual([4]);
    D.saveImport(vendor.id, "collectr", file(5));
    expect(mine()).toEqual([5]);
  });
  it("more than there were: bought since", () => {
    D.saveImport(vendor.id, "collectr", file(8));
    expect(mine()).toEqual([7]);
  });
  it("all of them sold and the last handed over: nothing comes back", () => {
    const at = () => entries().find((e) => e.name === "Pikachu" && !e.copy_of)!.show_card_id;
    for (let i = 0; i < 4; i++) D.setStatus(vendor.id, at(), "sold");
    const d = D.handoverDesk(vendor.id, at());
    D.takeByCode(fan.id, d.state === "code" ? d.code : "");
    expect(D.handedOverKeys(vendor.id, "collectr", file(5)).has("p")).toBe(true);
    expect(D.saveImport(vendor.id, "collectr", file(5))).toMatchObject({ created: 0 });
    expect(mine()).toEqual([]);
  });
});
