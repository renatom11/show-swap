import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Spot } from "@/lib/casephoto/spot";
import { getDb } from "@/lib/db";
import { ascii, comment, exif, fakeJpeg, fakeWebp } from "@/lib/eyes/testkit";
import type { Show, User } from "@/lib/types";
import {
  CASE_PHOTO_CAPS, SPOT_CAPS, addCardsToCase, answerSpot, askSpot, blockPerson, casePhotoBytes, casePhotoChecked, casePhotos, claimDesk, createShow, createUser, decide, deleteAccount, dropCasePhoto, getDesk, inCasePhoto, isOwner,
  joinHelp, leaveShow, listNotifications, myCasePhotos, myHelp, mySpots, openHelp, pausePerson, registerForShow, removeFromCase, report, saveCasePhoto, saveImport, saveQuick, quickEntry, setCaseDot, setCaseDots, setLocation, setStatus, spotsWaiting, sweepPastShows,
  undoDecision,
} from "./index";
import { freshDb, imported, makeNewcomer, makeUser } from "./testkit";

const TODAY = "2036-07-01", NOON = new Date("2036-07-01T17:00:00Z"), KEY = "k".repeat(40);
let show: Show, vendor: User, fan: User, table: number, cards: number[];
const count = (t: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
const pic = (pad = 0) => fakeJpeg({ w: 1400, h: 1050, pad });
const add = (replace = 0) => saveCasePhoto(vendor.id, show.id, pic(), replace);
const dot = (photo: number, i: number, x: number, y: number, over = {}) => setCaseDot(vendor.id, { photo, card: cards[i], x, y, on: true, ...over });
const seen = (at = new Date()) => casePhotos(show, { id: table, user_id: vendor.id }, at);
const dots = () => seen().map((p) => p.dots.map((d) => [cards.indexOf(d.show_card_id), d.x, d.y]));
const told = (u: User) => listNotifications(u.id).filter((n) => n.kind === "photo").map((n) => n.text);
const NOBODY = () => false;
const version = (id: number) => (getDb().prepare("SELECT v FROM case_photos WHERE id = ?").get(id) as { v: string }).v;
const GRID: Spot[] = [1000, 3000, 5000, 7000].map((x) => ({ x, y: 5000 }));
/** Four cards in a row, 2000 apart. */
const row = (photo: number) => GRID.forEach((s, i) => dot(photo, i, s.x, s.y));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  freshDb();
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: TODAY, timezone: "America/Detroit" });
  vendor = makeUser("Vic"); fan = makeUser("Fay");
  table = registerForShow(vendor.id, show.id, "C04").id;
  const ids = saveImport(vendor.id, "generic", ["Lugia", "Mew", "Abra", "Onix", "Muk"].map((name) => imported({ name, quantity: name === "Muk" ? 2 : 1 }))).cardIds;
  addCardsToCase(vendor.id, show.id, ids);
  cards = ids.map((id) => (getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").get(id) as { id: number }).id);
});
afterEach(() => { vi.useRealTimers(); delete process.env.SHOWSWAP_OWNERS; });

describe("a photo of a case", () => {
  it("keeps the picture and nothing the phone wrote in it", () => {
    const id = saveCasePhoto(vendor.id, show.id, fakeJpeg({ w: 1400, h: 1050, extra: [...exif, ...comment], after: ascii("hidden behind") }));
    const p = casePhotoBytes(null, id, version(id), NOBODY)!;
    expect(p).toMatchObject({ type: "image/jpeg", open: true });
    expect(Buffer.from(p.bytes).toString("latin1")).not.toMatch(/Secret|GPS|hidden/);
    expect(saveCasePhoto(vendor.id, show.id, fakeWebp())).toBeGreaterThan(id);
    expect(() => saveCasePhoto(vendor.id, show.id, new Uint8Array(ascii("<svg onload=alert(1)>")))).toThrow(/not a JPEG/);
    expect(() => saveCasePhoto(vendor.id, show.id, pic(330 * 1024))).toThrow(/too big/);
    expect(() => saveCasePhoto(vendor.id, show.id, fakeJpeg({ w: 4000, h: 3000 }))).toThrow(/too large/);
  });
  it("is up to four at a show, only a vendor's own, and has room for others", () => {
    expect(() => saveCasePhoto(fan.id, show.id, pic())).toThrow(/Join this show/);
    for (let i = 0; i < 4; i++) add();
    expect(() => add()).toThrow(/4 photos/);
    const one = seen()[0].id, other = makeUser("Olga");
    registerForShow(other.id, show.id, "D1");
    for (const act of [() => dropCasePhoto(other.id, one), () => casePhotoChecked(other.id, one), () => setCaseDot(other.id, { photo: one, card: cards[0], x: 1, y: 1, on: true }), () => saveCasePhoto(other.id, show.id, pic(), one)]) expect(act).toThrow(/another vendor/);
    dropCasePhoto(vendor.id, one);
    expect([count("case_photos"), count("case_photo_bytes")]).toEqual([3, 3]);
    const fresh = makeNewcomer("Newt");
    getDb().prepare("UPDATE users SET created_at = ? WHERE id = ?").run(NOON.toISOString(), fresh.id);
    for (let i = 0; i < 2; i++) {
      const s = createShow(fresh.id, { name: `S${i}`, starts_on: TODAY });
      registerForShow(fresh.id, s.id, "");
      for (let j = 0; j < 4 && i * 4 + j < CASE_PHOTO_CAPS.fresh; j++) saveCasePhoto(fresh.id, s.id, pic());
      if (i) expect(() => saveCasePhoto(fresh.id, s.id, pic())).toThrow(/first days/);
    }
  });
  it("is public while the doors are open and at no other time", () => {
    getDb().prepare("DELETE FROM show_hours").run();
    getDb().prepare("INSERT INTO show_hours (show_id, day_no, opens, closes) VALUES (?, 0, 600, 1020)").run(show.id);
    const id = add();
    row(id);
    const v = version(id), at = (utc: string) => new Date(`2036-${utc}Z`);
    for (const [when, open] of [[at("06-30T23:00:00"), false], [at("07-01T13:00:00"), false], [NOON, true], [at("07-01T22:00:00"), false], [at("07-02T17:00:00"), false]] as const) {
      expect(seen(when).length, when.toISOString()).toBe(Number(open));
      expect(inCasePhoto(show, table, [cards[0]], when) !== null).toBe(open);
      expect(casePhotoBytes(fan.id, id, v, NOBODY, when) !== null).toBe(open);
      expect(casePhotoBytes(null, id, v, NOBODY, when) !== null).toBe(open);
      // Its vendor always has it, and a browser may only keep it while everybody may.
      expect(casePhotoBytes(vendor.id, id, v, NOBODY, when)).toMatchObject({ open });
      if (!open) expect(() => askSpot(fan.id, id, { x: 1, y: 1 }, when)).toThrow(/not here/);
    }
    expect(casePhotoBytes(null, id, "0".repeat(12), NOBODY)).toBeNull();
    expect(() => saveCasePhoto(vendor.id, show.id, pic(), 0, at("07-03T17:00:00"))).toThrow(/over/);
  });
  it("goes a week after the show, with everything about it", () => {
    askSpot(fan.id, add(), { x: 9000, y: 9000 });
    sweepPastShows(new Date("2036-07-08T17:00:00Z"));
    expect(count("case_photos")).toBe(1);
    sweepPastShows(new Date("2036-07-09T17:00:00Z"));
    for (const t of ["case_photos", "case_photo_bytes", "case_spots", "case_spot_asks"]) expect(count(t), t).toBe(0);
  });
});

describe("the dots", () => {
  it("say where a card is: set, moved, taken off, and the same tap twice is one", () => {
    const id = add();
    dot(id, 0, 1000, 1000); dot(id, 0, 1000, 1000); dot(id, 1, 3000, 1000);
    expect(dots()).toEqual([[[0, 1000, 1000], [1, 3000, 1000]]]);
    // One copy: it is where it was marked last, in whichever photo.
    dot(id, 0, 5000, 5000);
    const two = add();
    dot(two, 1, 10, 10);
    expect(dots()).toEqual([[[0, 5000, 5000]], [[1, 10, 10]]]);
    dot(id, 0, 5000, 5000, { on: false });
    expect(dots()[0]).toEqual([]);
    // Two copies: two places, and the third takes the first one's.
    dot(id, 4, 1, 1); dot(id, 4, 2, 2); dot(id, 4, 3, 3);
    expect(dots()[0]).toEqual([[4, 2, 2], [4, 3, 3]]);
    dot(id, 4, 9, 9, { from: { x: 3, y: 3 } });
    expect(dots()[0]).toEqual([[4, 2, 2], [4, 9, 9]]);
    for (const bad of [-1, 10_001, NaN]) expect(() => dot(id, 0, bad, 5)).toThrow(/not in the photo/);
  });
  it("are of cards that are here, and follow the list without anybody doing anything", () => {
    const id = add();
    row(id);
    setStatus(vendor.id, cards[0], "sold");
    expect(dots()[0]).toHaveLength(4);
    removeFromCase(vendor.id, cards[1]);
    // "Not at the show" says where a card is not: no dot, and none can be set.
    setLocation(vendor.id, cards[2], "off_site");
    expect(dots()[0].map((d) => d[0])).toEqual([0, 3]);
    expect(inCasePhoto(show, table, [cards[2]])).toBeNull();
    expect(() => dot(id, 2, 5, 5)).toThrow(/not at the show/);
    expect(() => dot(id, 1, 5, 5)).toThrow(/not in this case/);
  });
  it("find a card on its own page, the photo with most of them for a stop", () => {
    const id = add(), two = add();
    row(id);
    dot(two, 4, 100, 100);
    expect(inCasePhoto(show, table, [cards[1]])).toMatchObject({ photo: { id }, dots: [{ x: 3000 }] });
    expect(inCasePhoto(show, table, [cards[4], cards[0], cards[1]])).toMatchObject({ photo: { id }, dots: [{ x: 1000 }, { x: 3000 }] });
    expect(inCasePhoto(show, table, [])).toBeNull();
  });
  it("stay under a new photo, to be checked before they lead anybody anywhere", () => {
    const id = add(), old = version(id);
    row(id);
    askSpot(fan.id, id, { x: 9000, y: 500 });
    expect(add(id)).toBe(id);
    expect(version(id)).not.toBe(old);
    expect(casePhotoBytes(null, id, old, NOBODY)).toBeNull();
    expect(seen()[0]).toMatchObject({ check: true, dots: { length: 4 } });
    expect(inCasePhoto(show, table, [cards[1]])).toBeNull();
    // A place in the old picture means nothing in the new one.
    expect(told(fan)[0]).toMatch(/Vic has a new photo/);
    expect(count("case_spots")).toBe(0);
    casePhotoChecked(vendor.id, id);
    expect(inCasePhoto(show, table, [cards[1]])).not.toBeNull();
  });
  it("are nothing a helper can touch", () => {
    const id = add(), sam = makeUser("Sam");
    openHelp(vendor.id, show.id);
    joinHelp(sam.id, show.id, myHelp(vendor.id, show.id)!.code!.code);
    expect(() => setCaseDot(sam.id, { photo: id, card: cards[0], x: 1, y: 1, on: true })).toThrow(/another vendor/);
    askSpot(fan.id, id, { x: 1, y: 1 });
    expect(() => answerSpot(sam.id, 1, "nfs")).toThrow(/another vendor/);
    expect(myCasePhotos(sam.id, show).photos).toEqual([]);
  });
});

describe("a card without a dot", () => {
  let photo: number;
  const HOLE = { x: 9000, y: 5000 };
  beforeEach(() => { photo = add(); row(photo); });

  it("is one question, however many ask, and everybody hears the answer", () => {
    const more = ["Ann", "Ben"].map((n) => makeUser(n));
    expect(askSpot(fan.id, photo, HOLE)).toBe("open");
    expect(askSpot(fan.id, photo, HOLE)).toBe("open");
    askSpot(more[0].id, photo, { x: 9300, y: 5600 });
    askSpot(more[1].id, photo, { x: 8600, y: 4200 });
    expect(myCasePhotos(vendor.id, show).asked).toMatchObject([{ ...HOLE, people: 3 }]);
    expect(spotsWaiting(vendor.id, show.id).n).toBe(1);
    expect(told(vendor)).toEqual(["Somebody at Big Show asks what a card in the photo of your case is."]);
    expect(mySpots(fan.id, table)).toMatchObject([HOLE]);
    expect(mySpots(vendor.id, table)).toEqual([]);
    dot(photo, 4, 9100, 5200);
    for (const u of [fan, ...more]) expect(told(u)).toEqual(["Vic says which card you asked about in the photo of their case: Muk."]);
    expect(listNotifications(fan.id)[0].href).toBe(`/shows/${show.slug}/cards/${cards[4]}`);
    expect(spotsWaiting(vendor.id, show.id)).toEqual({ n: 0, v: "" });
    expect(seen()[0].dots).toHaveLength(5);
  });
  it("says nowhere who asked, not to the vendor either", () => {
    askSpot(fan.id, photo, HOLE);
    expect(JSON.stringify([seen(), myCasePhotos(vendor.id, show), listNotifications(vendor.id).map((n) => [n.text, n.href])])).not.toMatch(/Fay|user_id/);
  });
  it("is another question for another card", () => {
    askSpot(fan.id, photo, HOLE);
    askSpot(fan.id, photo, { x: 9000, y: 1000 });
    expect(myCasePhotos(vendor.id, show).asked).toHaveLength(2);
    // One alert while questions wait.
    expect(told(vendor)).toHaveLength(1);
    dot(photo, 4, HOLE.x, HOLE.y);
    expect(myCasePhotos(vendor.id, show).asked).toMatchObject([{ y: 1000 }]);
  });
  it("can be not for sale, or worth a look, and the next one who asks reads that at once", () => {
    askSpot(fan.id, photo, HOLE);
    const [q] = myCasePhotos(vendor.id, show).asked;
    expect(() => answerSpot(fan.id, q.id, "nfs")).toThrow(/another vendor/);
    expect(() => answerSpot(vendor.id, q.id, "sure" as never)).toThrow(/answers/);
    answerSpot(vendor.id, q.id, "nfs"); answerSpot(vendor.id, q.id, "nfs");
    expect(told(fan)).toEqual(["Vic says the card you asked about in the photo of their case is not for sale."]);
    expect(seen()[0].said).toEqual([{ ...HOLE, say: "nfs" }]);
    expect(askSpot(makeUser("Ann").id, photo, { x: 9200, y: 5000 })).toBe("nfs");
    expect(count("case_spot_asks")).toBe(1);
    answerSpot(vendor.id, q.id, "come");
    expect(told(fan)).toEqual(["Vic says about the card you asked about in the photo of their case: come and look, at booth C04."]);
  });
  it("is corrected when the vendor tapped the wrong card, in the alert that is there", () => {
    askSpot(fan.id, photo, HOLE);
    dot(photo, 4, HOLE.x, HOLE.y);
    dot(photo, 4, HOLE.x, HOLE.y, { on: false });
    dot(photo, 0, HOLE.x, HOLE.y);
    expect(told(fan)).toEqual(["Vic says which card you asked about in the photo of their case: Lugia."]);
  });
  it("can be added to the case on the spot, with the ordinary quick add", () => {
    askSpot(fan.id, photo, HOLE);
    saveQuick(vendor.id, show.id, [{ key: "abcd1", text: "Hitmonchan Base Set PSA 9" }]);
    const card = quickEntry(vendor.id, show.id, "abcd1")!;
    setCaseDot(vendor.id, { photo, card, ...HOLE, on: true });
    expect(told(fan)[0]).toMatch(/Hitmonchan/);
    expect(quickEntry(vendor.id, show.id, "other")).toBeNull();
  });
  it("cannot be asked about without end", () => {
    const at = (i: number) => ({ x: 9000, y: 500 + i * 2400 });
    for (let i = 0; i < SPOT_CAPS.table; i++) askSpot(fan.id, photo, at(i));
    expect(() => askSpot(fan.id, photo, at(3))).toThrow(/3 questions of yours/);
    const [q] = myCasePhotos(vendor.id, show).asked;
    answerSpot(vendor.id, q.id, "come");
    expect(askSpot(fan.id, photo, at(3))).toBe("open");
    getDb().prepare("UPDATE case_spots SET status = 'come'").run();
    const spot = getDb().prepare("INSERT INTO case_spots (photo_id, show_vendor_id, x, y, status, created_at) VALUES (?, ?, 0, 0, 'come', '')");
    for (let i = 0; i < SPOT_CAPS.day; i++) getDb().prepare("INSERT INTO case_spot_asks (user_id, spot_id, at) VALUES (?, ?, ?)").run(fan.id, spot.run(photo, table).lastInsertRowid, NOON.toISOString());
    expect(() => askSpot(fan.id, photo, { x: 2000, y: 9500 })).toThrow(/one person/);
    for (let i = 0; i < SPOT_CAPS.waiting; i++) getDb().prepare("INSERT INTO case_spots (photo_id, show_vendor_id, x, y, created_at) VALUES (?, ?, 0, 0, '')").run(photo, table);
    expect(() => askSpot(makeUser("Ann").id, photo, { x: 2000, y: 9500 })).toThrow(/many questions/);
    expect(() => askSpot(vendor.id, photo, HOLE)).toThrow(/your own/);
  });
  it("ends with a block, a pause and a deleted account, and only then the question goes", () => {
    const ann = makeUser("Ann");
    askSpot(fan.id, photo, HOLE); askSpot(ann.id, photo, HOLE);
    blockPerson(vendor.id, fan.id);
    expect(myCasePhotos(vendor.id, show).asked).toMatchObject([{ people: 1 }]);
    expect(() => askSpot(fan.id, photo, { x: 9000, y: 900 })).toThrow();
    dot(photo, 4, HOLE.x, HOLE.y);
    expect(told(fan)).toEqual([]);
    askSpot(ann.id, photo, { x: 9000, y: 900 });
    deleteAccount(ann.id, "password1");
    expect(myCasePhotos(vendor.id, show).asked).toEqual([]);
    expect(getDb().prepare("SELECT 1 FROM case_spot_asks WHERE user_id = ?").get(ann.id)).toBeUndefined();
  });
});

describe("a photo and the desk", () => {
  let photo: number, owner: User;
  beforeEach(() => {
    owner = createUser({ email: "boss@example.com", name: "Boss", password: "password1" });
    process.env.SHOWSWAP_OWNERS = `boss@example.com=${KEY}`;
    claimDesk(owner.id, KEY);
    photo = add();
    row(photo);
  });
  const src = () => `/shows/${show.slug}/photo/${photo}-${version(photo)}`;
  const bytes = (who: User | null) => casePhotoBytes(who?.id ?? null, photo, version(photo), isOwner);

  it("is reported with its picture, taken down and put back", () => {
    askSpot(fan.id, photo, { x: 9000, y: 900 });
    report(fan.id, "case_photo", photo, "A face in it");
    expect(() => report(vendor.id, "case_photo", photo)).toThrow(/your own/);
    expect(getDesk(owner.id).waiting).toMatchObject([{ kind: "case_photo", casePhotos: [src()], shown: { title: "Vic" }, hidden: false }]);
    decide(owner.id, "case_photo", photo, "removed");
    expect(seen()).toEqual([]);
    expect(inCasePhoto(show, table, [cards[0]])).toBeNull();
    expect([bytes(null), bytes(fan)]).toEqual([null, null]);
    expect([bytes(vendor)?.open, bytes(owner)?.open]).toEqual([false, false]);
    expect(told(fan)[0]).toMatch(/does not show the photo/);
    expect(listNotifications(vendor.id)[0].text).toBe("The photo of your case at Big Show was taken down by the people who run ShowSwap.");
    for (const act of [() => dot(photo, 0, 1, 1), () => add(photo), () => askSpot(fan.id, photo, { x: 1, y: 1 }), () => report(fan.id, "case_photo", photo)]) expect(act).toThrow();
    expect(myCasePhotos(vendor.id, show).photos).toMatchObject([{ down: true }]);
    undoDecision(owner.id, "case_photo", photo);
    expect(seen()[0].dots).toHaveLength(4);
    expect(listNotifications(vendor.id)[0].text).toMatch(/is back/);
  });
  it("goes and comes back with a case that is reported", () => {
    // The desk is no way to look at photos nobody reported.
    vi.setSystemTime(new Date("2036-07-02T17:00:00Z"));
    expect(bytes(owner)).toBeNull();
    vi.setSystemTime(NOON);
    report(fan.id, "vendor", table);
    expect(getDesk(owner.id).waiting[0].casePhotos).toEqual([src()]);
    decide(owner.id, "vendor", table, "removed");
    expect([bytes(fan), bytes(owner)?.open]).toEqual([null, false]);
    expect(() => add()).toThrow(/taken down/);
    undoDecision(owner.id, "vendor", table);
    expect(bytes(fan)?.open).toBe(true);
  });
  it("is not touched by a vendor whose account is paused", () => {
    report(fan.id, "vendor", table);
    askSpot(fan.id, photo, { x: 9000, y: 900 });
    pausePerson(owner.id, vendor.id);
    for (const act of [() => add(), () => dot(photo, 0, 1, 1), () => answerSpot(vendor.id, 1, "nfs")]) expect(act).toThrow(/paused/);
  });
  it("goes with the vendor: from the show, and for good", () => {
    askSpot(fan.id, photo, { x: 9000, y: 900 });
    leaveShow(vendor.id, show.id);
    expect(told(fan)[0]).toMatch(/not at the show any more/);
    expect([count("case_photos"), count("case_photo_bytes"), count("case_spots")]).toEqual([0, 0, 0]);
    registerForShow(vendor.id, show.id, "C04");
    add();
    deleteAccount(vendor.id, "password1");
    expect([count("case_photos"), count("case_photo_bytes")]).toEqual([0, 0]);
  });
});

describe("taps that come late or from two phones", () => {
  let photo: number;
  beforeEach(() => { photo = add(); row(photo); });
  const all = (list: [i: number, x: number][], over = {}) => setCaseDots(vendor.id, photo, list.map(([i, x]) => ({ card: cards[i], x, y: 5000 })), over);

  it("does not put a mark meant for the old picture on the new one, nor answer a question about the new one with it", () => {
    const old = version(photo);
    add(photo);
    casePhotoChecked(vendor.id, photo);
    askSpot(fan.id, photo, { x: 9000, y: 5000 });
    expect(() => dot(photo, 4, 9000, 5000, { v: old })).toThrow(/new photo/);
    expect(() => all([[4, 9000]], { v: old })).toThrow(/new photo/);
    expect(dots()).toEqual([[[0, 1000, 5000], [1, 3000, 5000], [2, 5000, 5000], [3, 7000, 5000]]]);
    expect(told(fan)).toEqual([]);
    // Taking one off is right in either, and a tap from the new picture counts.
    dot(photo, 0, 1000, 5000, { on: false, v: old });
    dot(photo, 4, 9000, 5000, { v: version(photo) });
    expect(dots()[0].map(([i]) => i)).toEqual([1, 2, 3, 4]);
  });
  it("does not ask about a place in a picture the person never saw", () => {
    const old = version(photo);
    add(photo);
    expect(() => askSpot(fan.id, photo, { x: 9000, y: 5000 }, undefined, old)).toThrow(/Load the page again/);
    expect(askSpot(fan.id, photo, { x: 9000, y: 5000 }, undefined, version(photo))).toBe("open");
  });
  it("keeps what another phone marked meanwhile when one phone marks the whole case", () => {
    dot(photo, 4, 9000, 5000);
    // This phone knew of 0 to 3, took 3 off, moved 0, and has never heard of 4.
    all([[0, 1200], [1, 3000], [2, 5000]], { off: [cards[3]] });
    expect(dots()[0].sort()).toEqual([[0, 1200, 5000], [1, 3000, 5000], [2, 5000, 5000], [4, 9000, 5000]]);
    // A tap from before this was thought of says nothing about what it knew: it is every mark, as it was.
    all([[0, 1200]]);
    expect(dots()).toEqual([[[0, 1200, 5000]]]);
  });
  it("does not mark another card that got the number of one that left the case", () => {
    const card = (i: number) => (getDb().prepare("SELECT card_id FROM show_cards WHERE id = ?").get(cards[i]) as { card_id: number }).card_id, was = card(4);
    removeFromCase(vendor.id, cards[4]);
    // As when it was taken out before numbers were kept: now no other card gets the number of one that is out.
    for (const t of ["case_out", "numbers_used"]) getDb().prepare(`DELETE FROM ${t}`).run();
    const [other] = saveImport(vendor.id, "generic", [imported({ name: "Jynx" })]).cardIds;
    addCardsToCase(vendor.id, show.id, [other]);
    expect(card(4)).toBe(other);
    expect(() => dot(photo, 4, 9000, 5000, { of: was })).toThrow(/not in this case/);
    setCaseDots(vendor.id, photo, [{ card: cards[4], of: was, x: 9000, y: 5000 }], { off: [] });
    expect(dots()[0]).toHaveLength(4);
    dot(photo, 4, 9000, 5000, { of: other });
    expect(dots()[0]).toHaveLength(5);
  });
  it("tells nobody to come and look once the show is over", () => {
    askSpot(fan.id, photo, { x: 9000, y: 5000 });
    const [q] = myCasePhotos(vendor.id, show).asked;
    vi.setSystemTime(new Date("2036-07-02T17:00:00Z"));
    expect(() => answerSpot(vendor.id, q.id, "come")).toThrow(/over/);
    expect(() => dot(photo, 4, 9000, 5000)).toThrow(/over/);
    expect(() => all([[4, 9000]])).toThrow(/over/);
    expect(told(fan)).toEqual([]);
  });
  it("does not say \"here in the case\" of a card that was put behind it", () => {
    expect(inCasePhoto(show, table, [cards[1]])?.dots).toHaveLength(1);
    setLocation(vendor.id, cards[1], "behind_case");
    expect(inCasePhoto(show, table, [cards[1]])).toBeNull();
    expect(inCasePhoto(show, table, [cards[0], cards[1]])?.dots.map((d) => d.show_card_id)).toEqual([cards[0]]);
    // The mark itself stays: whoever taps it reads that it is behind the case.
    expect(dots()[0]).toHaveLength(4);
  });
});
