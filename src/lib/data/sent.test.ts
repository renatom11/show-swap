import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import {
  MAX_SENT_TO, listMyCards, addCardsToCase, askedAtTable, blockPerson, createShow, getCase, getRegistration, listNotifications, mySent, organizerAsks, recordAsk, recordTableAsk, registerForShow, saveImport,
  sayTheyCame, sendOver, sentToMe, setLocation, setStatus, stillExpected, takeBackSent, takeBackTableAsk, vendorAsks, whoHasIt,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

const day = (n = 0) => new Date(Date.parse(`${showToday("UTC")}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const noon = new Date(`${day()}T12:00:00.000Z`);
const later = (min: number) => new Date(noon.getTime() + min * 60_000);
let organizer: User, show: Show;
type V = ReturnType<typeof vendor>;
let me: V, a: V, b: V;

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org");
  show = createShow(organizer.id, { name: "Big Show", starts_on: day(), ends_on: day(1), timezone: "UTC" });
  me = vendor("Vault", "A12", ["Pikachu"]);
  a = vendor("Paldea", "B07", ["Lugia", "Umbreon"]);
  b = vendor("Slabs", "C03", ["Lugia"]);
});
function vendor(name: string, booth: string, cards: string[]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  addCardsToCase(user.id, show.id, saveImport(user.id, "generic", cards.map((c) => imported({ name: c }))).cardIds, "on_floor");
  const at = getRegistration(user.id, show.id)!.id;
  return { user, at, id: Object.fromEntries(getCase(at).map((e) => [e.name, e.show_card_id])) as Record<string, number> };
}
let n = 0;
const send = (from: V, card: number, when = noon, key = `k${++n}`) => sendOver(from.user.id, show.id, { key, showCardId: card, q: "" }, when);
const names = (v: V, q: string, when = noon) => whoHasIt(v.user.id, show.id, q, when).booths.map((x) => x.vendor);
const alerts = (v: V) => listNotifications(v.user.id).filter((x) => x.kind === "sent").map((x) => x.text);

describe("a vendor whose case was taken down", () => {
  it("sends nobody, and counts nothing", () => {
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?").run(me.at);
    expect(() => send(me, a.id.Lugia)).toThrow("taken down");
    expect(() => askedAtTable(me.user.id, show.id, "mewtwo", noon)).toThrow("taken down");
    expect(alerts(a)).toEqual([]);
  });
});

describe("who has it", () => {
  it("is for vendors of the show, and never names their own table", () => {
    expect(() => whoHasIt(makeUser().id, show.id, "lugia", noon)).toThrow("not a vendor");
    expect(names(me, "do you have a Lugia?").sort()).toEqual(["Paldea", "Slabs"]);
    expect(names(a, "lugia")).toEqual(["Slabs"]);
    expect(names(me, "")).toEqual([]);
  });
  it("finds what the vendor left at home, with the list it is on", () => {
    saveImport(me.user.id, "generic", [imported({ name: "Lugia V" })]);
    expect(whoHasIt(me.user.id, show.id, "lugia", noon).home).toMatchObject([{ name: "Lugia V", list: "" }]);
    expect(whoHasIt(me.user.id, show.id, "pikachu", noon).home).toEqual([]);
    expect(whoHasIt(a.user.id, show.id, "lugia v", noon).home).toEqual([]);
  });
  it("leaves out what is sold, and people who do not deal with each other, both ways", () => {
    setStatus(a.user.id, a.id.Umbreon, "sold");
    expect(whoHasIt(me.user.id, show.id, "umbreon", noon)).toMatchObject({ booths: [], gone: true });
    blockPerson(b.user.id, me.user.id);
    expect(names(me, "lugia")).toEqual(["Paldea"]);
    expect(names(b, "pikachu")).toEqual([]);
    expect(() => send(me, b.id.Lugia)).toThrow();
    expect(alerts(b)).toEqual([]);
  });
  it("names an owner who left it at home, but not as a booth to walk to", () => {
    setLocation(a.user.id, a.id.Umbreon, "off_site");
    expect(whoHasIt(me.user.id, show.id, "umbreon", noon)).toMatchObject({ booths: [], apart: [{ vendor: "Paldea" }] });
    expect(() => send(me, a.id.Umbreon)).toThrow("does not have it at the show");
  });
  it("takes turns", () => {
    const [first] = names(me, "lugia");
    send(me, first === "Paldea" ? a.id.Lugia : b.id.Lugia);
    expect(names(me, "lugia")[0]).not.toBe(first);
  });
});

describe("sending somebody", () => {
  it("tells the other vendor who sent them, in one alert a day", () => {
    expect(send(me, a.id.Lugia)).toBe(true);
    expect(alerts(a)).toEqual(["Vault (booth A12) sent someone to you for the Lugia."]);
    send(me, a.id.Umbreon, later(5));
    expect(alerts(a)).toEqual(["Vault (booth A12) sent 2 people to you today, the last one for the Umbreon."]);
    expect(sentToMe(a.user.id, show, later(6)).map((s) => s.card)).toEqual(["Umbreon", "Lugia"]);
    expect(stillExpected(sentToMe(a.user.id, show, later(32)), later(32)).map((s) => s.card)).toEqual(["Umbreon"]);
    expect(sentToMe(me.user.id, show, later(6))).toEqual([]);
  });
  it("counts a tap once, and stops counting long before it could be a game", () => {
    expect(send(me, a.id.Lugia, noon, "same")).toBe(true);
    expect(send(me, a.id.Lugia, later(9), "same")).toBe(false);
    expect(send(me, a.id.Lugia, later(0.5))).toBe(false);
    for (let i = 1; i < MAX_SENT_TO + 5; i++) send(me, a.id.Lugia, later(i * 2));
    expect(sentToMe(a.user.id, show, later(60))).toHaveLength(MAX_SENT_TO);
    // Twelve sends of one vendor weigh as much as one with everybody else.
    expect(whoHasIt(b.user.id, show.id, "lugia", later(60)).booths[0].others).toBe(1);
  });
  it("is refused to outsiders, for one's own card, and when the show is not on", () => {
    expect(() => sendOver(makeUser().id, show.id, { key: "x", showCardId: a.id.Lugia, q: "" }, noon)).toThrow("not a vendor");
    expect(() => send(me, me.id.Pikachu)).toThrow("your own card");
    expect(() => send(me, 9999)).toThrow("not in a case");
    expect(() => send(me, a.id.Lugia, new Date(`${day(5)}T12:00:00Z`))).toThrow("while the show is on");
    expect(() => sendOver(me.user.id, show.id, { key: "old", showCardId: a.id.Lugia, q: "", ageMs: 13 * 3600_000 }, noon)).toThrow("too long ago");
  });
  it("can be taken back until they came", () => {
    send(me, a.id.Lugia, noon, "k");
    takeBackSent(b.user.id, show.id, "k");
    expect(sentToMe(a.user.id, show, noon)).toHaveLength(1);
    takeBackSent(me.user.id, show.id, "k");
    expect([sentToMe(a.user.id, show, noon), alerts(a)]).toEqual([[], []]);
    send(me, a.id.Lugia, noon, "k2");
    sayTheyCame(a.user.id, sentToMe(a.user.id, show, noon)[0].id, true, noon);
    takeBackSent(me.user.id, show.id, "k2");
    expect(sentToMe(a.user.id, show, noon)).toHaveLength(1);
  });
  it("says came only when the vendor they were sent to says so", () => {
    send(me, a.id.Lugia);
    const [{ id }] = sentToMe(a.user.id, show, noon);
    expect(() => sayTheyCame(me.user.id, id)).toThrow("nobody was sent");
    expect(mySent(me.user.id, show, noon)).toEqual({ sent: 1, came: [] });
    sayTheyCame(a.user.id, id, true, later(5));
    expect(mySent(me.user.id, show, noon)).toEqual({ sent: 1, came: ["Paldea"] });
    expect(alerts(me)).toEqual(["Paldea says thank you: the person you sent for the Lugia came by."]);
    // Somebody who sent me a person who came goes before an equal.
    expect(whoHasIt(a.user.id, show.id, "pikachu", noon).booths[0].thanked).toBe(true);
    sayTheyCame(a.user.id, id, false, later(6));
    expect([mySent(me.user.id, show, noon).came, alerts(me)]).toEqual([[], []]);
  });
  it("goes with the registration, and keeps nothing about the person", () => {
    send(me, a.id.Lugia);
    const cols = (getDb().prepare("PRAGMA table_info(sent_over)").all() as { name: string }[]).map((c) => c.name);
    expect(cols).toEqual(["id", "key", "show_id", "from_vendor", "to_vendor", "show_card_id", "card_name", "day", "sent_at", "came_at"]);
    getDb().prepare("DELETE FROM show_vendors WHERE id = ?").run(me.at);
    expect(sentToMe(a.user.id, show, noon)).toEqual([]);
  });
});

describe("what is asked at a table", () => {
  const rows = () => getDb().prepare("SELECT key, asker, found FROM show_asks").all() as { key: string; asker: string; found: number }[];
  const missing = () => organizerAsks(organizer.id, show.id, later(30));
  it("counts when the vendor owns none, once, and can be taken back", () => {
    expect(askedAtTable(me.user.id, show.id, "pikachu", noon)).toBe(false);
    expect(askedAtTable(me.user.id, show.id, "do you have a charizard?", noon)).toBe(true);
    expect(askedAtTable(me.user.id, show.id, "charizard", later(20))).toBe(true);
    expect(rows()).toMatchObject([{ key: "charizard", found: 0 }]);
    takeBackTableAsk(a.user.id, show.id, "charizard");
    expect(rows()).toHaveLength(1);
    takeBackTableAsk(me.user.id, show.id, "charizard");
    expect(rows()).toEqual([]);
    expect(() => recordTableAsk(makeUser().id, show.id, "charizard", noon)).toThrow("not a vendor");
  });
  it("is one person in the count, at however many tables it was asked", () => {
    for (const v of [me, a, b, vendor("D", "D1", []), vendor("E", "E1", [])]) recordTableAsk(v.user.id, show.id, "charizard", noon);
    expect(JSON.stringify(missing())).not.toContain("Charizard");
    recordAsk({ showId: show.id, visit: "visit-one-aaaaaaaa", q: "charizard" }, noon);
    expect(JSON.stringify(missing())).not.toContain("Charizard");
    recordAsk({ showId: show.id, visit: "visit-two-aaaaaaaa", q: "charizard" }, noon);
    expect(JSON.stringify(missing())).toContain("Charizard");
    // The vendor who typed it needs three others.
    const only = createShow(organizer.id, { name: "Two", starts_on: day(), ends_on: day(1), timezone: "UTC" });
    registerForShow(me.user.id, only.id, "A1");
    recordTableAsk(me.user.id, only.id, "charizard", noon);
    for (const v of ["visit-one-aaaaaaaa", "visit-two-aaaaaaaa"]) recordAsk({ showId: only.id, visit: v, q: "charizard" }, noon);
    expect(vendorAsks(me.user.id, only.id, later(30)).people).toBe(2);
  });
});

describe("a whole name, where the cards say only the surname", () => {
  const sport = (v: V, name: string, at: "case" | "home" = "case") => {
    const { cardIds } = saveImport(v.user.id, "generic", [imported({ name, set_name: "Topps", category: "Baseball" })]);
    if (at === "case") addCardsToCase(v.user.id, show.id, cardIds, "on_floor");
  };
  const nobody = () => organizerAsks(organizer.id, show.id, later(30));
  it("finds one's own at home, and those of the other tables", () => {
    sport(me, "Clemente", "home"); sport(a, "Clemente");
    const r = whoHasIt(me.user.id, show.id, "roberto clemente", noon);
    expect(r.home!.map((c) => c.name)).toEqual(["Clemente"]);
    // On My cards and on "Add cards" too.
    expect(listMyCards(me.user.id, { q: "roberto clemente", notAtShow: show.id }).map((c) => c.name)).toEqual(["Clemente"]);
    expect(names(me, "roberto clemente")).toEqual(["Paldea"]);
    sport(b, "Roberto Clemente");
    expect(names(me, "roberto clemente")).toEqual(["Slabs"]);
  });
  it("is not noted as asked for in vain when they have it, and is when nobody does", () => {
    const before = JSON.stringify(nobody());
    sport(me, "Koufax"); sport(me, "Yastrzemski", "home");
    expect(askedAtTable(me.user.id, show.id, "sandy koufax", noon)).toBe(false);
    expect(askedAtTable(me.user.id, show.id, "carl yastrzemski", noon)).toBe(false);
    expect(JSON.stringify(nobody())).toBe(before);
    expect(askedAtTable(me.user.id, show.id, "hank aaron", noon)).toBe(true);
  });
});
