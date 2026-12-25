// A card that is taken out of a case and put back at the same show is the same card: its page, walks, conversations and links.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, applyListToCase, backIntoCase, cancelReservation, createCard, createList, addCardsToList, createShow, deleteAccount, deleteCard, getCaseEntry, getOrCreateThread, getRegistration, getTrade, getWalk, getMyOpenReservation, moveToTable, outOfCaseNow, proposeTrade,
  answerTogether, listForVendor, listNotifications, lostHold, requestTogether, type LostHold,
  registerForShow, removeFromCase, removeManyFromCase, requestReservation, confirmReservation, saveImport, saveQuick, setLocation, setStatus, updateRegistration, leaveShow,
} from "./index";
import { createUser } from "./accounts";
import { freshDb, imported, makeUser } from "./testkit";

let zoe: User, dana: User, show: Show, reg: number;
const today = new Date().toISOString().slice(0, 10), at = new Date(`${today}T12:00:00Z`);
const card = (name: string, more = {}) => createCard(zoe.id, { name, category: "Pokemon", set_name: "Base", card_number: "1/102", intent: "sale_or_trade", ...more });
const put = (cardId: number) => { addCardsToCase(zoe.id, show.id, [cardId]); return entryOf(cardId)!; };
const entryOf = (cardId: number, r = reg) => (getDb().prepare("SELECT id FROM show_cards WHERE show_vendor_id = ? AND card_id = ?").get(r, cardId) as { id: number } | undefined)?.id;
const onWalk = (who = dana) => getWalk(who.id, show.id, at).stops.flatMap((s) => s.items.flatMap((i) => i.cards.map((c) => c.show_card_id)));

const alerts = (who = dana) => listNotifications(who.id).filter((n) => n.kind === "hold").map((n) => n.text);

beforeEach(() => {
  freshDb();
  zoe = makeUser("Zoe"); dana = makeUser("Dana");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: today, ends_on: today, timezone: "UTC" });
  registerForShow(zoe.id, show.id, "A1");
  reg = getRegistration(zoe.id, show.id)!.id;
});

describe("taken out and put back", () => {
  it("has its number again, and is back on the walk of whoever was coming for it", () => {
    const c = card("Squirtle"), id = put(c.id);
    addToWalk(dana.id, id);
    expect(onWalk()).toEqual([id]);
    removeFromCase(zoe.id, id);
    expect(getCaseEntry(id)).toBeNull();
    expect(outOfCaseNow(show.id, id)).toEqual({ show_vendor_id: reg });
    expect(onWalk()).toEqual([]);
    addCardsToCase(zoe.id, show.id, [c.id]);
    expect(getCaseEntry(id)).toMatchObject({ name: "Squirtle", id: c.id });
    expect(outOfCaseNow(show.id, id)).toBeNull();
    expect(onWalk()).toEqual([id]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM out_links").get()).toEqual({ n: 0 });
  });

  const ways: Record<string, (cards: number[]) => void> = {
    "Add cards": (cards) => { addCardsToCase(zoe.id, show.id, cards, "behind_case"); },
    "a saved list": (cards) => { const l = createList(zoe.id, "Case 1"); addCardsToList(zoe.id, l.id, cards); applyListToCase(zoe.id, show.id, l.id); },
    "Undo": (cards) => { expect(backIntoCase(zoe.id, show.id, cards)).toBe(cards.length); },
    "the file again": () => { addCardsToCase(zoe.id, show.id, saveImport(zoe.id, "generic", ["Abra", "Mew", "Onix"].map((name) => imported({ name }))).cardIds); },
  };
  it.each(Object.keys(ways))("a ticked group, and back by %s", (way) => {
    const cards = saveImport(zoe.id, "generic", ["Abra", "Mew", "Onix"].map((name) => imported({ name }))).cardIds;
    addCardsToCase(zoe.id, show.id, cards);
    const before = cards.map((c) => entryOf(c)!);
    for (const e of before) addToWalk(dana.id, e);
    removeManyFromCase(zoe.id, before, true);
    // Something else comes in meanwhile: it gets a number of its own.
    const other = put(card("Lugia").id);
    expect(before).not.toContain(other);
    ways[way](cards);
    expect(cards.map((c) => entryOf(c))).toEqual(before);
    expect(onWalk().sort()).toEqual([...before].sort());
  });

  it("a line of the quick page", () => {
    const key = "line-0001", send = (l: object) => saveQuick(zoe.id, show.id, [{ key, text: "Squirtle Base Set 63/102", ...l }]);
    send({});
    const { id, c } = getDb().prepare("SELECT id, card_id AS c FROM show_cards").get() as { id: number; c: number };
    addToWalk(dana.id, id);
    send({ gone: true });
    expect(entryOf(c)).toBeUndefined();
    send({ text: "", back: true });
    expect(entryOf(c)).toBe(id);
    expect(onWalk()).toEqual([id]);
  });

  it("the conversation is about it again, and so is an offer nobody has answered", () => {
    const c = card("Mew"), id = put(c.id), mine = createCard(dana.id, { name: "Onix", category: "Pokemon", intent: "for_trade" });
    const thread = getOrCreateThread(dana.id, zoe.id, { showCardId: id, wordless: true });
    const trade = proposeTrade(dana.id, { attendeeCards: [mine.id], vendorCards: [id], note: "" });
    const about = () => [getDb().prepare("SELECT show_card_id AS id FROM threads WHERE id = ?").get(thread.id), getDb().prepare("SELECT show_card_id AS id FROM trade_cards WHERE trade_id = ? AND side = 'vendor'").get(trade.id)];
    removeFromCase(zoe.id, id);
    expect(about()).toEqual([{ id: null }, { id: null }]);
    addCardsToCase(zoe.id, show.id, [c.id]);
    expect(about()).toEqual([{ id }, { id }]);
    expect(getTrade(dana.id, trade.id)).toBeTruthy();
  });

  it("put in again later, a hold that ended with it stays ended; the old alert says that it is back, and they can ask again", () => {
    const c = card("Mew"), id = put(c.id);
    confirmReservation(zoe.id, requestReservation(dana.id, id).id);
    removeFromCase(zoe.id, id);
    expect(alerts()).toEqual(["Zoe was holding Mew for you at Hall. It is no longer in their case, so your hold has ended."]);
    addCardsToCase(zoe.id, show.id, [c.id]);
    expect(getCaseEntry(id)).toMatchObject({ status: "available" });
    expect(getMyOpenReservation(dana.id, id)).toBeNull();
    expect(alerts()).toEqual(["Zoe was holding Mew for you at Hall. It is back in their case. Ask again."]);
    expect(listNotifications(dana.id)[0].href).toBe(`/shows/${show.slug}/cards/${id}`);
    cancelReservation(dana.id, requestReservation(dana.id, id).id);
  });

  it("Undo puts each where it was: behind the case, at which table", () => {
    updateRegistration(zoe.id, reg, { booth: "A1, A2" });
    const a = card("Abra"), b = card("Mew"), ids = [put(a.id), put(b.id)];
    setLocation(zoe.id, ids[0], "behind_case"); moveToTable(zoe.id, [ids[1]], "A2");
    removeManyFromCase(zoe.id, ids);
    expect(backIntoCase(zoe.id, show.id, [a.id, b.id])).toBe(2);
    expect(getCaseEntry(ids[0])).toMatchObject({ location: "behind_case", at_table: "" });
    expect(getCaseEntry(ids[1])).toMatchObject({ location: "on_floor", at_table: "A2" });
    expect(() => backIntoCase(dana.id, show.id, [a.id])).toThrow();
  });
});

describe("Undo right after, and the holds", () => {
  const eta = "Saturday around 2", ask = (who: User, id: number) => requestReservation(who.id, id, "For my son", eta);
  const whole = (id: number) => getDb().prepare("SELECT id, requester_id, note, eta, status, asks, copies, created_at FROM reservations WHERE show_card_id = ? ORDER BY id").all(id);
  it("a hold is the same as before on both sides, with its time, and nobody reads that the card was gone", () => {
    const c = card("Umbreon ex"), id = put(c.id);
    addToWalk(dana.id, id);
    confirmReservation(zoe.id, ask(dana, id).id);
    const before = [whole(id), alerts(), listNotifications(dana.id)[0].created_at, listForVendor(zoe.id).map((r) => [r.id, r.status, r.eta]), getCaseEntry(id)!.status, onWalk()];
    removeFromCase(zoe.id, id);
    expect([listForVendor(zoe.id), onWalk()]).toEqual([[], []]);
    const said = { back: 0, lost: [] };
    expect(backIntoCase(zoe.id, show.id, [c.id], said)).toBe(1);
    expect(said).toEqual({ back: 1, lost: [] });
    expect([whole(id), alerts(), listNotifications(dana.id)[0].created_at, listForVendor(zoe.id).map((r) => [r.id, r.status, r.eta]), getCaseEntry(id)!.status, onWalk()]).toEqual(before);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM out_links").get()).toEqual({ n: 0 });
  });
  it("whoever has read that it had ended reads that it is back", () => {
    const c = card("Umbreon ex"), id = put(c.id);
    confirmReservation(zoe.id, ask(dana, id).id);
    removeFromCase(zoe.id, id);
    getDb().prepare("UPDATE notifications SET read_at = '2026-01-01T00:00:00.000Z'").run();
    backIntoCase(zoe.id, show.id, [c.id]);
    expect(alerts()).toEqual(["Umbreon ex is back. Zoe is holding it for you again."]);
  });
  it("two holds and a question come back as they were, with several cards at once: the question is no yes", () => {
    const eve = makeUser("Eve"), max = makeUser("Max"), a = card("Abra", { quantity: 2 }), b = card("Mew"), ids = [put(a.id), put(b.id)];
    confirmReservation(zoe.id, ask(dana, ids[0]).id); confirmReservation(zoe.id, ask(eve, ids[0]).id); ask(max, ids[0]); ask(max, ids[1]);
    const before = ids.map(whole);
    removeManyFromCase(zoe.id, ids);
    backIntoCase(zoe.id, show.id, [a.id, b.id]);
    expect(ids.map(whole)).toEqual(before);
    expect(ids.map((i) => getCaseEntry(i)!.status)).toEqual(["reserved", "available"]);
    expect(alerts(max)).toEqual([]);
  });
  it("two cards in one request: the alert about both names both again", () => {
    const a = card("Abra"), b = card("Mew"), ids = [put(a.id), put(b.id)], both = requestTogether(dana.id, ids).map((r) => r.id);
    answerTogether(zoe.id, both, both);
    const before = alerts();
    removeFromCase(zoe.id, ids[1]);
    expect(alerts()).not.toEqual(before);
    backIntoCase(zoe.id, show.id, [b.id]);
    expect(alerts()).toEqual(before);
  });
  it("its number was given away meanwhile: it comes back under another one", () => {
    const c = card("Mew"), other = put(card("Abra").id), id = put(c.id);
    confirmReservation(zoe.id, ask(dana, id).id);
    removeFromCase(zoe.id, id);
    const theirs = requestReservation(makeUser("Eve").id, other).id;
    backIntoCase(zoe.id, show.id, [c.id]);
    expect(getMyOpenReservation(dana.id, id)).toMatchObject({ status: "confirmed", eta });
    expect(getMyOpenReservation(dana.id, id)!.id).not.toBe(theirs);
    expect(alerts()).toEqual([expect.stringMatching(/^Zoe is holding Mew for you/)]);
  });
  it("what was put aside by hand is aside again", () => {
    const a = card("Abra", { quantity: 3 }), b = card("Mew"), ids = [put(a.id), put(b.id)];
    setStatus(zoe.id, ids[0], "reserved"); setStatus(zoe.id, ids[1], "reserved");
    removeManyFromCase(zoe.id, ids);
    backIntoCase(zoe.id, show.id, [a.id, b.id]);
    expect(ids.map((i) => Object.values(getDb().prepare("SELECT status, held FROM show_cards WHERE id = ?").get(i) as object))).toEqual([["available", 1], ["reserved", 0]]);
  });
  it("sold somewhere else since, or fewer than were kept: the vendor reads whose hold is gone, and can write to them", () => {
    const eve = makeUser("Eve"), a = card("Abra"), b = card("Mew", { quantity: 2 }), ids = [put(a.id), put(b.id)];
    confirmReservation(zoe.id, ask(dana, ids[0]).id); confirmReservation(zoe.id, ask(eve, ids[1]).id); confirmReservation(zoe.id, ask(dana, ids[1]).id);
    removeManyFromCase(zoe.id, ids);
    const far = createShow(zoe.id, { name: "Far", starts_on: today, ends_on: today, timezone: "UTC" });
    registerForShow(zoe.id, far.id, "B2"); addCardsToCase(zoe.id, far.id, [a.id]);
    setStatus(zoe.id, entryOf(a.id, getRegistration(zoe.id, far.id)!.id)!, "sold");
    getDb().prepare("UPDATE cards SET quantity = 1 WHERE id = ?").run(b.id);
    const said: { back: number; lost: LostHold[] } = { back: 0, lost: [] };
    expect(backIntoCase(zoe.id, show.id, [a.id, b.id], said)).toBe(1);
    expect(said).toEqual({ back: 1, lost: [{ name: "Dana", card: "Abra", entry: ids[0], person: dana.id }, { name: "Dana", card: "Mew", entry: ids[1], person: dana.id }] });
    expect(getMyOpenReservation(eve.id, ids[1])).toMatchObject({ status: "confirmed" });
    expect(lostHold(zoe.id, ids[0], dana.id)).toEqual({ show_id: show.id });
    expect([lostHold(zoe.id, ids[1], eve.id), lostHold(dana.id, ids[0], dana.id)]).toEqual([null, null]);
  });
});

describe("the number of a card that is out", () => {
  it("goes to nobody else: not a new card, not a copy that was sold", () => {
    const many = card("Abra", { quantity: 3 }), line = put(many.id), c = card("Mew"), id = put(c.id);
    removeFromCase(zoe.id, id);
    expect(setStatus(zoe.id, line, "sold").id).toBeGreaterThan(id);
    expect(put(card("Lugia").id)).toBeGreaterThan(id + 1);
    addCardsToCase(zoe.id, show.id, [c.id]);
    expect(entryOf(c.id)).toBe(id);
  });
  it("means nothing any more once the card is deleted, also when another card gets its place in My cards", () => {
    const c = card("Mew"), id = put(c.id);
    addToWalk(dana.id, id);
    removeFromCase(zoe.id, id);
    deleteCard(zoe.id, c.id);
    expect(outOfCaseNow(show.id, id)).toBeNull();
    getDb().prepare("INSERT INTO cards (id, owner_id, name, created_at) VALUES (?, ?, 'Lugia', '2030-01-01T00:00:00.000Z')").run(c.id, zoe.id);
    expect(outOfCaseNow(show.id, id)).toBeNull();
    addCardsToCase(zoe.id, show.id, [c.id]);
    expect(entryOf(c.id)).not.toBe(id);
    expect(onWalk()).toEqual([]);
  });
  it("is out only at this show, only while the table is there, and never when it was not in a case", () => {
    const c = card("Mew"), id = put(c.id);
    expect(outOfCaseNow(show.id, id)).toBeNull();
    removeFromCase(zoe.id, id);
    expect(outOfCaseNow(show.id + 1, id)).toBeNull();
    expect(outOfCaseNow(show.id, id + 1)).toBeNull();
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?").run(reg);
    expect(outOfCaseNow(show.id, id)).toBeNull();
    getDb().prepare("UPDATE show_vendors SET removed_at = '' WHERE id = ?").run(reg);
    leaveShow(zoe.id, show.id);
    expect(outOfCaseNow(show.id, id)).toBeNull();
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM case_out").get()).toEqual({ n: 0 });
  });
  it("what somebody had saved goes with their account", () => {
    const eve = createUser({ email: "eve@example.com", name: "Eve", password: "password1" }), c = card("Mew"), id = put(c.id);
    addToWalk(eve.id, id);
    removeFromCase(zoe.id, id);
    deleteAccount(eve.id, "password1");
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM out_links").get()).toEqual({ n: 0 });
    backIntoCase(zoe.id, show.id, [c.id]);
    expect(entryOf(c.id)).toBe(id);
  });
  it("a case from before this was written down still takes its cards back", () => {
    const c = card("Mew"), id = put(c.id);
    removeFromCase(zoe.id, id);
    getDb().prepare("UPDATE case_out SET top = 0, cards = ?").run(JSON.stringify([[c.id, "2026-01-01T00:00:00.000Z"]]));
    expect(backIntoCase(zoe.id, show.id, [c.id])).toBe(1);
    expect(getDb().prepare("SELECT added_at AS at FROM show_cards WHERE card_id = ?").get(c.id)).toEqual({ at: "2026-01-01T00:00:00.000Z" });
  });
});
