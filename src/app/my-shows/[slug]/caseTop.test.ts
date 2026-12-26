import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  blockPerson, getOrCreateThread, getThread, needsNoAnswer, sendMessage,
  askLent, gotLent, lendCards, notMine, offerLent, openLent, returnLent,
  helpAct, helpDesk, joinHelp, myHelp, openHelp, answerSplit, getLotPage, holdLot, makeLot, seekSplit,
  acceptTrade, addCardsToCase, completeTrade, confirmReservation, tradeHappened, createShow, getCase, getOverlap, getRegistration, proposeTrade, registerForShow, requestReservation,
  saveDigBox, saveImport, showTable, stampCode, stampWithCode, todayIso, tradesWaitingAt,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { caseTop } from "./caseTop";

let vendor: User, casey: User, dana: User, show: Show;
const day = (n: number) => todayIso(new Date(Date.now() + n * 86_400_000), "America/New_York");
const top = (at: Show = show, offMap = false) => caseTop(vendor.id, at, getRegistration(vendor.id, at.id)!, { offMap });
const keys = (at?: Show, offMap?: boolean) => top(at, offMap).now.map((n) => n.key);

function openShow(from: number, to: number): { show: Show; id: (name: string) => number } {
  const s = createShow(makeUser("Org").id, { name: `Show ${from}`, starts_on: day(from), ends_on: day(to), timezone: "America/New_York" });
  registerForShow(vendor.id, s.id, "A1", "");
  const cards = saveImport(vendor.id, "generic", [
    imported({ name: "Vaporeon", set_name: "Jungle", intent: "for_trade" }), imported({ name: "Lugia", set_name: "Neo", intent: "pc" }), imported({ name: "Mewtwo", set_name: "Base" }),
  ]).cardIds;
  addCardsToCase(vendor.id, s.id, cards);
  return { show: s, id: (name) => getCase(getRegistration(vendor.id, s.id)!.id).find((c) => c.name === name)!.show_card_id };
}
let id: (name: string) => number;
const registerElsewhere = () => { const u = makeUser("Pulls"); registerForShow(u.id, show.id, "B2", ""); return u; };

afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  // Noon there, or one. In the early morning a vendor has one thing more to do: before the doors open.
  vi.useFakeTimers({ now: new Date(`${todayIso(new Date(), "America/New_York")}T17:00:00Z`), toFake: ["Date"] });
  freshDb();
  [vendor, casey, dana] = ["Vintage Vault", "Casey", "Dana"].map((n) => makeUser(n));
  ({ show, id } = openShow(-1, 1));
});

describe("what needs a vendor now", () => {
  it("puts a question from a helper at the table near the top, and only until it is answered", () => {
    openHelp(vendor.id, show.id);
    joinHelp(casey.id, show.id, myHelp(vendor.id, show.id)!.code!.code);
    const now = () => caseTop(vendor.id, show, getRegistration(vendor.id, show.id)!, { offMap: false }, myHelp(vendor.id, show.id)).now;
    expect(now()).toEqual([]);
    helpAct(casey.id, { help: helpDesk(casey.id, show.id)!.id, act: "ask", ref: id("Vaporeon"), say: "trade", sure: false, tap: "t", ageMs: 0 });
    expect(now()).toMatchObject([{ key: "help", person: true, href: `/shows/${show.slug}/help?mine=1`, text: expect.stringMatching(/^Casey asks from your table, about Vaporeon.*: Is this one for trade\?$/) }]);
  });
  it("says how many cards have no table yet, and shows a box that nobody lists without a second fold", () => {
    const reg = getRegistration(vendor.id, show.id)!, boxes = () => top().tools.find((t) => t.title === "Your boxes")!;
    expect(caseTop(vendor.id, show, reg, { offMap: false, noTable: 316 }).now).toMatchObject([{ key: "tables", text: "316 cards have no table yet. Say which one", href: `/my-shows/${show.slug}/tables` }]);
    expect(boxes().mine).toBeUndefined();
    saveDigBox(vendor.id, { key: "a", says: "1950s Topps", sort: "" });
    expect(boxes()).toMatchObject({ mine: true, note: "1950s Topps. Change it", href: `/my-shows/${show.slug}/boxes#nobody-lists` });
  });
  it("asks a vendor who traded at another table whether that is done, until they say", () => {
    const other = registerElsewhere();
    addCardsToCase(other.id, show.id, saveImport(other.id, "generic", [imported({ name: "Gyarados", intent: "for_trade" })]).cardIds);
    const theirs = getCase(getRegistration(other.id, show.id)!.id)[0].show_card_id, mine = saveImport(vendor.id, "generic", [imported({ name: "Snorlax", intent: "for_trade" })]).cardIds;
    const t = proposeTrade(vendor.id, { attendeeCards: mine, vendorCards: [theirs], note: "" });
    acceptTrade(other.id, t.id); completeTrade(other.id, t.id);
    expect(top().now.find((n) => n.key === "trades")).toMatchObject({ text: "Pulls says your trade is done. Is that right?", href: `/inbox/${t.thread_id}` });
    tradeHappened(vendor.id, t.id, true);
    expect(keys()).not.toContain("trades");
  });
  it("is empty when nobody waits, and still has every tool", () => {
    expect(top().now).toEqual([]);
    expect(top().tools.map((t) => t.href)).toEqual(expect.arrayContaining([
      `/my-shows/${show.slug}/table`, "/reservations?tab=requests", `/my-shows/${show.slug}/pack`, `/my-shows/${show.slug}/asks`,
      `/my-shows/${show.slug}/stamp`, `/my-shows/${show.slug}/sign`, `/shows/${show.slug}/vendors/${getRegistration(vendor.id, show.id)!.id}`,
    ]));
  });

  it("speaks of three-way trades only with a card for trade in the collection", () => {
    const has = () => top().tools.some((x) => x.title === "Three-way trades");
    getDb().prepare("UPDATE cards SET intent = 'for_sale' WHERE owner_id = ? AND intent <> 'pc'").run(vendor.id);
    expect(has()).toBe(false);
    getDb().prepare("UPDATE cards SET intent = 'for_trade' WHERE id = (SELECT card_id FROM show_cards WHERE id = ?)").run(id("Vaporeon"));
    expect(has()).toBe(true);
  });

  it("says that somebody wrote about the table, below the holds, also after it was read", () => {
    const ask = (u: User, card?: string, words = "Is it near mint?") => { const t = getOrCreateThread(u.id, vendor.id, { showId: show.id, showCardId: card ? id(card) : null }).id; sendMessage(u.id, t, words); return t; };
    const lines = () => top().now.map((n) => [n.key, n.text, n.href]);
    const about = ask(casey, "Vaporeon");
    expect(lines()).toEqual([["messages", "Casey wrote to you about Vaporeon", `/inbox/${about}`]]);
    ask(casey, "Mewtwo");
    expect(lines()).toEqual([["messages", "Casey wrote to you about 2 cards", "/inbox"]]);
    vi.setSystemTime(Date.now() + 60_000);
    const plain = ask(dana);
    requestReservation(casey.id, id("Mewtwo"), "", "");
    expect(lines()).toEqual([["holds", "Casey (visitor) asks you to hold Mewtwo", "/reservations?tab=requests"], ["messages", "Dana and 1 more wrote to you", "/inbox"]]);
    // Needs no answer, or from somebody they blocked, or about no table of theirs.
    getThread(vendor.id, plain);
    expect(() => needsNoAnswer(dana.id, plain)).toThrow(/Only the vendor/);
    needsNoAnswer(vendor.id, plain);
    blockPerson(vendor.id, casey.id);
    expect(keys()).not.toContain("messages");
    const own = getOrCreateThread(vendor.id, registerElsewhere().id, {}).id;
    sendMessage(vendor.id, own, "Hello");
    expect(keys()).not.toContain("messages");
  });

  it("keeps a question they have read until they answer it, and says the same as the page of whoever helps", () => {
    const lena = makeUser("Lena");
    openHelp(vendor.id, show.id);
    joinHelp(lena.id, show.id, myHelp(vendor.id, show.id)!.code!.code);
    const ask = (card: string) => { const t = getOrCreateThread(casey.id, vendor.id, { showId: show.id, showCardId: id(card) }).id; sendMessage(casey.id, t, "Whitening?"); getThread(vendor.id, t); return t; };
    const lines = (at = show) => top(at).now.filter((n) => n.key === "messages").map((n) => [n.text, n.href]), hers = () => helpDesk(lena.id, show.id)!.questions;
    const vap = ask("Vaporeon"), mew = ask("Mewtwo");
    expect([lines(), hers()]).toEqual([[["Casey waits for your answer about 2 cards", "/inbox"]], [id("Vaporeon"), id("Mewtwo")]]);
    // One that is about no card is no third card.
    const plain = getOrCreateThread(casey.id, vendor.id, { showId: show.id }).id;
    sendMessage(casey.id, plain, "Do you buy?"); getThread(vendor.id, plain);
    expect(lines()).toEqual([["Casey waits for your answer about 2 cards, and one more question", "/inbox"]]);
    sendMessage(vendor.id, plain, "Yes");
    sendMessage(vendor.id, vap, "None");
    expect([lines(), hers()]).toEqual([[["Casey waits for your answer about Mewtwo", `/inbox/${mew}`]], [id("Mewtwo")]]);
    needsNoAnswer(vendor.id, mew);
    expect([lines(), hers()]).toEqual([[], []]);
    sendMessage(casey.id, mew, "And the back?");
    expect([lines(), hers()]).toEqual([[["Casey wrote to you about Mewtwo", `/inbox/${mew}`]], [id("Mewtwo")]]);
    getThread(vendor.id, mew);
    // From before it was written down whether a question is open.
    getDb().prepare("UPDATE threads SET asks = NULL").run();
    expect([lines(), hers()]).toEqual([[["Casey waits for your answer about Mewtwo", `/inbox/${mew}`]], [id("Mewtwo")]]);
    // Sold since: nobody has to answer. And once the show is over.
    getDb().prepare("UPDATE show_cards SET status = 'sold' WHERE id = ?").run(id("Mewtwo"));
    expect([lines(), hers()]).toEqual([[], []]);
    getDb().prepare("UPDATE show_cards SET status = 'available' WHERE id = ?").run(id("Mewtwo"));
    vi.setSystemTime(Date.now() + 9 * 86_400_000);
    expect(lines()).toEqual([]);
  });
  it("says that a card is not theirs when somebody wants it back, and for all of them before the doors close", () => {
    const [mew] = saveImport(casey.id, "generic", [imported({ name: "Mew", grader: "PSA", grade: "9", cert_number: "55501234" })]).cardIds, at = () => { const others = notMine(vendor.id, show.id); return caseTop(vendor.id, show, getRegistration(vendor.id, show.id)!, { offMap: false }, null, others); };
    // The code of a collector is asked for without opening "More".
    expect(at().tools.find((t) => t.title === "Cards of others in my case")).toMatchObject({ href: `/shows/${show.slug}/lent`, rest: false });
    offerLent(casey.id, show.id, [mew]);
    const code = () => getDb().prepare("SELECT id, code, v FROM lent_offers").get() as { id: number; code: string; v: number };
    openLent(vendor.id, show.id, code().code);
    expect(at().now).toMatchObject([{ key: "bringing", person: true, href: `/shows/${show.slug}/lent` }]);
    gotLent(vendor.id, code().id, [mew]);
    expect(at().now).toEqual([]);
    lendCards(casey.id, code().id, code().v);
    expect(at().now).toEqual([]);
    expect(at().tools.find((t) => t.title === "Cards of others in my case")).toMatchObject({ note: "1 card here is not yours", rest: false });
    const { id } = getDb().prepare("SELECT id FROM lent_cards").get() as { id: number };
    askLent(casey.id, id);
    expect(at().now.map((n) => n.text)).toEqual([expect.stringMatching(/^Casey would like Mew.* back$/)]);
    // Only a hold keeps it here after the owner's word.
    getDb().prepare("UPDATE show_cards SET status = 'reserved' WHERE lent > 0").run();
    returnLent(casey.id, id, true);
    expect(at().now.map((n) => n.text)).toEqual([expect.stringMatching(/^Casey says that Mew.* is back with them\. Is it\?$/)]);
    returnLent(casey.id, id, false);
    getDb().prepare("UPDATE show_cards SET status = 'available' WHERE lent > 0").run();
    getDb().prepare("UPDATE lent_cards SET asked_at = ''").run();
    const over = { ...show, starts_on: day(-3), ends_on: day(-1) };
    expect(caseTop(vendor.id, over, getRegistration(vendor.id, show.id)!, { offMap: false }, null, notMine(vendor.id, show.id)).now).toContainEqual({ key: "lent", href: `/shows/${show.slug}/lent`, text: "1 card here is not yours: Casey" });
  });

  it("keeps the four tools of the moment in sight on a phone", () => {
    const daily = (at: Show) => top(at).tools.filter((t) => t.daily).map((t) => t.title);
    expect(daily(show)).toEqual(["Customers", "Holds", "Last call", "Packing"]);
    expect(daily(openShow(5, 6).show)).toEqual(["Packing", "What people ask for", "Booth sign", "What visitors see"]);
    expect(top(show).tools.slice(0, 4).every((t) => t.daily)).toBe(true);
  });

  it("offers the picture in the last days, in place of the buyer view", () => {
    const soon = openShow(2, 3).show, daily = top(soon).tools.filter((t) => t.daily).map((t) => t.title);
    expect(daily).toEqual(["Packing", "What people ask for", "Booth sign", "Pictures of my case"]);
    const pictures = (at: Show) => top(at).tools.filter((t) => /\/(post|photo|glass)$/.test(t.href)).map((t) => [t.title, t.href.split("/").at(-1), Boolean(t.daily), Boolean(t.rest)]);
    // One line for the three pages. Each of them leads to the other two (./CasePictures).
    expect(pictures(soon)).toEqual([["Pictures of my case", "post", true, false]]);
    expect(pictures(show)).toEqual([["Pictures of my case", "photo", false, true]]);
  });

  it("puts a hold request first, then the person at the table, trades and stories, each one tap from its answer", () => {
    const [jolteon] = saveImport(casey.id, "generic", [imported({ name: "Jolteon", set_name: "Jungle", intent: "for_trade" })]).cardIds;
    const trade = proposeTrade(casey.id, { attendeeCards: [jolteon], vendorCards: [id("Vaporeon")] });
    requestReservation(dana.id, id("Mewtwo"));
    const { code } = stampCode(vendor.id, id("Lugia"));
    stampWithCode(dana.id, { showCardId: id("Lugia") }, code);
    const booth = getRegistration(vendor.id, show.id)!.id;
    const talk = getOverlap(casey.id, booth)!;
    showTable(casey.id, booth, { booth: talk.here.map((c) => c.show_card_id!), bag: talk.bag.map((c) => c.card_id) });

    const { now } = top(show, true);
    expect(now.map((n) => n.key)).toEqual(["holds", "table", "trades", "story", "map"]);
    expect(now[1]).toMatchObject({ person: true, href: `/my-shows/${show.slug}/table` });
    expect(now[0].text).toBe("Dana (visitor) asks you to hold Mewtwo");
    expect(now[2]).toMatchObject({ count: 1, href: `/inbox/${trade.thread_id}`, text: "Casey offers you a trade" });
    expect(tradesWaitingAt(vendor.id, show.id)).toHaveLength(1);
    // Not for the one who sent it, nor at another show.
    expect(tradesWaitingAt(casey.id, show.id)).toEqual([]);
    expect(tradesWaitingAt(vendor.id, show.id + 1)).toEqual([]);
    acceptTrade(vendor.id, trade.id);
    expect(keys()).not.toContain("trades");
  });

  it("puts a hold somebody waits for before everything else, in one line for everybody who asks", () => {
    openHelp(vendor.id, show.id);
    joinHelp(casey.id, show.id, myHelp(vendor.id, show.id)!.code!.code);
    helpAct(casey.id, { help: helpDesk(casey.id, show.id)!.id, act: "ask", ref: id("Vaporeon"), say: "trade", sure: false, tap: "t", ageMs: 0 });
    const [mew] = saveImport(casey.id, "generic", [imported({ name: "Mew", grader: "PSA", grade: "9", cert_number: "55501234" })]).cardIds;
    offerLent(casey.id, show.id, [mew]);
    openLent(vendor.id, show.id, (getDb().prepare("SELECT code FROM lent_offers").get() as { code: string }).code);
    const now = () => caseTop(vendor.id, show, getRegistration(vendor.id, show.id)!, { offMap: true }, myHelp(vendor.id, show.id), [{ show_card_id: 1, owner: "Ana", title: "Mew", gone: false, says: "asked", cert: "" } as never]).now.map((n) => n.key);
    expect(now()).toEqual(["help", "bringing", "lent-asked", "map"]);
    requestReservation(dana.id, id("Mewtwo"));
    expect(now()).toEqual(["holds", "help", "bringing", "lent-asked", "map"]);
    // One person with several is one line, and with more people the one who asked last is named.
    const line = () => top().now[0];
    requestReservation(dana.id, id("Vaporeon"));
    expect(line()).toMatchObject({ key: "holds", count: 1, text: "Dana (visitor) asks you to hold 2 cards" });
    for (const n of ["Kit", "Lou"]) requestReservation(makeUser(n).id, id("Mewtwo"));
    expect(line()).toMatchObject({ key: "holds", count: 3, text: "Lou and 2 more ask you to hold cards" });
    expect(top().now.filter((n) => n.key === "holds")).toHaveLength(1);
  });

  it("asks about a promise that is not packed before the show, and during it only when the card stayed home", () => {
    const later = openShow(5, 6);
    confirmReservation(vendor.id, requestReservation(dana.id, later.id("Mewtwo")).id);
    expect(top(later.show).now).toEqual([expect.objectContaining({ key: "promises", count: 1, text: "You promised Mewtwo, and it is not packed" })]);
    confirmReservation(vendor.id, requestReservation(dana.id, id("Mewtwo")).id);
    expect(keys()).not.toContain("promises");
    getDb().prepare("UPDATE show_cards SET location = 'off_site' WHERE id = ?").run(id("Mewtwo"));
    expect(keys()).toContain("promises");
  });

  it("asks to hold a lot once a whole group wants it, not before, and is quiet about it afterwards", () => {
    const lot = makeLot(vendor.id, show.id, { name: "The pair", showCardIds: [id("Vaporeon"), id("Mewtwo")] });
    const [a, b] = getLotPage(casey.id, show.id, lot)!.lot.cards.map((c) => c.id);
    seekSplit(casey.id, lot, [a]);
    seekSplit(dana.id, lot, [b]);
    const split = getLotPage(casey.id, show.id, lot)!.split!.id;
    answerSplit(casey.id, split, true);
    expect(keys()).toEqual([]);
    answerSplit(dana.id, split, true);
    expect(top().now).toEqual([{ key: `lot-${lot}`, count: 1, href: `/shows/${show.slug}/lots/${lot}`, text: "A group wants your whole lot “The pair”. Hold it for them?" }]);
    holdLot(vendor.id, split);
    expect(top().now).toMatchObject([{ key: `lot-${lot}`, quiet: true }]);
  });

  it("thanks instead of asking once the show is over, and watches no table", () => {
    const { code } = stampCode(vendor.id, id("Lugia"));
    stampWithCode(dana.id, { showCardId: id("Lugia") }, code);
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-9), day(-8), show.id);
    const over = getDb().prepare("SELECT * FROM shows WHERE id = ?").get(show.id) as Show;
    const t = top(over);
    expect(t.now.filter((n) => !n.quiet)).toEqual([]);
    expect(t.tables).toBeNull();
    expect(t.tools.map((x) => x.title)).toContain("Pack up");
  });
});
