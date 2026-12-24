import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, blockPerson, bulkUpdateCase, cameIn, claimDeal, createShow, createWant, dealCards, finishStop, getCase, getRegistration, getWalk, pocketMine, putOutPlaces, registerForShow, removeFromCase,
  requestReservation, confirmReservation, completeReservation, saveImport, setLocation, setShowHours, setStatus, updateRegistration, whatNow,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

let organizer: User, fan: User, show: Show;
const D1 = "2027-01-16", D2 = "2027-01-17";
const at = (time: string, day = D1) => `${day}T${time}:00.000Z`;
/** A table with twenty cards since eight in the morning, and what else is said: name -> when it was put in. */
function vendor(name: string, booth: string, more: Record<string, string> = {}, s: Show = show, base = at("08:00")) {
  const user = makeUser(name);
  registerForShow(user.id, s.id, booth);
  const reg = getRegistration(user.id, s.id)!.id;
  const put = (names: string[], iso: string) => {
    addCardsToCase(user.id, s.id, saveImport(user.id, "generic", names.map((n) => imported({ name: n }))).cardIds);
    getDb().prepare("UPDATE show_cards SET added_at = ? WHERE show_vendor_id = ? AND card_id IN (SELECT id FROM cards WHERE name IN (SELECT value FROM json_each(?)))").run(iso, reg, JSON.stringify(names));
    getDb().prepare("UPDATE cards SET intent = 'for_sale' WHERE owner_id = ?").run(user.id);
  };
  put(Array.from({ length: 20 }, (_, i) => `${name} common ${i}`), base);
  for (const [n, iso] of Object.entries(more)) put([n], iso);
  const id = (n: string) => getCase(reg).find((c) => c.name === n)!.show_card_id;
  return { user, reg, put, id };
}
const fresh = (time = "15:00", who: User | null = null, s = show, day = D1) => cameIn(s, who?.id ?? null, at(time, day)).fresh.map((f) => f.card.name);
const since = (who: User, time = "15:00", day = D1) => [...cameIn(show, who.id, at(time, day)).since.values()];
/** Done with a table, at a time in the test's day. */
const done = (reg: number, iso: string) => {
  finishStop(fan.id, show.id, reg, iso);
  getDb().prepare("UPDATE walk_cards SET done_at = ? WHERE user_id = ? AND done_at IS NOT NULL").run(iso, fan.id);
};
const stamp = (who: User, vendorId: number, iso: string) =>
  getDb().prepare("INSERT INTO walk_cards (user_id, show_card_id, done_at) SELECT ?, MIN(sc.id), ? FROM show_cards sc JOIN show_vendors sv ON sv.id = sc.show_vendor_id WHERE sv.user_id = ?").run(who.id, iso, vendorId);

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org"); fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: D1, ends_on: D2, timezone: "UTC" });
  setShowHours(organizer.id, show.id, [{ opens: 9 * 60, closes: 18 * 60 }, { opens: 10 * 60, closes: 16 * 60 }]);
});

describe("new at a show", () => {
  it("is what was put in after the doors opened, newest first", () => {
    vendor("Pulls", "B07", { Lugia: at("13:00"), Mew: at("14:00") }, show, "");
    vendor("Slabs", "D21", { Onix: at("13:30"), Early: at("08:59") }, show, "");
    expect(fresh()).toEqual(["Mew", "Onix", "Lugia"]);
  });
  it("is nothing when the show is not on", () => {
    vendor("Pulls", "B07", { Lugia: at("13:00") });
    expect(fresh("15:00", null, show, "2027-01-15")).toEqual([]);
    expect(fresh("15:00", null, show, "2027-01-18")).toEqual([]);
  });
  it("is not a table that was set up late", () => {
    vendor("Late", "C01", {}, show, at("10:30"));
    expect(fresh()).toEqual([]);
  });
  it("is not a load that began before the doors", () => {
    const v = vendor("Pulls", "B07", {}, show, "");
    v.put(["A"], at("08:55")); v.put(["B"], at("09:03"));
    expect(fresh()).toEqual([]);
  });
  it("is not a card that moved from the box to the floor, was edited, or was imported again", () => {
    const v = vendor("Pulls", "B07", { Lugia: at("08:00") });
    setLocation(v.user.id, v.id("Lugia"), "behind_case");
    bulkUpdateCase(v.user.id, [v.id("Lugia")], { location: "on_floor" });
    getDb().prepare("UPDATE cards SET grade = '9' WHERE owner_id = ? AND name = 'Lugia'").run(v.user.id);
    const again = saveImport(v.user.id, "generic", [imported({ name: "Lugia" })]).cardIds;
    addCardsToCase(v.user.id, show.id, again);
    expect(fresh()).toEqual([]);
  });
  it("is not a card that was taken out and put back, and still the one that was new before", () => {
    const v = vendor("Pulls", "B07", { Lugia: at("08:00"), Mew: at("13:00") });
    for (const n of ["Lugia", "Mew"]) {
      const card = getCase(v.reg).find((c) => c.name === n)!;
      removeFromCase(v.user.id, card.show_card_id);
      addCardsToCase(v.user.id, show.id, [card.id]);
    }
    const times = getDb().prepare("SELECT c.name, sc.added_at AS at FROM show_cards sc JOIN cards c ON c.id = sc.card_id WHERE c.name IN ('Lugia', 'Mew') ORDER BY c.name").all();
    expect(times).toEqual([{ name: "Lugia", at: at("08:00") }, { name: "Mew", at: at("13:00") }]);
    expect(fresh()).toEqual(["Mew"]);
  });
  it("is not what is sold, on hold, not for sale or not there", () => {
    const v = vendor("Pulls", "B07", { Sold: at("13:00"), Held: at("13:20"), Kept: at("13:40"), Home: at("14:00"), Mew: at("14:20") });
    setStatus(v.user.id, v.id("Sold"), "sold");
    confirmReservation(v.user.id, requestReservation(fan.id, v.id("Held")).id);
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE name = 'Kept'").run();
    getDb().prepare("UPDATE show_cards SET location = 'off_site' WHERE id = ?").run(v.id("Home"));
    expect(fresh()).toEqual(["Mew"]);
  });
  it("is not at a table that was taken down, nor between two people who blocked each other, nor one’s own", () => {
    const a = vendor("Pulls", "B07", { Lugia: at("13:00") }), b = vendor("Slabs", "D21", { Mew: at("13:30") }), c = vendor("Vault", "A1", { Onix: at("14:00") });
    expect(fresh("15:00", c.user)).toEqual(["Mew", "Lugia"]);
    blockPerson(a.user.id, fan.id);
    expect(fresh("15:00", fan)).toEqual(["Onix", "Mew"]);
    getDb().prepare("UPDATE show_vendors SET removed_at = ? WHERE id = ?").run(at("14:30"), b.reg);
    updateRegistration(c.user.id, c.reg, { blurb: "Hello" });
    expect(fresh("15:00", fan)).toEqual(["Onix"]);
    expect(fresh()).toEqual(["Onix", "Lugia"]);
  });
  it("goes by the clock where the show is", () => {
    // 5 PM to 11 PM in Los Angeles is the next day in UTC.
    const west = createShow(organizer.id, { name: "West", starts_on: D1, ends_on: D1, timezone: "America/Los_Angeles" });
    setShowHours(organizer.id, west.id, [{ opens: 17 * 60, closes: 23 * 60 }]);
    vendor("Pulls", "B07", { Before: at("23:30"), Lugia: at("04:00", D2) }, west, "");
    expect(cameIn(west, null, at("05:00", D2)).fresh.map((f) => [f.card.name, f.today])).toEqual([["Lugia", true]]);
  });
  it("uses the doors of each day, and nine o’clock when nobody said", () => {
    const v = vendor("Pulls", "B07", { Sat: at("13:00"), Early: at("09:30", D2), Sun: at("11:00", D2) });
    expect(cameIn(show, null, at("12:00", D2)).fresh.map((f) => [f.card.name, f.today])).toEqual([["Sun", true], ["Sat", false]]);
    getDb().prepare("DELETE FROM show_hours").run();
    updateRegistration(v.user.id, v.reg, { blurb: "x" });
    expect(fresh("12:00", null, show, D2)).toEqual(["Sun", "Early", "Sat"]);
  });
});

describe("since somebody was at a table", () => {
  it("counts from when they were there last, and says when", () => {
    const v = vendor("Pulls", "B07", { Lugia: at("11:00"), Mew: at("13:00"), Onix: at("14:00") });
    expect(since(fan)).toEqual([]);
    stamp(fan, v.user.id, at("12:40"));
    expect(since(fan)).toEqual([{ show_vendor_id: v.reg, vendor_name: "Pulls", booth: "B07", when: "at 12:40 PM", cards: [v.id("Onix"), v.id("Mew")] }]);
    expect(since(makeUser("Else"))).toEqual([]);
    expect(since(v.user)).toEqual([]);
  });
  it("reaches back to another day of the show", () => {
    const v = vendor("Pulls", "B07", { Mew: at("13:00"), Sun: at("11:00", D2) });
    stamp(fan, v.user.id, at("12:40"));
    expect(since(fan, "12:00", D2)).toMatchObject([{ when: "yesterday", cards: [v.id("Sun"), v.id("Mew")] }]);
  });
  it("brings a stop back only for a card that fits, with the reason", () => {
    const v = vendor("Pulls", "B07", { Lugia: at("08:00") });
    createWant(fan.id, { query: "lugia" }); createWant(fan.id, { query: "mew" });
    done(v.reg, at("10:40"));
    v.put(["Onix"], at("12:00"));
    let walk = getWalk(fan.id, show.id, at("12:30"));
    expect(walk.stops).toEqual([]);
    expect(walk.done).toMatchObject([{ since: { when: "at 10:40 AM", cards: [v.id("Onix")] } }]);
    v.put(["Mew"], at("13:00"));
    walk = getWalk(fan.id, show.id, at("13:30"));
    expect(walk.stops).toMatchObject([{ since: { cards: [v.id("Mew"), v.id("Onix")] }, items: [{ cards: [{ name: "Mew" }] }] }]);
    expect(pocketMine(fan.id, show.slug, at("13:30"))!.stops[0].back).toBe("You were here at 10:40 AM. Since then: 2 new cards, one of them for you (Mew).");
    const now = whatNow(show, fan.id, {}, at("13:30"));
    expect(now.suggestions[0].text).toBe("Since you were at Pulls, booth B07, at 10:40 AM: 2 new cards, and one of them is the Mew on your list.");
    expect(now.has.fresh).toEqual({ today: 2, since: 2, tables: 1, at: "B07", mine: 1 });
    // Sold a few minutes later: nothing to go back for.
    setStatus(v.user.id, v.id("Mew"), "sold");
    walk = getWalk(fan.id, show.id, at("13:40"));
    expect([walk.stops, walk.done[0].since?.cards]).toEqual([[], [v.id("Onix")]]);
  });
  it("does not nag about a card at a table they have been back to", () => {
    const v = vendor("Pulls", "B07", { Mew: at("13:00") });
    stamp(fan, v.user.id, at("12:00"));
    createWant(fan.id, { query: "mew" });
    expect(getWalk(fan.id, show.id, at("13:30")).stops[0].since).toBeDefined();
    done(v.reg, at("13:35"));
    expect(getWalk(fan.id, show.id, at("13:40"))).toMatchObject({ stops: [], done: [{ since: undefined }] });
    expect(whatNow(show, fan.id, {}, at("13:40")).has.fresh).toMatchObject({ today: 1, since: 0 });
  });
});

describe("put it out", () => {
  const day = (n = 0) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  it("is offered for a card a vendor got at the show, and nothing goes out by itself", () => {
    const live = createShow(organizer.id, { name: "Now", starts_on: day(), ends_on: day(1), timezone: "UTC" });
    const them = vendor("Seller", "A1", { Lugia: "" }, live, ""), me = vendor("Buyer", "B2", {}, live, "");
    for (const who of [me.user, fan]) {
      them.put([`For ${who.name}`], "");
      const r = requestReservation(who.id, them.id(`For ${who.name}`));
      confirmReservation(them.user.id, r.id);
      completeReservation(them.user.id, r.id, "sold");
    }
    const [deal] = dealCards(me.user.id);
    expect(deal).toMatchObject({ card_id: null, place: { show_id: live.id, out: null } });
    expect(dealCards(fan.id)[0].place).toBeNull();
    const id = claimDeal(me.user.id, deal.deal).card_id;
    expect(getCase(me.reg).some((c) => c.id === id)).toBe(false);
    expect(putOutPlaces(me.user.id, [id]).cards.get(id)).toMatchObject({ out: null, pc: false, slug: live.slug });
    // Only for its owner.
    expect(putOutPlaces(them.user.id, [id]).cards.size).toBe(0);
    getDb().prepare("UPDATE cards SET intent = 'pc' WHERE id = ?").run(id);
    expect(putOutPlaces(me.user.id, [id]).cards.get(id)!.pc).toBe(true);
    addCardsToCase(me.user.id, live.id, [id], "behind_case");
    expect(dealCards(me.user.id)[0].place!.out).toBe("behind_case");
    setStatus(me.user.id, getCase(me.reg).find((c) => c.id === id)!.show_card_id, "sold");
    expect(putOutPlaces(me.user.id, [id]).cards.get(id)!.out).toBe("gone");
    expect(putOutPlaces(me.user.id, [id], [], `${day(3)}T12:00:00.000Z`).cards.size).toBe(0);
    getDb().prepare("UPDATE show_vendors SET removed_at = 'x' WHERE id = ?").run(me.reg);
    expect(putOutPlaces(me.user.id, [id]).cards.size).toBe(0);
  });
});
