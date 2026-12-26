// "You have 1 in My cards. Missing: 3": above all, what does not count as had.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { haveOf, type Own } from "@/lib/wants/own";
import { readWants } from "@/lib/wants/paste";
import type { Show, User, WantForm } from "@/lib/types";
import { addCardsToCase, buyIt, addBought, createCard, createShow, createWant, createWants, getCase, getRegistration, markGone, ownFree, plainWants, registerForShow, requestReservation, type CardInput } from ".";
import { freshDb, makeUser } from "./testkit";

let theo: User, dex: User, show: Show;
const card = (name: string, quantity = 1, more: Partial<CardInput> = {}, who = theo) => createCard(who.id, { name, quantity, ...more }).id;
/** As the page does it: what is read, what the server says of it, and what is had of each line. */
const lines = (text: string, slabs: WantForm = "any") => {
  const wants = readWants(text).wants.map((w, id) => ({ id, query: w.query, whom: w.whom, copies: w.copies, form: w.form ?? slabs })), own = ownFree(theo.id, wants.map((w) => w.query));
  const mine = haveOf(wants, Object.fromEntries(wants.map((w, i): [string, Own[]] => [w.query, own[i] ?? []])));
  return wants.map((w) => ({ ...w, have: mine.get(w.id) ?? 0 }));
};
const have = (text: string, slabs?: WantForm) => lines(text, slabs).map((l) => [l.copies, l.have]);
const caseOf = (who: User, ids: number[]) => { registerForShow(who.id, show.id, "A1"); addCardsToCase(who.id, show.id, ids); return getCase(getRegistration(who.id, show.id)!.id)[0].show_card_id; };
beforeEach(() => { freshDb(); [theo, dex] = [makeUser("Theo"), makeUser("Dex")]; show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }); });

describe("what counts as had", () => {
  it("Theo's deck: three playsets are complete, and the rest is missing", () => {
    card("Lightning Bolt", 4, { set_name: "Magic 2011", card_number: "149" }); card("Counterspell", 4, { set_name: "Mercadian Masques", card_number: "69" }); card("Roronoa Zoro", 4, { card_number: "OP01-025" });
    expect(have("Deck\n4 Lightning Bolt (M11) 149\n4 Counterspell (MMQ) 69\n17 Island\n4xOP01025\n1 Fatal Push (AER) 57")).toEqual([[4, 4], [4, 4], [4, 4], [1, 0]]);
  });
  it("2 + 1 in the sideboard, 1 owned: 2 are missing, and no copy counts twice", () => {
    card("Thoughtseize");
    expect(have("2 Thoughtseize\nSideboard\n1 Thoughtseize")).toEqual([[3, 1]]);
    card("Counterspell", 3, { set_name: "Mercadian Masques", card_number: "69" });
    expect(have("4 Counterspell\n2 Counterspell (MMQ) 69")).toEqual([[4, 1], [2, 2]]);
  });
  it("another set, another number, or a card that does not say", () => {
    card("Counterspell", 4, { set_name: "Ice Age", card_number: "64" }); card("Counterspell", 4); card("Nami", 1, { card_number: "OP02-036" });
    expect(have("4 Counterspell (MMQ) 69\nNami OP01-016\nCounterspell *F*")).toEqual([[4, 0], [1, 0], [1, 0]]);
    expect(have("4 Counterspell")).toEqual([[4, 4]]);
    card("Lightning Bolt", 4, { set_name: "Fourth Edition", card_number: "208" });
    expect(have("4 Lightning Bolt (M11) 149\n4 Lightning Bolt (M11)")).toEqual([[8, 0]]);
  });
  it("a name that only begins like it, or goes on", () => {
    for (const n of ["Mewtwo", "Mew ex", "Karplusan Forest", "Charizard VMAX"]) card(n, 4);
    expect(have("4 Mew\n4 Charizard")).toEqual([[4, 0], [4, 0]]);
    // Alone: in a list with others it is left out.
    expect(have("4 Forest")).toEqual([[4, 0]]);
  });
  it("slabs and no slabs", () => {
    card("Abra", 1, { grader: "PSA", grade: "9" }); card("Abra", 1);
    expect([have("2 Abra", "raw"), have("2 Abra", "graded"), have("2 Abra"), have("2 Abra no slabs")]).toEqual([[[2, 1]], [[2, 1]], [[2, 2]], [[2, 1]]]);
  });
  it("a line with a customer's name is never touched", () => {
    card("Ampharos", 4);
    expect(have("4 Ampharos - Dana\n4 Ampharos")).toEqual([[4, 0], [4, 4]]);
  });
});

it("in their case for sale or trade: said apart, and counted when they say so, after what is free", () => {
  caseOf(theo, [card("Path to Exile", 4, { intent: "for_sale" })]);
  const wants = readWants("6 Path to Exile").wants.map((w, id) => ({ id, query: w.query, whom: "", copies: w.copies, form: "any" as const })), all = (sale: boolean) => haveOf(wants, { "Path to Exile": ownFree(theo.id, ["Path to Exile"])[0] ?? [] }, sale).get(0) ?? 0;
  expect([all(false), all(true)]).toEqual([0, 4]);
  card("Path to Exile");
  expect([all(false), all(true)]).toEqual([1, 5]);
  // Not what somebody has on hold there.
  getDb().prepare("UPDATE show_cards SET status = 'reserved'").run();
  expect([all(false), all(true)]).toEqual([1, 1]);
});

describe("what does not count as had", () => {
  const four = (more: Partial<CardInput> = {}) => card("Ampharos", 4, more), is = (n: number) => expect(have("4 Ampharos")).toEqual([[4, n]]);
  it("nobody else's cards, and none with an empty My cards", () => { card("Ampharos", 4, {}, dex); is(0); expect(ownFree(theo.id, ["Ampharos"])).toEqual({}); });
  it("sold or gone", () => { const id = four(); is(4); markGone(theo.id, [id]); is(0); });
  it("in their case for others to take, and a card that is only shown counts", () => { caseOf(theo, [four()]); is(0); });
  it("shown and not for sale: theirs, until somebody has it on hold", () => {
    const at = caseOf(theo, [four({ intent: "pc" })]);
    is(4);
    getDb().prepare("UPDATE show_cards SET held = 1 WHERE id = ?").run(at);
    is(0);
  });
  it("asked for by somebody", () => { const at = caseOf(theo, [four()]); requestReservation(dex.id, at); getDb().prepare("UPDATE cards SET intent = 'pc'").run(); is(0); });
  it("a case of a show that is over holds nothing", () => { caseOf(theo, [four()]); getDb().prepare("UPDATE shows SET starts_on = '2020-01-01', ends_on = '2020-01-01'").run(); is(4); });
  it("promised in an agreed trade: those copies", () => {
    const id = four(), db = getDb(), t = Number(db.prepare("INSERT INTO threads (show_id, vendor_id, starter_id) VALUES (?, ?, ?)").run(show.id, dex.id, theo.id).lastInsertRowid);
    const trade = Number(db.prepare("INSERT INTO trades (thread_id, show_id, vendor_id, attendee_id, proposer_id, status) VALUES (?, ?, ?, ?, ?, 'accepted')").run(t, show.id, dex.id, theo.id, theo.id).lastInsertRowid);
    db.prepare("INSERT INTO trade_cards (trade_id, side, card_id, name) VALUES (?, 'attendee', ?, 'Ampharos')").run(trade, id);
    is(3);
  });
  it("lent to somebody else's case", () => {
    const id = four();
    getDb().prepare("INSERT INTO lent_cards (show_id, owner_id, vendor_id, card_id, title, at) VALUES (?, ?, ?, ?, 'Ampharos', '2026-01-01')").run(show.id, theo.id, dex.id, id);
    is(0);
  });
  it("reported missing", () => {
    const id = card("Ampharos", 1, { grader: "PSA", grade: "9", cert_number: "12345678" });
    is(1);
    getDb().prepare("INSERT INTO missing_slabs (owner_id, card_id, grader, cert, title, last_on, until, created_at) VALUES (?, ?, 'psa', '12345678', 'Ampharos', '2026-01-01', '2099-01-01', '2026-01-01')").run(theo.id, id);
    is(0);
  });
});

it("only what is missing is saved, and what was bought and is in My cards by now is not taken off twice", () => {
  const save = () => createWants(theo.id, lines("4 Ampharos").map((l) => ({ query: l.query, copies: l.copies - l.have, missing: true })), "higher");
  const need = () => plainWants(theo.id).map((w) => w.copies);
  const at = caseOf(dex, [card("Ampharos", 8, { intent: "for_sale" }, dex)]), w = createWant(theo.id, { query: "Ampharos", copies: 2 });
  buyIt(theo.id, at, { tap: "abcdefgh1234", wantId: w.id, n: 2 });
  expect(need()).toEqual([]);
  save();
  expect(need(), "2 bought, not in My cards").toEqual([2]);
  getDb().prepare("UPDATE wants SET paused = 2, copies = 2").run();
  const id = addBought(theo.id, "abcdefgh1234");
  getDb().prepare("UPDATE cards SET quantity = 2 WHERE owner_id = ?").run(theo.id);
  expect(id).toBeTruthy();
  save();
  expect(need(), "the same 2, in My cards").toEqual([2]);
});

describe("the new number (THEO-11)", () => {
  const on = () => Object.fromEntries(plainWants(theo.id).map((w) => [w.query + (w.note && ` for ${w.note}`), w.copies]));
  const paste = (text: string, rule: "higher" | "new" = "new") => createWants(theo.id, lines(text).map((l) => ({ query: l.query, note: l.whom, copies: l.copies - l.have, missing: true })), rule);
  beforeEach(() => {
    for (const [query, copies, note] of [["Path to Exile", 4, ""], ["Swords to Plowshares", 2, ""], ["Swords to Plowshares", 2, "Dana"], ["Duress", 3, ""]] as const) createWants(theo.id, [{ query, copies, note }]);
    card("Path to Exile", 3); card("Swords to Plowshares", 4);
  });
  it("Path to Exile 1, Swords to Plowshares gone, and nothing else is touched", () => {
    const done = paste("4 Path to Exile\n4 Swords to Plowshares");
    expect(done).toEqual([{ id: expect.any(Number), now: 1 }, { id: expect.any(Number), now: 0 }]);
    expect(on()).toEqual({ "Path to Exile": 1, "Swords to Plowshares for Dana": 2, Duress: 3 });
  });
  it("two lines that are one want are added, and one that is gone by now is not made anew", () => {
    const { id } = plainWants(theo.id).find((w) => w.query === "Duress")!;
    expect(createWants(theo.id, [{ query: "Duress (UMA)", copies: 1, with: id }, { query: "Duress (USG)", copies: 1, with: id }, { query: "Opt", copies: 0 }], "new").map((d) => ("now" in d ? d.now : d))).toEqual([1, 2, { why: "It is not on your list any more" }]);
    expect(on().Duress).toBe(2);
  });
  it("what was bought for it stays under Bought", () => {
    const w = plainWants(theo.id).find((x) => x.query === "Duress")!, at = caseOf(dex, [card("Duress", 4, { intent: "for_sale" }, dex)]);
    buyIt(theo.id, at, { tap: "abcdefgh1234", wantId: w.id, n: 2 });
    createWants(theo.id, [{ query: "Duress", copies: 2 }], "new");
    expect(on().Duress).toBeUndefined();
    expect(getDb().prepare("SELECT paused FROM wants WHERE id = ?").get(w.id)).toEqual({ paused: 2 });
  });
});
