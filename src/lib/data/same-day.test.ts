import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { alsoSays, sameLabels, sameSays, sameWaits, together, undecidedSays, type SameAnswer } from "@/lib/same-day";
import type { User } from "@/lib/types";
import * as D from "./index";
import { freshDb, makeUser } from "./testkit";
import { holdsFor } from "@/app/my-shows/_lib/holds";
import { holdEffect, holdLabels } from "@/app/my-shows/_lib/holdWords";

let v: User, jo: User, lakes: Case, toledo: Case, motor: Case;
interface Case { id: number; reg: number; name: string }
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const show = (name: string, from: number, to = from, who = v): Case => { const s = D.createShow(who.id, { name, starts_on: day(from), ends_on: day(to), timezone: "UTC" }); return { id: s.id, reg: D.registerForShow(who.id, s.id, "A1").id, name }; };
const card = (name: string, quantity = 1) => D.createCard(v.id, { name, quantity }).id;
const put = (c: Case, ids: number[], answer?: SameAnswer) => D.saying(answer, () => D.addCardsToCase(v.id, c.id, ids));
const entry = (c: Case, id: number) => D.getCase(c.reg).find((e) => e.id === id);
const has = (c: Case) => D.getCase(c.reg).map((e) => [e.name, e.quantity, e.status]).sort();
const at = (c: Case) => D.undecided(v.id, c.id).map((u) => [u.name, u.cards.length]);
const search = (q: string) => { const l = D.searchAllShows(q), also = D.alsoListed(l); return l.map((e) => [e.show_name, also.has(e.show_card_id) ? alsoSays(also.get(e.show_card_id)!) : ""]); };
const ask = (go: () => unknown) => { try { go(); } catch (e) { if (e instanceof D.SameDayError) return e.ask; throw e; } throw new Error("Nobody was asked"); };
const rows = () => JSON.stringify(["show_cards", "cards", "reservations"].map((t) => getDb().prepare(`SELECT * FROM ${t} ORDER BY id`).all()));
beforeEach(() => {
  freshDb(); v = makeUser("Hector"); jo = makeUser("Jo");
  motor = show("Motor City", 1, 2); lakes = show("Great Lakes", 20, 21); toledo = show("Toledo Swap", 21);
});

describe("one card, two shows on the same day (HECTOR-1)", () => {
  it("check 1: it is asked before anything is saved, and then the card stands at one show, or at both with the sentence", () => {
    const d = card("Dragonair");
    put(lakes, [d]);
    const before = rows(), a = ask(() => put(toledo, [d]));
    expect(rows()).toBe(before);
    expect(sameSays(a)).toMatch(/^Dragonair is in your Great Lakes case too, \w{3} \d+( –|–).*\. It can’t be at both on the same day\.$/);
    expect(sameLabels(a)).toEqual({ here: "Take it to Toledo Swap", there: "Leave it at Great Lakes", later: "Decide later" });
    expect(put(toledo, [d], { do: "here" })).toMatchObject({ added: 1 });
    expect(search("dragonair")).toEqual([["Toledo Swap", ""]]);

    expect(put(lakes, [d], { do: "there" })).toMatchObject({ added: 0, stay: 1 });
    expect(search("dragonair")).toEqual([["Toledo Swap", ""]]);
    put(lakes, [d], { do: "later" });
    expect(search("dragonair").map(([, says]) => says.replace(/\w{3} \d+/, "Jan 19"))).toEqual(["Also listed at Toledo Swap on Jan 19. Ask the vendor where it will be.", "Also listed at Great Lakes on Jan 19. Ask the vendor where it will be."]);
    // One line on each case, and nothing is remembered besides the two cases.
    expect([at(lakes), at(toledo), at(motor)]).toEqual([[["Toledo Swap", 1]], [["Great Lakes", 1]], []]);
    expect(undecidedSays(3, { name: "Toledo", from: "2027-01-19", to: "2027-01-19" })).toBe("3 cards are also in your Toledo case on Jan 19.");
    expect(D.decideWhere(v.id, toledo.id, lakes.id, [d], { do: "there" })).toBe(1);
    expect([search("dragonair"), at(lakes), at(toledo)]).toEqual([[["Great Lakes", ""]], [], []]);
    expect(() => D.decideWhere(v.id, toledo.id, lakes.id, [d], { do: "there" })).toThrow("decided already");
  });
  it("check 2: of two copies one goes along, each case shows one, and a sale at one leaves the other for sale", () => {
    const m = card("Mew", 2);
    put(lakes, [m]);
    expect(ask(() => put(toledo, [m])).several).toEqual([{ id: m, name: "Mew", copies: 2 }]);
    put(toledo, [m], { do: "here", along: { [m]: 1 } });
    expect([has(lakes), has(toledo), at(lakes), at(toledo)]).toEqual([[["Mew", 1, "available"]], [["Mew", 1, "available"]], [], []]);
    expect(D.countCase(lakes.reg, v.id)).toEqual({ there: 1, gone: 0 });
    const sold = D.setStatus(v.id, entry(toledo, m)!.show_card_id, "sold");
    expect([has(lakes), D.getCase(toledo.reg).map((e) => e.status)]).toEqual([[["Mew", 1, "available"]], ["sold"]]);
    expect(search("mew")).toEqual([["Great Lakes", ""]]);
    // Not sold after all: one at each again.
    D.setStatus(v.id, sold.id, "available");
    expect([has(lakes), has(toledo), at(toledo)]).toEqual([[["Mew", 1, "available"]], [["Mew", 1, "available"]], []]);
    // Out of one case: the other shows what there is again.
    D.removeFromCase(v.id, entry(toledo, m)!.show_card_id);
    expect(has(lakes)).toEqual([["Mew", 2, "available"]]);
  });
  it("check 3: other days are normal, and nobody reads or writes a word more", () => {
    const ids = [card("Kobe"), card("Luka", 3)];
    put(motor, ids);
    expect(D.lastCase(v.id, lakes.id)).toMatchObject({ name: "Motor City" });
    expect(D.lastCase(v.id, lakes.id)!.pick).toBeUndefined();
    put(lakes, ids);
    expect([at(motor), at(lakes), search("kobe").map(([, s]) => s)]).toEqual([[], [], ["", ""]]);
    expect([has(motor), has(lakes)]).toEqual([has(motor), has(motor)]);
  });
  it("check 4: 250 cards are one question, and one answer", () => {
    const ids = Array.from({ length: 250 }, (_, i) => card(`Card ${i}`)), fresh = card("Only here");
    put(lakes, ids);
    const a = ask(() => put(toledo, [...ids, fresh]));
    expect(sameSays(a)).toMatch(/^250 of these are in your Great Lakes case too, .* They can’t be at both on the same day\.$/);
    put(toledo, [...ids, fresh], { do: "here" });
    expect([has(lakes).length, has(toledo).length]).toEqual([0, 251]);
  }, 60_000);
  it("a vendor with one show never sees any of it", () => {
    const one = makeUser("Rita"), s = show("Only", 21, 21, one), c = D.createCard(one.id, { name: "Pikachu", quantity: 2 }).id;
    D.addCardsToCase(one.id, s.id, [c]);
    expect([D.undecided(one.id, s.id), D.alsoListed(D.getCase(s.reg)).size]).toEqual([[], 0]);
  });
  it("a show that is called off does not count, and neither does a card that is at home", () => {
    const d = card("Dragonair"), e = card("Eevee");
    D.addCardsToCase(v.id, lakes.id, [e], "off_site");
    put(toledo, [e]);
    put(lakes, [d]);
    D.callOffShow(v.id, lakes.id);
    put(toledo, [d]);
    expect([at(toledo), search("dragonair")]).toEqual([[], [["Toledo Swap", ""]]]);
  });
  it("the last case is the last one on other days. Is there none, cards can be picked from it, and nothing is ticked", () => {
    const d = card("Dragonair");
    put(lakes, [d]);
    expect(D.lastCase(v.id, toledo.id)).toEqual({ name: "Great Lakes", pick: lakes.id, cards: [{ card_id: d, location: "on_floor" }] });
    expect(D.listMyCardIds(v.id, { inShow: lakes.id, notAtShow: toledo.id })).toEqual([d]);
    const k = card("Kobe");
    put(motor, [k]);
    expect(D.lastCase(v.id, toledo.id)).toEqual({ name: "Motor City", cards: [{ card_id: k, location: "on_floor" }] });
  });
});

describe("what somebody was promised", () => {
  const hold = (c: Case, id: number) => { const r = D.requestReservation(jo.id, entry(c, id)!.show_card_id, ""); D.confirmReservation(v.id, r.id); return r.id; };
  it("is on hold at the other show too, by name, and is free again when the hold ends", () => {
    const d = card("Dragonair");
    put(lakes, [d]); put(toledo, [d], { do: "later" });
    const r = hold(toledo, d);
    expect([entry(lakes, d)!.status, entry(lakes, d)!.away]).toEqual(["reserved", 1]);
    expect(() => D.setStatus(v.id, entry(lakes, d)!.show_card_id, "available")).toThrow("You are holding it for Jo at Toledo Swap. Let go of it there first");
    D.declineReservation(v.id, r);
    expect([entry(lakes, d)!.status, entry(toledo, d)!.status]).toEqual(["available", "available"]);
    // What the vendor put aside by hand stays aside there.
    D.setStatus(v.id, entry(toledo, d)!.show_card_id, "reserved");
    expect(entry(lakes, d)!.status).toBe("reserved");
    D.setStatus(v.id, entry(toledo, d)!.show_card_id, "available");
    expect(entry(lakes, d)!.status).toBe("available");
  });
  it("is named in the question of a sale, and is not one of the numbers", () => {
    const d = card("Dragonair"), m = card("Mew", 2);
    put(lakes, [d, m]); put(toledo, [d, m], { do: "later" });
    hold(toledo, d); hold(toledo, m);
    const says = (id: number) => { const e = entry(lakes, id)!; return holdsFor(v.id, [{ show_card_id: e.show_card_id, card_id: id, quantity: e.quantity, held: e.held, part: e.part, away: e.away }]).get(e.show_card_id); };
    expect(holdEffect([says(d)!], "sold")).toBe("You are holding it for Jo at Toledo Swap.");
    expect(holdLabels(says(d)!).held).toBe("Held for Jo at Toledo Swap");
    expect(says(m)).toBeUndefined();
    // Somebody who only asked is a number, as before.
    const e = card("Eevee"); put(lakes, [e]); put(toledo, [e], { do: "later" });
    D.requestReservation(jo.id, entry(toledo, e)!.show_card_id, "");
    expect(holdEffect([says(e)!], "sold")).toBe("1 request at your other shows will be declined.");
  });
  it("goes by the days: called off, put on again, moved", () => {
    const d = card("Dragonair");
    put(lakes, [d]); put(toledo, [d], { do: "later" });
    hold(toledo, d);
    const status = () => entry(lakes, d)!.status;
    D.callOffShow(v.id, toledo.id); expect(status()).toBe("available");
    D.putShowOn(v.id, toledo.id); expect(status()).toBe("reserved");
    D.updateShow(v.id, toledo.id, { starts_on: day(40) }); expect(status()).toBe("available");
  });
  it("of two copies the last free one counts, and copies that were divided are each case's own", () => {
    const m = card("Mew", 2);
    put(lakes, [m]); put(toledo, [m], { do: "later" });
    hold(toledo, m);
    expect([entry(lakes, m)!.status, entry(toledo, m)!.status]).toEqual(["available", "available"]);
    D.setAside(v.id, entry(toledo, m)!.show_card_id, 1);
    expect([entry(lakes, m)!.status, entry(toledo, m)!.status]).toEqual(["reserved", "reserved"]);
    D.setAside(v.id, entry(toledo, m)!.show_card_id, 0);
    D.decideWhere(v.id, lakes.id, toledo.id, [m], { do: "here", along: { [m]: 1 } });
    expect([has(lakes), has(toledo)]).toEqual([[["Mew", 1, "available"]], [["Mew", 1, "reserved"]]]);
  });
  it("is said before the card is taken away", () => {
    const d = card("Dragonair");
    put(lakes, [d]);
    hold(lakes, d);
    D.requestReservation(makeUser("Sam").id, entry(lakes, d)!.show_card_id, "");
    expect(sameWaits(ask(() => put(toledo, [d])))).toEqual(["You are holding it for Jo at Great Lakes.", "1 person has asked for it at Great Lakes."]);
    expect(put(toledo, [d], { do: "later" }).added).toBe(1);
    expect(entry(toledo, d)!.status).toBe("reserved");
  });
});

describe("no copy twice, and none lost", () => {
  const sc = (c: Case, id: number) => entry(c, id)!.show_card_id;
  const asks = (c: Case, id: number, who = jo, n = 1) => D.requestReservation(who.id, sc(c, id), "", "", false, false, n).id;
  const hold = (c: Case, id: number, who = jo, n = 1) => { const r = asks(c, id, who, n); D.confirmReservation(v.id, r); return r; };
  const both = (n = 1) => { const m = card("Mew", n); put(lakes, [m]); put(toledo, [m], { do: "later" }); return m; };
  const apart = (n: number, along: number) => { const m = card("Mew", n); put(lakes, [m]); put(toledo, [m], { do: "here", along: { [m]: along } }); return m; };
  const over = (c: Case) => getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-3), day(-3), c.id);
  const says = (c: Case, id: number) => { const e = entry(c, id)!; return holdsFor(v.id, [{ show_card_id: e.show_card_id, card_id: id, quantity: e.quantity, held: D.asideOf(e.show_card_id), part: e.part, away: e.away }]).get(e.show_card_id)!; };

  it("the other show is over, or its table is gone: this case has every copy again, and the old one says what stood there", () => {
    const m = apart(2, 1);
    over(toledo); D.sweepHeldOver();
    expect([has(lakes), has(toledo)]).toEqual([[["Mew", 2, "available"]], [["Mew", 1, "available"]]]);
    const third = show("Third", 20), k = card("Kobe", 3);
    put(lakes, [k]); put(third, [k], { do: "here", along: { [k]: 1 } });
    D.leaveShow(v.id, third.id); D.sweepHeldOver();
    expect([entry(lakes, k)!.quantity, entry(lakes, m)!.quantity]).toEqual([3, 2]);
  });
  it("more copies than the two cases show together: it is asked where they are", () => {
    const m = apart(2, 1);
    D.updateCard(v.id, m, { quantity: 3 });
    expect([has(lakes), has(toledo), at(lakes)]).toEqual([[["Mew", 3, "available"]], [["Mew", 3, "available"]], [["Toledo Swap", 1]]]);
    // A copy more or less moves the hold of the other show too.
    const d = both(); hold(toledo, d);
    D.updateCard(v.id, d, { quantity: 2 });
    expect([entry(lakes, d)!.status, entry(lakes, d)!.away]).toEqual(["available", 0]);
    D.updateCard(v.id, d, { quantity: 1 });
    expect([entry(lakes, d)!.status, entry(lakes, d)!.away]).toEqual(["reserved", 1]);
  });
  it("one held at each show: the third person is not promised one", () => {
    const m = both(2), sam = makeUser("Sam"), kim = makeUser("Kim");
    hold(lakes, m); hold(toledo, m, sam);
    const r = asks(lakes, m, kim);
    expect(() => D.confirmReservation(v.id, r)).toThrow("You are holding it for Sam at Toledo Swap. Let go of it there first");
    // "Available" lets go of the one here. That works, though the other stays promised.
    D.setStatus(v.id, sc(lakes, m), "available");
    expect(D.confirmReservation(v.id, r).status).toBe("confirmed");
  });
  it("a copy that is promised at the other show is not offered, not put aside and not counted as free", () => {
    const m = both(3), sam = makeUser("Sam");
    hold(toledo, m, jo, 2);
    const r = asks(lakes, m, sam, 3);
    expect(D.stockFor(D.getReservation(r)!)).toMatchObject({ free: 1, offer: 1 });
    expect(() => D.confirmReservation(v.id, r, false, 2)).toThrow("Only 1 of them is free. The others are promised already");
    expect(() => D.setAside(v.id, sc(lakes, m), 2)).toThrow("on hold already");
    D.setAside(v.id, sc(lakes, m), 1);
    expect([entry(lakes, m)!.status, entry(toledo, m)!.status]).toEqual(["reserved", "reserved"]);
  });
  it("more are here than the list says: the copies of the other case stay counted", () => {
    const m = apart(3, 1), r = hold(toledo, m);
    D.completeReservation(v.id, r, "sold", false, 2);
    expect(has(lakes)).toEqual([["Mew", 2, "available"]]);
    const k = apart(2, 1), sam = makeUser("Sam");
    hold(lakes, k);
    D.confirmReservation(v.id, asks(toledo, k, sam, 4), false, 4);
    expect([D.getMyCard(v.id, k).quantity, entry(lakes, k)!.quantity, entry(toledo, k)!.quantity]).toEqual([5, 1, 4]);
  });
  it("a sale at one show ends a hold at the other as a no, not as bought there, and Undo gives it back", () => {
    const m = both(2), sam = makeUser("Sam"), r = [hold(toledo, m), hold(toledo, m, sam)], state = () => r.map((id) => D.getReservation(id)!.status);
    expect(holdEffect([says(lakes, m)], "sold")).toBe("You are holding 2 of these for people at your other shows.");
    const sold = D.setStatus(v.id, sc(lakes, m), "sold");
    expect(state()).toEqual(["confirmed", "declined"]);
    D.setStatus(v.id, sold.id, "available");
    expect([state(), entry(toledo, m)!.status, entry(lakes, m)!.away]).toEqual([["confirmed", "confirmed"], "reserved", 1]);
  });
  it("one held at each show, and somebody else buys one here: the hold here ends, and is said before", () => {
    const m = both(2), sam = makeUser("Sam"), here = hold(lakes, m), there = hold(toledo, m, sam);
    expect(holdEffect([says(lakes, m)], "sold")).toBe("1 hold will be marked completed.");
    D.setStatus(v.id, sc(lakes, m), "sold", undefined, false, undefined, false, true);
    expect([here, there].map((id) => D.getReservation(id)!.status)).toEqual(["declined", "confirmed"]);
    expect(entry(lakes, m)).toMatchObject({ status: "reserved", away: 1 });
  });
  it("a copy that was put aside comes back aside, and the case is on hold again", () => {
    const m = apart(4, 2);
    D.setAside(v.id, sc(toledo, m), 1); hold(toledo, m);
    const sold = D.setStatus(v.id, sc(toledo, m), "sold", undefined, false, undefined, true);
    D.setStatus(v.id, sold.id, "available");
    expect([has(lakes), has(toledo)]).toEqual([[["Mew", 2, "available"]], [["Mew", 2, "reserved"]]]);
  });
  it("many cards are put on sale at once, and one that is promised elsewhere does not stop them", () => {
    const d = both(), k = card("Kobe");
    put(lakes, [k]); hold(toledo, d);
    D.setStatus(v.id, sc(lakes, k), "reserved");
    expect(D.bulkUpdateCase(v.id, [sc(lakes, d), sc(lakes, k)], { status: "available" })).toBe(1);
    expect([entry(lakes, d)!.status, entry(lakes, k)!.status]).toEqual(["reserved", "available"]);
    expect(() => D.bulkUpdateCase(v.id, [sc(lakes, d)], { status: "available" })).toThrow("for Jo at Toledo Swap");
  });
  it("none of its copies goes along: it was not added, and nobody hears of it", () => {
    const m = card("Mew", 2);
    put(lakes, [m]);
    expect(put(toledo, [m], { do: "here", along: { [m]: 0 } })).toMatchObject({ added: 0, stay: 1 });
    expect([has(lakes), has(toledo)]).toEqual([[["Mew", 2, "available"]], []]);
  });
  it("a hold at a show that is over is no promise", () => {
    const d = both();
    hold(toledo, d); over(toledo); D.sweepHeldOver();
    expect(entry(lakes, d)!.status).toBe("available");
    expect(holdEffect([says(lakes, d)].filter(Boolean), "sold")).toBe("");
    // Nor is it the one that is named.
    const third = show("Third", 20), sam = makeUser("Sam");
    put(third, [d], { do: "later" }); hold(third, d, sam);
    expect(() => D.setStatus(v.id, sc(lakes, d), "available")).toThrow("for Sam at Third");
  });
  it("three shows on one day are not “both”", () => {
    const d = both(), third = show("Third", 21);
    expect(sameSays(ask(() => put(third, [d])))).toMatch(/It can’t be at all of them on the same day\.$/);
  });
});

describe("every way in", () => {
  it("the packing list asks with the tick, and takes the answer with it", () => {
    const d = card("Dragonair"), tick = { cardId: d, do: "floor" as const, device: "x", clock: 1, ageMs: 0 };
    put(lakes, [d]);
    const [r] = D.applyPackTicks(v.id, toledo.id, [tick]);
    expect([r.outcome, r.asks?.n, entry(toledo, d)]).toEqual(["failed", 1, undefined]);
    expect(D.applyPackTicks(v.id, toledo.id, [{ ...tick, clock: 2, where: { do: "here" } }])[0].outcome).toBe("saved");
    expect([has(lakes), has(toledo)]).toEqual([[], [["Dragonair", 1, "available"]]]);
  });
  it("a slab that is typed again is the same card, so its line asks, and the others go in", () => {
    const d = D.createCard(v.id, { name: "Dragonair", grader: "PSA", grade: "10", cert_number: "12345678" }).id, line = { key: "aaaa-1", text: "Dragonair PSA 10", cert: "12345678", grader: "PSA" };
    put(lakes, [d]);
    const out = D.saveQuick(v.id, toledo.id, [line, { key: "bbbb-2", text: "Eevee" }]);
    expect([out.lines["aaaa-1"].asks?.n, out.lines["aaaa-1"].out, has(toledo).map(([n]) => n)]).toEqual([1, true, ["Eevee"]]);
    D.saveQuick(v.id, toledo.id, [{ ...line, where: { do: "here" } }]);
    expect([has(lakes), has(toledo).map(([n]) => n)]).toEqual([[], ["Dragonair", "Eevee"]]);
  });
  it("a list, an answer to a question of the hall and “Bring it” ask as well", () => {
    const d = card("Dragonair"), l = D.createList(v.id, "Best", [d]);
    put(lakes, [d]);
    ask(() => D.applyListToCase(v.id, toledo.id, l.id));
    ask(() => D.answerAsk(v.id, toledo.id, d, "on_floor"));
    ask(() => D.bringToNext(v.id, toledo.id, d));
    expect(has(toledo)).toEqual([]);
  });
  it("a card that was to stay at home comes along after all: “Bring it” and the packing list ask as well", () => {
    const d = card("Dragonair"), tick = { cardId: d, do: "floor" as const, device: "x", clock: 1, ageMs: 0 };
    D.addCardsToCase(v.id, toledo.id, [d], "off_site");
    put(lakes, [d]);
    ask(() => D.bringToNext(v.id, toledo.id, d));
    expect(D.applyPackTicks(v.id, toledo.id, [tick])[0]).toMatchObject({ outcome: "failed", asks: { n: 1 } });
    expect(entry(toledo, d)!.location).toBe("off_site");
    expect(D.applyPackTicks(v.id, toledo.id, [{ ...tick, clock: 2, where: { do: "there" } }])[0].outcome).toBe("stale");
    expect([entry(toledo, d)!.location, has(lakes).length]).toEqual(["off_site", 1]);
    D.saying({ do: "here" }, () => D.bringToNext(v.id, toledo.id, d));
    expect([has(lakes), entry(toledo, d)!.location]).toEqual([[], "on_floor"]);
  });
  it("one more that was bought at a table is that table's, where the copies are divided", () => {
    const m = card("Mew", 2), line = { key: "b-zz-0001", text: "Mew", one: true };
    put(lakes, [m]); put(toledo, [m], { do: "here", along: { [m]: 1 } });
    D.saveQuick(v.id, toledo.id, [{ ...line, one: false }]);
    expect(D.saveQuick(v.id, toledo.id, [line]).lines[line.key]).toMatchObject({ copies: 3 });
    expect([has(lakes), has(toledo), at(lakes)]).toEqual([[["Mew", 1, "available"]], [["Mew", 2, "available"]], []]);
    D.saveQuick(v.id, toledo.id, [{ ...line, gone: true }]);
    expect([has(lakes), has(toledo)]).toEqual([[["Mew", 1, "available"]], [["Mew", 1, "available"]]]);
  });
  it("Undo of taking out brings it back, and both cases say so", () => {
    const d = card("Dragonair");
    put(lakes, [d]);
    put(toledo, [d], { do: "here" });
    expect(D.backIntoCase(v.id, lakes.id, [d])).toBe(1);
    expect(at(lakes)).toEqual([["Toledo Swap", 1]]);
  });
  it("questions that came one by one are asked as one", () => {
    const ids = [card("Dragonair"), card("Eevee", 2)];
    put(lakes, ids);
    const a = together(ids.map((id) => ask(() => put(toledo, [id]))))!;
    expect([a.n, a.of, a.cases.map((c) => c.n), a.several.map((s) => s.name)]).toEqual([2, 2, [2], ["Eevee"]]);
    expect(sameSays(a)).toMatch(/^These 2 cards are in your Great Lakes case too/);
  });

  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []));
  const source = files("src").map((f) => ({ f: f.replaceAll("\\", "/"), text: readFileSync(f, "utf8") }));
  it("there is one door into a case, and nobody writes past it", () => {
    // Why each of these is no way in.
    const NOT_IN: Record<string, string> = {
      "src/lib/data/case.ts": "the door itself: addCardsToCase",
      "src/lib/data/card-goes.ts": "rows of a card that was there before: a deletion taken back, or two entries that are one card",
      "src/lib/data/copies.ts": "the copy that was sold, and the line it goes back to",
      "src/lib/data/kept-sales.ts": "what was sold here before its vendor left",
      "src/lib/data/lent.ts": "somebody else's card",
    };
    const writers = source.filter(({ f, text }) => /INTO\s+(?:show_cards\b|\$\{)/.test(text) && !f.includes("/demo/")).map(({ f }) => f);
    expect(writers.sort()).toEqual(Object.keys(NOT_IN).sort());
  });
  it("whoever opens that door from a page hands on the answer", () => {
    const open: string[] = [];
    for (const { f, text } of source) {
      if (!f.startsWith("src/app/") || f === "src/app/_lib/missing.ts") continue;
      for (const m of text.matchAll(/\b(?:addCardsToCase|addUnlessMissing|applyListToCase|answerAsk|bringToNext)\(/g)) if (!/saying\([^\n]*$/.test(text.slice(0, m.index))) open.push(`${f}: ${m[0]}`);
    }
    // The import keeps the question for the form below it (ImportSaved.same).
    expect(open).toEqual(["src/app/cards/import/save/route.ts: addUnlessMissing("]);
  });
});
