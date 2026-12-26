// "I need 4": asked, kept, taken and counted, by one vendor with six of a card. And from "I bought it" to My cards.
import { beforeEach, describe, expect, it } from "vitest";
import { reservationState } from "@/app/reservations/_lib/state";
import { getDb } from "@/lib/db";
import type { Card, Show, User } from "@/lib/types";
import * as D from "./index";
import { severalWanted } from "./hold-want";
import { stockFor } from "./reservations";
import { freshDb, makeUser } from "./testkit";

const TAP = "abcdefgh1234", TAP2 = "abcdefgh5678";
let vendor: User, judy: User, max: User, show: Show, reg: number, bolt: Card, slab: Card, line: number, slabLine: number;
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const lineOf = (card: number, at = reg) => D.getCase(at).find((e) => e.id === card)!.show_card_id;
const left = () => D.getCard(bolt.id)!.quantity;
const stockOf = (r: number) => stockFor(D.getReservation(r)!);
const ask = (u: User, copies?: number, on = line) => D.requestReservation(u.id, on, "", "", false, false, copies).id;
const keep = (r: number, copies?: number) => D.confirmReservation(vendor.id, r, false, copies);
const row = (r: number) => { const { status, asks, copies } = D.getReservation(r)!; return [status, asks, copies]; };
const need = (u = judy) => D.plainWants(u.id).map((w) => w.copies);
const mine = (u = judy) => D.listMyCards(u.id).map((c) => [c.name, c.quantity]);
const says = (r: number, side: "requester" | "vendor" = "requester") => reservationState(D.getReservation(r)!, side);
const count = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const news = (u: User) => D.listNotifications(u.id).map((x) => x.text).join("\n");

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vee"); judy = makeUser("Judy"); max = makeUser("Max");
  show = D.createShow(vendor.id, { name: "Hall", starts_on: day(0), ends_on: day(1), timezone: "UTC" });
  reg = D.registerForShow(vendor.id, show.id, "E15").id;
  bolt = D.createCard(vendor.id, { name: "Lightning Bolt", category: "Magic", set_name: "Alpha", card_number: "161", condition: "Near Mint", quantity: 6, intent: "sale_or_trade" });
  slab = D.createCard(vendor.id, { name: "Lugia", category: "Pokemon", set_name: "Neo Genesis", grader: "PSA", grade: "10", cert_number: "12345678", intent: "sale_or_trade" });
  D.addCardsToCase(vendor.id, show.id, [bolt.id, slab.id]);
  line = lineOf(bolt.id); slabLine = lineOf(slab.id);
});

describe("four of six", () => {
  it("the vendor reads 4 without a note; sold with 4 taken, 2 are left and the want is done", () => {
    D.createWant(judy.id, { query: "lightning bolt", copies: 4 });
    expect(D.copiesWanted(judy.id, line)).toBe(4);
    const r = ask(judy, 4);
    expect([D.listForVendor(vendor.id)[0].note, row(r), stockOf(r)]).toEqual(["", ["pending", 4, 4], { list: 6, free: 6, offer: 4 }]);
    expect(says(r, "vendor").detail).toBe("Judy wants 4 of this card.");
    keep(r, 4);
    expect([row(r), left(), need()]).toEqual([["confirmed", 4, 4], 6, [4]]);
    D.completeReservation(vendor.id, r, "sold", undefined, 4);
    expect([left(), D.getCaseEntry(line)!.status, need()]).toEqual([2, "available", []]);
    expect(D.plainWants(judy.id, true).map((w) => w.query)).toEqual(["lightning bolt"]);
    // Four cards are sold, in the recap as well.
    expect(D.showRecap(vendor.id, show.id).sold).toBe(4);
    expect(D.getCase(reg).filter((e) => e.status === "sold")).toHaveLength(4);
  });
  it("Undo brings all four back, with the hold and the want; one line of the list brings back one", () => {
    D.createWant(judy.id, { query: "lightning bolt", copies: 4 });
    const r = ask(judy, 4); keep(r, 4);
    D.completeReservation(vendor.id, r, "sold", undefined, 4);
    const head = D.getReservation(r)!.show_card_id;
    D.setStatus(vendor.id, head, "available", undefined, false, undefined, false, false, true);
    expect([left(), row(r), need(), D.showRecap(vendor.id, show.id).sold, D.getCase(reg)]).toMatchObject([6, ["confirmed", 4, 4], [4], 0, { length: 2 }]);
    D.completeReservation(vendor.id, r, "sold", undefined, 4);
    const one = D.getCase(reg).filter((e) => e.status === "sold").at(-1)!.show_card_id;
    D.setStatus(vendor.id, one, "available");
    expect([left(), need(), D.showRecap(vendor.id, show.id).sold]).toEqual([3, [1], 3]);
  });
  it("fewer taken than kept: the rest is free again, and is still looked for", () => {
    D.createWant(judy.id, { query: "lightning bolt", copies: 4 });
    const r = ask(judy, 4); keep(r, 4);
    D.completeReservation(vendor.id, r, "traded", undefined, 3);
    expect([left(), need(), D.showRecap(vendor.id, show.id).traded]).toEqual([3, [1], 3]);
    expect(stockOf(ask(max, 3))).toEqual({ list: 3, free: 3, offer: 3 });
  });
});

describe("the answer", () => {
  it("2 of 4: that is what the visitor reads, and 4 stay for others", () => {
    D.createWant(judy.id, { query: "lightning bolt", copies: 4 });
    const r = ask(judy, 4);
    keep(r, 2);
    expect(says(r).detail).toBe("2 of the 4 you asked for are kept for you at E15.");
    expect(news(judy)).toContain("2 of the 4 Lightning Bolt");
    expect([need(), D.getCaseEntry(line)!.status, stockOf(ask(max, 5))]).toEqual([[4], "available", { list: 6, free: 4, offer: 4 }]);
  });
  it("the walk goes on to the other table that has it, until something is bought", () => {
    D.createWant(judy.id, { query: "lightning bolt", copies: 4 });
    const bob = makeUser("Bob"), there = D.registerForShow(bob.id, show.id, "F2").id;
    D.addCardsToCase(bob.id, show.id, [D.createCard(bob.id, { name: "Lightning Bolt", category: "Magic", set_name: "Beta", quantity: 9, intent: "for_sale" }).id]);
    const booths = () => D.getWalk(judy.id, show.id).stops.map((s) => s.booth).sort();
    keep(ask(judy, 4), 2);
    expect(there && booths()).toEqual(["E15", "F2"]);
    D.buyIt(judy.id, line, { tap: TAP, wantId: D.plainWants(judy.id)[0].id, n: 2 });
    expect([need(), booths()]).toEqual([[2], ["F2"]]);
  });
  it("more than the list says: the list goes up to it, and nobody has to count beforehand", () => {
    D.updateCard(vendor.id, bolt.id, { quantity: 1 });
    const r = ask(judy, 4);
    expect(stockOf(r)).toEqual({ list: 1, free: 1, offer: 1 });
    keep(r, 4);
    expect([left(), row(r), D.getCaseEntry(line)!.status]).toEqual([4, ["confirmed", 4, 4], "reserved"]);
  });
  it("fewer on the list: that is what the button offers", () => expect([stockOf(ask(judy, 9)).offer, stockOf(ask(max, 2)).offer]).toEqual([6, 2]));
  it("a hold from before there was a number is about one", () => {
    getDb().prepare("INSERT INTO reservations (show_card_id, requester_id, status) VALUES (?, ?, 'confirmed')").run(line, judy.id);
    const r = D.listForRequester(judy.id)[0];
    expect([row(r.id), says(r.id).detail]).toEqual([["confirmed", 1, 1], "Go to booth E15. Vee is holding it for you."]);
    D.completeReservation(vendor.id, r.id, "sold");
    expect(left()).toBe(5);
  });
  it("five asked for together: each with the number from the want list", () => {
    D.createWant(judy.id, { query: "lightning bolt", copies: 4 });
    const all = D.requestTogether(judy.id, [line, slabLine]);
    expect(all.map((r) => [r.name, r.asks]).sort()).toEqual([["Lightning Bolt", 4], ["Lugia", 1]]);
    D.answerTogether(vendor.id, all.map((r) => r.id), all.map((r) => r.id), { [all.find((r) => r.name === "Lightning Bolt")!.id]: 3 });
    expect(all.map((r) => row(r.id)).sort()).toEqual([["confirmed", 1, 1], ["confirmed", 4, 3]]);
  });
});

describe("what a visitor never reads", () => {
  it("asking for 20 of a card with 6 gives the same as asking for 4, whoever reads it", () => {
    const seen = (u: User, copies: number) => {
      const r = ask(u, copies), v = D.getReservation(r)!, mine = D.pocketMine(u.id, show.slug)!.holds;
      return JSON.stringify([says(r), news(u), mine, D.getWalk(u.id, show.id).stops.map((s) => s.booth), v.asks]).replaceAll(String(copies), "N");
    };
    expect(seen(judy, 20)).toBe(seen(max, 4));
    expect(ask(makeUser("Zed"), 4000) && D.listForVendor(vendor.id).map((r) => r.asks).sort()).toEqual([20, 20, 4]);
  });
  it("results say that there is more than one, and the number only where the vendor shows it", () => {
    const say = () => D.copiesSay(D.copiesShown(D.searchShow(show.id, { q: "bolt" })).get(line));
    expect(say()).toBe("More than one");
    D.setShowCopies(vendor.id, reg, true);
    expect(say()).toBe("6 copies");
    keep(ask(judy, 4), 4);
    expect(say()).toBe("2 copies");
  });
});

describe("on the packing list", () => {
  it("they took three of four, also when the phone says it later", () => {
    const r = ask(judy, 4); keep(r, 4);
    expect(D.packList(vendor.id, show.id).items.find((i) => i.card_id === bolt.id)).toMatchObject({ kept: 4 });
    const tick = { cardId: bolt.id, do: "sold" as const, device: "d", clock: 1, ageMs: 60_000, n: 6, held: true, took: 3 };
    expect(D.applyPackTicks(vendor.id, show.id, [tick])[0]).toMatchObject({ outcome: "saved" });
    expect([left(), D.getReservation(r)!.status, D.showRecap(vendor.id, show.id).sold]).toEqual([3, "completed", 3]);
  });
});

describe("one card stays one card", () => {
  it("a slab is asked for, kept and sold without a number", () => {
    expect([D.copiesWanted(judy.id, slabLine), severalWanted(judy.id, D.getCaseEntry(slabLine)!)]).toEqual([1, null]);
    const r = ask(judy, undefined, slabLine);
    expect([row(r), says(r, "vendor").detail, stockOf(r)]).toEqual([["pending", 1, 1], "Judy wants to see this card.", { list: 1, free: 1, offer: 1, one: true }]);
    keep(r);
    expect([D.getCaseEntry(slabLine)!.status, says(r).detail]).toEqual(["reserved", "Go to booth E15. Vee is holding it for you."]);
    D.completeReservation(vendor.id, r, "sold");
    expect([D.getCaseEntry(slabLine)!.status, D.getCard(slab.id)!.quantity]).toEqual(["sold", 1]);
  });
  it("four of one card are one waiting card of the 15", () => {
    const at = { showId: show.id, vendorId: 0 };
    ask(judy, 4);
    const waiting = getDb().prepare("SELECT COUNT(*) AS n FROM reservations WHERE requester_id = ? AND status = 'pending'").get(judy.id);
    expect([waiting, D.countRequests(D.listForRequester(judy.id)), at.vendorId]).toEqual([{ n: 1 }, 1, 0]);
  });
});

describe("bought fewer than are kept", () => {
  const walkedOff = (tap: string, n: number, wantId: number | null = null) => D.buyIt(judy.id, line, { tap, n, wantId });
  it("the rest stays on hold for them, what they bought is not held any more, and Undo makes it four again", () => {
    const r = ask(judy, 4); keep(r, 4);
    walkedOff(TAP, 1);
    expect([row(r), D.heldForMe(judy.id, show.id)[line], left()]).toEqual([["confirmed", 3, 3], 3, 6]);
    expect(stockOf(ask(max, 3))).toMatchObject({ free: 3 });
    D.unbuyIt(judy.id, TAP);
    expect(row(r)).toEqual(["confirmed", 4, 4]);
  });
  it("the rest bought as well: then it has ended, and both come back in either order", () => {
    for (const taps of [[TAP, TAP2], [TAP2, TAP]]) {
      const r = ask(judy, 4); keep(r, 4);
      walkedOff(TAP, 1); walkedOff(TAP2, 3);
      expect(row(r)[0]).toBe("cancelled");
      for (const t of taps) D.unbuyIt(judy.id, t);
      expect(row(r)).toEqual(["confirmed", 4, 4]);
      D.cancelReservation(judy.id, r);
    }
  });
  it("two of four were kept, or nobody has answered: they are still asking for what is missing", () => {
    const r = ask(judy, 4); keep(r, 2);
    walkedOff(TAP, 1);
    expect(row(r)).toEqual(["confirmed", 3, 1]);
    D.unbuyIt(judy.id, TAP);
    expect(row(r)).toEqual(["confirmed", 4, 2]);
    const q = ask(max, 4);
    D.buyIt(max.id, line, { tap: TAP2, n: 3 });
    expect(row(q)).toEqual(["pending", 1, 1]);
  });
  it("all six were kept: one is free for others, and Undo takes it only while it is free", () => {
    const r = ask(judy, 6); keep(r, 6);
    expect(D.getCaseEntry(line)!.status).toBe("reserved");
    walkedOff(TAP, 1);
    expect(D.getCaseEntry(line)!.status).toBe("available");
    keep(ask(max, 1), 1);
    D.unbuyIt(judy.id, TAP);
    expect([row(r)[2], D.getCaseEntry(line)!.status]).toEqual([5, "reserved"]);
  });
  it("the want counts every copy once when the vendor marks the rest sold", () => {
    const want = D.createWant(judy.id, { query: "lightning bolt", copies: 6 });
    const r = ask(judy, 4); keep(r, 4);
    walkedOff(TAP, 1, want.id);
    expect(need()).toEqual([5]);
    D.completeReservation(vendor.id, r, "sold");
    // The vendor counts what was still on hold: three, and one of those is the one they wrote down.
    expect([left(), need()]).toEqual([3, [3]]);
  });
});

describe("Sold on several rows at once", () => {
  it("says how many pieces went: what each hold was for, and one of a card without", () => {
    const r = ask(judy, 4); keep(r, 4);
    const went = { pieces: 0, several: false };
    expect(D.bulkUpdateCase(vendor.id, [line, slabLine], { status: "sold", to: "holder" }, went)).toBe(2);
    expect([went, left()]).toEqual([{ pieces: 5, several: true }, 2]);
  });
  it("single cards are counted as before", () => {
    const went = { pieces: 0, several: false };
    D.bulkUpdateCase(vendor.id, [slabLine], { status: "sold" }, went);
    expect(went).toEqual({ pieces: 1, several: false });
  });
});

describe("I bought it, and My cards", () => {
  const buy = (tap = TAP, on = line, n = 1) => D.buyIt(judy.id, on, { tap, n });
  it("adds nothing by itself; one tap adds it with its number, and it can be traded", () => {
    buy(TAP, line, 4);
    expect(mine()).toEqual([]);
    const id = D.addBought(judy.id, TAP);
    expect(D.getCard(id)).toMatchObject({ name: "Lightning Bolt", set_name: "Alpha", card_number: "161", condition: "Near Mint", quantity: 4, source: "manual", cert_number: "" });
    expect(D.addBought(judy.id, TAP)).toBe(id);
    expect([mine(), D.addedBy(judy.id, show.id)]).toEqual([[["Lightning Bolt", 4]], { [TAP]: id }]);
    expect(D.proposeTrade(judy.id, { attendeeCards: [id], vendorCards: [line] }).id).toBeGreaterThan(0);
  });
  it("“How many?” starts with what a table keeps for them, or has just sold them, until that is written down", () => {
    const r = ask(judy, 4); keep(r, 2);
    expect(D.heldForMe(judy.id, show.id)).toEqual({ [line]: 2 });
    D.completeReservation(vendor.id, r, "sold", undefined, 3);
    expect(D.heldForMe(judy.id, show.id)).toEqual({ [line]: 3, [D.getReservation(r)!.show_card_id]: 3 });
    buy(TAP, line, 3);
    expect(D.heldForMe(judy.id, show.id)).toEqual({});
  });
  it("under Holds and under Bought: added once, from either side", () => {
    const r = ask(judy, 2); keep(r, 2);
    D.completeReservation(vendor.id, r, "sold", undefined, 2);
    buy(TAP, D.getReservation(r)!.show_card_id, 2);
    const deal = D.dealCards(judy.id)[0], id = D.addBought(judy.id, TAP);
    expect(D.claimDeal(judy.id, deal.deal).card_id).toBe(id);
    expect([mine(), D.dealCards(judy.id)[0].card_id]).toEqual([[["Lightning Bolt", 2]], id]);
  });
  it("the other way round as well", () => {
    const r = ask(judy); keep(r);
    D.completeReservation(vendor.id, r, "sold");
    const { card_id } = D.claimDeal(judy.id, D.dealCards(judy.id)[0].deal);
    buy(TAP, D.getReservation(r)!.show_card_id);
    expect([D.addBought(judy.id, TAP), mine()]).toEqual([card_id, [["Lightning Bolt", 1]]]);
  });
  it("a slab that nobody sold them: no cert, no passport, and the vendor's side stays as it was", () => {
    const before = [D.getCard(slab.id), D.getCaseEntry(slabLine), D.listNotifications(vendor.id), count("handovers")];
    buy(TAP, slabLine);
    const id = D.addBought(judy.id, TAP);
    expect(D.getCard(id)).toMatchObject({ name: "Lugia", grader: "PSA", grade: "10", cert_number: "", image_url: "" });
    expect(D.cardJourney(judy.id, id)).toMatchObject({ gone: null, from: null });
    expect([D.getCard(slab.id), D.getCaseEntry(slabLine), D.listNotifications(vendor.id), count("handovers")]).toEqual(before);
  });
  it("sold to them by the vendor: then its number and passport come along, into the same card", () => {
    buy(TAP, slabLine);
    const id = D.addBought(judy.id, TAP);
    expect(D.getCard(id)!.cert_number).toBe("");
    const r = ask(judy, undefined, slabLine); keep(r);
    D.completeReservation(vendor.id, r, "sold");
    const deal = D.dealCards(judy.id)[0];
    expect(D.claimDeal(judy.id, deal.deal).card_id).toBe(id);
    expect([D.getCard(id)!.cert_number, mine().length, count("handovers")]).toEqual(["12345678", 1, 1]);
  });
  it("Undo takes it out again, unless it was changed or promised", () => {
    buy();
    const id = D.addBought(judy.id, TAP);
    D.unbuyIt(judy.id, TAP);
    expect([mine(), D.getCard(id)]).toEqual([[], null]);
    buy(TAP2);
    D.updateCard(judy.id, D.addBought(judy.id, TAP2), { notes: "From Judy's aunt" });
    D.unbuyIt(judy.id, TAP2);
    expect(mine()).toHaveLength(1);
  });
  it("Undo leaves a card that is promised in a trade", () => {
    buy();
    const id = D.addBought(judy.id, TAP);
    const t = D.proposeTrade(judy.id, { attendeeCards: [id], vendorCards: [slabLine] });
    D.acceptTrade(vendor.id, t.id);
    D.unbuyIt(judy.id, TAP);
    expect(D.getCard(id)).not.toBeNull();
  });
  it("somebody else's purchase cannot be added", () => {
    buy();
    expect(() => D.addBought(max.id, TAP)).toThrow();
    expect(count("cards")).toBe(2);
  });
});
