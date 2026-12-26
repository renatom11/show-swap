import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { setUpDb } from "@/lib/db/setup";
import { fakeJpeg } from "@/lib/eyes/testkit";
import { firstPlan, goOn } from "@/lib/glass/edit";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, casePhotos, confirmReservation, createShow, createWant, getCase, getVendor, glassDesk, glassGaps, glassRows, joinHelp, leaveShow, listVendors, makeLot, myCasePhotos, myHelp, openHelp, registerForShow, removeFromCase,
  requestBring, requestReservation, saveCasePhoto, saveGlass, saveImport, setCaseDot, setCaseDots, setLocation, setStatus, startMissing, todayIso, updateCard,
} from "./index";
import { freshDb, imported, makeUser } from "./testkit";

let show: Show, vendor: User, fan: User, reg: number;
const NAMES = ["Lugia", "Mew", "Abra", "Onix", "Muk", "Eevee", "Zapdos", "Raichu", "Jynx", "Ditto"];
const day = (n: number) => todayIso(new Date(Date.now() + n * 86_400_000), "America/Detroit");
const sc = (name: string) => getCase(reg).find((c) => c.name === name)!.show_card_id, ids = (...names: string[]) => names.map(sc);
const desk = () => glassDesk(vendor.id, show), can = (name: string) => desk().cards.find((c) => c.name === name)?.can;
const stored = () => JSON.parse((getDb().prepare("SELECT plan FROM case_plans WHERE show_vendor_id = ?").get(reg) as { plan: string }).plan);
const place = (name: string) => (getDb().prepare("SELECT location, status FROM show_cards WHERE id = ?").get(sc(name)) as { location: string; status: string });
const save = (names: string[], over = {}) => saveGlass(vendor.id, show.id, { cases: [[names.length]], at: ids(...names), ...over });

beforeEach(() => {
  freshDb();
  vendor = makeUser("Vic"); fan = makeUser("Fay");
  show = createShow(makeUser("Org").id, { name: "Big Show", starts_on: day(0), ends_on: day(1), timezone: "America/Detroit" });
  reg = registerForShow(vendor.id, show.id, "C04").id;
  addCardsToCase(vendor.id, show.id, saveImport(vendor.id, "generic", NAMES.map((name, i) => imported({ name, set_name: "Base Set", ...(i < 3 && { grader: "PSA", grade: "9", cert_number: `1234567${i}` }) }))).cardIds);
});

describe("what may lie in the glass", () => {
  it("leaves out what is held, sold, at home, in a lot or missing, and only offers what is asked for, behind the case or a personal collection", () => {
    confirmReservation(vendor.id, requestReservation(fan.id, sc("Lugia")).id);
    requestReservation(fan.id, sc("Mew"));
    setStatus(vendor.id, sc("Onix"), "sold");
    setLocation(vendor.id, sc("Muk"), "off_site");
    setLocation(vendor.id, sc("Eevee"), "behind_case");
    makeLot(vendor.id, show.id, { name: "Two", showCardIds: ids("Zapdos", "Raichu") });
    updateCard(vendor.id, getCase(reg).find((c) => c.name === "Jynx")!.id, { intent: "pc" });
    getDb().prepare("UPDATE cards SET created_at = ? WHERE owner_id = ?").run(day(-60), vendor.id);
    startMissing(vendor.id, getCase(reg).find((c) => c.name === "Abra")!.id, { last_on: day(-1), show_id: null, tell: false } as Parameters<typeof startMissing>[2]);
    const d = desk();
    expect(Object.fromEntries(d.cards.map((c) => [c.name, c.can]))).toEqual({ Mew: "asked", Eevee: "behind", Jynx: "see", Ditto: "" });
    expect(firstPlan(d.cards, null).at).toEqual([sc("Ditto")]);
    // From a phone that did not know: their places stay empty, and nothing about the cards changes.
    save(NAMES, { laid: true });
    expect(stored().at.map((p: number[] | 0) => (p ? p[0] : 0))).toEqual([0, sc("Mew"), 0, 0, 0, sc("Eevee"), 0, 0, sc("Jynx"), sc("Ditto")]);
    expect([place("Muk").location, place("Onix").status, place("Lugia").status]).toEqual(["off_site", "sold", "reserved"]);
  });
  it("is not proposed when somebody is on their way for it", () => {
    setLocation(vendor.id, sc("Mew"), "off_site");
    requestBring(fan.id, sc("Mew"));
    expect(can("Mew")).toBeUndefined();
    setLocation(vendor.id, sc("Mew"), "on_floor");
    expect(["", "asked"]).toContain(can("Mew"));
  });
  it("counts what people look for from three on, and never says who", () => {
    const look = () => createWant(makeUser().id, { query: "Zapdos", show_id: show.id } as Parameters<typeof createWant>[1]), wanted = () => desk().cards.find((c) => c.name === "Zapdos")!.wanted;
    look(); look();
    expect(wanted()).toBe(0);
    look();
    expect(wanted()).toBe(3);
    expect(JSON.stringify(desk())).not.toMatch(/User|user_id|Fay/);
  });
});

describe("the plan", () => {
  it("is one row for a table at a show, and the next show starts with the same rows", () => {
    save(["Lugia", "Mew"], { cases: [[1, 1]], at: [-sc("Lugia"), sc("Mew")], not: [sc("Abra"), 999_999] });
    save(["Lugia", "Mew"], { cases: [[1, 1]], at: [-sc("Lugia"), sc("Mew")], not: [sc("Abra")] });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM case_plans").get()).toEqual({ n: 1 });
    expect(desk().plan).toEqual({ cases: [[1, 1]], at: ids("Lugia", "Mew"), pins: [sc("Lugia")], not: [sc("Abra")], laid: null });
    const next = createShow(vendor.id, { name: "Next", starts_on: day(20) });
    registerForShow(vendor.id, next.id, "A1");
    expect(glassDesk(vendor.id, next)).toMatchObject({ plan: null, rows: [[1, 1]] });
  });
  it("takes no nonsense from a phone", () => {
    for (const cases of [null, [], [[]], [[0]], [[21]], [[-1]], [[1.5]], [["2"]], [[1], [1], [1], [1], [1]], [new Array(9).fill(1)], new Array(4).fill(new Array(8).fill(20))]) expect(() => saveGlass(vendor.id, show.id, { cases, at: [] }), JSON.stringify(cases)).toThrow(/cannot be laid|not how a case/);
    saveGlass(vendor.id, show.id, { cases: [[5]], at: [sc("Mew"), sc("Mew"), "x", { a: 1 }, 1e99], not: "x" });
    expect(stored()).toEqual({ cases: [[5]], at: [[sc("Mew"), expect.any(Number)], 0, 0, 0, 0], not: [], laid: null });
  });
  it("is the vendor's own: no other vendor, no helper, and nobody else ever reads it", () => {
    openHelp(vendor.id, show.id);
    const sam = makeUser("Sam"), other = makeUser("Olga");
    joinHelp(sam.id, show.id, myHelp(vendor.id, show.id)!.code!.code);
    registerForShow(other.id, show.id, "D1");
    for (const u of [sam, fan]) { expect(() => glassDesk(u.id, show)).toThrow(/Join this show/); expect(() => saveGlass(u.id, show.id, { cases: [[1]], at: [] })).toThrow(/Join this show/); }
    saveGlass(other.id, show.id, { cases: [[2]], at: ids("Mew", "Abra"), laid: true });
    expect(glassDesk(other.id, show).plan!.at).toEqual([0, 0]);
    save(["Lugia"], { laid: true });
    // Not on the page of the case, and not in the list of vendors.
    const open = JSON.stringify([getVendor(reg), listVendors(show.id)]);
    expect(open).not.toMatch(/laid|case_plan|"cases"|"at":\[/);
    leaveShow(vendor.id, show.id);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM case_plans").get()).toEqual({ n: 1 });
  });
  it("ends with the show", () => {
    getDb().prepare("UPDATE shows SET starts_on = ?, ends_on = ? WHERE id = ?").run(day(-5), day(-4), show.id);
    expect(() => save(["Mew"])).toThrow(/over/);
  });
  it("comes to a database from before it, which keeps what it has", () => {
    getDb().exec("DROP TABLE case_plans");
    setUpDb(getDb());
    save(["Mew"]);
    expect(desk().plan!.at).toEqual([sc("Mew")]);
    expect(getCase(reg)).toHaveLength(NAMES.length);
  });
});

describe("they are in the glass now", () => {
  it("moves those that were elsewhere in one go, and leaves a hold somebody asked for as it is", () => {
    for (const n of ["Mew", "Eevee", "Abra"]) setLocation(vendor.id, sc(n), "behind_case");
    const hold = requestReservation(fan.id, sc("Mew"));
    save(["Mew", "Eevee", "Onix"]);
    expect(place("Eevee").location).toBe("behind_case");
    const before = getDb().prepare("SELECT total_changes() AS n").get() as { n: number };
    save(["Mew", "Eevee", "Onix"], { laid: true });
    const wrote = (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n - before.n;
    expect(["Mew", "Eevee", "Onix", "Abra"].map((n) => place(n).location)).toEqual(["on_floor", "on_floor", "on_floor", "behind_case"]);
    expect(getDb().prepare("SELECT status FROM reservations WHERE id = ?").get(hold.id)).toEqual({ status: "pending" });
    // Two cards and the plan, and the marks that say so.
    expect(wrote).toBeLessThan(15);
    // Said again, nothing is written.
    const again = getDb().prepare("SELECT total_changes() AS n").get() as { n: number };
    save(["Mew", "Eevee", "Onix"], { laid: true });
    expect(getDb().prepare("SELECT total_changes() AS n").get()).toEqual(again);
  });
  it("says the next morning what left, fills only those places, and leaves the rest", () => {
    save(["Lugia", "Mew", "Abra", "Onix"], { laid: true });
    expect(glassGaps(vendor.id, reg)).toBe(0);
    setStatus(vendor.id, sc("Mew"), "sold");
    confirmReservation(vendor.id, requestReservation(fan.id, sc("Onix")).id);
    expect(glassGaps(vendor.id, reg)).toBe(2);
    const d = desk(), now = goOn(d.cards, d.plan!);
    expect([now.at[0], now.at[2]]).toEqual(ids("Lugia", "Abra"));
    expect([now.at[1], now.at[3]].every((id) => id && !ids("Mew", "Onix").includes(id))).toBe(true);
    // An entry that was taken out of the case leaves a place too. Its number may be given to another card.
    removeFromCase(vendor.id, sc("Abra"));
    expect(glassGaps(vendor.id, reg)).toBe(3);
    expect(desk().plan!.laid).toEqual([sc("Lugia"), sc("Mew"), -1, sc("Onix")]);
  });
});

describe("the photo of the case", () => {
  const photo = () => saveCasePhoto(vendor.id, show.id, fakeJpeg({ w: 1400, h: 1050 }));
  const marks = (names: string[], y = 3000) => names.map((n, i) => ({ card: sc(n), x: 1000 + i * 2000, y }));
  const inPhoto = () => casePhotos(show, { id: reg, user_id: vendor.id }).length >= 0 && myCasePhotos(vendor.id, show).photos.map((p) => p.dots.map((d) => getCase(reg).find((c) => c.show_card_id === d.show_card_id)!.name));
  it("takes every mark in one write, sent twice as well, and only the vendor's", () => {
    const a = photo(), b = photo();
    setCaseDot(vendor.id, { photo: a, ...marks(["Mew"])[0], on: true });
    const wrote = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n, from = wrote();
    const all = marks(["Lugia", "Mew", "Abra"]);
    setCaseDots(vendor.id, b, all);
    // Mew has one copy, so it is not in the first photo any more.
    expect(inPhoto()).toEqual([[], ["Lugia", "Mew", "Abra"]]);
    expect(wrote() - from).toBe(2);
    setCaseDots(vendor.id, b, all);
    expect(wrote() - from).toBe(2);
    setLocation(vendor.id, sc("Onix"), "off_site");
    setCaseDots(vendor.id, b, [...marks(["Onix", "Muk"]), { card: 999_999, x: 1, y: 1 }]);
    expect(inPhoto()).toEqual([[], ["Muk"]]);
    expect(() => setCaseDots(fan.id, b, [])).toThrow(/another vendor/);
    expect(() => setCaseDots(vendor.id, b, [{ card: sc("Muk"), x: NaN, y: 1 }])).toThrow(/not in the photo/);
    expect(() => setCaseDots(vendor.id, b, new Array(201).fill({ card: sc("Muk"), x: 1, y: 1 }))).toThrow(/200/);
  });
  it("is the plan of somebody who marked their case and never made one, and a plan names the marks", () => {
    const id = photo(), back = ["Lugia", "Mew", "Abra", "Onix"], front = ["Muk", "Eevee", "Zapdos"];
    expect([glassGaps(vendor.id, reg), glassRows(vendor.id, reg)]).toEqual([null, null]);
    setCaseDots(vendor.id, id, [...marks(front, 8000), ...marks(back, 3000)]);
    expect(desk()).toMatchObject({ photo: true, plan: { cases: [[4, 3]], at: ids(...back, ...front), laid: ids(...back, ...front) } });
    setStatus(vendor.id, sc("Mew"), "sold");
    expect(glassGaps(vendor.id, reg)).toBe(1);
    // The first change of the plan remembers what lay there.
    saveGlass(vendor.id, show.id, { cases: [[4, 3]], at: ids("Lugia", "Raichu", "Abra", "Onix", ...front) });
    expect(desk()).toMatchObject({ photo: false, plan: { laid: ids(...back, ...front) } });
    setStatus(vendor.id, sc("Abra"), "sold");
    expect(glassRows(vendor.id, reg)).toEqual([[[sc("Lugia"), sc("Raichu"), 0, sc("Onix")], ids(...front)]]);
  });
});

describe("two phones, and a phone that was away", () => {
  const plan = (names: string[], me?: string, after?: string, over = {}) => save(names, { me, after, ...over }), lies = () => stored().at.map((p: number[] | 0) => (p ? p[0] : 0));
  it("does not let one phone throw away what the other laid since", () => {
    plan(["Lugia", "Mew"], "tablet", "");
    const phone = desk().v, tablet = desk().v;
    plan(["Abra", "Onix"], "phone", phone);
    expect(() => plan(["Muk", "Eevee"], "tablet", tablet)).toThrow(/another phone/);
    expect(() => plan(["Muk", "Eevee"], "tablet", tablet, { laid: true })).toThrow(/another phone/);
    expect(lies()).toEqual(ids("Abra", "Onix"));
    // It has read what is there now, and goes on.
    plan(["Muk", "Eevee"], "tablet", desk().v);
    expect(lies()).toEqual(ids("Muk", "Eevee"));
    // What the first phone read long ago does not count as new because the same phone wrote it.
    expect(() => plan(["Jynx", "Ditto"], "phone", phone)).toThrow(/another phone/);
  });
  it("lets one phone save as often as it likes without reading again, and an old page too", () => {
    const v = desk().v;
    expect(v).toBe("");
    for (const names of [["Lugia", "Mew"], ["Mew", "Lugia"], ["Abra", "Lugia"]]) plan(names, "phone", v);
    expect(lies()).toEqual(ids("Abra", "Lugia"));
    save(["Onix", "Muk"]);
    expect(lies()).toEqual(ids("Onix", "Muk"));
  });
  it("leaves the place empty when the number of a card went to another one", () => {
    const id = sc("Ditto"), was = getCase(reg).find((c) => c.name === "Ditto")!.id;
    removeFromCase(vendor.id, id);
    // As when it was taken out before numbers were kept: now no other card gets the number of one that is out.
    for (const t of ["case_out", "numbers_used"]) getDb().prepare(`DELETE FROM ${t}`).run();
    const [other] = saveImport(vendor.id, "generic", [imported({ name: "Paras" })]).cardIds;
    addCardsToCase(vendor.id, show.id, [other]);
    expect(sc("Paras")).toBe(id);
    save(["Mew", "Paras"], { of: [getCase(reg).find((c) => c.name === "Mew")!.id, was], not: [id] });
    expect(lies()).toEqual([sc("Mew"), 0]);
  });
});
