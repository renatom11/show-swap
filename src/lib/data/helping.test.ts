// "Two behind the table": who gets in, what a helper may do and what never, whose record it stays, and what ends it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plainBox } from "@/lib/boxes/plan";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { ASKS, helperMay, type HelpAct, type HelpTap } from "@/lib/helping/words";
import type { Show, User } from "@/lib/types";
import {
  HELP_CODE_MIN, HELP_CODE_OFF, HELP_OVER, addCardsToCase, answerHelp, behindTables, blockPerson, changeBoxes, confirmReservation, createShow, createUser, deleteAccount, getCase, getCaseEntry, getRegistration, getReservation, handoverDesk, helpAct, helpDesk,
  helpGive, helpNews, helpingAt, helpsAt, helpingNews, isOwnHelpCode, joinHelp, leaveShow, listForRequester, listNotifications, makeLot, myAway, myHelp, openHelp, peekHelp, pocketMine, proposeTrade, acceptTrade, registerForShow, removeFromCase, requestReservation, saveImport, setLocation,
  saying, setStatus, stopHelp, takeByCode, tapAway, moveToTable, updateRegistration, getOrCreateThread, getThread, sendMessage,
} from ".";
import { sweepHelp } from "./helping";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit", PASSWORD = "password1", MIN = 60_000;
const day = showToday(ZONE), start = new Date(`${day}T17:12:00Z`); // about noon there, or one
let dana: User, sam: User, casey: User, lee: User, show: Show, reg: number, help: number, id: Record<string, number>, n = 0;
const now = () => new Date();
const later = (min: number) => vi.setSystemTime(Date.now() + min * MIN);
const db = () => getDb();
const count = (table: string) => (db().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const codeOf = (u = dana) => myHelp(u.id, show.id)!.code!.code;
function join(u: User): number {
  openHelp(dana.id, show.id);
  joinHelp(u.id, show.id, codeOf());
  return helpDesk(u.id, show.id)!.id;
}
const tap = (act: HelpAct, ref = 0, more: Partial<HelpTap & { ageMs: number }> = {}, u = sam, at = help) => helpAct(u.id, { help: at, act, ref, say: "", sure: false, tap: `t${++n}`, ageMs: 0, ...more });
const status = (name: string) => getCaseEntry(id[name])!.status;
const did = () => myHelp(dana.id, show.id)!.done.map((d) => `${d.who} ${d.did} ${d.title}`.trim());
const card = (name: string, u = sam) => helpDesk(u.id, show.id)!.cards.find((c) => c.name === name)!;

afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  vi.useFakeTimers({ now: start, toFake: ["Date"] });
  freshDb();
  dana = createUser({ email: "dana@example.com", name: "Dana", password: PASSWORD });
  sam = createUser({ email: "sam@example.com", name: "Sam Smith", password: PASSWORD });
  casey = makeUser("Casey"); lee = makeUser("Lee");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: day, ends_on: day, timezone: ZONE });
  registerForShow(dana.id, show.id, "A1");
  reg = getRegistration(dana.id, show.id)!.id;
  const cards = saveImport(dana.id, "generic", ["Lugia", "Mew", "Abra", "Onix", "Muk"].map((name) => imported({ name, card_number: "" }))).cardIds;
  db().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(dana.id);
  addCardsToCase(dana.id, show.id, cards);
  // SQLite's own clock is the real one: after 17:12 UTC the cards would have come into the case later than every tap here.
  db().prepare("UPDATE show_cards SET updated_at = ?").run(new Date(start.getTime() - 60 * MIN).toISOString());
  id = Object.fromEntries(getCase(reg).map((e) => [e.name, e.show_card_id]));
  help = join(sam);
});

describe("a card that is in two cases of the vendor on the same day", () => {
  it("one copy of three is here: the helper sells it, and does not read who has the last one at the other show", () => {
    const other = createShow(makeUser("Org 2").id, { name: "Toledo Swap", starts_on: day, ends_on: day, timezone: ZONE }), there = registerForShow(dana.id, other.id, "").id;
    const cards = getCase(reg), mew = cards.find((c) => c.name === "Mew")!, abra = cards.find((c) => c.name === "Abra")!;
    db().prepare("UPDATE cards SET quantity = 3 WHERE id = ?").run(mew.id);
    saying({ do: "here", along: { [mew.id]: 2 } }, () => addCardsToCase(dana.id, other.id, [mew.id]));
    expect(card("Mew").quantity).toBe(1);
    tap("sold", id.Mew, { say: "1" });
    expect(getCase(there).map((c) => [c.name, c.quantity])).toEqual([["Mew", 2]]);

    saying({ do: "later" }, () => addCardsToCase(dana.id, other.id, [abra.id]));
    const here = requestReservation(lee.id, id.Abra, "").id;
    confirmReservation(dana.id, requestReservation(casey.id, getCase(there).find((c) => c.name === "Abra")!.show_card_id, "").id);
    expect(() => tap("hold", here, { say: "yes" })).toThrow("Dana has put Abra aside. Ask first");
    expect(JSON.stringify(helpDesk(sam.id, show.id))).not.toMatch(/Toledo|Casey/);
  });
});

describe("which tables somebody stands behind", () => {
  it("is their own and the one they help at, for as long as they do: no visitor's notes there", () => {
    expect(helpsAt(sam.id, show)).toEqual([reg]);
    expect(behindTables(sam.id, show)).toEqual([reg]);
    expect(behindTables(dana.id, show)).toEqual([reg]);
    expect(behindTables(casey.id, show)).toEqual([]);
    expect(pocketMine(sam.id, show.slug)!.behind).toEqual([reg]);
    expect(pocketMine(casey.id, show.slug)).not.toHaveProperty("behind");
    stopHelp(dana.id, help);
    expect(helpsAt(sam.id, show)).toEqual([]);
  });
});

describe("the rule", () => {
  it("is a list of what is allowed, and everything else is not", () => {
    for (const act of ["look", "hold", "sold", "traded", "back", "floor", "behind", "give", "away", "here", "ask", "offer"]) expect(helperMay(act), act).toBe(true);
    for (const act of ["", "off_site", "remove", "add", "price", "message", "trade", "import", "toString", "__proto__", "constructor", null, 1, ["sold"]]) expect(helperMay(act), String(act)).toBe(false);
    for (const act of ["remove", "off_site", "constructor", "look", "give"]) expect(() => tap(act as HelpAct, id.Lugia)).toThrow();
    expect(did()).toEqual([]);
  });
  it("shows no price, no note, no other card of the vendor’s, and nothing about the vendor but the name", () => {
    db().prepare("UPDATE cards SET notes = 'paid 40', market_cents = 123456, cert_number = '99887766', external_id = 'x1' WHERE owner_id = ?").run(dana.id);
    saveImport(dana.id, "generic", [imported({ name: "Secret Mewtwo" })]);
    const text = JSON.stringify(helpDesk(sam.id, show.id));
    expect(text).not.toMatch(/paid|1234|99887766|cents|notes|Mewtwo|example\.com|owner|user_id|vendor_id/);
    expect(JSON.stringify(ASKS)).not.toMatch(/price|\$|pay|cost|offer/i);
  });
  it("says where a card lies, without the section when a box is sorted by price", () => {
    const price = { ...plainBox("white"), name: "White box", sort: "price" as const };
    db().prepare("UPDATE cards SET market_cents = 700 WHERE owner_id = ?").run(dana.id);
    changeBoxes(dana.id, [{ op: "save", box: price }]);
    expect(card("Lugia").where).toMatch(/^White box: /);
    expect(card("Lugia").where).not.toMatch(/\$|value/);
    changeBoxes(dana.id, [{ op: "save", box: { ...price, sort: "name" } }]);
    expect(card("Lugia").where).toMatch(/between Abra and Mew/);
  });
});

describe("the code", () => {
  it("works once, for a quarter of an hour, and says the same whatever is wrong with it", () => {
    openHelp(dana.id, show.id);
    const old = codeOf();
    openHelp(dana.id, show.id);
    const code = codeOf();
    expect(peekHelp(lee.id, show.id, code)).toMatchObject({ vendor: "Dana", booth: "A1" });
    for (const bad of [old, "", "x", code.toLowerCase() + "x", "A".repeat(16)]) { expect(peekHelp(lee.id, show.id, bad)).toBeNull(); expect(() => joinHelp(lee.id, show.id, bad)).toThrow(HELP_CODE_OFF); }
    later(HELP_CODE_MIN);
    expect(peekHelp(lee.id, show.id, code)).toBeNull();
    expect(() => joinHelp(lee.id, show.id, code)).toThrow(HELP_CODE_OFF);
    expect(myHelp(dana.id, show.id)!.code).toBeNull();
    openHelp(dana.id, show.id);
    const fresh = codeOf();
    joinHelp(lee.id, show.id, fresh);
    joinHelp(lee.id, show.id, fresh); // tapped twice
    expect(() => joinHelp(casey.id, show.id, fresh)).toThrow(HELP_CODE_OFF);
    expect(myHelp(dana.id, show.id)!.helpers.map((h) => h.name)).toEqual(["Sam", "Lee"]);
  });
  it("is for two people at most, not for the vendor, and for one table at a show", () => {
    openHelp(dana.id, show.id);
    expect(isOwnHelpCode(dana.id, codeOf())).toBe(true);
    expect(() => joinHelp(dana.id, show.id, codeOf())).toThrow(/your own code/);
    joinHelp(lee.id, show.id, codeOf());
    expect(() => openHelp(dana.id, show.id)).toThrow(/Two people/);
    registerForShow(casey.id, show.id, "B2");
    openHelp(casey.id, show.id);
    expect(() => joinHelp(sam.id, show.id, codeOf(casey))).toThrow(/another table/);
    stopHelp(sam.id, help);
    joinHelp(sam.id, show.id, codeOf(casey));
    expect(helpDesk(sam.id, show.id)!.vendor).toBe("Casey");
  });
  it("lets a vendor help another vendor, each at the right table", () => {
    registerForShow(lee.id, show.id, "C3");
    const at = join(lee);
    addCardsToCase(lee.id, show.id, saveImport(lee.id, "generic", [imported({ name: "Eevee" })]).cardIds);
    const own = getCase(getRegistration(lee.id, show.id)!.id)[0].show_card_id;
    expect(() => tap("behind", own, {}, lee, at)).toThrow(/not in the case/);
    tap("behind", id.Lugia, {}, lee, at);
    expect([getCaseEntry(own)!.location, getCaseEntry(id.Lugia)!.location]).toEqual(["on_floor", "behind_case"]);
  });
  it("needs a table, on a day of the show, that is on the show’s pages", () => {
    expect(() => openHelp(lee.id, show.id)).toThrow(/no table/);
    db().prepare("UPDATE show_vendors SET removed_at = '2026-01-01' WHERE id = ?").run(reg);
    expect(() => openHelp(dana.id, show.id)).toThrow(/no table/);
    const next = createShow(dana.id, { name: "Later", starts_on: "2099-01-01" });
    registerForShow(dana.id, next.id, "A1");
    expect(() => openHelp(dana.id, next.id)).toThrow(/days of the show/);
  });
});

describe("what a helper does", () => {
  it("answers a hold as the vendor would, once, and it is noted", () => {
    const r = requestReservation(casey.id, id.Lugia, "Is it the holo?", "2pm");
    expect(helpDesk(sam.id, show.id)!.holds).toEqual([{ id: r.id, card: id.Lugia, title: "Lugia", name: "Casey", booth: null, note: "Is it the holo?", eta: "2pm" }]);
    tap("hold", r.id, { say: "yes" });
    tap("hold", r.id, { say: "yes" });
    expect(listForRequester(casey.id)[0]).toMatchObject({ status: "confirmed", vendor_id: dana.id });
    expect(did()).toEqual(["Sam yes Lugia"]);
    expect(card("Lugia")).toMatchObject({ held: "Casey", status: "reserved" });
    expect(() => tap("hold", r.id, { say: "no" })).toThrow(/an answer already: yes/);
    expect(() => tap("hold", 999, { say: "no" })).toThrow(/not there any more/);
  });
  it("is noted with what tells two lines of one card apart: condition, SKU and table, for the vendor and the helper only", () => {
    updateRegistration(dana.id, reg, { booth: "A1, A2" });
    const twin = saveImport(dana.id, "generic", [imported({ name: "Bulbasaur", card_number: "166", condition: "LP", sku: "BUL-166-LP" })]).cardIds;
    addCardsToCase(dana.id, show.id, twin);
    const entry = getCase(reg).find((e) => e.name === "Bulbasaur")!;
    moveToTable(dana.id, [entry.show_card_id], "A2");
    const r = requestReservation(casey.id, entry.show_card_id);
    expect(helpDesk(sam.id, show.id)!.cards.find((c) => c.id === entry.show_card_id)).toMatchObject({ condition: "LP", sku: "BUL-166-LP", table: "A2" });
    tap("hold", r.id, { say: "yes" });
    expect(did()).toEqual(["Sam yes Bulbasaur #166 (LP, BUL-166-LP, table A2)"]);
    expect(helpDesk(sam.id, show.id)!.done[0].title).toBe("Bulbasaur #166 (LP, BUL-166-LP, table A2)");
    expect(getReservation(r.id)!.at_table).toBe("A2");
    expect(JSON.stringify([listForRequester(casey.id), listNotifications(casey.id)])).not.toContain("BUL-166");
  });
  it("reads that a customer asks about a card, never who or what, until the vendor has answered", () => {
    const secret = "Is there a dent on the back?", questions = (u = sam) => helpDesk(u.id, show.id)!.questions, before = helpingNews(sam.id, show.id);
    const t = getOrCreateThread(casey.id, dana.id, { showCardId: id.Lugia });
    expect(questions()).toEqual([]);
    sendMessage(casey.id, t.id, secret);
    expect(questions()).toEqual([id.Lugia]);
    expect(helpingNews(sam.id, show.id)).not.toBe(before);
    expect(JSON.stringify(helpDesk(sam.id, show.id))).not.toMatch(/dent|Casey/);
    // Read is not answered. Another card and another visitor each count for themselves.
    getThread(dana.id, t.id);
    const two = getOrCreateThread(lee.id, dana.id, { showCardId: id.Mew });
    sendMessage(lee.id, two.id, "Holo?");
    expect(questions()).toEqual([id.Lugia, id.Mew]);
    sendMessage(dana.id, t.id, "No, clean");
    expect(questions()).toEqual([id.Mew]);
    // Not asked from a card, asked by the helper, or from somebody the vendor has blocked.
    sendMessage(casey.id, getOrCreateThread(casey.id, dana.id, { showId: show.id }).id, "Where are you?");
    sendMessage(sam.id, getOrCreateThread(sam.id, dana.id, { showCardId: id.Abra }).id, "Mine?");
    blockPerson(dana.id, lee.id);
    expect(questions()).toEqual([]);
    sendMessage(casey.id, t.id, "And the front?");
    expect(questions()).toEqual([id.Lugia]);
    // Gone from the case, or no helper any more.
    setStatus(dana.id, id.Lugia, "sold");
    expect(questions()).toEqual([]);
    setStatus(dana.id, id.Lugia, "available");
    stopHelp(dana.id, help);
    expect([helpDesk(sam.id, show.id), helpingNews(sam.id, show.id)]).toEqual([null, ""]);
  });
  it("leaves holds to the vendor that are the helper’s own, from somebody they blocked, or of a lot", () => {
    const own = requestReservation(sam.id, id.Mew), other = requestReservation(casey.id, id.Lugia);
    blockPerson(casey.id, sam.id);
    expect(helpDesk(sam.id, show.id)).toMatchObject({ holds: [], others: 2 });
    for (const r of [own, other]) { expect(() => tap("hold", r.id, { say: "yes" })).toThrow(/answers/); expect(getReservation(r.id)!.status).toBe("pending"); }
    confirmReservation(dana.id, other.id);
    expect(card("Lugia").held).toBe("somebody");
    expect(JSON.stringify(helpDesk(sam.id, show.id))).not.toContain("Casey");
  });
  it("marks a card sold: the vendor’s record, with who did it and when", () => {
    tap("sold", id.Lugia, { ageMs: 3 * MIN });
    tap("sold", id.Lugia);
    expect(status("Lugia")).toBe("sold");
    expect(getCaseEntry(id.Lugia)!.vendor_id).toBe(dana.id);
    expect(myHelp(dana.id, show.id)!.done).toMatchObject([{ who: "Sam", did: "sold", title: "Lugia", time: expect.stringMatching(/^1?\d:09 [AP]M$/) }]);
    expect(() => tap("traded", id.Lugia)).toThrow(/marked sold already/);
    expect(listNotifications(dana.id).filter((x) => x.kind === "helper")).toEqual([]);
  });
  it("asks before a sale ends a hold, and gives the card to whoever had it", () => {
    const r = requestReservation(casey.id, id.Lugia);
    expect(() => tap("sold", id.Lugia)).toThrow(/asked to hold/);
    confirmReservation(dana.id, r.id);
    expect(() => tap("sold", id.Lugia)).toThrow(/on hold for Casey/);
    tap("sold", id.Lugia, { sure: true });
    expect(getReservation(r.id)).toMatchObject({ status: "completed", outcome: "sold" });
    expect(listNotifications(casey.id).some((x) => x.kind === "handover")).toBe(true);
  });
  it("may say that somebody else took it: then the hold ends and its owner hears that", () => {
    const r = requestReservation(casey.id, id.Lugia);
    confirmReservation(dana.id, r.id);
    tap("sold", id.Lugia, { sure: true, say: "other" });
    expect([status("Lugia"), getReservation(r.id)!.status]).toEqual(["sold", "declined"]);
    expect(listNotifications(casey.id).filter((x) => x.kind === "hold").map((x) => x.text)).toEqual([expect.stringMatching(/It has been sold, so your hold has ended\.$/)]);
  });
  it("keeps its hands off what is not for sale, at home, in a lot, promised or put aside", () => {
    db().prepare("UPDATE cards SET intent = 'pc' WHERE name = 'Mew'").run();
    setLocation(dana.id, id.Abra, "off_site");
    makeLot(dana.id, show.id, { name: "Two", showCardIds: [id.Onix, id.Muk] });
    for (const name of ["Mew", "Abra", "Onix"]) {
      expect(card(name).only, name).not.toBe("");
      for (const act of ["sold", "traded", "floor", "behind", "back"] as const) expect(() => tap(act, id[name]), `${act} ${name}`).toThrow();
    }
    setStatus(dana.id, id.Lugia, "reserved");
    expect(() => tap("sold", id.Lugia, { sure: true })).toThrow(/put Lugia aside/);
    setStatus(dana.id, id.Lugia, "available");
    const offer = saveImport(casey.id, "generic", [imported({ name: "Pichu" })]).cardIds;
    acceptTrade(dana.id, proposeTrade(casey.id, { attendeeCards: offer, vendorCards: [id.Lugia] }).id);
    expect(() => tap("sold", id.Lugia, { sure: true })).toThrow(/promised|aside/);
    expect(did()).toEqual([]);
  });
  it("undoes only its own, and only while nobody has touched the card since", () => {
    tap("sold", id.Lugia);
    expect(helpDesk(sam.id, show.id)).toMatchObject({ sales: [id.Lugia], done: [{ mine: true }] });
    tap("back", id.Lugia);
    tap("back", id.Lugia);
    expect(status("Lugia")).toBe("available");
    expect(did()).toEqual(["Sam back Lugia", "Sam sold Lugia"]);
    setStatus(dana.id, id.Mew, "sold");
    expect(helpDesk(sam.id, show.id)!.sales).toEqual([]);
    expect(() => tap("back", id.Mew)).toThrow(/Only Dana/);
    tap("sold", id.Abra);
    later(1);
    setStatus(dana.id, id.Abra, "available"); later(1); setStatus(dana.id, id.Abra, "sold");
    expect(() => tap("back", id.Abra)).toThrow(/Only Dana/);
    const two = join(lee);
    tap("sold", id.Onix);
    expect(() => tap("back", id.Onix, {}, lee, two)).toThrow(/Only Dana/);
  });
  it("shows the code of a card it marked, and cannot take a handover back", () => {
    setStatus(dana.id, id.Mew, "sold");
    expect(() => helpGive(sam.id, show.id, id.Mew)).toThrow(/you marked sold yourself/);
    tap("sold", id.Lugia);
    const s = helpGive(sam.id, show.id, id.Lugia);
    if (s.state !== "code") throw new Error(s.state);
    expect(s).toMatchObject({ handover_id: 0, known: null });
    expect(handoverDesk(dana.id, id.Lugia)).toMatchObject({ code: s.code });
    takeByCode(lee.id, s.code);
    expect(helpGive(sam.id, show.id, id.Lugia)).toMatchObject({ state: "done", handover_id: 0, can_take_back: false });
    expect(helpDesk(sam.id, show.id)!.done[0]).toMatchObject({ given: true, mine: false });
    expect(() => tap("back", id.Lugia)).toThrow(/Only Dana/);
    expect(() => helpGive(lee.id, show.id, id.Lugia)).toThrow(HELP_OVER);
  });
  it("moves a card, and says that the table is empty and back", () => {
    tap("behind", id.Lugia); tap("behind", id.Lugia);
    expect(card("Lugia").behind).toBe(true);
    tap("floor", id.Lugia);
    const same = { say: "10", tap: "same" };
    tap("away", 0, same); tap("away", 0, same);
    expect(myAway(dana.id, show.id)).toMatchObject({ state: "away" });
    expect(helpDesk(sam.id, show.id)!.empty).toMatch(/^\d+:\d\d [AP]M$/);
    expect(() => tap("away", 0, { say: "5" })).toThrow(/empty, until about/);
    tap("here"); tap("here");
    expect(myAway(dana.id, show.id)!.state).toBe("here");
    for (const say of ["45", "0", "x", ""]) expect(() => tap("away", 0, { say })).toThrow(/how long/);
    expect(helpDesk(sam.id, show.id)!.minutes).toEqual([5, 15, 30]);
    expect(did()).toEqual(["Sam here", "Sam away", "Sam floor Lugia", "Sam behind Lugia"]);
  });
  it("does not end the vendor’s own break with a sale, but does end its own", () => {
    tapAway(dana.id, show.id, { op: "away", minutes: 20, tap: "own", ageMs: 0 });
    later(3);
    tap("sold", id.Lugia);
    expect(myAway(dana.id, show.id)!.state).toBe("away");
    tapAway(dana.id, show.id, { op: "back", tap: "own2", ageMs: 0 });
    later(1);
    tap("away", 0, { say: "20" });
    later(3);
    tap("sold", id.Mew);
    expect(myAway(dana.id, show.id)!.state).toBe("here");
  });
});

describe("two phones, and none with a signal", () => {
  it("counts a sale both tapped once, whoever is first", () => {
    setStatus(dana.id, id.Lugia, "sold");
    tap("sold", id.Lugia);
    tap("sold", id.Mew);
    setStatus(dana.id, id.Mew, "sold");
    expect([status("Lugia"), status("Mew")]).toEqual(["sold", "sold"]);
    expect(did()).toEqual(["Sam sold Mew"]);
  });
  it("does not let an old tap undo what was done since, and takes a row of its own taps in order", () => {
    later(10);
    setStatus(dana.id, id.Lugia, "sold"); setStatus(dana.id, id.Lugia, "available");
    expect(() => tap("sold", id.Lugia, { ageMs: 5 * MIN })).toThrow(/on another phone after you tapped/);
    expect(status("Lugia")).toBe("available");
    // Both were tapped without a signal, one after the other, and arrive together.
    tap("behind", id.Mew, { ageMs: 5 * MIN });
    tap("sold", id.Mew, { ageMs: 4 * MIN });
    expect(status("Mew")).toBe("sold");
  });
  it("lands at no other table: not with another number, not after a stop, and not as somebody else", () => {
    registerForShow(lee.id, show.id, "C3");
    openHelp(lee.id, show.id);
    joinHelp(casey.id, show.id, codeOf(lee));
    const theirs = helpDesk(casey.id, show.id)!.id;
    expect(() => tap("sold", id.Lugia, {}, casey, theirs)).toThrow(/not in the case/);
    expect(() => tap("sold", id.Lugia, {}, sam, theirs)).toThrow(HELP_OVER);
    expect(() => tap("sold", id.Lugia, {}, casey, help)).toThrow(HELP_OVER);
    stopHelp(dana.id, help);
    expect(() => tap("sold", id.Lugia, { ageMs: MIN })).toThrow(HELP_OVER);
    // Helping again is a new number: what waited for the old one is not sent under the new one.
    expect(join(sam)).not.toBe(help);
    expect(() => tap("sold", id.Lugia)).toThrow(HELP_OVER);
    expect(status("Lugia")).toBe("available");
  });
});

describe("a question for the vendor", () => {
  const asked = () => myHelp(dana.id, show.id)!.asked;
  const mine = () => helpDesk(sam.id, show.id)!.asked;
  it("goes there and back with one tap each, and one alert", () => {
    const a = helpNews(dana.id, show.id), b = helpingNews(sam.id, show.id);
    tap("ask", id.Lugia, { say: "trade" }); tap("ask", id.Lugia, { say: "trade" });
    expect(asked()).toMatchObject([{ who: "Sam", ask: "trade", title: "Lugia" }]);
    expect(helpNews(dana.id, show.id)).not.toBe(a);
    const c = helpingNews(sam.id, show.id);
    expect(c).not.toBe(b);
    expect(listNotifications(dana.id).filter((x) => x.kind === "helper").map((x) => x.text)).toEqual([expect.stringMatching(/^Sam asks from your table, about .*Lugia.*: Is this one for trade\?$/)]);
    answerHelp(dana.id, asked()[0].id, "yes");
    expect(mine()).toMatchObject([{ ask: "trade", reply: "yes" }]);
    expect(helpingNews(sam.id, show.id)).not.toBe(c);
    expect(asked()).toEqual([]);
    const [row] = myHelp(dana.id, show.id)!.done;
    expect(row).toMatchObject({ did: "ask", reply: "yes", change: true });
    expect(() => answerHelp(dana.id, row.id, "no")).toThrow(/already/);
    answerHelp(dana.id, row.id, ""); answerHelp(dana.id, row.id, "coming");
    expect(mine()[0].reply).toBe("coming");
    expect(listNotifications(sam.id)).toEqual([]);
  });
  it("is only the vendor’s to answer", () => {
    tap("ask", id.Lugia, { say: "out" });
    for (const u of [sam, casey]) expect(() => answerHelp(u.id, asked()[0].id, "yes")).toThrow(/Nobody waits/);
    expect(() => answerHelp(dana.id, asked()[0].id, "maybe" as never)).toThrow(/Choose/);
  });
  it("goes stale: unsent, unanswered, taken back, or about a card that is gone", () => {
    expect(() => tap("ask", id.Lugia, { say: "trade", ageMs: 11 * MIN })).toThrow(/not sent/);
    expect(() => tap("ask", id.Lugia, { say: "price" })).toThrow(/Choose/);
    tap("ask", id.Lugia, { say: "trade" });
    tap("ask", mine()[0].id, { say: "off" });
    expect(asked()).toEqual([]);
    tap("ask", id.Lugia, { say: "trade" });
    setStatus(dana.id, id.Lugia, "sold");
    expect([asked(), mine()]).toEqual([[], []]);
    expect(() => tap("ask", id.Lugia, { say: "trade" })).toThrow(/sold already/);
    tap("ask", id.Mew, { say: "call" });
    const { id: row } = asked()[0];
    later(31);
    expect([asked(), mine()]).toEqual([[], []]);
    expect(() => answerHelp(dana.id, row, "yes")).toThrow(/half an hour/);
  });
  it("does not pile up", () => {
    for (const [name, say] of [["Lugia", "trade"], ["Lugia", "out"], ["Mew", "trade"], ["Mew", "out"], ["Abra", "trade"]]) tap("ask", id[name], { say });
    expect(() => tap("ask", id.Muk, { say: "trade" })).toThrow(/5 questions/);
  });
});

describe("the end of it", () => {
  const over = () => {
    expect(helpDesk(sam.id, show.id)).toBeNull();
    expect(helpingAt(sam.id)).toBeNull();
    expect(() => tap("sold", id.Lugia)).toThrow(HELP_OVER);
    expect(() => helpGive(sam.id, show.id, id.Lugia)).toThrow(HELP_OVER);
  };
  it("comes with a stop on either side, and what was done stays in the vendor’s list", () => {
    tap("sold", id.Mew);
    tap("ask", id.Lugia, { say: "trade" });
    stopHelp(casey.id, help);
    expect(helpingAt(sam.id)).toEqual({ slug: show.slug, vendor: "Dana" });
    stopHelp(sam.id, help);
    over();
    expect(myHelp(dana.id, show.id)).toMatchObject({ helpers: [], asked: [], done: [{ who: "Sam", did: "sold" }], room: true });
    help = join(sam);
    stopHelp(dana.id, help);
    over();
  });
  it("comes with a block from either side, in the same words", () => {
    openHelp(dana.id, show.id);
    blockPerson(sam.id, dana.id);
    over();
    expect(peekHelp(sam.id, show.id, codeOf())).toBeNull();
    help = 0;
    const two = join(lee);
    blockPerson(dana.id, lee.id);
    expect(() => tap("sold", id.Lugia, {}, lee, two)).toThrow(HELP_OVER);
  });
  it("comes with a pause of the vendor, and of the helper", () => {
    const pause = (u: User) => db().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '2026-01-01')").run(u.id);
    pause(dana);
    over();
    db().prepare("DELETE FROM accounts_off").run();
    expect(helpDesk(sam.id, show.id)).not.toBeNull();
    pause(sam);
    expect(helpDesk(sam.id, show.id)).toBeNull();
    expect(() => tap("sold", id.Lugia)).toThrow(/paused/);
  });
  it("comes with a deleted account, and leaves no name", () => {
    tap("behind", id.Mew);
    deleteAccount(sam.id, PASSWORD);
    expect(myHelp(dana.id, show.id)).toMatchObject({ helpers: [], done: [{ who: "Somebody", did: "behind" }] });
    const two = join(lee);
    tap("sold", id.Lugia, {}, lee, two);
    const s = handoverDesk(dana.id, id.Lugia);
    if (s.state === "code") takeByCode(casey.id, s.code);
    deleteAccount(dana.id, PASSWORD);
    expect([count("table_helpers"), count("table_helped")]).toEqual([0, 0]);
    expect(helpDesk(lee.id, show.id)).toBeNull();
  });
  it("comes when the case is taken down, the show is removed or moved, and when it is over", () => {
    const back = (sql: string, ...p: (string | number)[]) => db().prepare(sql).run(...p);
    back("UPDATE show_vendors SET removed_at = '2026-01-01' WHERE id = ?", reg); over(); back("UPDATE show_vendors SET removed_at = '' WHERE id = ?", reg);
    back("UPDATE shows SET removed_at = '2026-01-01' WHERE id = ?", show.id); over(); back("UPDATE shows SET removed_at = '' WHERE id = ?", show.id);
    expect(helpDesk(sam.id, show.id)).not.toBeNull();
    // Two weeks later: nobody helps there because they once said yes for another day.
    const moved = new Date(Date.parse(day) + 14 * 86_400_000).toISOString().slice(0, 10);
    back("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?", moved, moved, show.id); over();
    later(14 * 24 * 60); over();
  });
  it("comes when the vendor leaves the show, and a card that leaves the case is nobody’s to sell", () => {
    tap("behind", id.Mew);
    removeFromCase(dana.id, id.Mew);
    expect(() => tap("sold", id.Mew)).toThrow(/not in the case any more/);
    expect(did()).toEqual(["Sam behind Mew"]);
    leaveShow(dana.id, show.id);
    expect([count("table_helpers"), count("table_helped")]).toEqual([0, 0]);
    expect(helpDesk(sam.id, show.id)).toBeNull();
  });
  it("leaves nothing two days after the show but the sale", () => {
    tap("sold", id.Lugia);
    later(24 * 60); sweepHelp(now());
    expect(count("table_helped")).toBe(1);
    later(3 * 24 * 60); sweepHelp(now());
    expect([count("table_helpers"), count("table_helped"), status("Lugia")]).toEqual([0, 0, "sold"]);
  });
});
it("costs somebody without a helper one look into an index", () => {
  expect(myHelp(lee.id, show.id)).toBeNull();
  registerForShow(lee.id, show.id, "C3");
  expect(myHelp(lee.id, show.id)).toBeNull();
  expect(helpNews(lee.id, show.id)).toBe("");
  expect(helpingNews(lee.id, show.id)).toBe("");
  const plan = (sql: string) => (db().prepare(`EXPLAIN QUERY PLAN ${sql}`).all(1) as { detail: string }[]).map((r) => r.detail).join();
  expect(plan("SELECT * FROM table_helpers WHERE show_vendor_id = ?")).toMatch(/USING INDEX/);
  expect(plan("SELECT * FROM table_helpers WHERE helper_id = ?")).toMatch(/USING INDEX/);
});

describe("a helper who means harm", () => {
  it("cannot push a sale off the vendor’s list by moving cards about", () => {
    tap("sold", id.Lugia);
    for (let i = 0; i < 60; i++) tap(i % 2 ? "floor" : "behind", id.Mew);
    expect(did()).toContain("Sam sold Lugia");
    expect(did().length).toBeLessThan(60);
  });
  it("cannot fill the bell by asking and taking it back", () => {
    for (let i = 0; i < 20; i++) {
      tap("ask", id.Mew, { say: "trade" });
      tap("ask", helpDesk(sam.id, show.id)!.asked[0].id, { say: "off" });
    }
    expect(listNotifications(dana.id).filter((n) => n.kind === "helper")).toEqual([]);
    tap("ask", id.Mew, { say: "trade" });
    expect(listNotifications(dana.id).filter((n) => n.kind === "helper")).toHaveLength(1);
    stopHelp(dana.id, help);
    expect(listNotifications(dana.id).filter((n) => n.kind === "helper")).toEqual([]);
  });
});

describe("several of one card at the table", () => {
  it("the helper reads how many they ask for, keeps two, and three go", () => {
    db().prepare("UPDATE cards SET quantity = 6 WHERE id = ?").run(getCaseEntry(id.Mew)!.id);
    const r = requestReservation(casey.id, id.Mew, "", "", false, false, 4);
    expect(helpDesk(sam.id, show.id)!.holds).toMatchObject([{ many: { asks: 4, list: 6, offer: 4, free: 6 } }]);
    tap("hold", r.id, { say: "yes 2" });
    expect(getReservation(r.id)).toMatchObject({ status: "confirmed", asks: 4, copies: 2 });
    expect([did()[0], card("Mew").kept]).toEqual(["Sam yes 2 Mew", 2]);
    tap("sold", id.Mew, { say: "6 held 3" });
    expect([getCaseEntry(id.Mew)!.quantity, status("Mew"), did()[0]]).toEqual([3, "available", "Sam sold 3 Mew"]);
    tap("back", getReservation(r.id)!.show_card_id);
    expect([getCaseEntry(id.Mew)!.quantity, getReservation(r.id)!.status]).toEqual([6, "confirmed"]);
  });
  it("one card is answered with yes, as ever", () => {
    const r = requestReservation(casey.id, id.Abra);
    expect(helpDesk(sam.id, show.id)!.holds[0]).not.toHaveProperty("many");
    tap("hold", r.id, { say: "yes" });
    expect([getReservation(r.id)!.copies, did()[0]]).toEqual([1, "Sam yes Abra"]);
  });
});
