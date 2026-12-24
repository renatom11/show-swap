import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { User } from "@/lib/types";
import { dayWords } from "@/lib/scan/missing";
import {
  addCardsToCase, applyPackTicks, blockPerson, claimDesk, createCard, createShow, createUser, decide, deleteAccount, deleteCard, disputeMissing, foundMissing, getCase, getDesk, getMissingPhoto, getPassport,
  handoverDesk, lastKnown, listNotifications, mayCallMissing, myMissing, noticesByNumber, noticesFor, noticesForCards, packList, pausePerson, readMissing, registerForShow, removeFromCase,
  renewMissing, report, saveImport, saveMissingPhoto, sawMissing, scanDesk, setLocation, setStatus, slabsOut, splitByNotice, startMissing, sweepMissing, takeByCode, todayIso, undoDecision, updateCard,
  writeToMissingOwner, getThread, MAX_MISSING_ALERTS, MISSING_DAYS, type MissingInput,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

const DAY = 86_400_000;
const KEY = "0123456789abcdef0123456789abcdef";
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const later = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const today = todayIso(new Date(), "America/New_York");

let owner: User, buyer: User, vendor: User, boss: User;
let show: number, slab: number;
const alerts = (u: User) => listNotifications(u.id).map((n) => n.text);
const input = (over: Partial<MissingInput> = {}): MissingInput => ({ last_on: today, show_id: show, ...over });
/** A graded card, `days` in the collection. */
function graded(u: User, cert_number: string, days = 60, name = "Lugia"): number {
  const id = createCard(u.id, { name, grader: "PSA", grade: "9", cert_number }).id;
  getDb().prepare("UPDATE cards SET created_at = ? WHERE id = ?").run(ago(days), id);
  return id;
}
const sc = (card: number) => (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(card) as { id: number }).id;
const make = (name: string, region: string, start = 0, end = start) =>
  createShow(boss.id, { name, city: "Novi", region, starts_on: later(start).slice(0, 10), ends_on: later(end).slice(0, 10) }).id;

beforeEach(() => {
  freshDb();
  boss = createUser({ email: "boss@example.com", name: "Boss", password: "password1" });
  owner = makeUser("Olive"); buyer = makeUser("Bram"); vendor = makeUser("Vault");
  show = createShow(boss.id, { name: "Hall", city: "Novi", region: "MI", starts_on: today }).id;
  registerForShow(owner.id, show, "A1"); registerForShow(vendor.id, show, "B1");
  slab = graded(owner, "48123456");
  process.env.SHOWSWAP_OWNERS = `boss@example.com=${KEY}`;
  claimDesk(boss.id, KEY);
});
afterEach(() => { delete process.env.SHOWSWAP_OWNERS; });

describe("who may call a slab missing", () => {
  it("is its owner, for a card with a grader and a cert number", () => {
    expect(mayCallMissing(owner.id, slab)).toMatchObject({ ok: true });
    expect(() => mayCallMissing(buyer.id, slab)).toThrow("Card not found");
    expect(() => startMissing(buyer.id, slab, input())).toThrow("Card not found");
    expect(mayCallMissing(owner.id, createCard(owner.id, { name: "Raw" }).id)).toMatchObject({ ok: false, need: "cert" });
  });
  it("is nobody who typed the number just now, on a new card or an old one", () => {
    expect(mayCallMissing(owner.id, graded(owner, "55555555", 3))).toMatchObject({ ok: false, why: expect.stringContaining("14 days") });
    updateCard(owner.id, slab, { cert_number: "66666666" });
    expect(mayCallMissing(owner.id, slab)).toMatchObject({ ok: false });
    // The same number written another way is no change.
    const b = graded(owner, "77777777");
    updateCard(owner.id, b, { cert_number: "PSA 7777-7777" });
    expect(mayCallMissing(owner.id, b)).toMatchObject({ ok: true });
    // An import that changes the number counts as well.
    saveImport(owner.id, "generic", [imported({ name: "Mew", grader: "PSA", cert_number: "11111111" })]);
    getDb().prepare("UPDATE cards SET created_at = ? WHERE name = 'Mew'").run(ago(80));
    const mew = (getDb().prepare("SELECT id FROM cards WHERE name = 'Mew'").get() as { id: number }).id;
    expect(mayCallMissing(owner.id, mew)).toMatchObject({ ok: true });
    saveImport(owner.id, "generic", [imported({ name: "Mew", grader: "PSA", cert_number: "22222222" })]);
    expect(mayCallMissing(owner.id, mew)).toMatchObject({ ok: false });
  });
  it("is nobody who sold it, whatever they did with the row afterwards", () => {
    addCardsToCase(owner.id, show, [slab]);
    setStatus(owner.id, sc(slab), "sold");
    expect(mayCallMissing(owner.id, slab)).toMatchObject({ ok: false });
    // A mis-tap taken back at once is one.
    setStatus(owner.id, sc(slab), "available");
    expect(mayCallMissing(owner.id, slab)).toMatchObject({ ok: true });
    // Hours later it is not.
    setStatus(owner.id, sc(slab), "sold");
    getDb().prepare("UPDATE show_cards SET updated_at = ?").run(ago(0.2));
    setStatus(owner.id, sc(slab), "available");
    expect(mayCallMissing(owner.id, slab)).toMatchObject({ ok: false });
  });
  it("is not helped by taking a sold card out of the case, or deleting it and typing it in again", () => {
    addCardsToCase(owner.id, show, [slab]);
    setStatus(owner.id, sc(slab), "sold");
    removeFromCase(owner.id, sc(slab));
    expect(mayCallMissing(owner.id, slab)).toMatchObject({ ok: false });
    const b = graded(owner, "77777777");
    addCardsToCase(owner.id, show, [b]);
    setStatus(owner.id, sc(b), "sold");
    deleteCard(owner.id, b);
    expect(mayCallMissing(owner.id, graded(owner, "7777 7777"))).toMatchObject({ ok: false });
  });
  it("is nobody who handed it over; whoever got it may at once", () => {
    addCardsToCase(owner.id, show, [slab]);
    setStatus(owner.id, sc(slab), "sold");
    const desk = handoverDesk(owner.id, sc(slab));
    if (desk.state !== "code") throw new Error("no code");
    const taken = takeByCode(buyer.id, desk.code);
    if (!taken.ok) throw new Error(taken.message);
    const { card_id } = taken;
    expect(mayCallMissing(owner.id, slab)).toMatchObject({ ok: false });
    deleteCard(owner.id, slab);
    expect(mayCallMissing(owner.id, graded(owner, "48123456"))).toMatchObject({ ok: false });
    expect(mayCallMissing(buyer.id, card_id)).toMatchObject({ ok: true, from: today });
    expect(startMissing(buyer.id, card_id, input())).toBeGreaterThan(0);
  });
  it("checks the day and the place, and makes the words itself", () => {
    expect(() => startMissing(owner.id, slab, input({ last_on: "2026-13-01" }))).toThrow(/which day/);
    expect(() => startMissing(owner.id, slab, input({ last_on: later(2).slice(0, 10) }))).toThrow(/not come yet/);
    expect(() => startMissing(owner.id, slab, input({ last_on: ago(100).slice(0, 10) }))).toThrow(/last 90 days/);
    expect(() => startMissing(owner.id, slab, input({ last_on: ago(50).slice(0, 10) }))).toThrow(/vouch for days from/);
    expect(() => startMissing(owner.id, slab, input({ last_on: ago(10).slice(0, 10) }))).toThrow(/was not on that day/);
    expect(() => startMissing(owner.id, slab, input({ show_id: 999 }))).toThrow(/from the list/);
    startMissing(owner.id, slab, input({ police: "Case 12-3456" }));
    const n = noticesFor(buyer.id, [{ grader: "psa", cert: "0048123456" }]).get("PSA 48123456")!;
    expect(n.words).toBe(`The owner of this slab says it went missing in Novi on ${dayWords(today)}.`);
    expect(JSON.stringify([n, alerts(vendor)])).not.toMatch(/stolen|thief|theft|steal|Olive|12-3456/i);
  });
  it("is one notice per slab, and a second claim goes to the desk alone", () => {
    const id = startMissing(owner.id, slab, input());
    expect(startMissing(owner.id, slab, input())).toBe(id);
    const twin = graded(buyer, "48123456");
    expect(() => startMissing(buyer.id, twin, input())).toThrow(/one at a time/);
    const [d] = getDesk(boss.id).waiting;
    expect(d).toMatchObject({ kind: "missing", target_id: id, about: { name: "Olive" } });
    expect(d.shown.text).toContain("Another account has a card with this grader and number too");
    expect(d.said.map((s) => s.name)).toEqual(["Bram"]);
    expect(alerts(owner).join()).not.toMatch(/another account|Bram/i);
    // Another company's slab with the same number is another slab.
    const cgc = createCard(buyer.id, { name: "Mew", grader: "CGC", cert_number: "48123456" }).id;
    expect(noticesForCards(buyer.id, [cgc]).size).toBe(0);
  });
  it("tells the desk by itself when somebody else has that number already", () => {
    graded(buyer, "48123456");
    startMissing(owner.id, slab, input());
    expect(getDesk(boss.id).waiting[0].said).toMatchObject([{ name: "ShowSwap itself", words: "" }]);
    expect(alerts(buyer)).toEqual([]);
  });
  it("has an end: fifteen in a day", () => {
    for (let i = 0; i < 15; i++) startMissing(owner.id, graded(owner, String(90_000_000 + i)), input({ tell: false }));
    expect(() => startMissing(owner.id, slab, input())).toThrow(/in a day/);
  });
});

describe("who is told", () => {
  it("is vendors at that show and at shows in the state soon, once, and nobody the owner is apart from", () => {
    const near = makeUser("Near"), far = makeUser("Far"), much = makeUser("Later"), blocked = makeUser("Blocked"), late = makeUser("Late");
    const soon = make("Soon", "mi", 10);
    registerForShow(near.id, soon, "1"); registerForShow(blocked.id, soon, "2"); registerForShow(vendor.id, soon, "3");
    registerForShow(far.id, make("Ohio", "OH", 5), "1"); registerForShow(much.id, make("Spring", "MI", 60), "1");
    blockPerson(blocked.id, owner.id);
    startMissing(owner.id, slab, input());
    expect([vendor, near, far, much, blocked, owner, buyer].map((u) => alerts(u).length)).toEqual([1, 1, 0, 0, 0, 0, 0]);
    expect(alerts(near)[0]).toContain("do not confront anybody");
    registerForShow(late.id, soon, "4");
    sweepMissing(); sweepMissing();
    expect([late, near].map((u) => alerts(u).length)).toEqual([1, 1]);
    expect(myMissing(owner.id, slab)?.told).toBe(3);
  });
  it("is nobody when the owner says so, or did not lose it at a show; and no vendor gets a flood", () => {
    startMissing(owner.id, slab, input({ tell: false }));
    startMissing(owner.id, graded(owner, "11111111"), input({ show_id: null }));
    expect(alerts(vendor)).toEqual([]);
    for (let i = 0; i < 8; i++) startMissing(owner.id, graded(owner, String(90_000_000 + i)), input());
    expect(alerts(vendor)).toHaveLength(MAX_MISSING_ALERTS);
  });
  it("is whoever has that very number in front of them, and never the owner", () => {
    startMissing(owner.id, slab, input());
    const theirs = graded(buyer, "PSA 48123456", 0), clean = graded(buyer, "48123457", 0);
    expect([...noticesForCards(buyer.id, [theirs, clean]).keys()]).toEqual([theirs]);
    expect(splitByNotice(buyer.id, [theirs, clean])).toMatchObject({ clear: [clean], held: [{ card_id: theirs }] });
    expect(noticesByNumber(buyer.id, "48123456")).toHaveLength(1);
    expect(noticesByNumber(buyer.id, "48123456", "CGC")).toEqual([]);
    expect(noticesByNumber(owner.id, "48123456")).toEqual([]);
    // The owner hands it on: then it is found.
    expect(noticesForCards(buyer.id, [slab]).size).toBe(0);
  });
  it("tells the owner days later that somebody saw it, once, and not who or where", () => {
    const id = startMissing(owner.id, slab, input());
    sawMissing(buyer.id, [id]);
    sweepMissing();
    expect(alerts(owner)).toEqual([]);
    expect(myMissing(owner.id, slab)?.seen).toBe(false);
    sweepMissing(later(4)); sweepMissing(later(5));
    expect(alerts(owner)).toHaveLength(1);
    expect(alerts(owner)[0]).not.toMatch(/Bram|Hall|Novi/);
    expect(JSON.stringify(myMissing(owner.id, slab))).not.toMatch(/Bram/);
  });
});

describe("whoever has the slab", () => {
  let id: number, theirs: number;
  beforeEach(() => { id = startMissing(owner.id, slab, input()); theirs = graded(buyer, "48123456", 0); });
  it("reads the notice without a name, and strangers do not", () => {
    expect(readMissing(buyer.id, id)).toMatchObject({ holding: { card_id: theirs }, no_contact: null, status: "open" });
    expect(JSON.stringify(readMissing(buyer.id, id))).not.toContain("Olive");
    expect(readMissing(makeUser("Stranger").id, id)).toBeNull();
    expect(readMissing(owner.id, id)).toBeNull();
  });
  it("can write to the owner, and only by their own choice", () => {
    expect(alerts(owner)).toEqual([]);
    const thread = writeToMissingOwner(buyer.id, id, "I bought it on Saturday");
    expect(getThread(owner.id, thread).messages[0].body).toBe("I bought it on Saturday");
    expect(() => writeToMissingOwner(makeUser("Stranger").id, id, "hi")).toThrow(/over/);
  });
  it("still gets the notice when the two have blocked each other, without a way to write or a name", () => {
    blockPerson(owner.id, buyer.id);
    expect(noticesForCards(buyer.id, [theirs]).size).toBe(1);
    expect(readMissing(buyer.id, id)?.no_contact).toBe("The owner can’t be written to here at the moment.");
    expect(() => writeToMissingOwner(buyer.id, id, "hi")).toThrow("The owner can’t be written to here at the moment");
  });
  it("takes it down with one tap until the desk has looked", () => {
    disputeMissing(buyer.id, id);
    expect(noticesForCards(buyer.id, [theirs]).size).toBe(0);
    expect(readMissing(buyer.id, id)?.status).toBe("paused");
    expect(alerts(owner)[0]).toMatch(/paused/);
    expect(alerts(owner)[0]).not.toMatch(/Bram/);
    expect(getDesk(boss.id).waiting).toMatchObject([{ kind: "missing", hidden: true }]);
    // The owner cannot go around the desk.
    foundMissing(owner.id, id);
    expect(() => startMissing(owner.id, slab, input())).toThrow(/looking at an earlier notice/);
  });
  it("is up again when the desk leaves it, and the next tap does not take it down", () => {
    disputeMissing(buyer.id, id);
    decide(boss.id, "missing", id, "left");
    expect(alerts(owner)[0]).toMatch(/is back/);
    expect(noticesForCards(buyer.id, [theirs]).size).toBe(1);
    disputeMissing(buyer.id, id);
    const other = makeUser("Other"); graded(other, "48123456", 0);
    disputeMissing(other.id, id);
    expect(noticesForCards(buyer.id, [theirs]).size).toBe(1);
    expect(getDesk(boss.id).waiting).toHaveLength(1);
  });
  it("is only somebody with the slab: others can report, which does not take it down", () => {
    expect(() => disputeMissing(vendor.id, id)).toThrow(/among their cards/);
    report(vendor.id, "missing", id, "Looks wrong");
    expect(noticesForCards(buyer.id, [theirs]).size).toBe(1);
    expect(() => report(makeUser("Stranger").id, "missing", id)).toThrow(/not here/);
  });
  it("hears that it is over when the desk takes it down; that can be undone", () => {
    sawMissing(buyer.id, [id]);
    disputeMissing(buyer.id, id);
    decide(boss.id, "missing", id, "removed");
    expect(alerts(buyer)[0]).toMatch(/took the notice down/);
    expect(alerts(vendor)).toHaveLength(1);
    expect(alerts(vendor)[0]).toMatch(/not being looked for any more/);
    expect(myMissing(owner.id, slab)?.status).toBe("removed");
    expect(() => startMissing(owner.id, slab, input())).toThrow(/took it down/);
    undoDecision(boss.id, "missing", id);
    expect(myMissing(owner.id, slab)?.status).toBe("paused");
    decide(boss.id, "missing", id, "left");
    sweepMissing();
    expect(alerts(vendor)[0]).toMatch(/went missing/);
  });
});

describe("the end of a notice", () => {
  it("is one tap, reaches everybody who was told, and leaves nothing with the card", () => {
    const before = JSON.stringify(getPassport(slab));
    const id = startMissing(owner.id, slab, input({ police: "12-3456" }));
    sawMissing(buyer.id, [id]);
    expect(() => foundMissing(buyer.id, id)).toThrow(/over/);
    foundMissing(owner.id, id);
    for (const u of [vendor, buyer]) expect(alerts(u)).toEqual([expect.stringMatching(/Its owner has it again/)]);
    expect(JSON.stringify(getPassport(slab))).toBe(before);
    expect(myMissing(owner.id, slab)).toBeNull();
    expect(getDb().prepare("SELECT police FROM missing_slabs").get()).toEqual({ police: "" });
    expect(getDb().prepare("SELECT * FROM missing_told").all()).toEqual([]);
    expect(startMissing(owner.id, slab, input())).toBeGreaterThan(id);
  });
  it("comes when the card is sold, deleted, given another number, or handed over", () => {
    for (const end of [
      (c: number) => { addCardsToCase(owner.id, show, [c]); setStatus(owner.id, sc(c), "sold"); },
      (c: number) => deleteCard(owner.id, c),
      (c: number) => updateCard(owner.id, c, { cert_number: "12121212" }),
    ]) {
      const c = graded(owner, "33333333");
      getDb().prepare("DELETE FROM slabs_let_go").run();
      startMissing(owner.id, c, input());
      end(c);
      expect(noticesByNumber(buyer.id, "33333333")).toEqual([]);
      expect(getDb().prepare("SELECT COUNT(*) AS n FROM missing_slabs WHERE status = 'open'").get()).toEqual({ n: 0 });
    }
  });
  it("comes by itself after a month unless it is renewed, with a word before", () => {
    const id = startMissing(owner.id, slab, input());
    sweepMissing(later(MISSING_DAYS - 3));
    expect(alerts(owner)[0]).toMatch(/runs out on/);
    renewMissing(owner.id, id, later(MISSING_DAYS - 3));
    sweepMissing(later(MISSING_DAYS + 1));
    expect(myMissing(owner.id, slab)?.status).toBe("open");
    sweepMissing(later(2 * MISSING_DAYS));
    expect(alerts(owner)[0]).toMatch(/has run out/);
    expect(alerts(vendor)[0]).toMatch(/has run out/);
    sweepMissing(later(200));
    expect(getDb().prepare("SELECT * FROM missing_slabs").all()).toEqual([]);
  });
  it("comes with the owner's account, and a paused owner's notice is shown to nobody", () => {
    const id = startMissing(owner.id, slab, input());
    const theirs = graded(buyer, "48123456", 0);
    disputeMissing(buyer.id, id);
    decide(boss.id, "missing", id, "left");
    pausePerson(boss.id, owner.id);
    expect(noticesForCards(buyer.id, [theirs]).size).toBe(0);
    expect(readMissing(buyer.id, id)).toBeNull();
    deleteAccount(owner.id, "password1");
    expect(alerts(vendor)[0]).toMatch(/ended the notice/);
    expect(getDb().prepare("SELECT * FROM missing_slabs").all()).toEqual([]);
  });
  it("leaves no trace of somebody who was told and left", () => {
    const id = startMissing(owner.id, slab, input());
    deleteAccount(vendor.id, "password1");
    foundMissing(owner.id, id);
    expect(listNotifications(vendor.id)).toEqual([]);
  });
});

describe("the picture", () => {
  it("is the owner's alone, and has to be one", () => {
    const id = startMissing(owner.id, slab, input());
    expect(() => saveMissingPhoto(owner.id, id, new Uint8Array([1, 2, 3]))).toThrow(/picture/);
    getDb().prepare("INSERT INTO missing_photos (missing_id, type, data) VALUES (?, 'image/jpeg', 'AQID')").run(id);
    expect(getMissingPhoto(owner.id, id)?.bytes).toEqual(new Uint8Array([1, 2, 3]));
    for (const u of [buyer, vendor, boss]) expect(getMissingPhoto(u.id, id)).toBeNull();
    expect(() => saveMissingPhoto(buyer.id, id, null)).toThrow(/over/);
    foundMissing(owner.id, id);
    expect(getMissingPhoto(owner.id, id)).toBeNull();
  });
});

describe("not back in the box yet", () => {
  const tick = (cardId: number, what: "floor" | "back", ageMs = 0) => applyPackTicks(owner.id, show, [{ cardId, do: what, device: "a", clock: Date.now() - ageMs, ageMs }]);
  const words = (c: number) => lastKnown(packList(owner.id, show)).get(c)?.words;
  it("names the slabs still out once packing up has begun", () => {
    const b = graded(owner, "77777777", 60, "Mew"), raw = createCard(owner.id, { name: "Raw" }).id;
    addCardsToCase(owner.id, show, [slab, b, raw]);
    expect(slabsOut(packList(owner.id, show))).toEqual([]);
    tick(b, "back");
    // A one-day show: "back" also takes it off the floor.
    expect(slabsOut(packList(owner.id, show)).map((i) => i.card_id)).toEqual([slab]);
  });
  it("says what was done last and when, and nothing that nobody did", () => {
    addCardsToCase(owner.id, show, [slab]);
    getDb().prepare("UPDATE show_cards SET added_at = ?").run(ago(2));
    expect(words(slab)).toMatch(/^[A-Z][a-z]{2} \d+, \d+:\d\d [AP]M, when you put it in your case$/);
    tick(slab, "floor", 3000);
    expect(words(slab)).toMatch(/^\d+:\d\d [AP]M, when you last ticked it on your packing list$/);
    setLocation(owner.id, sc(slab), "behind_case");
    expect(words(slab)).toMatch(/when you moved it behind the case$/);
    // A status, or the same place again, is not a move.
    getDb().prepare("UPDATE show_cards SET moved_at = ''").run();
    setLocation(owner.id, sc(slab), "behind_case");
    setStatus(owner.id, sc(slab), "reserved");
    expect(words(slab)).toMatch(/packing list$/);
  });
  it("leaves the case when it is called missing", () => {
    addCardsToCase(owner.id, show, [slab]);
    startMissing(owner.id, slab, input());
    expect(getCase(packList(owner.id, show).show_vendor_id)[0].location).toBe("off_site");
    expect(scanDesk(owner.id, show).cards[0].location).toBe("off_site");
  });
});

describe("the day at the show", () => {
  it("is the show's own: this morning in Auckland has come, whatever the date is in Greenwich", () => {
    const at = new Date("2026-07-09T22:00:00Z");
    const s = createShow(boss.id, { name: "Auckland Show", city: "Auckland", starts_on: "2026-07-10", timezone: "Pacific/Auckland" });
    getDb().prepare("UPDATE cards SET created_at = '2026-01-01T00:00:00Z' WHERE id = ?").run(slab);
    expect(() => startMissing(owner.id, slab, { last_on: "2026-07-10", show_id: null }, at)).toThrow(/not come yet/);
    expect(() => startMissing(owner.id, slab, { last_on: "2026-07-10", show_id: s.id }, at)).not.toThrow();
  });
  it("and tomorrow has not, on a Saturday evening in Detroit", () => {
    const at = new Date("2026-07-12T01:00:00Z");
    const s = createShow(boss.id, { name: "Two days", city: "Novi", starts_on: "2026-07-11", ends_on: "2026-07-12", timezone: "America/Detroit" });
    getDb().prepare("UPDATE cards SET created_at = '2026-01-01T00:00:00Z' WHERE id = ?").run(slab);
    expect(() => startMissing(owner.id, slab, { last_on: "2026-07-12", show_id: s.id }, at)).toThrow(/not come yet/);
    expect(() => startMissing(owner.id, slab, { last_on: "2026-07-11", show_id: s.id }, at)).not.toThrow();
  });
});
