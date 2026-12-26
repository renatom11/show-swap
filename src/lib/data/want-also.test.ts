// The same card in several lines of a want list: a list that is pasted onto it, and a purchase that takes from every want the card answers.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import { readWants } from "@/lib/wants/paste";
import type { Again } from "@/lib/wants/same";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, buyIt, completeReservation, confirmReservation, createCard, createShow, createWant, createWants, deleteWant, getCase, getRegistration, listForVendor, notMyHold, onList, plainWants, registerForShow, requestReservation, setStatus, unbuyIt, wantAnother,
} from ".";
import { freshDb, makeUser } from "./testkit";

const TAP = "abcdefgh1234", TAP2 = "abcdefgh5678";
let theo: User, vendor: User, show: Show, spell: number;
const paste = (text: string, again: Again = "higher") => createWants(theo.id, readWants(text).wants.map((w) => ({ query: w.query, copies: w.copies, note: w.whom, form: w.form })), again);
const need = () => Object.fromEntries(plainWants(theo.id).map((w) => [w.query + (w.note && ` for ${w.note}`), w.copies]));
const want = (query: string, copies: number, more = {}) => createWant(theo.id, { query, copies, ...more }).id;
beforeEach(() => {
  freshDb();
  [theo, vendor] = [makeUser("Theo"), makeUser("Dex")];
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) });
  registerForShow(vendor.id, show.id, "B03");
  addCardsToCase(vendor.id, show.id, [createCard(vendor.id, { name: "Counterspell", set_name: "Mercadian Masques", card_number: "69", quantity: 8, intent: "for_sale" }).id]);
  spell = getCase(getRegistration(vendor.id, show.id)!.id)[0].show_card_id;
});

describe("a list pasted onto the want list", () => {
  it("2 in the main deck and 1 in the sideboard are 3", () => {
    expect(paste("Deck\n2 Thoughtseize\nSideboard\n1 Thoughtseize")).toHaveLength(1);
    expect(need()).toEqual({ Thoughtseize: 3 });
    // Also when the page was changed after it was read, and two lines are the same by then.
    expect(createWants(theo.id, [{ query: "Duress", copies: 1 }, { query: "duress", copies: 2 }], "higher")).toEqual([{ id: expect.any(Number) }, { id: expect.any(Number) }]);
    expect(need()).toMatchObject({ Duress: 3 });
  });
  it("one that is there already keeps the higher number, or both are added, however it is written", () => {
    const id = want("Counterspell (MMQ)", 2);
    expect(paste("4 Counterspell MMQ 69")).toEqual([{ id, now: 4 }]);
    expect(paste("1 Counterspell (MMQ) 69")).toEqual([{ id, now: 4 }]);
    expect(paste("1 Counterspell (MMQ) 69\n1 Counterspell (MMQ)", "add")).toEqual([{ id, now: 6 }]);
    expect(need()).toEqual({ "Counterspell (MMQ)": 6 });
  });
  it("a certain printing beside any stays a want of its own, until they say that it is the same", () => {
    const id = want("Counterspell", 4);
    paste("2 Counterspell (MMQ) 69");
    expect(need()).toEqual({ Counterspell: 4, "Counterspell (MMQ) 69": 2 });
    expect(createWants(theo.id, [{ query: "Counterspell (ICE)", copies: 5, with: id }], "higher")).toEqual([{ id, now: 5 }]);
    expect(need()).toEqual({ Counterspell: 5, "Counterspell (MMQ) 69": 2 });
  });
  it("not for another person, not beside one without slabs, and nobody else's want", () => {
    createWants(theo.id, [{ query: "Thoughtseize", copies: 2, note: "Dana" }]); want("Thoughtseize", 2, { form: "raw" });
    const other = createWant(vendor.id, { query: "Thoughtseize", copies: 1 }).id;
    createWants(theo.id, [{ query: "Thoughtseize", copies: 1, with: other }], "add");
    expect(plainWants(theo.id).map((w) => w.copies).sort()).toEqual([1, 2, 2]);
    expect(plainWants(vendor.id)[0].copies).toBe(1);
  });
  it("pasted a second time after some were bought, it does not ask for those anew", () => {
    const id = want("Counterspell (MMQ) 69", 4);
    buyIt(theo.id, spell, { tap: TAP, wantId: id, n: 2 });
    expect(onList(theo.id)).toMatchObject([{ copies: 2, got: 2 }]);
    paste("4 Counterspell (MMQ) 69");
    expect(need()).toEqual({ "Counterspell (MMQ) 69": 2 });
  });
});

describe("one purchase, and every want that it answers", () => {
  let any: number, set: number, exact: number;
  beforeEach(() => { createWants(theo.id, [{ query: "Counterspell", copies: 4, note: "Tom" }]); any = createWants(theo.id, [{ query: "Counterspell", copies: 4 }]).map((d) => ("id" in d ? d.id : 0))[0]; set = want("Counterspell (MMQ)", 1); exact = want("Counterspell (MMQ) 69", 4); want("Fatal Push", 4); });
  const before = { Counterspell: 4, "Counterspell (MMQ)": 1, "Counterspell (MMQ) 69": 4, "Counterspell for Tom": 4, "Fatal Push": 4 }, after = { Counterspell: 2, "Counterspell (MMQ) 69": 2, "Counterspell for Tom": 4, "Fatal Push": 4 };
  it("“I bought it”: all of them go down, none below nothing, and Undo gives back just that", () => {
    buyIt(theo.id, spell, { tap: TAP, wantId: exact, n: 2 });
    expect(need()).toEqual(after);
    expect(plainWants(theo.id, true).map((w) => w.id)).toEqual([set]);
    unbuyIt(theo.id, TAP);
    expect(need()).toEqual(before);
  });
  it("“Still looking for another” puts them all back once", () => {
    buyIt(theo.id, spell, { tap: TAP, wantId: exact, n: 2 });
    wantAnother(theo.id, TAP); wantAnother(theo.id, TAP);
    expect(need()).toEqual(before);
    unbuyIt(theo.id, TAP);
    expect(need()).toEqual(before);
  });
  const sold = () => { const r = requestReservation(theo.id, spell, "", "", false, false, 2); confirmReservation(vendor.id, r.id); return completeReservation(vendor.id, r.id, "sold", undefined, 2); };
  it("the vendor’s “Sold” does the same, the vendor reads nothing of it, and “That wasn’t me” gives it back", () => {
    const r = sold();
    expect(need()).toEqual(after);
    expect(listForVendor(vendor.id)[0]).toMatchObject({ want_also: "", want_took: 0 });
    notMyHold(theo.id, r.id);
    expect(need()).toEqual(before);
    notMyHold(theo.id, r.id, true);
    expect(need()).toEqual(after);
  });
  it("sold and then “I bought it”, or the other way round: the same two count once", () => {
    const r = sold();
    buyIt(theo.id, spell, { tap: TAP, wantId: any, n: 2 });
    expect(need()).toEqual(after);
    unbuyIt(theo.id, TAP);
    expect(need()).toEqual(after);
    setStatus(vendor.id, r.show_card_id, "available", undefined, false, undefined, false, false, true);
    expect(need()).toEqual(before);
  });
  it("a want that is deleted meanwhile is not given back to a new one with its number", () => {
    buyIt(theo.id, spell, { tap: TAP2, wantId: any, n: 2 });
    const last = plainWants(theo.id)[0].id;
    getDb().prepare("UPDATE wants SET created_at = '2020-01-01' WHERE id = ?").run(exact);
    deleteWant(theo.id, last);
    unbuyIt(theo.id, TAP2);
    expect(need()).toMatchObject({ Counterspell: 4, "Counterspell (MMQ)": 1, "Counterspell (MMQ) 69": 2 });
  });
});
