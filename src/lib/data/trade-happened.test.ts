// The vendor alone says that a trade is done. The other person can say yes, or that it did not happen, and then it counts for nobody.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import { tradeState } from "@/app/trades/_lib/state";
import * as D from ".";
import { freshDb, makeUser } from "./testkit";

let fan: User, vault: User, show: number, theirs: number;
const card = (u: User, name: string, over = {}) => D.createCard(u.id, { name, category: "Pokemon", set_name: "Jungle", intent: "for_trade", ...over }).id;
const entry = (id: number) => (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id;
const propose = (...give: number[]) => D.proposeTrade(fan.id, { attendeeCards: give, vendorCards: [theirs], note: "" }).id;
const agree = (...give: number[]) => { const t = propose(...give); D.acceptTrade(vault.id, t); return t; };
const done = (...give: number[]) => { const t = agree(...give); D.completeTrade(vault.id, t); return t; };
const as = (id: number) => D.wentOf(fan.id, [id]).get(id)?.as ?? null;
const taken = (id: number) => D.unavailableCollectionCards([id]).get(id);
const hold = () => getDb().prepare("SELECT status, outcome, not_me FROM reservations ORDER BY id DESC LIMIT 1").get();
beforeEach(() => {
  freshDb();
  vault = makeUser("Vault"); fan = makeUser("Casey");
  show = D.createShow(vault.id, { name: "Hall", starts_on: showToday(null) }).id;
  D.registerForShow(vault.id, show, "A1");
  const lugia = card(vault, "Lugia", { grader: "PSA", grade: "9", cert_number: "49430966" });
  D.addCardsToCase(vault.id, show, [lugia]);
  theirs = entry(lugia);
});

describe("the end of a trade", () => {
  it("is what the vendor says, told once, and stays so without an answer", () => {
    const t = done(card(fan, "Typhlosion")), mine = D.getTrade(fan.id, t);
    expect(tradeState(mine)).toMatchObject({ label: "Vault says the cards changed hands" });
    expect(tradeState(D.getTrade(vault.id, t))).toMatchObject({ label: "Traded", detail: "You said the cards changed hands. Casey has not answered yet." });
    const alerts = D.listNotifications(fan.id).filter((n) => /changed hands|My cards/.test(n.text));
    expect(alerts.map((n) => [n.kind, n.href])).toEqual([["trade", `/inbox/${mine.thread_id}#trade-${t}`]]);
  });
  it("counts for both with a yes, which only the other person can say", () => {
    const mine = card(fan, "Typhlosion"), t = done(mine);
    expect(() => D.tradeHappened(vault.id, t, true)).toThrow(/other person/);
    expect(() => D.tradeHappened(makeUser("Eve").id, t, false)).toThrow(/not found/);
    D.tradeHappened(fan.id, t, true);
    for (const u of [fan, vault]) expect(tradeState(D.getTrade(u.id, t)).detail).toBe("You both say the cards changed hands.");
    expect(as(mine)).toBe("traded");
  });
  it("counts for nobody after “That did not happen”: the card is theirs again, both read it, and the hold is no visit", () => {
    const mine = card(fan, "Typhlosion"), t = done(mine);
    expect(D.dealCards(fan.id)).toHaveLength(1);
    D.tradeHappened(fan.id, t, false); D.tradeHappened(fan.id, t, false);
    expect([as(mine), taken(mine), D.sellableIds(fan.id)]).toEqual([null, undefined, [mine]]);
    expect([D.dealCards(fan.id), D.dealCards(vault.id).map((d) => d.name)]).toEqual([[], ["Typhlosion"]]);
    expect(hold()).toEqual({ status: "cancelled", outcome: "", not_me: "trade" });
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM trades WHERE status = 'completed'").get() as { n: number }).n).toBe(0);
    expect(tradeState(D.getTrade(fan.id, t))).toMatchObject({ label: "Not counted", detail: expect.stringMatching(/Vault says .* You said that did not happen/) });
    expect(tradeState(D.getTrade(vault.id, t))).toMatchObject({ label: "Not counted", detail: expect.stringMatching(/You said .* Casey says that did not happen/) });
    // What the vendor's case says is the vendor's word, and theirs to change.
    expect(D.getCaseEntry(theirs)!.status).toBe("traded");
  });
  it("is what it was with “It did after all”, and can be taken back again", () => {
    const mine = card(fan, "Typhlosion"), t = done(mine);
    for (let i = 0; i < 2; i++) {
      D.tradeHappened(fan.id, t, false);
      expect(as(mine)).toBeNull();
      D.tradeHappened(fan.id, t, true);
      expect([as(mine), D.getTrade(fan.id, t).status, hold()]).toEqual(["traded", "completed", { status: "completed", outcome: "traded", not_me: "" }]);
      expect(D.dealCards(fan.id)).toHaveLength(1);
    }
  });
  it("does not come back once the vendor has put the card back on sale", () => {
    const mine = card(fan, "Typhlosion"), t = done(mine);
    D.tradeHappened(fan.id, t, false);
    D.setStatus(vault.id, theirs, "available");
    expect(() => D.tradeHappened(fan.id, t, true)).toThrow(/Lugia is back in the vendor’s case/);
    expect(as(mine)).toBeNull();
  });
  it("gives back one of several, a card in their own case, and one the vendor had added already", () => {
    D.registerForShow(fan.id, show, "C1");
    const several = card(fan, "Eevee", { quantity: 3 }), shown = card(fan, "Vaporeon"), added = card(fan, "Jolteon"), two = card(fan, "Flareon", { quantity: 2 });
    D.addCardsToCase(fan.id, show, [shown, two]);
    const t = done(several, shown, added, two);
    expect([D.getCard(several)!.quantity, D.getCaseEntry(entry(shown))!.status, D.getCard(two)!.quantity]).toEqual([2, "traded", 1]);
    for (const d of D.dealCards(vault.id).filter((x) => x.name === "Jolteon" || x.name === "Eevee")) D.claimDeal(vault.id, d.deal);
    expect(taken(added)).toBeDefined();
    D.tradeHappened(fan.id, t, false);
    expect([D.getCard(several)!.quantity, D.getCaseEntry(entry(shown))!.status, D.getCard(two)!.quantity]).toEqual([3, "available", 2]);
    for (const id of [several, shown, added, two]) expect([as(id), taken(id)]).toEqual([null, undefined]);
    // And after all: the same four go again.
    D.tradeHappened(fan.id, t, true);
    expect([D.getCard(several)!.quantity, as(shown), as(added), D.getCard(two)!.quantity]).toEqual([2, "traded", "traded", 1]);
  });
  it("leaves alone what they said about a card themselves since", () => {
    const kept = card(fan, "Eevee"), sold = card(fan, "Vaporeon"), t = done(kept, sold);
    D.notSold(fan.id, kept); D.notSold(fan.id, sold); D.sellMine(fan.id, sold, 1, 1);
    D.tradeHappened(fan.id, t, false);
    expect([as(kept), as(sold)]).toEqual([null, "sold"]);
  });
  it("cannot be denied by somebody who has added the card, until they give it back", () => {
    const mine = card(fan, "Typhlosion"), t = done(mine), got = D.claimDeal(fan.id, D.dealCards(fan.id)[0].deal).card_id;
    expect(tradeState(D.getTrade(vault.id, t)).detail).toBe("You both say the cards changed hands.");
    expect(() => D.tradeHappened(fan.id, t, false)).toThrow(/added Lugia .*Give it back/);
    D.giveBack(fan.id, got);
    D.tradeHappened(fan.id, t, false);
    expect(as(mine)).toBeNull();
  });
  it("is not asked about a trade that nobody called done, and a hold of a trade is answered on the trade", () => {
    const t = agree(card(fan, "Typhlosion"));
    for (const yes of [true, false]) expect(() => D.tradeHappened(fan.id, t, yes)).toThrow(/Nobody has said/);
    D.cancelTrade(fan.id, t);
    expect(() => D.tradeHappened(fan.id, t, true)).toThrow(/Nobody has said/);
    const u = done(card(fan, "Eevee")), id = (getDb().prepare("SELECT MAX(id) AS id FROM reservations").get() as { id: number }).id;
    expect(() => D.notMyHold(fan.id, id)).toThrow(/page of that trade/);
    D.tradeHappened(fan.id, u, false);
    expect(() => D.notMyHold(fan.id, id, true)).toThrow(/page of that trade/);
  });
});

describe("two people who say two things", () => {
  const alerts = () => D.listNotifications(vault.id).filter((n) => /did not happen/.test(n.text));
  it("tells the vendor once, who can answer once, and both sentences stay for both while it counts for nobody", () => {
    const t = done(card(fan, "Typhlosion"));
    expect(() => D.tradeStands(vault.id, t)).toThrow(/Nobody says/);
    D.tradeHappened(fan.id, t, false);
    expect(alerts().map((n) => [n.kind, n.href])).toEqual([["trade", `/inbox/${D.getTrade(vault.id, t).thread_id}#trade-${t}`]]);
    expect(() => D.tradeStands(fan.id, t)).toThrow(/Only the vendor/);
    expect(() => D.tradeStands(makeUser("Eve").id, t)).toThrow(/not found/);
    D.tradeStands(vault.id, t); D.tradeStands(vault.id, t);
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM trade_messages WHERE trade_id = ? AND event = 'stands'").get(t) as { n: number }).n).toBe(1);
    expect(tradeState(D.getTrade(vault.id, t))).toMatchObject({ label: "Not counted", detail: "You said the cards changed hands. Casey says that did not happen. You answered: it did happen. This counts for nobody." });
    expect(tradeState(D.getTrade(fan.id, t)).detail).toBe("Vault says the cards changed hands. You said that did not happen. Vault answered: it did happen. This counts for nobody.");
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM trades WHERE status = 'completed'").get() as { n: number }).n).toBe(0);
    // Taken back, the alert is no longer so. Saying no again rings nobody a second time.
    D.tradeHappened(fan.id, t, true);
    expect(alerts()).toEqual([]);
    D.tradeHappened(fan.id, t, false);
    expect(alerts()).toEqual([]);
  });
  it("lets the vendor add what they got, and leaves the other person's card theirs", () => {
    const mine = card(fan, "Typhlosion"), several = card(fan, "Eevee", { quantity: 3 }), t = done(mine, several);
    D.tradeHappened(fan.id, t, false);
    for (const d of D.dealCards(vault.id)) {
      const got = D.claimDeal(vault.id, d.deal);
      expect(D.getCard(got.card_id)).toMatchObject({ owner_id: vault.id, name: d.name, quantity: 1 });
    }
    expect(D.dealCards(vault.id)).toEqual([]);
    expect([as(mine), taken(mine), D.getCard(mine)!.quantity, D.getCard(several)!.quantity, D.sellableIds(fan.id)]).toEqual([null, undefined, 1, 3, [mine, several]]);
    expect(D.dealCards(fan.id)).toEqual([]);
    // After all: theirs goes, and the vendor has it once.
    D.tradeHappened(fan.id, t, true);
    expect([as(mine), D.getCard(several)!.quantity, D.dealCards(vault.id)]).toEqual(["traded", 2, []]);
  });
});

describe("a trade that waits for their word", () => {
  const facts = () => D.whatNow(D.getShow(show)!, fan.id).suggestions.map((s) => [s.key, s.text, s.href]);
  const waits = () => [D.tradesWaitingCount(fan.id), D.tradesWaitingAt(fan.id, show).length, facts().filter(([k]) => k.startsWith("done:")).length];
  it("is asked about in What now?, on My table and at Trades until they answer, and only them", () => {
    const t = agree(card(fan, "Typhlosion"));
    expect(waits()).toEqual([0, 0, 0]);
    D.completeTrade(vault.id, t);
    const { thread_id, unsaid } = D.getTrade(fan.id, t);
    expect([unsaid, D.getTrade(vault.id, t).unsaid, waits()]).toEqual([true, false, [1, 1, 1]]);
    expect(facts()[0]).toEqual([`done:${t}`, "Vault says your trade is done: their Lugia for your Typhlosion. Is that right?", `/inbox/${thread_id}#trade-${t}`]);
    expect(D.tradesWaitingAt(fan.id, show)).toEqual([{ thread_id, other_name: "Vault", done: true }]);
    expect([D.tradesWaitingCount(vault.id), D.tradesWaitingAt(vault.id, show), D.tradesWaitingAt(fan.id, show + 1)]).toEqual([0, [], []]);
    D.tradeHappened(fan.id, t, false);
    expect(waits()).toEqual([0, 0, 0]);
    D.tradeHappened(fan.id, t, true);
    expect(waits()).toEqual([0, 0, 0]);
  });
  it("gives them no card before they have said so: adding it is not an answer", () => {
    const t = done(card(fan, "Typhlosion")), [{ deal }] = D.dealCards(fan.id);
    expect(() => D.assertSaid(fan.id, deal)).toThrow(/Say first whether the cards changed hands/);
    // The vendor has said it already, and other deals ask nothing.
    for (const d of [D.dealCards(vault.id)[0].deal, "r:1", "l:1:0"]) expect(() => D.assertSaid(vault.id, d)).not.toThrow();
    D.tradeHappened(fan.id, t, true);
    expect(() => D.assertSaid(fan.id, deal)).not.toThrow();
  });
});

describe("cert numbers in a trade", () => {
  const certs = (u: User, t: number) => { const v = D.getTrade(u.id, t); return [...v.give, ...v.get].map((c) => c.cert); };
  it("are there for both once it is agreed, not before, and not after it is called off", () => {
    const slab = card(fan, "Typhlosion", { grader: "PSA", grade: "10", cert_number: "48123456" }), none = card(fan, "Eevee", { grader: "CGC", grade: "9" }), raw = card(fan, "Vaporeon");
    const t = propose(slab, none, raw);
    expect([...certs(fan, t), ...certs(vault, t)].every((c) => c === null)).toBe(true);
    expect(JSON.stringify([D.getTrade(vault.id, t), D.draftCounter(vault.id, t).get])).not.toContain("48123456");
    D.acceptTrade(vault.id, t);
    expect(certs(fan, t)).toEqual(["48123456", "", null, "49430966"]);
    expect(certs(vault, t)).toEqual(["49430966", "48123456", "", null]);
    D.cancelTrade(fan.id, t);
    expect(certs(vault, t).every((c) => c === null)).toBe(true);
  });
  it("stay those that were agreed on, also in the record", () => {
    const slab = card(fan, "Typhlosion", { grader: "PSA", grade: "10", cert_number: "48123456" }), t = agree(slab);
    D.updateCard(fan.id, slab, { cert_number: "11111111" });
    D.completeTrade(vault.id, t);
    expect(certs(vault, t)).toEqual(["49430966", "48123456"]);
    D.tradeHappened(fan.id, t, false);
    expect(certs(fan, t)).toEqual(["48123456", "49430966"]);
  });
});
