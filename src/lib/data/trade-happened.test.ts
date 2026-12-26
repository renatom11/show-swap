// The vendor alone says that a trade is done. The other person can say yes, or that it did not happen, and then it counts for nobody.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { User } from "@/lib/types";
import { tradeState } from "@/app/trades/_lib/state";
import * as D from ".";
import { LET_GO } from "./missing-settle";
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
    expect(tradeState(mine)).toMatchObject({ label: "Vault says you swapped the cards" });
    expect(tradeState(D.getTrade(vault.id, t))).toMatchObject({ label: "Traded", detail: "You said you swapped the cards. Casey has not answered yet." });
    const alerts = D.listNotifications(fan.id).filter((n) => /you swapped the cards|My cards/.test(n.text));
    expect(alerts.map((n) => [n.kind, n.href])).toEqual([["trade", `/inbox/${mine.thread_id}#trade-${t}`]]);
  });
  it("counts for both with a yes, which only the other person can say", () => {
    const mine = card(fan, "Typhlosion"), t = done(mine);
    expect(() => D.tradeHappened(vault.id, t, true)).toThrow(/other person/);
    expect(() => D.tradeHappened(makeUser("Eve").id, t, false)).toThrow(/not found/);
    D.tradeHappened(fan.id, t, true);
    for (const u of [fan, vault]) expect(tradeState(D.getTrade(u.id, t)).detail).toBe("You both say you swapped the cards.");
    expect(as(mine)).toBe("traded");
  });
  it("counts for nobody after “No, we did not swap”: the card is theirs again, both read it, and the hold is no visit", () => {
    const mine = card(fan, "Typhlosion"), t = done(mine);
    expect([as(mine), D.dealCards(fan.id).length, D.dealCards(vault.id)]).toEqual([null, 1, []]);
    D.tradeHappened(fan.id, t, false); D.tradeHappened(fan.id, t, false);
    expect([as(mine), taken(mine), D.sellableIds(fan.id)]).toEqual([null, undefined, [mine]]);
    expect([D.dealCards(fan.id), D.dealCards(vault.id).map((d) => d.name)]).toEqual([[], []]);
    expect(hold()).toEqual({ status: "cancelled", outcome: "", not_me: "trade" });
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM trades WHERE status = 'completed'").get() as { n: number }).n).toBe(0);
    expect(tradeState(D.getTrade(fan.id, t))).toMatchObject({ label: "Not counted", detail: expect.stringMatching(/Vault says .* You said you did not/) });
    expect(tradeState(D.getTrade(vault.id, t))).toMatchObject({ label: "Not counted", detail: expect.stringMatching(/You said .* Casey says you did not/) });
    // What the vendor's case says is the vendor's word, and theirs to change.
    expect(D.getCaseEntry(theirs)!.status).toBe("traded");
  });
  it("is what it was with “We did swap after all”, and can be taken back again", () => {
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
    D.tradeHappened(fan.id, t, true);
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
    D.tradeHappened(fan.id, t, true);
    D.notSold(fan.id, kept); D.notSold(fan.id, sold); D.sellMine(fan.id, sold, 1, 1);
    D.tradeHappened(fan.id, t, false);
    expect([as(kept), as(sold)]).toEqual([null, "sold"]);
  });
  it("cannot be denied by somebody who has added the card, and giving it back does not bring back their own (VICTOR-31)", () => {
    const mine = card(fan, "Typhlosion"), t = done(mine), got = D.claimDeal(fan.id, D.dealCards(fan.id)[0].deal).card_id;
    expect(tradeState(D.getTrade(vault.id, t)).detail).toBe("You both say you swapped the cards.");
    expect(() => D.tradeHappened(fan.id, t, false)).toThrow(/added Lugia .*Give it back/);
    D.giveBack(fan.id, got);
    expect(() => D.tradeHappened(fan.id, t, false)).toThrow(/Say on the trade which cards you have/);
    expect(as(mine)).toBe("traded");
    D.haveAgain(vault.id, t, true);
    expect(() => D.tradeHappened(fan.id, t, false)).toThrow(/Say on the trade which cards you have/);
    expect(as(mine)).toBe("traded");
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
  const alerts = () => D.listNotifications(vault.id).filter((n) => /did not swap/.test(n.text));
  it("tells the vendor once, who can answer once, and both sentences stay for both while it counts for nobody", () => {
    const t = done(card(fan, "Typhlosion"));
    expect(() => D.tradeStands(vault.id, t)).toThrow(/Nobody says/);
    D.tradeHappened(fan.id, t, false);
    expect(alerts().map((n) => [n.kind, n.href])).toEqual([["trade", `/inbox/${D.getTrade(vault.id, t).thread_id}#trade-${t}`]]);
    expect(() => D.tradeStands(fan.id, t)).toThrow(/Only the vendor/);
    expect(() => D.tradeStands(makeUser("Eve").id, t)).toThrow(/not found/);
    D.tradeStands(vault.id, t); D.tradeStands(vault.id, t);
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM trade_messages WHERE trade_id = ? AND event = 'stands'").get(t) as { n: number }).n).toBe(1);
    expect(tradeState(D.getTrade(vault.id, t))).toMatchObject({ label: "Not counted", detail: "You said you swapped the cards. Casey says you did not. You answered: you did swap. ShowSwap counts no trade as long as you do not agree." });
    expect(tradeState(D.getTrade(fan.id, t)).detail).toBe("Vault says you swapped the cards. You said you did not. Vault answered: you did swap. ShowSwap counts no trade as long as you do not agree.");
    expect((getDb().prepare("SELECT COUNT(*) AS n FROM trades WHERE status = 'completed'").get() as { n: number }).n).toBe(0);
    // Taken back, the alert is no longer so. Saying no again rings nobody a second time.
    D.tradeHappened(fan.id, t, true);
    expect(alerts()).toEqual([]);
    D.tradeHappened(fan.id, t, false);
    expect(alerts()).toEqual([]);
  });
});

describe("one slab, one collection", () => {
  const CERT = "48123456";
  let slab: number;
  /** In whose cards the slab counts: a card that went is marked, a disputed one says so. */
  const where = () => (getDb().prepare("SELECT id, owner_id FROM cards WHERE cert_number = ? AND quantity > 0 ORDER BY id").all(CERT) as { id: number; owner_id: number }[])
    .filter((c) => !D.wentOf(c.owner_id, [c.id]).get(c.id)?.as).map((c) => `${c.owner_id === fan.id ? "Casey" : c.owner_id === vault.id ? "Vault" : "Else"}${D.isDisputed(c.id, c.owner_id) ? ", disputed" : ""}`);
  const line = (t: number) => `t:${(getDb().prepare("SELECT id FROM trade_cards WHERE trade_id = ? AND side = 'attendee'").get(t) as { id: number }).id}`;
  const pages = (kind = "move") => (getDb().prepare("SELECT COUNT(*) AS n FROM passport_pages p JOIN cards c ON c.id = p.card_id WHERE c.cert_number = ? AND p.kind = ?").get(CERT, kind) as { n: number }).n;
  beforeEach(() => { slab = card(fan, "Typhlosion", { grader: "PSA", grade: "10", cert_number: CERT }); });

  it("stays with its owner, promised, until they have answered: the vendor can add nothing and no passport says it moved", () => {
    const t = done(slab);
    expect([where(), as(slab), taken(slab), D.promisedBy(fan.id).get(slab)?.asks]).toEqual([["Casey"], null, "is promised in another trade", 1]);
    expect(D.dealCards(vault.id)).toEqual([]);
    expect(() => D.claimDeal(vault.id, line(t))).toThrow(/not one of yours/);
    expect([where(), pages()]).toEqual([["Casey"], 0]);
  });
  it("goes over with their yes, and the vendor hears that they can add it", () => {
    const t = done(slab);
    D.tradeHappened(fan.id, t, true); D.tradeHappened(fan.id, t, true);
    expect([where(), as(slab)]).toEqual([[], "traded"]);
    expect(D.listNotifications(vault.id).filter((n) => /Typhlosion can go into My cards/.test(n.text))).toHaveLength(1);
    const got = D.claimDeal(vault.id, line(t)).card_id;
    expect([where(), D.getCard(got)!.cert_number, D.getPassport(got)!.moves]).toEqual([["Vault"], CERT, 1]);
  });
  it("goes over when they take the vendor's card, before the word or after it", () => {
    done(slab);
    D.claimDeal(fan.id, D.dealCards(fan.id)[0].deal);
    expect([as(slab), D.dealCards(vault.id).map((d) => d.name)]).toEqual(["traded", ["Typhlosion"]]);
  });
  it("comes back with “No, we did not swap”, and the vendor's untouched entry goes with its passport; after all, it can be added again", () => {
    const t = done(slab);
    D.tradeHappened(fan.id, t, true);
    const got = D.claimDeal(vault.id, line(t)).card_id;
    D.tradeHappened(fan.id, t, false);
    expect([where(), D.getCard(got), pages(), D.dealCards(vault.id), taken(slab)]).toEqual([["Casey"], null, 0, [], undefined]);
    expect(() => D.claimDeal(vault.id, line(t))).toThrow();
    D.tradeHappened(fan.id, t, true);
    expect(where()).toEqual([]);
    D.claimDeal(vault.id, line(t));
    expect([where(), pages()]).toEqual([["Vault"], 1]);
  });
  it("keeps an entry the vendor has worked on, marked as disputed there, in its passport and with whoever has it next", () => {
    const t = done(slab);
    D.tradeHappened(fan.id, t, true);
    const got = D.claimDeal(vault.id, line(t)).card_id;
    D.updateCard(vault.id, got, { notes: "Showcase 2" });
    D.tradeHappened(fan.id, t, false);
    expect([where(), D.getCard(got)!.notes]).toEqual([["Casey", "Vault, disputed"], "Showcase 2"]);
    const p = () => D.getPassport(got)!;
    expect([p().pages.at(-1), p().moves]).toEqual([expect.objectContaining({ kind: "move", disputed: true }), 0]);
    D.tradeHappened(fan.id, t, true);
    expect([where(), p().moves]).toEqual([["Vault"], 1]);
    // Sold on: the mark follows the card.
    D.addCardsToCase(vault.id, show, [got]);
    D.setStatus(vault.id, entry(got), "sold");
    const desk = D.handoverDesk(vault.id, entry(got)), next = D.takeByCode(makeUser("Eve").id, desk.state === "code" ? desk.code : "");
    D.tradeHappened(fan.id, t, false);
    const on = D.getPassport(next.ok ? next.card_id : 0)!;
    expect(on.pages.filter((x) => x.kind === "move").map((x) => Boolean(x.kind === "move" && x.disputed))).toEqual([true, false]);
    expect(where()).toEqual(["Casey", "Else"]);
  });
  it("keeps a notice that the slab is missing until its owner has said that it went", () => {
    const t = done(slab), gone = () => getDb().prepare(`SELECT 1 FROM cards c WHERE c.id = ? AND ${LET_GO}`).get(slab) !== undefined;
    expect(gone()).toBe(false);
    D.tradeHappened(fan.id, t, true);
    expect(gone()).toBe(true);
  });
});

describe("a trade that waits for their word", () => {
  it("is the first thing in the line on every page, ahead of older answers to holds, until it is answered", () => {
    const more = ["Mew", "Muk"].map((n) => { const id = card(vault, n); D.addCardsToCase(vault.id, show, [id]); return entry(id); });
    const t = agree(card(fan, "Typhlosion")), holds = () => D.newsOf(fan.id).holds.map((h) => h.text);
    D.declineReservation(vault.id, D.requestReservation(fan.id, more[0]).id);
    D.completeTrade(vault.id, t);
    D.declineReservation(vault.id, D.requestReservation(fan.id, more[1]).id);
    expect(holds()).toHaveLength(3);
    expect(holds()[0]).toBe("Vault says you swapped the cards of your trade. Is that right?");
    D.tradeHappened(fan.id, t, false);
    expect(holds().every((h) => /can’t hold/.test(h))).toBe(true);
  });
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
    expect(() => D.assertSaid(fan.id, deal)).toThrow(/Say first whether you swapped the cards/);
    // Other deals ask nothing.
    for (const d of ["r:1", "l:1:0"]) expect(() => D.assertSaid(vault.id, d)).not.toThrow();
    D.tradeHappened(fan.id, t, true);
    expect(() => D.assertSaid(fan.id, deal)).not.toThrow();
  });
});

describe("cert numbers in a trade", () => {
  const certs = (u: User, t: number) => { const v = D.getTrade(u.id, t); return [...v.give, ...v.get].map((c) => c.cert); };
  it("are there for both once it is agreed, not before, and stay when it is stopped", () => {
    const slab = card(fan, "Typhlosion", { grader: "PSA", grade: "10", cert_number: "48123456" }), none = card(fan, "Eevee", { grader: "CGC", grade: "9" }), raw = card(fan, "Vaporeon");
    const t = propose(slab, none, raw);
    expect([...certs(fan, t), ...certs(vault, t)].every((c) => c === null)).toBe(true);
    expect(JSON.stringify([D.getTrade(vault.id, t), D.draftCounter(vault.id, t).get])).not.toContain("48123456");
    D.acceptTrade(vault.id, t);
    expect(certs(fan, t)).toEqual(["48123456", "", null, "49430966"]);
    expect(certs(vault, t)).toEqual(["49430966", "48123456", "", null]);
    D.cancelTrade(fan.id, t);
    expect([certs(fan, t), certs(vault, t)]).toEqual([["48123456", "", null, "49430966"], ["49430966", "48123456", "", null]]);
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

describe("“We swapped the cards”, said by the visitor first", () => {
  /** Everything of the vendor's that must not move on somebody else's word. */
  const vendors = () => [D.getCaseEntry(theirs)!.status, D.dealCards(vault.id), D.dealCards(fan.id), (getDb().prepare("SELECT COUNT(*) AS n FROM passport_pages WHERE kind = 'move'").get() as { n: number }).n,
    (getDb().prepare("SELECT COUNT(*) AS n FROM show_cards WHERE status IN ('sold','traded')").get() as { n: number }).n, D.getTrade(vault.id, t).status];
  const stops = () => D.getWalk(fan.id, show).stops.map((s) => s.booth);
  let t: number, mine: number, before: unknown[];
  beforeEach(() => { mine = card(fan, "Typhlosion"); t = agree(mine); before = vendors(); });

  it("is told to the visitor as done once the vendor says so too", () => {
    D.saySwapped(fan.id, t, true);
    expect(D.newsOf(fan.id).done).toBeUndefined();
    D.completeTrade(vault.id, t);
    expect(D.newsOf(fan.id)).toMatchObject({ done: { text: expect.stringMatching(/^The trade is done\. Vault says too/) }, wrote: { who: "Vault", step: true } });
  });
  it("is a question to the vendor and changes nothing of theirs, and with “No, we did not swap” all is as it was agreed", () => {
    const was = [stops(), taken(mine), D.getTrade(fan.id, t).says];
    D.saySwapped(fan.id, t, true); D.saySwapped(fan.id, t, true);
    expect([vendors(), as(mine), taken(mine)]).toEqual([before, null, "is promised in another trade"]);
    expect(D.newsOf(vault.id).holds.map((h) => h.text)).toEqual(["Casey says you swapped the cards of your trade. Is that right?"]);
    expect([D.getTrade(vault.id, t).unsaid, D.tradesWaitingAt(vault.id, show)]).toEqual([true, [expect.objectContaining({ other_name: "Casey", done: true })]]);
    expect(() => D.answerSwapped(fan.id, t, false)).toThrow(/vendor/);
    D.answerSwapped(vault.id, t, false);
    expect([vendors(), [stops(), taken(mine), D.getTrade(fan.id, t).says], D.newsOf(vault.id).holds, D.tradesWaitingAt(vault.id, show)]).toEqual([before, was, [], []]);
    expect(D.listNotifications(fan.id)[0].text).toMatch(/^Vault says you have not swapped .+ for .+ yet\. See what to do now\.$/);
  });
  it("can be taken back, and then the vendor is not asked any more", () => {
    D.saySwapped(fan.id, t, true); D.saySwapped(fan.id, t, false);
    expect([vendors(), D.newsOf(vault.id).holds, D.getTrade(fan.id, t).says]).toEqual([before, [], ""]);
    expect(() => D.answerSwapped(vault.id, t, false)).toThrow(/taken that back/);
  });
  it("is asked once more after a no, and then no more", () => {
    D.saySwapped(fan.id, t, true); D.saySwapped(fan.id, t, false); D.saySwapped(fan.id, t, true);
    D.answerSwapped(vault.id, t, false);
    expect(D.saidEnough(t)).toBe(false);
    D.saySwapped(fan.id, t, true); D.answerSwapped(vault.id, t, false);
    expect(D.saidEnough(t)).toBe(true);
    expect(() => D.saySwapped(fan.id, t, true)).toThrow(/no to that already/);
    expect([D.newsOf(vault.id).holds, D.getTrade(vault.id, t).status]).toEqual([[], "accepted"]);
    // The vendor can still say that it is done.
    expect(D.completeTrade(vault.id, t).status).toBe("completed");
  });
  it("is done once, whoever is first when both tap", () => {
    D.saySwapped(fan.id, t, true); D.completeTrade(vault.id, t);
    expect([D.getTrade(fan.id, t).says, as(mine), D.dealCards(fan.id).length, D.dealCards(vault.id).length]).toEqual(["yes", "traded", 1, 1]);
    expect(() => D.completeTrade(vault.id, t)).toThrow();
    expect(D.newsOf(fan.id).holds.concat(D.newsOf(vault.id).holds).filter((h) => /Is that right/.test(h.text))).toEqual([]);
    expect(D.listNotifications(fan.id)[0].text).toMatch(/^Vault says too that you swapped the cards of your trade\. .* can go into My cards now\.$/);
    // The other way round: the vendor was faster.
    const more = card(vault, "Lugia"), other = card(fan, "Vaporeon");
    D.addCardsToCase(vault.id, show, [more]);
    const u = D.proposeTrade(fan.id, { attendeeCards: [other], vendorCards: [entry(more)], note: "" }).id;
    D.acceptTrade(vault.id, u); D.completeTrade(vault.id, u);
    expect([D.saySwapped(fan.id, u, true).says, as(other)]).toEqual(["yes", "traded"]);
  });
  it("does not send them back to the table, and never confirms itself", () => {
    expect(stops()).toEqual(["A1"]);
    D.saySwapped(fan.id, t, true);
    expect(stops()).toEqual([]);
    getDb().prepare("UPDATE trades SET updated_at = '2020-01-01T00:00:00.000Z'").run();
    getDb().prepare("UPDATE shows SET starts_on = '2020-01-01', ends_on = '2020-01-02'").run();
    expect([D.getTrade(vault.id, t).status, D.getCaseEntry(theirs)!.status === "traded", as(mine), D.dealCards(vault.id)]).toEqual(["accepted", false, null, []]);
  });
  it("reminds whoever said it first to ask the other one, that day and until there is an answer", () => {
    const now = (u: User, at?: Date) => D.whatNow(D.getShow(show)!, u.id, {}, at).suggestions.filter((s) => s.key.startsWith("said:")).map((s) => [s.text, s.href]);
    expect([now(fan), now(vault)]).toEqual([[], []]);
    D.saySwapped(fan.id, t, true);
    const link = `/inbox/${D.getTrade(fan.id, t).thread_id}#trade-${t}`;
    expect([now(fan), now(vault)]).toEqual([[["Ask Vault to tap “Yes, we swapped” for Lugia on their own phone. Then your trade is finished.", link]], []]);
    // Something else comes first: the line is still there without a tap.
    const other = card(vault, "Mewtwo"); D.addCardsToCase(vault.id, show, [other]);
    D.confirmReservation(vault.id, D.requestReservation(fan.id, entry(other)).id);
    expect(D.whatNow(D.getShow(show)!, fan.id).suggestions[0].text).toMatch(/holding your Mewtwo.* And ask Vault to tap “Yes, we swapped” for Lugia\.$/);
    D.answerSwapped(vault.id, t, false);
    expect(now(fan)).toEqual([]);
    // The vendor first: then the vendor is reminded, until the answer.
    D.completeTrade(vault.id, t);
    expect([now(fan), now(vault)]).toEqual([[], [["Ask Casey to tap “Yes, we swapped” for Typhlosion on their own phone. Then your trade is finished.", link]]]);
    getDb().prepare("UPDATE trades SET updated_at = '2020-01-01T12:00:00.000Z'").run();
    expect(now(vault)).toEqual([]);
    getDb().prepare("UPDATE trades SET updated_at = ?").run(new Date().toISOString());
    expect(now(vault)).toHaveLength(1);
    D.tradeHappened(fan.id, t, true);
    expect(now(vault)).toEqual([]);
  });
  it("is forgotten when the trade is called off", () => {
    D.saySwapped(fan.id, t, true); D.cancelTrade(vault.id, t);
    expect([D.getTrade(fan.id, t).says, D.getTrade(fan.id, t).status, taken(mine)]).toEqual(["", "cancelled", undefined]);
  });
});
