import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  MAX_BRING_PER_SHOW, NotAllowedError, ValidationError, addCardsToCase, applyPackTicks, bringCount, bringState, bulkUpdateCase, confirmReservation, createShow,
  createWant, getCase, getMyBring, leaveShow, listNotifications, markNotificationsRead, packList, packProgress, proposeTrade, acceptTrade, registerForShow,
  removeFromCase, requestBring, requestReservation, saveImport, setLocation, setStatus, withdrawBring,
  type PackDo, type PackItem,
} from ".";
import { todayIso } from "./util";
import { freshDb, imported, makeUser } from "./testkit";

let vendor: User, fan: User, other: User, show: Show, live: Show;
let cards: number[];
const NAMES = ["Alpha", "Bravo", "Cedar", "Delta", "Ember", "Frost"];
const day = (n: number) => { const d = new Date(`${todayIso(new Date(), "America/New_York")}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vault"); fan = makeUser("Casey"); other = makeUser("Robin");
  show = createShow(vendor.id, { name: "Next Show", starts_on: day(10), ends_on: day(11) });
  live = createShow(vendor.id, { name: "Live Show", starts_on: day(0), ends_on: day(0) });
  cards = saveImport(vendor.id, "generic", NAMES.map((name, i) => imported({ name, market_cents: (i + 1) * 1000 }))).cardIds;
  registerForShow(vendor.id, show.id, "A1"); registerForShow(vendor.id, live.id, "A1");
  // Alpha, Bravo at home; Cedar on the floor, Delta behind; Ember, Frost not in the case.
  addCardsToCase(vendor.id, show.id, cards.slice(0, 2), "off_site");
  addCardsToCase(vendor.id, show.id, [cards[2]], "on_floor");
  addCardsToCase(vendor.id, show.id, [cards[3]], "behind_case");
});

const list = (s = show) => packList(vendor.id, s.id);
const item = (name: string, s = show) => list(s).items.find((i) => i.name === name) as PackItem;
const sc = (name: string, s = show) => item(name, s).show_card_id;
const texts = (u: User) => listNotifications(u.id).filter((n) => n.kind === "bring").map((n) => n.text);
let clock = 1000;
const tick = (name: string, what: PackDo, over: Partial<{ device: string; clock: number; ageMs: number; show: Show; user: User }> = {}) =>
  applyPackTicks((over.user ?? vendor).id, (over.show ?? show).id, [
    { cardId: cards[NAMES.indexOf(name)], do: what, device: over.device ?? "phone", clock: over.clock ?? ++clock, ageMs: over.ageMs ?? 0 },
  ])[0];

describe("asking for a card to be brought", () => {
  it("sends one alert, not two, to someone who asked for it and also has it on a want list", () => {
    createWant(fan.id, { query: "alpha" });
    createWant(other.id, { query: "alpha" });
    requestBring(fan.id, sc("Alpha"));
    setLocation(vendor.id, sc("Alpha"), "on_floor");
    expect(listNotifications(fan.id).map((n) => n.kind)).toEqual(["bring"]);
    expect(listNotifications(other.id).map((n) => n.kind)).toEqual(["want"]);
  });

  it("counts people, not names, and asking again only changes the time", () => {
    requestBring(fan.id, sc("Alpha"));
    requestBring(fan.id, sc("Alpha"), { day: day(10), time: "14:00" });
    requestBring(other.id, sc("Alpha"));
    expect(bringCount(sc("Alpha"))).toBe(2);
    expect(getMyBring(fan.id, sc("Alpha"))).toMatchObject({ visit_day: day(10), visit_time: "14:00", status: "waiting" });
    expect(JSON.stringify(bringState(null, sc("Alpha")))).not.toMatch(/Casey|Robin/);
    // The vendor has one alert for the card, kept up to date.
    expect(texts(vendor)).toHaveLength(1);
    expect(texts(vendor)[0]).toContain("Robin and 1 more asked you to bring Alpha");
  });

  it("refuses your own card, cards already coming or gone, bad days and shows that ended", () => {
    expect(() => requestBring(vendor.id, sc("Alpha"))).toThrow(NotAllowedError);
    expect(() => requestBring(fan.id, sc("Cedar"))).toThrow(ValidationError);
    expect(() => requestBring(fan.id, sc("Alpha"), { day: day(9) })).toThrow(ValidationError);
    expect(() => requestBring(fan.id, sc("Alpha"), { time: "25:00" })).toThrow(ValidationError);
    expect(() => requestBring(fan.id, sc("Alpha"), {}, day(12))).toThrow("ended");
    const alpha = sc("Alpha");
    setStatus(vendor.id, alpha, "sold");
    expect(() => requestBring(fan.id, alpha)).toThrow("no longer available");
  });

  it("stops at a number of cards nobody could come and see", () => {
    const many = saveImport(vendor.id, "generic", Array.from({ length: MAX_BRING_PER_SHOW + 1 }, (_, i) => imported({ name: `Many ${i}` }))).cardIds;
    addCardsToCase(vendor.id, show.id, many, "off_site");
    const ids = list().items.filter((i) => i.name.startsWith("Many")).map((i) => i.show_card_id);
    for (const id of ids.slice(1)) requestBring(fan.id, id);
    expect(() => requestBring(fan.id, ids[0])).toThrow(ValidationError);
    withdrawBring(fan.id, ids[1]);
    requestBring(fan.id, ids[0]);
  });

  it("is answered from the case page too, and when the card leaves the case or the vendor leaves the show", () => {
    requestBring(fan.id, sc("Alpha"));
    requestBring(fan.id, sc("Bravo"));
    setLocation(vendor.id, sc("Alpha"), "behind_case");
    expect(getMyBring(fan.id, sc("Alpha"))!.status).toBe("coming");
    expect(texts(fan)[0]).toContain("Behind the case, ask to see it.");
    markNotificationsRead(fan.id);
    bulkUpdateCase(vendor.id, [sc("Alpha")], { location: "off_site" });
    expect(texts(fan)[0]).toContain("Staying home");
    removeFromCase(vendor.id, sc("Bravo"));
    expect(texts(fan)[0]).toMatch(/not bringing Bravo/);
    const alpha = sc("Alpha");
    setLocation(vendor.id, alpha, "on_floor");
    markNotificationsRead(fan.id);
    leaveShow(vendor.id, show.id);
    expect(texts(fan)[0]).toMatch(/not bringing Alpha/);
  });

  it("tells people when the card sells at another show, but not the person who got it", () => {
    addCardsToCase(vendor.id, live.id, [cards[0]]);
    requestBring(fan.id, sc("Alpha"));
    const here = sc("Alpha", live);
    const next = sc("Alpha");
    setStatus(vendor.id, here, "sold");
    expect(getMyBring(fan.id, next)!.status).toBe("gone");
    expect(texts(fan)).toEqual([expect.stringContaining("Alpha has been sold")]);
    // A mis-tap: nobody had read it, so the alert goes away again.
    setStatus(vendor.id, here, "available");
    expect(getMyBring(fan.id, next)!.status).toBe("waiting");
    expect(texts(fan)).toEqual([]);
  });

  it("leaves the buyer alone", () => {
    requestBring(fan.id, sc("Alpha"));
    requestBring(other.id, sc("Alpha"));
    tick("Alpha", "floor");
    confirmReservation(vendor.id, requestReservation(fan.id, sc("Alpha")).id);
    markNotificationsRead(fan.id); markNotificationsRead(other.id);
    setStatus(vendor.id, sc("Alpha"), "sold");
    expect(texts(fan).some((t) => t.includes("sold"))).toBe(false);
    expect(texts(other)[0]).toContain("sold");
  });
});

describe("the packing list", () => {
  it("puts promises first, then people on their way, then want lists, and says why", () => {
    confirmReservation(vendor.id, requestReservation(other.id, sc("Cedar"), "", "Saturday early").id);
    const [mine] = saveImport(fan.id, "generic", [imported({ name: "Swap" })]).cardIds;
    getDb().prepare("UPDATE cards SET intent = 'for_trade' WHERE id = ?").run(cards[3]);
    acceptTrade(vendor.id, proposeTrade(fan.id, { attendeeCards: [mine], vendorCards: [sc("Delta")] }).id);
    requestBring(fan.id, sc("Alpha"), { day: day(10), time: "14:00" });
    createWant(fan.id, { query: "alpha" });
    createWant(other.id, { query: "alpha" });
    const more = ["Third", "Fourth", "Fifth"].map((n) => makeUser(n));
    createWant(other.id, { query: "bravo" });
    createWant(more[0].id, { query: "alpha" });
    // Too few to say so, about either.
    expect(list().items.map((i) => [i.name, i.group])).toEqual([["Delta", "must"], ["Cedar", "must"], ["Alpha", "asked"], ["Bravo", "rest"]]);
    expect(item("Alpha").reasons).toHaveLength(1);
    createWant(more[1].id, { query: "alpha" });
    for (const u of more.slice(1)) createWant(u.id, { query: "bravo" });
    const got = list().items;
    expect(got.map((i) => [i.name, i.group])).toEqual([["Delta", "must"], ["Cedar", "must"], ["Alpha", "asked"], ["Bravo", "asked"]]);
    expect(got[0].reasons).toEqual(["Agreed trade with Casey"]);
    expect(got[1].reasons).toEqual(["Held for Robin (“Saturday early”)"]);
    // Casey's want list is not counted on top of Casey.
    expect(got[2].reasons[0]).toMatch(/^Casey is coming \w+day at 2 PM to see it$/);
    expect(got[2].reasons.slice(1)).toEqual(["3 want lists match"]);
    expect(got[3].reasons.join()).not.toMatch(/Robin/);
    expect(packProgress(list())).toEqual({ packed: 0, total: 4, promisesLeft: 2, waiting: 1 });
  });

  it("suggests cards people hunt that are not in the case, and one tap adds and packs them", () => {
    createWant(fan.id, { query: "ember" });
    createWant(fan.id, { query: "ember", form: "raw" });
    createWant(other.id, { query: "ember" });
    createWant(other.id, { query: "frost" });
    expect(list().suggestions).toEqual([]);
    createWant(makeUser("Third").id, { query: "ember" });
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE id = ?").run(cards[5]);
    expect(list().suggestions).toMatchObject([{ name: "Ember", people: 3, reasons: ["3 people are hunting it"] }]);
    expect(tick("Ember", "behind").outcome).toBe("saved");
    expect(item("Ember")).toMatchObject({ state: "packed", location: "behind_case" });
    expect(list().suggestions).toEqual([]);
  });

  it("does not suggest or add a card already sold at another show", () => {
    createWant(fan.id, { query: "ember" });
    addCardsToCase(vendor.id, live.id, [cards[4]]);
    setStatus(vendor.id, sc("Ember", live), "sold");
    expect(list().suggestions).toEqual([]);
    expect(tick("Ember", "floor")).toMatchObject({ outcome: "failed", message: expect.stringContaining("another show") });
  });

  it("a tick places the card and answers once, however often it is sent", () => {
    requestBring(fan.id, sc("Alpha"));
    const at = ++clock;
    tick("Alpha", "floor", { clock: at }); tick("Alpha", "floor", { clock: at }); tick("Alpha", "floor");
    expect(item("Alpha")).toMatchObject({ state: "packed", location: "on_floor", waiting: 0, askers: 1 });
    expect(texts(fan)).toEqual([expect.stringMatching(/^It’s coming: Alpha will be at Next Show with Vault, booth A1\. On the floor\./)]);
    // Moved behind the case before Casey looked: the alert is corrected, not repeated.
    tick("Alpha", "behind");
    expect(texts(fan)).toEqual([expect.stringContaining("Behind the case")]);
  });

  it("leaving home answers, undo takes an unread answer back, a read one is corrected", () => {
    requestBring(fan.id, sc("Alpha"));
    tick("Alpha", "home");
    expect(item("Alpha").state).toBe("home");
    expect(texts(fan)).toEqual([expect.stringContaining("Staying home")]);
    tick("Alpha", "undo");
    expect(item("Alpha")).toMatchObject({ state: "todo", waiting: 1 });
    expect(texts(fan)).toEqual([]);
    tick("Alpha", "floor");
    markNotificationsRead(fan.id);
    tick("Alpha", "undo");
    expect(item("Alpha")).toMatchObject({ state: "todo", location: "off_site" });
    expect(getMyBring(fan.id, sc("Alpha"))!.status).toBe("waiting");
    expect(texts(fan)[0]).toContain("deciding again");
  });

  it("somebody new asking puts a card left home back on the list", () => {
    requestBring(fan.id, sc("Alpha"));
    tick("Alpha", "home");
    requestBring(other.id, sc("Alpha"));
    expect(item("Alpha")).toMatchObject({ state: "todo", waiting: 1 });
    // Asking again after a no does not reopen it.
    tick("Alpha", "home");
    requestBring(fan.id, sc("Alpha"), { time: "10:00" });
    expect(item("Alpha").state).toBe("home");
  });

  it("someone with a hold is told when it stays home, and the hold stands", () => {
    const r = requestReservation(fan.id, sc("Cedar"));
    confirmReservation(vendor.id, r.id);
    tick("Cedar", "home");
    expect(item("Cedar")).toMatchObject({ state: "home", status: "reserved", promised: ["Casey"] });
    expect(texts(fan)).toEqual([expect.stringContaining("message them before you make the trip")]);
    markNotificationsRead(fan.id);
    tick("Cedar", "floor");
    expect(texts(fan)[0]).toContain("after all");
    // Nobody is told about a card that was coming all along.
    confirmReservation(vendor.id, requestReservation(other.id, sc("Delta")).id);
    tick("Delta", "behind");
    expect(texts(other)).toEqual([]);
  });

  it("a tick from an offline phone does not undo a later one from another device", () => {
    tick("Cedar", "home", { device: "laptop" });
    expect(tick("Cedar", "floor", { device: "phone", ageMs: 60_000 }).outcome).toBe("stale");
    expect(item("Cedar").state).toBe("home");
    expect(tick("Cedar", "floor", { device: "phone" }).outcome).toBe("saved");
    // Same phone: its own clock decides, even when the earlier tick took long to arrive.
    expect(tick("Cedar", "home", { device: "phone", clock: 1 }).outcome).toBe("stale");
  });

  it("a tick stops counting when the case says otherwise", () => {
    tick("Cedar", "floor");
    setLocation(vendor.id, sc("Cedar"), "off_site");
    expect(item("Cedar").state).toBe("home");
  });

  it("is the vendor's alone, and one bad tick does not stop the others", () => {
    expect(() => packList(fan.id, show.id)).toThrow(NotAllowedError);
    expect(() => tick("Alpha", "floor", { user: fan })).toThrow(NotAllowedError);
    const [theirs] = saveImport(fan.id, "generic", [imported({ name: "Theirs" })]).cardIds;
    const base = { device: "phone", ageMs: 0 };
    expect(
      applyPackTicks(vendor.id, show.id, [
        { ...base, cardId: theirs, do: "floor", clock: 1 }, { ...base, cardId: 99999, do: "home", clock: 2 }, { ...base, cardId: cards[2], do: "floor", clock: 3 },
      ]).map((r) => r.outcome),
    ).toEqual(["failed", "failed", "saved"]);
  });
});

describe("packing up", () => {
  beforeEach(() => { addCardsToCase(vendor.id, live.id, cards.slice(0, 2)); });

  it("on the last day a card back in the box is off the public case, silently, and undo puts it back", () => {
    setLocation(vendor.id, sc("Alpha", live), "off_site");
    requestBring(fan.id, sc("Alpha", live));
    tick("Alpha", "behind", { show: live });
    tick("Alpha", "back", { show: live }); tick("Alpha", "back", { show: live });
    expect(item("Alpha", live)).toMatchObject({ back: true, location: "off_site", state: "home" });
    expect(texts(fan)).toHaveLength(1);
    expect(bringState(other.id, sc("Alpha", live))!.open).toBe(false);
    tick("Alpha", "unback", { show: live });
    expect(item("Alpha", live)).toMatchObject({ back: false, location: "behind_case", state: "packed" });
    expect(getMyBring(fan.id, sc("Alpha", live))!.status).toBe("coming");
  });

  it("before the last day it only ticks, and last night's tick is gone in the morning", () => {
    getDb().prepare("UPDATE shows SET ends_on = ? WHERE id = ?").run(day(1), live.id);
    tick("Alpha", "back", { show: live });
    expect(item("Alpha", live)).toMatchObject({ back: true, location: "on_floor" });
    expect(packList(vendor.id, live.id, day(1)).items.find((i) => i.name === "Alpha")!.back).toBe(false);
  });

  it("after the show: sold closes the hold, a mis-tap comes back, and nothing can be packed for it", () => {
    confirmReservation(vendor.id, requestReservation(fan.id, sc("Alpha", live)).id);
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-3), day(-2), live.id);
    expect(item("Alpha", live)).toMatchObject({ promised: ["Casey"], back: false });
    expect(tick("Alpha", "floor", { show: live })).toMatchObject({ outcome: "failed", message: "This show has ended" });
    tick("Bravo", "back", { show: live });
    expect(item("Bravo", live)).toMatchObject({ back: true, location: "on_floor" });
    tick("Alpha", "sold", { show: live });
    expect(list(live)).toMatchObject({ phase: "past", sold: 1, items: [{ name: "Bravo" }] });
    expect(getDb().prepare("SELECT status FROM reservations").all()).toEqual([{ status: "completed" }]);
    tick("Alpha", "unsold", { show: live });
    expect(getCase(list(live).show_vendor_id).map((e) => e.status)).toEqual(["available", "available"]);
  });
});
