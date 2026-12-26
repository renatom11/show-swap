// "Give my cards to a vendor for the day" (./lent.ts): both sides, what a stranger can find out, and everything else that touches the card meanwhile.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Card, Show, User } from "@/lib/types";
import {
  LENT_CODE_OFF, acceptTrade, addCardsToCase, applyPackTicks, askLent, denyLent, blockPerson, bulkSetIntent, bulkUpdateCase, completeReservation, confirmReservation, createCard, createShow, createWant, deleteAccount, deleteCard,
  dropLent, getCard, getCase, getCaseEntry, gotLent, handoverDesk, haveItAgain, leaveShow, lendCards, lentHere, lentNews, lentOptions, lentPage, listMyCards, listNotifications, makeLot, notMine, offerLent, openLent, packList,
  proposeTrade, publicPassport, registerForShow, removeFromCase, removeManyFromCase, requestReservation, returnLent, saveImport, searchAllShows, searchShow, setLocation, setStatus, slabsAtShow, takeBack, takeByCode, updateCard,
  updateRegistration, whereLent, getPassport, giveBack, setNamedInPassports,
} from "@/lib/data";
import * as data from "@/lib/data";
import { letAsideGo, sayAside } from "./aside";
import { sweepPastShows } from "./after-show";
import { boxCards } from "./boxes";
import { waitWords, lentStory, ownerWords, vendorWords } from "@/lib/lent/words";
import { printedIn } from "./pocket";
import { freshDb, imported, makeUser } from "./testkit";
import { getTrail } from "./trail";

let vendor: User, owner: User, buyer: User, other: User, boss: User, show: Show, card: Card;
const DAY = 86_400_000, day = (n: number) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);
const row = <T = Record<string, unknown>>(sql: string, ...p: (string | number)[]) => getDb().prepare(sql).get(...p) as T;
const offer = (u = owner) => row<{ id: number; code: string; v: number; got: string; until: number }>("SELECT * FROM lent_offers WHERE owner_id = ?", u.id);
const texts = (u: User) => listNotifications(u.id).filter((n) => n.kind === "lent").map((n) => n.text);
const news = (u: User) => texts(u)[0];
/** The whole way in. The number of the entry in the case. */
function lend(c: Card = card, to = vendor, at = show, by = owner): number {
  offerLent(by.id, at.id, [c.id]);
  openLent(to.id, at.id, offer(by).code);
  gotLent(to.id, offer(by).id, [c.id]);
  lendCards(by.id, offer(by).id, offer(by).v);
  return entryOf(c);
}
const entryOf = (c: Card) => row<{ id: number }>("SELECT id FROM show_cards WHERE card_id = ? AND lent > 0 ORDER BY id DESC", c.id)?.id;
const loan = (c: Card = card) => row<{ id: number; state: string; asked_at: string; owner_at: string; vendor_at: string; show_card_id: number | null }>("SELECT * FROM lent_cards WHERE card_id = ? ORDER BY id DESC", c.id);

beforeEach(() => {
  freshDb();
  boss = makeUser("Boss"); vendor = makeUser("Vintage Vault"); owner = makeUser("Casey"); buyer = makeUser("Robin"); other = makeUser("Paldea Pulls");
  show = createShow(boss.id, { name: "Motor City", starts_on: day(0), ends_on: day(0), timezone: "UTC" });
  registerForShow(vendor.id, show.id, "A12");
  registerForShow(other.id, show.id, "B4");
  addCardsToCase(vendor.id, show.id, [createCard(vendor.id, { name: "Pikachu", intent: "for_sale" }).id]);
  addCardsToCase(other.id, show.id, [createCard(other.id, { name: "Snorlax", intent: "for_sale" }).id]);
  card = createCard(owner.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, grader: "PSA", grade: "8", cert_number: "12345678", notes: "paid 900", intent: "sale_or_trade" });
});
afterEach(() => { vi.useRealTimers(); });

describe("while the vendor waits for the yes", () => {
  const first = (u: User) => data.whatNow(show, u.id).suggestions[0];
  it("is the first thing the show's page says to the owner, and to nobody else", () => {
    // Something else that is urgent.
    requestReservation(owner.id, data.getCase(data.getRegistration(vendor.id, show.id)!.id)[0].show_card_id, "", "now");
    offerLent(owner.id, show.id, [card.id]);
    openLent(vendor.id, show.id, offer().code);
    expect(first(owner).key).not.toMatch(/^lent/);
    gotLent(vendor.id, offer().id, [card.id]);
    expect(first(owner)).toMatchObject({ text: "Vintage Vault, booth A12, waits for your yes: they have your Charizard in their hand, for their case.", href: `/shows/${show.slug}/lent`, action: "See it and answer" });
    const bell = () => listNotifications(owner.id).filter((n) => n.kind === "lent").map((n) => n.text);
    expect(bell()).toEqual([`Vintage Vault waits for your yes: they have your Charizard in their hand, for their case at ${show.name}.`]);
    for (const u of [vendor, other, buyer]) expect(data.whatNow(show, u.id).suggestions.some((s) => s.key.startsWith("lent"))).toBe(false);
    lendCards(owner.id, offer().id, offer().v);
    expect(data.whatNow(show, owner.id).suggestions.some((s) => s.key.startsWith("lent"))).toBe(false);
    expect(bell()).toEqual([]);
  });
});

describe("going in", () => {
  it("counts only when both have said yes, and to what is in the vendor's hand", () => {
    const second = createCard(owner.id, { name: "Blastoise", intent: "for_sale" });
    offerLent(owner.id, show.id, [card.id, second.id]);
    expect(entryOf(card)).toBeUndefined();
    openLent(vendor.id, show.id, ` ${offer().code.toLowerCase()} `);
    expect(offer().code).toBe("");
    const seen = lentPage(vendor.id, show.id).desk!.offers[0];
    expect(seen.cards.map((c) => [c.name, c.cert])).toEqual([["Blastoise", ""], ["Charizard", "5678"]]);
    expect(JSON.stringify(seen)).not.toMatch(/Casey|12345678|paid 900/);
    expect(() => lendCards(owner.id, offer().id, offer().v)).toThrow(/changed which/);
    gotLent(vendor.id, offer().id, [card.id, 999, other.id]);
    expect(entryOf(card)).toBeUndefined();
    expect(lentPage(owner.id, show.id).offer).toMatchObject({ table: { vendor: "Vintage Vault", booth: "A12" }, ticked: true });
    lendCards(owner.id, offer().id, offer().v);
    expect(offer()).toBeUndefined();
    expect(entryOf(second)).toBeUndefined();
    const mine = lentPage(owner.id, show.id).mine, theirs = lentPage(vendor.id, show.id).desk!.lines;
    expect(mine).toMatchObject([{ other: "Vintage Vault", booth: "A12", state: "in", title: expect.stringContaining("Charizard"), cert: "" }]);
    expect(theirs).toMatchObject([{ other: "Casey", state: "in", cert: "12345678", put: mine[0].put }]);
    expect(news(vendor)).toMatch(/Casey said yes.*not yours/);
    expect(getCard(card.id)).toMatchObject({ owner_id: owner.id, cert_number: "12345678" });
  });

  it("does not take a yes to something else than what was on the screen", () => {
    const second = createCard(owner.id, { name: "Blastoise" });
    offerLent(owner.id, show.id, [card.id, second.id]);
    openLent(vendor.id, show.id, offer().code);
    gotLent(vendor.id, offer().id, [card.id]);
    const v = offer().v;
    gotLent(vendor.id, offer().id, [second.id]);
    expect(() => lendCards(owner.id, offer().id, v)).toThrow(/just changed/);
    expect(row("SELECT COUNT(*) AS n FROM lent_cards")).toEqual({ n: 0 });
    // Twice in a row, because the answer was lost on the way.
    const { id, v: now } = offer();
    lendCards(owner.id, id, now);
    expect(() => lendCards(owner.id, id, now)).not.toThrow();
    expect(row("SELECT COUNT(*) AS n FROM lent_cards")).toEqual({ n: 1 });
  });

  it("gives a code to one vendor, once, for ten minutes", () => {
    // Eleven minutes from now can be tomorrow.
    getDb().prepare("UPDATE shows SET ends_on = ?").run(day(1));
    offerLent(owner.id, show.id, [card.id]);
    const { code } = offer();
    expect(() => openLent(buyer.id, show.id, code)).toThrow(/need a table/);
    expect(() => openLent(owner.id, show.id, code)).toThrow(/your own code/);
    expect(() => openLent(vendor.id, show.id, "ZZZZZZ")).toThrow(LENT_CODE_OFF);
    expect(() => openLent(vendor.id, show.id, code, new Date(Date.now() + 11 * 60_000))).toThrow(LENT_CODE_OFF);
    openLent(vendor.id, show.id, code);
    expect(() => openLent(other.id, show.id, code)).toThrow(LENT_CODE_OFF);
    // Somebody who is not part of it can do nothing with its number.
    const { id } = offer();
    expect(() => gotLent(other.id, id, [card.id])).toThrow(/closed or has run out/);
    dropLent(other.id, id); dropLent(buyer.id, id);
    expect(offer()).toBeDefined();
    gotLent(vendor.id, id, [card.id]);
    expect(() => lendCards(vendor.id, id, offer().v)).toThrow(/closed or has run out/);
    expect(() => lendCards(owner.id, id, offer().v, new Date(Date.now() + 40 * 60_000))).toThrow(/closed or has run out/);
    dropLent(vendor.id, id);
    expect(offer()).toBeUndefined();
  });

  it("stops somebody who tries codes", () => {
    offerLent(owner.id, show.id, [card.id]);
    for (let i = 0; i < 10; i++) expect(() => openLent(vendor.id, show.id, `ZZZZZ${i}`)).toThrow(LENT_CODE_OFF);
    expect(() => openLent(vendor.id, show.id, offer().code)).toThrow(/lot of wrong codes/);
  });

  it("says the same to somebody they are apart from as to a wrong code", () => {
    offerLent(owner.id, show.id, [card.id]);
    blockPerson(owner.id, vendor.id);
    expect(() => openLent(vendor.id, show.id, offer().code)).toThrow(LENT_CODE_OFF);
  });

  it("drops what was not finished when they part", () => {
    offerLent(owner.id, show.id, [card.id]);
    openLent(vendor.id, show.id, offer().code);
    gotLent(vendor.id, offer().id, [card.id]);
    blockPerson(vendor.id, owner.id);
    expect(offer()).toBeUndefined();
  });

  it("is for the days of the show and the day before", () => {
    const far = createShow(boss.id, { name: "Later", starts_on: day(5), timezone: "UTC" });
    registerForShow(vendor.id, far.id, "A1");
    expect(() => offerLent(owner.id, far.id, [card.id])).toThrow(/day before/);
    expect(lentPage(owner.id, far.id).open).toBe(false);
    const soon = createShow(boss.id, { name: "Soon", starts_on: day(1), timezone: "UTC" });
    registerForShow(vendor.id, soon.id, "A1");
    expect(lend(card, vendor, soon)).toBeGreaterThan(0);
  });

  it("only takes cards of their own that are free", () => {
    const theirs = createCard(buyer.id, { name: "Mew" });
    expect(() => offerLent(owner.id, show.id, [theirs.id])).toThrow();
    expect(() => offerLent(owner.id, show.id, [])).toThrow(/Tick/);
    // Promised in a trade.
    updateCard(other.id, row<{ id: number }>("SELECT id FROM cards WHERE name = 'Snorlax'").id, { intent: "sale_or_trade" });
    const t = proposeTrade(owner.id, { attendeeCards: [card.id], vendorCards: [getCase(row<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", other.id).id)[0].show_card_id] });
    acceptTrade(other.id, t.id);
    expect(lentOptions(owner.id, show.id)[0].unavailable).toBeTruthy();
    expect(() => offerLent(owner.id, show.id, [card.id])).toThrow(/Charizard/);
  });

  it("asks again when the card was promised between the two yeses", () => {
    offerLent(owner.id, show.id, [card.id]);
    openLent(vendor.id, show.id, offer().code);
    gotLent(vendor.id, offer().id, [card.id]);
    deleteCard(owner.id, card.id);
    expect(() => lendCards(owner.id, offer().id, offer().v)).toThrow();
    expect(row("SELECT COUNT(*) AS n FROM lent_cards")).toEqual({ n: 0 });
  });

  it("puts one card in one case, however many there are of it", () => {
    updateCard(owner.id, card.id, { quantity: 3 });
    const sc = lend();
    expect(getCaseEntry(sc)!.quantity).toBe(1);
    expect(() => offerLent(owner.id, show.id, [card.id])).toThrow(/somebody else’s case/);
    // Another table of the owner's own, at the same show.
    registerForShow(owner.id, show.id, "C1");
    expect(addCardsToCase(owner.id, show.id, [card.id])).toMatchObject({ added: 0 });
  });

  it("does not take a card from the owner's own case at the same show", () => {
    registerForShow(owner.id, show.id, "C1");
    addCardsToCase(owner.id, show.id, [card.id]);
    expect(() => offerLent(owner.id, show.id, [card.id])).toThrow(/own case at this show/);
  });

  it("is not for a paused account, which can still get its cards back", () => {
    lend();
    pause(owner);
    expect(() => offerLent(owner.id, show.id, [card.id])).toThrow(/paused/);
    returnLent(owner.id, loan().id, true);
    returnLent(vendor.id, loan().id, true);
    expect(loan().state).toBe("back");
  });
});
const pause = (u: User) => getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '2026-01-01T00:00:00.000Z')").run(u.id);

describe("what others see", () => {
  it("is a card of that table, without whose it is, its cert number or a note", () => {
    getDb().prepare("INSERT INTO card_stories (card_id, story, updated_at) VALUES (?, 'From Casey''s grandmother', '')").run(card.id);
    updateCard(owner.id, card.id, { intent: "pc" });
    const sc = lend(), all = [getCaseEntry(sc), getCase(row<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", vendor.id).id), searchShow(show.id, { q: "charizard" }), searchAllShows("charizard"), getTrail(show.id), publicPassport(card.id, undefined, true)];
    expect(searchShow(show.id, { q: "charizard" })).toMatchObject([{ show_card_id: sc, booth: "A12", vendor_name: "Vintage Vault", owner_id: vendor.id }]);
    for (const x of all) expect(JSON.stringify(x)).not.toMatch(/12345678|Casey|paid 900|grandmother/);
    expect(JSON.stringify(slabsAtShow(show.id))).not.toMatch(/12345678/);
    expect(JSON.stringify([...printedIn(row<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", vendor.id).id)])).not.toMatch(/12345678/);
    // Everybody else's numbers are the entry's, never the owner's.
    expect(getCaseEntry(sc)!.owner_id).toBe(vendor.id);
  });

  it("does not name the owner in the passport, also when they have a table and let their name be shown", () => {
    const old = createShow(boss.id, { name: "Old one", starts_on: day(-3), ends_on: day(-3), timezone: "UTC" });
    getDb().prepare("INSERT INTO show_vendors (show_id, user_id, booth) VALUES (?, ?, 'Z9')").run(old.id, owner.id);
    getDb().prepare("INSERT INTO show_cards (show_vendor_id, card_id) VALUES ((SELECT id FROM show_vendors WHERE booth = 'Z9'), ?)").run(card.id);
    setNamedInPassports(owner.id, true);
    lend();
    expect(JSON.stringify(publicPassport(card.id, undefined, true))).not.toMatch(/Casey/);
    expect(getPassport(card.id)).not.toBeNull();
  });

  it("finds it for somebody who looks for one, and lets them ask for a hold at the table", () => {
    createWant(buyer.id, { query: "Charizard" });
    const sc = lend();
    expect(listNotifications(buyer.id).some((n) => n.kind === "want")).toBe(true);
    expect(() => requestReservation(owner.id, sc)).toThrow();
    const r = requestReservation(buyer.id, sc);
    expect(listNotifications(owner.id).some((n) => n.kind === "hold")).toBe(false);
    confirmReservation(vendor.id, r.id);
    expect(lentPage(owner.id, show.id).mine[0].status).toBe("reserved");
    expect(JSON.stringify(lentPage(owner.id, show.id))).not.toMatch(/Robin/);
  });
});

describe("while it is there", () => {
  it("is in none of the vendor's boxes: the same card of their own is", () => {
    const own = createCard(vendor.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, intent: "for_sale" });
    addCardsToCase(vendor.id, show.id, [own.id]);
    lend();
    const reg = row<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ? AND show_id = ?", vendor.id, show.id).id;
    expect(getCase(reg).filter((e) => e.name === "Charizard")).toHaveLength(2);
    expect(boxCards(reg).filter((c) => c.name === "Charizard").map((c) => c.card_id)).toEqual([own.id]);
  });
  it("is not the vendor's to change, take out, bundle, trade or pack", () => {
    const sc = lend(), reg = row<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", vendor.id).id;
    expect(() => updateCard(vendor.id, card.id, { name: "Mine" })).toThrow();
    expect(() => deleteCard(vendor.id, card.id)).toThrow();
    expect(() => bulkSetIntent(vendor.id, [card.id], "pc")).toThrow();
    expect(() => removeFromCase(vendor.id, sc)).toThrow(/not your card/);
    expect(() => removeManyFromCase(vendor.id, [sc])).toThrow();
    expect(getCaseEntry(sc)).not.toBeNull();
    const own = getCase(reg).find((e) => !e.lent)!;
    expect(() => makeLot(vendor.id, show.id, { name: "Two", showCardIds: [sc, own.show_card_id] })).toThrow(/not your card/);
    expect(() => proposeTrade(buyer.id, { attendeeCards: [createCard(buyer.id, { name: "Mew", intent: "for_trade" }).id], vendorCards: [sc] })).toThrow(/shown for a collector/);
    expect(() => leaveShow(vendor.id, show.id)).toThrow(/not yours/);
    expect(packList(vendor.id, show.id)!.items.map((i) => i.show_card_id)).toEqual([own.show_card_id]);
    expect(applyPackTicks(vendor.id, show.id, [{ cardId: card.id, do: "home", device: "d", clock: 1, ageMs: 0 }])).toMatchObject([{ outcome: "failed", message: expect.stringContaining("not yours") }]);
    expect(listMyCards(vendor.id).map((c) => c.id)).not.toContain(card.id);
    expect(() => addCardsToCase(vendor.id, show.id, [card.id])).toThrow(/not yours/);
    // What the table is for.
    setLocation(vendor.id, sc, "behind_case");
    expect(getCaseEntry(sc)!.location).toBe("behind_case");
  });

  it("keeps the owner's row as it was, and lets them change what only they decide", () => {
    lend();
    for (const patch of [{ name: "Other" }, { quantity: 4 }, { cert_number: "1" }, { grade: "10" }]) expect(() => updateCard(owner.id, card.id, patch)).toThrow(/Ask for it back first/);
    expect(() => deleteCard(owner.id, card.id)).toThrow(/Ask for it back first/);
    updateCard(owner.id, card.id, { notes: "still mine", market_cents: 5000 });
    updateCard(owner.id, card.id, { intent: "pc" });
    expect(news(vendor)).toMatch(/not for sale/);
    saveImport(owner.id, "generic", [imported({ name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", grader: "PSA", grade: "8", cert_number: "12345678", quantity: 7 })]);
    expect(getCard(card.id)).toMatchObject({ quantity: 1, name: "Charizard", intent: "pc" });
    expect(() => proposeTrade(owner.id, { attendeeCards: [card.id], vendorCards: [getCase(row<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", other.id).id)[0].show_card_id] })).toThrow(/somebody else’s case/);
    expect(whereLent(owner.id, card.id)!.words).toMatch(/Vintage Vault’s case at booth A12/);
    expect(whereLent(vendor.id, card.id)).toBeNull();
  });

  it("does not change what somebody was promised under a hold", () => {
    const sc = lend(), r = requestReservation(buyer.id, sc);
    confirmReservation(vendor.id, r.id);
    expect(() => updateCard(owner.id, card.id, { intent: "pc" })).toThrow(/on hold/);
    expect(() => bulkSetIntent(owner.id, [card.id], "pc")).toThrow(/on hold/);
    expect(() => deleteCard(owner.id, card.id)).toThrow();
  });

  it("never mixes up two cards with one name, one of them the vendor's", () => {
    const twin = createCard(vendor.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, grader: "PSA", grade: "8", cert_number: "99990000", intent: "for_sale" });
    addCardsToCase(vendor.id, show.id, [twin.id]);
    const sc = lend(), own = row<{ id: number }>("SELECT id FROM show_cards WHERE card_id = ?", twin.id).id;
    expect(notMine(vendor.id, show.id)).toMatchObject([{ show_card_id: sc, owner: "Casey", cert: "5678" }]);
    setStatus(vendor.id, own, "sold");
    expect(loan().state).toBe("in");
    expect(texts(owner)).toEqual([]);
    setStatus(vendor.id, sc, "sold");
    expect(loan().state).toBe("sold");
    // Another import of the vendor's touches theirs, not the other one.
    saveImport(vendor.id, "generic", [imported({ name: "Charizard", cert_number: "12345678", grader: "PSA", grade: "8", set_name: "Base Set", card_number: "4/102" })]);
    expect(getCard(card.id)!.owner_id).toBe(owner.id);
  });

  it("is in one place: the owner's other tables cannot sell it meanwhile", () => {
    const next = createShow(boss.id, { name: "Next door", starts_on: day(0), timezone: "UTC" });
    registerForShow(owner.id, next.id, "Q1");
    addCardsToCase(owner.id, next.id, [card.id]);
    const mine = row<{ id: number }>("SELECT id FROM show_cards WHERE card_id = ?", card.id).id;
    const sc = lend();
    expect(() => setStatus(owner.id, mine, "sold")).toThrow(/can be sold there/);
    setStatus(vendor.id, sc, "sold");
    expect(() => setStatus(owner.id, mine, "available")).toThrow(/only they can/);
    expect(() => setStatus(owner.id, sc, "available")).toThrow();
  });

  it("moves with the table, and shows both the new booth", () => {
    lend();
    updateRegistration(vendor.id, row<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", vendor.id).id, { booth: "F3" });
    expect(lentPage(owner.id, show.id).mine[0].booth).toBe("F3");
    expect(lentHere(owner.id, show.id)).toMatchObject({ n: 1, booths: ["F3"] });
  });
});

describe("going back", () => {
  it.each(["owner", "vendor"] as const)("closes a card on hold when both have said so, %s first", (first) => {
    const sc = lend(), [a, b] = first === "owner" ? [owner, vendor] : [vendor, owner], { id } = loan();
    confirmReservation(vendor.id, requestReservation(buyer.id, sc).id);
    returnLent(a.id, id, true);
    expect(getCaseEntry(sc)).not.toBeNull();
    expect(loan().state).toBe("in");
    expect(texts(b)[0]).toMatch(/say/i);
    // A mistake can be taken back, by whoever made it, as long as the other has not said theirs.
    returnLent(a.id, id, false);
    returnLent(a.id, id, true);
    returnLent(b.id, id, true);
    returnLent(b.id, id, true);
    expect(getCaseEntry(sc)).toBeNull();
    expect(loan().state).toBe("back");
    expect(getCard(card.id)!.owner_id).toBe(owner.id);
    deleteCard(owner.id, card.id);
    expect(lentPage(vendor.id, show.id).desk!.lines).toMatchObject([{ state: "back", title: expect.stringContaining("Charizard"), cert: "" }]);
  });

  it("hears “No, I don’t” when only one of them says it is back, and both read what each said", () => {
    const sc = lend(), { id } = loan(), said = (u: typeof owner) => { const p = lentPage(u.id, show.id), mine = u.id === owner.id, l = (mine ? p.mine : p.desk!.lines)[0]; return [mine ? ownerWords(l) : vendorWords(l), ...lentStory(l, mine).slice(1)].join(" | "); };
    // Nobody has said anything yet, so there is nothing to say no to.
    denyLent(owner.id, id);
    expect(said(owner)).not.toMatch(/don’t/);
    returnLent(vendor.id, id, true);
    expect(() => denyLent(buyer.id, id)).toThrow(/not on your list/);
    denyLent(vendor.id, id);
    expect(said(vendor)).toMatch(/^You gave it back/);
    denyLent(owner.id, id); denyLent(owner.id, id);
    expect(said(owner)).toMatch(/^They say you have it, you say you don’t \| .* that they gave it back\. \| You said at .* that you don’t have it\.$/);
    expect(said(vendor)).toMatch(/^You say you gave it back, they say you didn’t \| You said at .* that you gave it back\. \| .* said at .* that they don’t have it\.$/);
    expect(texts(vendor).filter((t) => /do not have/.test(t))).toHaveLength(1);
    expect(loan().state).toBe("in");
    expect(getCaseEntry(sc)).not.toBeNull();
    // Taking a word back takes the no with it, and a yes still closes it.
    returnLent(vendor.id, id, false);
    expect(said(owner)).not.toMatch(/don’t/);
    confirmReservation(vendor.id, requestReservation(buyer.id, sc).id);
    returnLent(owner.id, id, true);
    denyLent(vendor.id, id);
    expect(said(owner)).toMatch(/^You say you have it, they say you don’t/);
    returnLent(vendor.id, id, true);
    expect(loan().state).toBe("back");
  });

  it("can be asked for at any time, which moves nothing under a hold", () => {
    const sc = lend(), r = requestReservation(buyer.id, sc);
    confirmReservation(vendor.id, r.id);
    askLent(owner.id, loan().id); askLent(owner.id, loan().id);
    expect(texts(vendor).filter((t) => /would like/.test(t))).toHaveLength(1);
    expect(news(vendor)).toMatch(/on hold/);
    expect(row("SELECT status FROM reservations WHERE id = ?", r.id)).toEqual({ status: "confirmed" });
    expect(() => askLent(vendor.id, loan().id)).toThrow(/owner/);
    returnLent(owner.id, loan().id, true);
    expect(getCaseEntry(sc)!.status).toBe("reserved");
    expect(listNotifications(buyer.id)[0].text).toMatch(/is holding/);
    returnLent(vendor.id, loan().id, true);
    expect(listNotifications(buyer.id)[0].text).toMatch(/your hold has ended/);
    expect(getCaseEntry(sc)).toBeNull();
  });

  it("is nobody else's to say", () => {
    lend();
    for (const f of [() => askLent(buyer.id, loan().id), () => returnLent(buyer.id, loan().id, true), () => returnLent(other.id, loan().id, true)]) expect(f).toThrow(/not on your list/);
    expect(lentPage(buyer.id, show.id)).toMatchObject({ mine: [], desk: null });
  });

  it("needs the owner's word: the vendor alone never closes it, not even after the show", () => {
    lend();
    const late = new Date(Date.now() + 5 * DAY);
    returnLent(vendor.id, loan().id, true);
    expect(loan().state).toBe("in");
    sweepPastShows(new Date(Date.now() + 90 * DAY));
    expect(loan().state).toBe("in");
    const line = lentPage(owner.id, show.id, late).mine[0];
    expect(line.vendor).toMatch(/\d.* on \w+day/);
    returnLent(owner.id, loan().id, true, late);
    expect(loan().state).toBe("back");
  });

  it("is closed by the owner alone once the show is over", () => {
    const sc = lend();
    returnLent(owner.id, loan().id, true, new Date(Date.now() + 2 * DAY));
    expect(loan().state).toBe("back");
    expect(getCaseEntry(sc)).toBeNull();
  });

  it("is theirs to trade as soon as they say that they have it, whatever the vendor does, and out of the case, and the vendor hears it", () => {
    const sc = lend(), why = () => data.unavailableCollectionCards([card.id]).get(card.id);
    expect(why()).toBe("is in somebody else’s case right now");
    returnLent(owner.id, loan().id, true);
    expect([loan().state, getCaseEntry(sc), why()]).toEqual(["back", null, undefined]);
    expect(news(vendor)).toBe("Casey has PSA 8 Charizard back. It is out of your case at Motor City.".replace("PSA 8 Charizard", lentPage(owner.id, show.id).mine[0].title));
    expect(vendorWords(lentPage(vendor.id, show.id).desk!.lines[0])).toBe("Back with its owner");
    const snorlax = row<{ id: number }>("SELECT sc.id FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.name = 'Snorlax'").id;
    getDb().prepare("UPDATE cards SET intent = 'for_trade' WHERE name = 'Snorlax'").run();
    expect(data.proposeTrade(owner.id, { attendeeCards: [card.id], vendorCards: [snorlax], note: "" }).give.map((x) => x.name)).toEqual(["Charizard"]);
  });
  it("stays under somebody's hold, says what they wait for, and is back when the hold ends or the show is over", () => {
    const sc = lend(), r = requestReservation(buyer.id, sc), line = () => lentPage(owner.id, show.id).mine[0], why = () => data.unavailableCollectionCards([card.id]).get(card.id);
    confirmReservation(vendor.id, r.id);
    returnLent(owner.id, loan().id, true);
    expect([loan().state, getCaseEntry(sc)!.status, why()]).toEqual(["in", "reserved", expect.stringMatching(/^is still on hold for somebody/)]);
    expect([ownerWords(line()), waitWords(line())]).toEqual(["You have it, but somebody has it on hold there",
      "Somebody has it on hold. It leaves the case, and you can trade it, when Vintage Vault ends the hold or says too that you have it. No answer? You can write to Vintage Vault or go to the table. When the show is over, your word is enough."]);
    data.declineReservation(vendor.id, r.id);
    expect([why(), loan().state, getCaseEntry(sc)]).toEqual([undefined, "back", null]);
    // The other end: nobody ends the hold, and the show is over.
    const again = lend();
    confirmReservation(vendor.id, requestReservation(buyer.id, again).id);
    returnLent(owner.id, loan().id, true);
    expect(loan().state).toBe("in");
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ?").run(day(-2), day(-1));
    expect([why(), whereLent(owner.id, card.id)]).toEqual([undefined, null]);
    sweepPastShows();
    expect([loan().state, getCaseEntry(again)]).toEqual(["back", null]);
  });
  it("counts what they said before this was so, also after the vendor's no, and nobody can ask for a card that is not there", () => {
    const sc = lend();
    getDb().prepare("UPDATE lent_cards SET owner_at = at, no_at = at").run();
    expect(data.unavailableCollectionCards([card.id]).size).toBe(0);
    expect(() => requestReservation(buyer.id, sc)).toThrow();
    expect(loan().state).toBe("back");
  });
  it("marked sold there, says that only the vendor can take that back, and what to do without an answer", () => {
    const sc = lend(); setStatus(vendor.id, sc, "sold");
    expect(() => returnLent(owner.id, loan().id, true)).toThrow(/marked sold/);
    expect(waitWords(lentPage(owner.id, show.id).mine[0])).toBe("Do you still have it in your hand? Only Vintage Vault can take “sold” back: write to Vintage Vault or go to the table. No answer? Write to the organizer of the show.");
  });

  it("goes in and out again at the same table", () => {
    lend();
    returnLent(owner.id, loan().id, true); returnLent(vendor.id, loan().id, true);
    const sc = lend();
    expect(getCaseEntry(sc)!.status).toBe("available");
    expect(row("SELECT COUNT(*) AS n FROM lent_cards")).toEqual({ n: 2 });
  });

  it("tidies up two months later, and only what is closed", () => {
    lend();
    returnLent(owner.id, loan().id, true); returnLent(vendor.id, loan().id, true);
    sweepPastShows(new Date(Date.now() + 90 * DAY));
    expect(loan()).toBeUndefined();
  });
});

describe("sold", () => {
  it("is heard by the owner at once, and the card goes from the owner to the buyer", () => {
    setNamedInPassports(owner.id, true);
    const sc = lend();
    setStatus(vendor.id, sc, "sold");
    expect(news(owner)).toMatch(/was marked sold at Vintage Vault’s table at booth A12.*between the two of you/);
    expect(() => handoverDesk(owner.id, sc)).toThrow();
    const d = handoverDesk(vendor.id, sc);
    if (d.state !== "code") throw new Error(d.state);
    expect(() => handled(takeByCode(vendor.id, d.code))).toThrow();
    expect(() => handled(takeByCode(owner.id, d.code))).toThrow();
    const got = handled(takeByCode(buyer.id, d.code));
    expect(getCard(got)).toMatchObject({ owner_id: buyer.id, cert_number: "12345678", notes: "" });
    expect(listMyCards(owner.id)).toEqual([]);
    expect(listMyCards(vendor.id).map((c) => c.name)).toEqual(["Pikachu"]);
    expect(JSON.stringify(getPassport(got))).not.toMatch(/Casey/);
    expect(JSON.stringify(row("SELECT * FROM handovers"))).not.toMatch(/Casey/);
    expect(lentPage(owner.id, show.id).mine[0]).toMatchObject({ state: "sold", given: true });
    expect(() => setStatus(vendor.id, sc, "available")).toThrow(/handed over/);
    expect(() => returnLent(vendor.id, loan().id, true)).toThrow(/marked sold/);
  });
  const handled = (r: ReturnType<typeof takeByCode>): number => { if (!r.ok) throw new Error(r.message); return r.card_id; };

  it("can be put right by the vendor, and the owner hears that too", () => {
    const sc = lend();
    setStatus(vendor.id, sc, "sold");
    setStatus(vendor.id, sc, "available");
    expect(news(owner)).toMatch(/not sold after all/);
    expect(loan().state).toBe("in");
  });

  it("through a hold ends the same way", () => {
    const sc = lend(), r = requestReservation(buyer.id, sc);
    confirmReservation(vendor.id, r.id);
    completeReservation(vendor.id, r.id, "sold");
    expect(loan().state).toBe("sold");
    const deal = data.dealCards(buyer.id);
    expect(JSON.stringify(deal)).not.toMatch(/Casey/);
    data.claimDeal(buyer.id, deal[0].deal);
    expect(listMyCards(owner.id)).toEqual([]);
    expect(listMyCards(buyer.id)).toHaveLength(1);
    expect(row("SELECT from_id, desk_id, from_name FROM handovers")).toEqual({ from_id: owner.id, desk_id: vendor.id, from_name: "Vintage Vault" });
  });

  it("takes one of several, and leaves the owner the rest", () => {
    updateCard(owner.id, card.id, { quantity: 3 });
    const sc = lend();
    setStatus(vendor.id, sc, "sold");
    const d = handoverDesk(vendor.id, sc);
    if (d.state !== "code") throw new Error(d.state);
    handled(takeByCode(buyer.id, d.code));
    expect(getCard(card.id)!.quantity).toBe(2);
    expect(getCaseEntry(sc)!.status).toBe("sold");
    expect(handoverDesk(vendor.id, sc).state).toBe("done");
    expect(loan().state).toBe("sold");
  });

  it("taken back at the table goes to the case it came from, and from the buyer too", () => {
    const sc = lend();
    setStatus(vendor.id, sc, "sold");
    let d = handoverDesk(vendor.id, sc);
    if (d.state !== "code") throw new Error(d.state);
    handled(takeByCode(buyer.id, d.code));
    const h = () => row<{ id: number }>("SELECT MAX(id) AS id FROM handovers").id;
    expect(() => takeBack(owner.id, h())).toThrow(/not one of yours/);
    takeBack(vendor.id, h());
    expect(listMyCards(buyer.id)).toEqual([]);
    expect(getCard(card.id)!.owner_id).toBe(owner.id);
    if (getCaseEntry(sc)!.status === "available") setStatus(vendor.id, sc, "sold");
    d = handoverDesk(vendor.id, sc);
    if (d.state !== "code") throw new Error(d.state);
    const got = handled(takeByCode(buyer.id, d.code));
    giveBack(buyer.id, got);
    expect(getCaseEntry(sc)!.status).toBe("available");
    expect(loan().state).toBe("in");
  });

  it("stays the vendor's record until the show is over, and then the owner can tidy up", () => {
    const sc = lend();
    setStatus(vendor.id, sc, "sold");
    expect(() => deleteCard(owner.id, card.id)).toThrow(/not been handed over yet/);
    expect(() => offerLent(owner.id, show.id, [card.id])).toThrow(/Charizard/);
    vi.useFakeTimers({ now: Date.now() + 3 * DAY, toFake: ["Date"] });
    deleteCard(owner.id, card.id);
    expect(getCard(card.id)).toBeNull();
  });

  it("knows the way home when the owner has it again after all", () => {
    const sc = lend();
    setStatus(vendor.id, sc, "sold");
    const d = handoverDesk(vendor.id, sc);
    if (d.state !== "code") throw new Error(d.state);
    handled(takeByCode(buyer.id, d.code));
    haveItAgain(owner.id, row<{ id: number }>("SELECT MAX(id) AS id FROM handovers").id);
    expect(getCaseEntry(sc)).toBeNull();
    expect(loan().state).toBe("back");
  });

  it("many at once", () => {
    const sc = lend();
    bulkUpdateCase(vendor.id, [sc], { status: "sold" });
    expect(loan().state).toBe("sold");
    expect(texts(owner)).toHaveLength(1);
  });
});

describe("somebody leaves", () => {
  it("the vendor: the record stays, and the owner closes it alone", () => {
    lend();
    deleteAccount(vendor.id, "password1");
    expect(loan()).toMatchObject({ state: "in" });
    expect(getCard(card.id)!.owner_id).toBe(owner.id);
    expect(news(owner)).toMatch(/account has been deleted/);
    expect(JSON.stringify(lentPage(owner.id, show.id))).not.toMatch(/Vintage/);
    returnLent(owner.id, loan().id, true);
    expect(loan().state).toBe("back");
  });

  it("the owner: it is out of the case, and the vendor still reads that it is not theirs", () => {
    const sc = lend(), id = loan().id;
    deleteAccount(owner.id, "password1");
    expect(getCaseEntry(sc)).toBeNull();
    const line = lentPage(vendor.id, show.id).desk!.lines[0];
    expect(line).toMatchObject({ other: "", state: "in" });
    returnLent(vendor.id, id, true);
    expect(row("SELECT state FROM lent_cards WHERE id = ?", id)).toEqual({ state: "back" });
  });

  it("the owner, after a sale that nobody has handed over", () => {
    const sc = lend();
    setStatus(vendor.id, sc, "sold");
    deleteAccount(owner.id, "password1");
    expect(() => lentPage(vendor.id, show.id)).not.toThrow();
    expect(() => getCase(row<{ id: number }>("SELECT id FROM show_vendors WHERE user_id = ?", vendor.id).id)).not.toThrow();
  });

  it("a block: no new ones, and what is there can go back", () => {
    lend();
    blockPerson(owner.id, vendor.id);
    expect(lentPage(owner.id, show.id).mine[0].reach).toBe(false);
    returnLent(owner.id, loan().id, true); returnLent(vendor.id, loan().id, true);
    expect(loan().state).toBe("back");
  });

  it("the table is taken down by the organizer: the record stays", () => {
    lend();
    getDb().prepare("UPDATE show_vendors SET removed_at = ? WHERE user_id = ?").run(new Date().toISOString(), vendor.id);
    expect(loan().state).toBe("in");
    returnLent(vendor.id, loan().id, true); returnLent(owner.id, loan().id, true);
    expect(loan().state).toBe("back");
  });
});

it("tells the phones when there is something new, and only the two", () => {
  const all = () => [owner, vendor, buyer].map((u) => lentNews(u.id, show.id));
  const a = all();
  offerLent(owner.id, show.id, [card.id]);
  const b = all();
  expect([b[0] !== a[0], b[1] === a[1], b[2] === a[2]]).toEqual([true, true, true]);
  openLent(vendor.id, show.id, offer().code);
  const c = all();
  expect([c[0] !== b[0], c[1] !== b[1], c[2]]).toEqual([true, true, ""]);
});

it("put aside for somebody at the table: the owner says that they have it back, and it leaves when it is let go", () => {
  const sc = lend();
  setStatus(vendor.id, sc, "reserved");
  sayAside(vendor.id, sc, { word: "red cap", back: "" });
  returnLent(owner.id, loan().id, true);
  expect(getCaseEntry(sc)).toMatchObject({ status: "reserved" });
  letAsideGo(vendor.id, sc);
  expect(getCaseEntry(sc)).toBeNull();
});
