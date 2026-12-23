import { beforeEach, describe, expect, it } from "vitest";
import type { Show, User } from "@/lib/types";
import {
  NotAllowedError, NotFoundError, ValidationError,
  addCardsToCase, addCardsToList, applyListToCase, bulkSetIntent, bulkUpdateCase, cancelReservation, completeReservation,
  confirmReservation, countMyCards, countShowSearch, createCard, createList, createShow, declineReservation, deleteCard,
  deleteList, getCard, getCase, getRegistration, getCaseEntry, getList, getOrCreateThread, getShowBySlug, getThread, getVendorCase,
  leaveShow, listForRequester, listForVendor, listLists, listMyCards, listShows, listThreads, listVendors,
  pendingCountForVendor, registerForShow, removeFromCase, removeManyFromCase, renameList, requestReservation, getReservation, saveImport, searchAllShows,
  searchShow, sendMessage, setLocation, setStatus, tokenize, unreadCount, updateCard, updateRegistration, updateShow,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "./testkit";

let organizer: User, vendor: User, vendor2: User, fan: User, show: Show;

beforeEach(() => {
  freshDb();
  organizer = makeUser("Organizer");
  vendor = makeUser("Vintage Vault");
  vendor2 = makeUser("Hoops Hut");
  fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Motor City Card Show", starts_on: "2030-01-10", ends_on: "2030-01-11", city: "Detroit" });
});

describe("shows", () => {
  it("generates unique slugs and lists by phase with stats", () => {
    expect(show.slug).toBe("motor-city-card-show");
    const again = createShow(organizer.id, { name: "Motor City Card Show!", starts_on: "2031-01-10" });
    expect(again.slug).toBe("motor-city-card-show-2");
    expect(again.ends_on).toBe("2031-01-10");
    const past = createShow(organizer.id, { name: "Old Show", starts_on: "2020-01-01" });
    expect(listShows({ upcoming: true, today: "2030-01-11" }).map((s) => s.id)).toEqual([show.id, again.id]);
    expect(listShows({ upcoming: false, today: "2030-01-11" }).map((s) => s.id)).toEqual([past.id]);
    expect(listShows().length).toBe(3);

    registerForShow(vendor.id, show.id, "A1", "");
    const card = createCard(vendor.id, { name: "Charizard" });
    addCardsToCase(vendor.id, show.id, [card.id]);
    expect(getShowBySlug(show.slug)).toMatchObject({ vendor_count: 1, card_count: 1 });
    expect(getShowBySlug("nope")).toBeNull();
  });

  it("validates input and restricts edits to the organizer", () => {
    expect(() => createShow(organizer.id, { name: " ", starts_on: "2030-01-01" })).toThrow(ValidationError);
    expect(() => createShow(organizer.id, { name: "X", starts_on: "2030-01-02", ends_on: "2030-01-01" })).toThrow(ValidationError);
    expect(() => updateShow(vendor.id, show.id, { name: "Hijacked" })).toThrow(NotAllowedError);
    expect(updateShow(organizer.id, show.id, { venue: "Huntington Place" })).toMatchObject({ venue: "Huntington Place", slug: show.slug });
  });
});

describe("saveImport", () => {
  it("creates, then updates in place without duplicating", () => {
    const batch = [
      imported({ name: "Charizard", set_name: "Base Set", dedupe_key: "collectr:1", market_cents: 50_000, quantity: 1 }),
      imported({ name: "Blastoise", set_name: "Base Set", dedupe_key: "collectr:2", market_cents: 20_000 }),
    ];
    const first = saveImport(vendor.id, "collectr", batch);
    expect(first).toMatchObject({ created: 2, updated: 0 });
    expect(first.cardIds).toHaveLength(2);

    const second = saveImport(vendor.id, "collectr", batch);
    expect(second).toMatchObject({ created: 0, updated: 2 });
    expect(second.cardIds).toEqual(first.cardIds);
    expect(countMyCards(vendor.id)).toBe(2);
  });

  it("refreshes platform fields but keeps the vendor's intent and notes", () => {
    const { cardIds } = saveImport(vendor.id, "collectr", [
      imported({ name: "Charizard", dedupe_key: "k1", market_cents: 50_000, quantity: 1, notes: "" }),
      imported({ name: "Pikachu", dedupe_key: "k2", market_cents: 1_000, notes: "from export" }),
    ]);
    const [zard, pika] = cardIds;
    updateCard(vendor.id, zard, { intent: "pc", notes: "Childhood copy" });

    saveImport(vendor.id, "collectr", [
      imported({
        name: "Charizard", dedupe_key: "k1", market_cents: 72_000, quantity: 2, grader: "PSA", grade: "9",
        image_url: "https://img.example/zard.jpg", notes: "platform note", intent: "for_sale",
      }),
      imported({ name: "Pikachu", dedupe_key: "k2", market_cents: null, notes: "changed" }),
    ]);

    expect(getCard(zard)).toMatchObject({
      market_cents: 72_000, quantity: 2, grader: "PSA", grade: "9", image_url: "https://img.example/zard.jpg",
      intent: "pc", notes: "Childhood copy",
    });
    // Existing notes win; a missing market value does not wipe the old one.
    expect(getCard(pika)).toMatchObject({ market_cents: 1_000, notes: "from export" });
  });

  it("takes intent from the file on first import only", () => {
    const { cardIds } = saveImport(vendor.id, "alt", [imported({ name: "Luka", dedupe_key: "a", intent: "for_trade" })]);
    expect(getCard(cardIds[0])).toMatchObject({ intent: "for_trade", source: "alt" });
    saveImport(vendor.id, "alt", [imported({ name: "Luka", dedupe_key: "a", intent: "pc" })]);
    expect(getCard(cardIds[0])).toMatchObject({ intent: "for_trade" });
  });

  it("never stores an asking price, even when a caller sneaks one in", () => {
    const priceOf = (id: number) => (getCard(id) as unknown as { price_cents: number | null }).price_cents;
    const sneaky = { ...imported({ name: "Mew", dedupe_key: "m", market_cents: 4_000 }), price_cents: 9_900 };
    const [id] = saveImport(vendor.id, "generic", [sneaky]).cardIds;
    expect(priceOf(id)).toBeNull();
    saveImport(vendor.id, "generic", [sneaky]);
    expect(priceOf(id)).toBeNull();

    const made = createCard(vendor.id, { name: "Mewtwo", price_cents: 100 } as Parameters<typeof createCard>[1]);
    expect(priceOf(made.id)).toBeNull();
    updateCard(vendor.id, made.id, { name: "Mewtwo", price_cents: 100 } as Parameters<typeof updateCard>[2]);
    expect(priceOf(made.id)).toBeNull();
    expect(getCard(made.id)).toMatchObject({ name: "Mewtwo", market_cents: null });
  });

  it("scopes the key to owner and source, and falls back to a field key when dedupe_key is empty", () => {
    const c = imported({ name: "Mew", dedupe_key: "same" });
    saveImport(vendor.id, "collectr", [c]);
    expect(saveImport(vendor.id, "alt", [c])).toMatchObject({ created: 1, updated: 0 });
    expect(saveImport(vendor2.id, "collectr", [c])).toMatchObject({ created: 1, updated: 0 });

    const noKey = imported({ name: "Mewtwo", set_name: "Base Set", card_number: "10/102", dedupe_key: "" });
    expect(saveImport(vendor.id, "generic", [noKey, noKey])).toMatchObject({ created: 1, updated: 0 });
    expect(saveImport(vendor.id, "generic", [noKey])).toMatchObject({ created: 0, updated: 1 });
    expect(countMyCards(vendor.id, { source: "generic" })).toBe(1);
  });
});

describe("ownership", () => {
  it("cards", () => {
    const card = createCard(vendor.id, { name: "Charizard" });
    expect(() => updateCard(vendor2.id, card.id, { name: "Mine now" })).toThrow(NotAllowedError);
    expect(() => deleteCard(vendor2.id, card.id)).toThrow(NotAllowedError);
    expect(() => bulkSetIntent(vendor2.id, [card.id], "pc")).toThrow(NotAllowedError);
    expect(() => updateCard(vendor.id, 9999, { name: "x" })).toThrow(NotFoundError);
    expect(getCard(card.id)).toMatchObject({ name: "Charizard", intent: "for_sale" });
    expect(bulkSetIntent(vendor.id, [card.id, card.id], "pc")).toBe(1);
    expect(listMyCards(vendor.id, { intent: "pc" })).toHaveLength(1);
    expect(listMyCards(vendor2.id)).toHaveLength(0);
    expect(() => updateCard(vendor.id, card.id, { intent: "bogus" as never })).toThrow(ValidationError);
    deleteCard(vendor.id, card.id);
    expect(getCard(card.id)).toBeNull();
  });

  it("lists", () => {
    const mine = createCard(vendor.id, { name: "Charizard" });
    const theirs = createCard(vendor2.id, { name: "Jordan" });
    const list = createList(vendor.id, "Show box", [mine.id]);
    expect(() => addCardsToList(vendor.id, list.id, [theirs.id])).toThrow(NotAllowedError);
    expect(() => addCardsToList(vendor2.id, list.id, [theirs.id])).toThrow(NotAllowedError);
    expect(() => renameList(vendor2.id, list.id, "x")).toThrow(NotAllowedError);
    expect(() => getList(vendor2.id, list.id)).toThrow(NotAllowedError);
    expect(() => deleteList(vendor2.id, list.id)).toThrow(NotAllowedError);
    expect(addCardsToList(vendor.id, list.id, [mine.id])).toBe(0);
    expect(listLists(vendor.id)).toMatchObject([{ name: "Show box", card_count: 1 }]);
    expect(listMyCards(vendor.id, { listId: list.id })).toHaveLength(1);
  });

  it("case", () => {
    const mine = createCard(vendor.id, { name: "Charizard" });
    const theirs = createCard(vendor2.id, { name: "Jordan" });
    expect(() => addCardsToCase(vendor.id, show.id, [mine.id])).toThrow(NotAllowedError); // not registered
    const reg = registerForShow(vendor.id, show.id, "A1", "Vintage");
    registerForShow(vendor2.id, show.id, "B2", "");
    expect(() => addCardsToCase(vendor.id, show.id, [theirs.id])).toThrow(NotAllowedError);
    expect(addCardsToCase(vendor.id, show.id, [mine.id], "behind_case")).toEqual({ added: 1, alreadyInCase: 0, skippedSold: 0 });
    expect(addCardsToCase(vendor.id, show.id, [mine.id])).toEqual({ added: 0, alreadyInCase: 1, skippedSold: 0 });
    const [entry] = getCase(reg.id);
    expect(entry).toMatchObject({ location: "behind_case", status: "available", booth: "A1", vendor_name: "Vintage Vault", id: mine.id });

    expect(() => setLocation(vendor2.id, entry.show_card_id, "on_floor")).toThrow(NotAllowedError);
    expect(() => setStatus(vendor2.id, entry.show_card_id, "sold")).toThrow(NotAllowedError);
    expect(() => bulkUpdateCase(vendor2.id, [entry.show_card_id], { status: "sold" })).toThrow(NotAllowedError);
    expect(() => removeFromCase(vendor2.id, entry.show_card_id)).toThrow(NotAllowedError);
    expect(() => removeManyFromCase(vendor2.id, [entry.show_card_id])).toThrow("not in your case");
    expect(() => updateRegistration(vendor2.id, reg.id, { booth: "Z9" })).toThrow(NotAllowedError);
    expect(() => setLocation(vendor.id, entry.show_card_id, "moon" as never)).toThrow(ValidationError);

    expect(setLocation(vendor.id, entry.show_card_id, "on_floor").location).toBe("on_floor");
    expect(setStatus(vendor.id, entry.show_card_id, "sold").status).toBe("sold");
    expect(updateRegistration(vendor.id, reg.id, { booth: "A2" })).toMatchObject({ booth: "A2", blurb: "Vintage" });
    removeFromCase(vendor.id, entry.show_card_id);
    expect(getCase(reg.id)).toHaveLength(0);
    // More than one query can name, one that is gone already and one of somebody else among them.
    const many = Array.from({ length: 230 }, (_, i) => createCard(vendor.id, { name: `Bulk ${i}` }).id);
    addCardsToCase(vendor.id, show.id, many);
    addCardsToCase(vendor2.id, show.id, [theirs.id]);
    const [other] = getCase(getRegistration(vendor2.id, show.id)!.id);
    const all = getCase(reg.id).map((e) => e.show_card_id);
    removeFromCase(vendor.id, all[0]);
    expect(removeManyFromCase(vendor.id, [...all.slice(0, 220), other.show_card_id])).toBe(219);
    expect(getCase(reg.id)).toHaveLength(10);
    expect(getCase(getRegistration(vendor2.id, show.id)!.id)).toHaveLength(1);
    expect(getCard(mine.id)).not.toBeNull();
  });

  it("applies a list to a show and keeps the case when re-registering; leaving clears it", () => {
    const a = createCard(vendor.id, { name: "A" });
    const b = createCard(vendor.id, { name: "B" });
    const list = createList(vendor.id, "Everything I bring", [a.id, b.id]);
    const reg = registerForShow(vendor.id, show.id, "A1", "");
    expect(() => applyListToCase(vendor2.id, show.id, list.id)).toThrow(NotAllowedError);
    addCardsToCase(vendor.id, show.id, [a.id]);
    expect(applyListToCase(vendor.id, show.id, list.id, "off_site")).toEqual({ added: 1, alreadyInCase: 1, skippedSold: 0 });
    expect(registerForShow(vendor.id, show.id, "C3", "moved").id).toBe(reg.id);
    expect(listVendors(show.id)).toMatchObject([{ booth: "C3", name: "Vintage Vault", card_count: 2, on_floor_count: 1, off_site_count: 1 }]);
    expect(getVendorCase(reg.id)?.entries).toHaveLength(2);
    leaveShow(vendor.id, show.id);
    expect(listVendors(show.id)).toHaveLength(0);
    expect(getVendorCase(reg.id)).toBeNull();
    expect(listMyCards(vendor.id)).toHaveLength(2);
  });
});

describe("search", () => {
  beforeEach(() => {
    registerForShow(vendor.id, show.id, "A1", "");
    registerForShow(vendor2.id, show.id, "B2", "");
    const v1 = [
      createCard(vendor.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo", grader: "PSA", grade: "9", intent: "pc" }),
      createCard(vendor.id, { name: "Charizard", category: "Pokemon", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo", grader: "PSA", grade: "7" }),
      createCard(vendor.id, { name: "Charizard", category: "Pokemon", set_name: "Evolutions", card_number: "11/108", year: 2016, variant: "Holo", grader: "CGC", grade: "9.5" }),
      createCard(vendor.id, { name: "Blastoise", category: "Pokemon", set_name: "Base Set", card_number: "2/102", year: 1999, variant: "Holo", condition: "LP" }),
    ];
    const v2 = [
      createCard(vendor2.id, { name: "Luka Doncic", category: "Basketball", set_name: "Prizm", card_number: "280", year: 2018, variant: "Silver", grader: "PSA", grade: "10" }),
      createCard(vendor2.id, { name: "Charizard-EX", category: "Pokemon", set_name: "Flashfire", card_number: "12/106", year: 2014, condition: "NM", intent: "for_trade" }),
    ];
    addCardsToCase(vendor.id, show.id, v1.map((c) => c.id));
    addCardsToCase(vendor2.id, show.id, v2.map((c) => c.id), "behind_case");
  });

  it("tokenizes", () => {
    expect(tokenize("  Charizard #4/102  PSA-9, charizard ")).toEqual(["charizard", "4", "102", "psa", "9"]);
    expect(tokenize("")).toEqual([]);
    expect(tokenize(undefined)).toEqual([]);
  });

  it("matches all tokens across fields", () => {
    const hits = searchShow(show.id, { q: "charizard base psa 9" });
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ name: "Charizard", grade: "9", booth: "A1", vendor_name: "Vintage Vault", vendor_id: vendor.id, show_id: show.id });
    expect(searchShow(show.id, { q: "PSA 9 Base CHARIZARD" })).toHaveLength(1); // order and case do not matter
    expect(searchShow(show.id, { q: "charizard" })).toHaveLength(4);
    expect(searchShow(show.id, { q: "char" })).toHaveLength(4); // prefix
    expect(searchShow(show.id, { q: "charizard psa" })).toHaveLength(2);
    expect(searchShow(show.id, { q: "charizard pikachu" })).toHaveLength(0);
  });

  it("matches numbers as whole words: grade, card number, year", () => {
    expect(searchShow(show.id, { q: "9" }).map((c) => c.grade)).toEqual(["9"]); // not 9.5, not 1999
    expect(searchShow(show.id, { q: "9.5" })).toHaveLength(1);
    expect(searchShow(show.id, { q: "1999" })).toHaveLength(3);
    expect(searchShow(show.id, { q: "4/102" })).toHaveLength(2);
    expect(searchShow(show.id, { q: "#280" })).toMatchObject([{ name: "Luka Doncic" }]);
    expect(searchShow(show.id, { q: "psa10" })).toMatchObject([{ name: "Luka Doncic" }]);
    expect(searchShow(show.id, { q: "2018 prizm luka silver psa 10 basketball" })).toHaveLength(1);
    expect(searchShow(show.id, { q: "charizard ex" })).toMatchObject([{ set_name: "Flashfire" }]);
    expect(searchShow(show.id, { q: "100%" })).toHaveLength(0); // LIKE wildcards are escaped
    expect(searchShow(show.id, { q: "_" })).toHaveLength(0);
  });

  it("filters, paginates and counts", () => {
    expect(searchShow(show.id)).toHaveLength(6);
    expect(searchShow(show.id, { category: "pokemon" })).toHaveLength(5);
    expect(searchShow(show.id, { intent: "pc" })).toHaveLength(1);
    expect(searchShow(show.id, { location: "behind_case" })).toHaveLength(2);
    expect(searchShow(show.id, { vendorId: vendor2.id, q: "charizard" })).toHaveLength(1);
    expect(countShowSearch(show.id, { q: "charizard" })).toBe(4);
    const page1 = searchShow(show.id, { q: "charizard", limit: 3 });
    const page2 = searchShow(show.id, { q: "charizard", limit: 3, offset: 3 });
    expect(page1).toHaveLength(3);
    expect(page2).toHaveLength(1);
    expect(new Set([...page1, ...page2].map((c) => c.show_card_id)).size).toBe(4);
    const other = createShow(organizer.id, { name: "Other", starts_on: "2030-02-01" });
    expect(searchShow(other.id, { q: "charizard" })).toHaveLength(0);
  });

  it("sorts gone cards last and searches across upcoming shows only", () => {
    const [first] = searchShow(show.id, { q: "charizard base" });
    setStatus(vendor.id, first.show_card_id, "sold");
    const after = searchShow(show.id, { q: "charizard base" });
    expect(after[after.length - 1].show_card_id).toBe(first.show_card_id);
    expect(searchShow(show.id, { q: "charizard base", status: "available" })).toHaveLength(1);

    const all = searchAllShows("charizard", { today: "2030-01-10" });
    expect(all).toHaveLength(3); // the sold one is hidden
    expect(all[0]).toMatchObject({ show_slug: show.slug, show_name: show.name, city: "Detroit", starts_on: "2030-01-10" });
    expect(searchAllShows("charizard", { today: "2030-01-12" })).toHaveLength(0); // show is over
    expect(searchAllShows("  ")).toEqual([]);
  });
});

describe("reservations", () => {
  let showCardId: number;
  beforeEach(() => {
    registerForShow(vendor.id, show.id, "A1", "");
    const card = createCard(vendor.id, { name: "Charizard", set_name: "Base Set", year: 1999, grader: "PSA", grade: "9" });
    addCardsToCase(vendor.id, show.id, [card.id]);
    showCardId = getCase(listVendors(show.id)[0].id)[0].show_card_id;
  });
  const status = () => getCaseEntry(showCardId)!.status;

  it("request -> confirm -> complete", () => {
    const r = requestReservation(fan.id, showCardId, " Bringing trade bait ", "Saturday ~2pm");
    expect(r).toMatchObject({
      status: "pending", note: "Bringing trade bait", eta: "Saturday ~2pm", name: "Charizard", booth: "A1",
      vendor_id: vendor.id, vendor_name: "Vintage Vault", requester_name: "Fan", show_slug: show.slug, show_card_status: "available",
    });
    expect(status()).toBe("available");
    expect(pendingCountForVendor(vendor.id)).toBe(1);
    expect(listForVendor(vendor.id).map((x) => x.id)).toEqual([r.id]);
    expect(listForRequester(fan.id).map((x) => x.id)).toEqual([r.id]);
    expect(listForVendor(fan.id)).toHaveLength(0);

    expect(() => confirmReservation(fan.id, r.id)).toThrow(NotAllowedError);
    expect(() => completeReservation(vendor.id, r.id)).toThrow(ValidationError); // not confirmed yet
    expect(confirmReservation(vendor.id, r.id)).toMatchObject({ status: "confirmed", show_card_status: "reserved" });
    expect(status()).toBe("reserved");
    expect(() => confirmReservation(vendor.id, r.id)).toThrow(ValidationError);

    expect(completeReservation(vendor.id, r.id, "sold")).toMatchObject({ status: "completed", show_card_status: "sold" });
    expect(() => cancelReservation(fan.id, r.id)).toThrow(ValidationError);
    expect(() => requestReservation(fan.id, showCardId)).toThrow(ValidationError); // sold
  });

  it("completing without a sale releases the card", () => {
    const r = requestReservation(fan.id, showCardId);
    confirmReservation(vendor.id, r.id);
    completeReservation(vendor.id, r.id);
    expect(status()).toBe("available");
  });

  it("cannot reserve your own card, and repeat requests reuse the open reservation", () => {
    expect(() => requestReservation(vendor.id, showCardId)).toThrow(NotAllowedError);
    expect(() => requestReservation(fan.id, 9999)).toThrow(NotFoundError);
    const a = requestReservation(fan.id, showCardId, "first", "");
    const b = requestReservation(fan.id, showCardId, "second", "noon");
    expect(b.id).toBe(a.id);
    expect(b).toMatchObject({ note: "second", eta: "noon" });
    expect(listForRequester(fan.id)).toHaveLength(1);
  });

  it("decline and cancel release the card only when no other confirmed reservation holds it", () => {
    const r1 = requestReservation(fan.id, showCardId);
    const r2 = requestReservation(vendor2.id, showCardId);
    confirmReservation(vendor.id, r1.id);
    confirmReservation(vendor.id, r2.id);
    expect(status()).toBe("reserved");

    expect(() => cancelReservation(vendor2.id, r1.id)).toThrow(NotAllowedError);
    expect(() => declineReservation(fan.id, r1.id)).toThrow(NotAllowedError);

    expect(cancelReservation(fan.id, r1.id).status).toBe("cancelled");
    expect(status()).toBe("reserved"); // r2 still holds it
    expect(declineReservation(vendor.id, r2.id).status).toBe("declined");
    expect(status()).toBe("available");
    expect(() => declineReservation(vendor.id, r2.id)).toThrow(ValidationError);

    // Selling the card declines the requests that are still pending on it.
    const r3 = requestReservation(fan.id, showCardId);
    setStatus(vendor.id, showCardId, "sold");
    expect(getReservation(r3.id)?.status).toBe("declined");
    expect(() => confirmReservation(vendor.id, r3.id)).toThrow(ValidationError);
    expect(status()).toBe("sold");
    expect(listForVendor(vendor.id, { status: "declined" })).toHaveLength(2);
  });
});

describe("messages", () => {
  let showCardId: number;
  beforeEach(() => {
    const reg = registerForShow(vendor.id, show.id, "A1", "");
    const card = createCard(vendor.id, { name: "Charizard", set_name: "Base Set", card_number: "4/102", year: 1999, variant: "Holo", grader: "PSA", grade: "9" });
    addCardsToCase(vendor.id, show.id, [card.id]);
    showCardId = getCase(reg.id)[0].show_card_id;
  });

  it("finds or creates one thread per person per card", () => {
    const t = getOrCreateThread(fan.id, vendor.id, { showCardId });
    expect(t).toMatchObject({ starter_id: fan.id, vendor_id: vendor.id, show_card_id: showCardId, show_id: show.id });
    expect(getOrCreateThread(fan.id, vendor.id, { showCardId }).id).toBe(t.id);
    const general = getOrCreateThread(fan.id, vendor.id, { showId: show.id });
    expect(general.id).not.toBe(t.id);
    expect(getOrCreateThread(vendor.id, fan.id, { showId: show.id }).id).toBe(general.id); // either direction
    expect(getOrCreateThread(vendor2.id, vendor.id, { showCardId }).id).not.toBe(t.id);
    expect(() => getOrCreateThread(fan.id, fan.id)).toThrow(ValidationError);
    expect(() => getOrCreateThread(fan.id, vendor2.id, { showCardId })).toThrow(ValidationError);
    expect(() => getOrCreateThread(fan.id, 9999)).toThrow(NotFoundError);
  });

  it("tracks unread counts per side and marks read on open", () => {
    const t = getOrCreateThread(fan.id, vendor.id, { showCardId });
    sendMessage(fan.id, t.id, "Would you trade for a Lugia?");
    sendMessage(fan.id, t.id, " I can be there at 2 ");
    expect(unreadCount(vendor.id)).toBe(2);
    expect(unreadCount(fan.id)).toBe(0);

    const [forVendor] = listThreads(vendor.id);
    expect(forVendor).toMatchObject({
      id: t.id, unread: 2, other_id: fan.id, other_name: "Fan", i_am_vendor: true, card_name: "Charizard",
      card_title: "1999 Base Set Charizard #4/102 Holo PSA 9", last_body: "I can be there at 2", last_sender_id: fan.id,
      show_slug: show.slug,
    });
    expect(listThreads(fan.id)[0]).toMatchObject({ unread: 0, other_name: "Vintage Vault", i_am_vendor: false });
    expect(unreadCount(vendor.id)).toBe(2); // listing does not mark read

    const opened = getThread(vendor.id, t.id);
    expect(opened.thread.unread).toBe(0);
    expect(opened.messages.map((m) => m.body)).toEqual(["Would you trade for a Lugia?", "I can be there at 2"]);
    expect(opened.messages.every((m) => m.read_at !== null)).toBe(true);
    expect(unreadCount(vendor.id)).toBe(0);

    sendMessage(vendor.id, t.id, "Depends on the Lugia");
    expect(unreadCount(fan.id)).toBe(1);
    expect(unreadCount(vendor.id)).toBe(0);
    // The fan opening the thread does not mark their own messages, only the vendor's.
    const fanView = getThread(fan.id, t.id);
    expect(fanView.messages[2].read_at).not.toBeNull();
    expect(unreadCount(fan.id)).toBe(0);
  });

  it("only participants can read or write; empty messages are rejected", () => {
    const t = getOrCreateThread(fan.id, vendor.id, { showCardId });
    expect(() => sendMessage(vendor2.id, t.id, "hi")).toThrow(NotAllowedError);
    expect(() => getThread(vendor2.id, t.id)).toThrow(NotAllowedError);
    expect(() => getThread(fan.id, 9999)).toThrow(NotFoundError);
    expect(() => sendMessage(fan.id, t.id, "   ")).toThrow(ValidationError);
    expect(listThreads(vendor2.id)).toHaveLength(0);
  });

  it("orders threads by latest activity and survives the card leaving the case", () => {
    const a = getOrCreateThread(fan.id, vendor.id, { showCardId });
    const b = getOrCreateThread(vendor2.id, vendor.id, { showId: show.id });
    sendMessage(fan.id, a.id, "one");
    sendMessage(vendor2.id, b.id, "two");
    expect(listThreads(vendor.id)[0].last_body).toBeDefined();
    removeFromCase(vendor.id, showCardId);
    const again = listThreads(vendor.id).find((x) => x.id === a.id)!;
    expect(again).toMatchObject({ show_card_id: null, card_name: null, card_title: null, show_name: show.name });
  });
});
