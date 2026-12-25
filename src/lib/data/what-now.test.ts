import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { CardLocation, Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, answerBring, bulkUpdateCase, completeReservation, confirmReservation, createShow, createWant, finishStop, getCase, getRegistration, passWhatNow, proposeTrade, recordAsk, registerForShow,
  requestBring, requestReservation, saveImport, saveLastCall, setShowHours, setStatus, takeNumber, unpassWhatNow, whatNow, blockPerson, unblockPerson,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

let organizer: User, fan: User, show: Show;
const day = (n = 0) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
/** Today where the show is, which is on UTC to keep this readable. */
const at = (time: string) => `${day()}T${time}:00.000Z`;
type Item = string | [string, CardLocation];
function vendor(name: string, booth: string, items: Item[], s: Show = show) {
  const user = makeUser(name);
  registerForShow(user.id, s.id, booth);
  for (const c of items) {
    const [card, location] = typeof c === "string" ? [c, "on_floor" as const] : c;
    addCardsToCase(user.id, s.id, saveImport(user.id, "generic", [imported({ name: card })]).cardIds, location);
  }
  getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(user.id);
  // Put out long ago, unless a test says otherwise.
  const reg = getRegistration(user.id, s.id)!;
  getDb().prepare("UPDATE show_cards SET added_at = '' WHERE show_vendor_id = ?").run(reg.id);
  return { user, reg: reg.id, id: Object.fromEntries(getCase(reg.id).map((e) => [e.name, e.show_card_id])) as Record<string, number> };
}
const now = (who: User | null, time = "13:48", s = show) => whatNow(s, who?.id ?? null, {}, at(time));
const keys = (who: User | null, time?: string, s?: Show) => now(who, time, s).suggestions.map((x) => x.key);

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org");
  fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: day(), ends_on: day(1), timezone: "UTC" });
  setShowHours(organizer.id, show.id, [{ opens: 9 * 60, closes: 18 * 60 }, { opens: 10 * 60, closes: 16 * 60 }]);
});

describe("at a live show", () => {
  it("answers with the hold, the time given and the time it is", () => {
    const v = vendor("Vintage Vault", "A12", ["Gengar"]);
    confirmReservation(v.user.id, requestReservation(fan.id, v.id.Gengar, "", "today by 2pm").id);
    const [first] = now(fan).suggestions;
    expect(first).toMatchObject({ key: `hold:${v.id.Gengar}`, level: 2, href: `/shows/${show.slug}/cards/${v.id.Gengar}` });
    expect(first.text).toBe("Vintage Vault is holding your Gengar at booth A12. You said “today by 2pm” and it is 1:48 PM.");
  });
  it("names the table where their turn is close before a hold, with the hold after it", () => {
    const v = vendor("Vintage Vault", "A12", ["Gengar"]), s = vendor("Slabs", "D21", ["Lugia"]);
    confirmReservation(v.user.id, requestReservation(fan.id, v.id.Gengar, "", "today by 2pm").id);
    takeNumber(fan.id, s.reg, new Date(at("13:45")));
    const r = now(fan), [first, second] = r.suggestions;
    expect(first).toMatchObject({ key: expect.stringMatching(/^turn:\d+$/), href: `/shows/${show.slug}/walk` });
    expect(first.text).toMatch(/^Your turn is close at D21\. Go there first\..* After that: Gengar is held for you at booth A12\.$/);
    expect([second.key, r.turn]).toEqual([`hold:${v.id.Gengar}`, expect.stringMatching(/^\d+\.waiting$/)]);
    expect(now(null).turn).toBe("");
  });
  it("says one thing about one booth, and names the next booth when nothing presses", () => {
    vendor("Slabs", "D21", ["Lugia", "Lugia V"]);
    const b = vendor("Pulls", "B07", ["Mew"]);
    createWant(fan.id, { query: "lugia" });
    addToWalk(fan.id, b.id.Mew);
    const r = now(fan);
    expect(r.suggestions[0].text).toMatch(/^Nothing is urgent\. Your next booth is /);
    expect(r.suggestions.filter((s) => s.key.startsWith("stop:"))).toHaveLength(2);
    expect(r.has).toMatchObject({ booths: 2, loops: 0, splits: 0, called: 0 });
    expect(r.has.stops).toHaveLength(2);
    expect(r.suggestions[0].text).toContain(r.has.stops[0] === b.reg ? "Pulls" : "Slabs");
  });
  it("asks for no answer to a trade once a card from the table is gone", () => {
    const v = vendor("Pulls", "B07", ["Magikarp"]);
    const mine = saveImport(fan.id, "generic", [imported({ name: "Onix" })]).cardIds;
    getDb().prepare("UPDATE cards SET intent = 'for_trade' WHERE owner_id = ?").run(fan.id);
    const t = proposeTrade(fan.id, { attendeeCards: mine, vendorCards: [v.id.Magikarp] });
    expect(keys(v.user)).toContain(`trade:${t.id}`);
    setStatus(v.user.id, v.id.Magikarp, "sold");
    expect(keys(v.user)).not.toContain(`trade:${t.id}`);
  });
  it("speaks up for the only card on last call as the doors close, and says nothing false when there are two", () => {
    const v = vendor("Pulls", "B07", ["Lugia", "Pidgey"]);
    createWant(fan.id, { query: "lugia" });
    saveLastCall(v.user.id, show.id, [v.id.Lugia], at("17:20"));
    const [first] = now(fan, "17:40").suggestions;
    expect(first).toMatchObject({ key: `called:${v.id.Lugia}`, level: 2 });
    expect(first.text).toBe("The only card here for “lugia” is on last call at Pulls, booth B07. The doors close in 20 minutes.");
    vendor("Slabs", "D21", ["Lugia"]);
    expect(now(fan, "17:40").suggestions[0].text).toMatch(/^The Lugia on your list is on last call/);
  });
  it("notices a card that was just put out, but not a case that is being filled", () => {
    const v = vendor("Pulls", "B07", ["Lugia", "Pidgey"]);
    createWant(fan.id, { query: "lugia" });
    const put = (id: number, time: string) => getDb().prepare("UPDATE show_cards SET added_at = ? WHERE id = ?").run(at(time), id);
    put(v.id.Lugia, "13:28");
    expect(now(fan).suggestions[0].text).toBe("Pulls, booth B07, put out the Lugia on your list 20 minutes ago.");
    put(v.id.Pidgey, "13:00");
    expect(keys(fan)[0]).toBe(`stop:${v.reg}`);
  });
  it("tells them about a card a vendor brought for them until they have been there", () => {
    const v = vendor("Pulls", "B07", [["Lugia", "off_site"]]);
    requestBring(fan.id, v.id.Lugia);
    expect(keys(fan)).not.toContain(`brought:${v.id.Lugia}`);
    answerBring(v.id.Lugia, "coming");
    bulkUpdateCase(v.user.id, [v.id.Lugia], { location: "on_floor" });
    expect(keys(fan)).toContain(`brought:${v.id.Lugia}`);
    getDb().prepare("INSERT INTO walk_cards (user_id, show_card_id, done_at) VALUES (?, ?, ?)").run(fan.id, v.id.Lugia, at("12:00"));
    expect(keys(fan)).not.toContain(`brought:${v.id.Lugia}`);
  });
  it("moves on once a booth is done", () => {
    const v = vendor("Pulls", "B07", ["Lugia"]);
    createWant(fan.id, { query: "lugia" });
    expect(keys(fan)).toContain(`stop:${v.reg}`);
    finishStop(fan.id, show.id, v.reg, at("13:00"));
    expect(keys(fan)).not.toContain(`stop:${v.reg}`);
  });
  it("sends nobody to a booth when the doors are closed", () => {
    vendor("Pulls", "B07", ["Lugia"]);
    createWant(fan.id, { query: "lugia" });
    const r = now(fan, "19:00");
    expect(r.suggestions.map((s) => s.key)).toEqual(["closed"]);
    expect(r.suggestions[0].text).toBe("The doors are closed for today. They open again tomorrow at 10 AM, and your route will be here.");
  });
  it("has an answer for somebody whose list found nothing", () => {
    createWant(fan.id, { query: "lugia" });
    expect(keys(fan)).toEqual(["nothing"]);
  });
});

describe("answers somebody waits for", () => {
  it("asks each side only for its own answer", () => {
    const v = vendor("Pulls", "B07", ["Magikarp"]);
    const mine = saveImport(fan.id, "generic", [imported({ name: "Typhlosion" })]).cardIds;
    const t = proposeTrade(fan.id, { attendeeCards: mine, vendorCards: [v.id.Magikarp] });
    expect(keys(fan)).not.toContain(`trade:${t.id}`);
    const theirs = now(v.user).suggestions.find((s) => s.key === `trade:${t.id}`);
    expect(theirs?.text).toBe("Fan is waiting for your answer: their Typhlosion for your Magikarp.");
    expect(keys(organizer).concat(keys(makeUser("Else")))).not.toContain(`trade:${t.id}`);
  });
  it("counts the yeses of a trade that goes round, never says whose they are, and stops when it runs out", () => {
    const db = getDb(), [b, c] = [makeUser("Bea"), makeUser("Cy")];
    const loop = db.prepare("INSERT INTO loops (show_id, key, size, expires_at, created_at, updated_at) VALUES (?, '1', 3, ?, ?, ?)").run(show.id, at("20:00"), at("10:00"), at("10:00")).lastInsertRowid;
    const leg = (pos: number, from: User, to: User, title: string, answer: string) =>
      db.prepare("INSERT INTO loop_legs (loop_id, pos, giver_id, receiver_id, from_case, title, answer) VALUES (?, ?, ?, ?, 0, ?, ?)").run(loop, pos, from.id, to.id, title, answer);
    leg(0, fan, b, "Jolteon", "");
    leg(1, b, c, "Mew", "yes");
    leg(2, c, fan, "Ho-Oh V", "yes");
    const r = now(fan);
    expect(r.suggestions[0].text).toBe("Only your yes is missing on a three-way trade that gets you Ho-Oh V for your Jolteon.");
    expect(JSON.stringify(r)).not.toMatch(/Bea|Cy/);
    expect(r.has.loops).toBe(1);
    expect(keys(b)).not.toContain(`loop:${loop}`);
    expect(keys(fan, "20:01")).not.toContain(`loop:${loop}`);
  });
  it("tells a vendor how many wait for a hold, and nobody else", () => {
    const v = vendor("Pulls", "B07", ["Magikarp"]);
    requestReservation(fan.id, v.id.Magikarp, "", "");
    expect(now(v.user).suggestions[0]).toMatchObject({ key: "requests" });
    expect(now(v.user).suggestions[0].text).toMatch(/^1 person is waiting/);
    expect(keys(fan)).not.toContain("requests");
    expect(keys(organizer)).not.toContain("requests");
  });
});

describe("not now", () => {
  it("is remembered for that person at that show, and can be taken back", () => {
    const v = vendor("Pulls", "B07", ["Lugia"]);
    const other = makeUser("Other");
    for (const u of [fan, other]) createWant(u.id, { query: "lugia" });
    const key = `stop:${v.reg}`;
    passWhatNow(fan.id, show.id, key, 0, at("13:40"));
    expect(keys(fan)).not.toContain(key);
    expect(now(fan).passed).toBe(1);
    expect(keys(other)).toContain(key);
    expect(keys(fan, "14:41")).toContain(key);
    passWhatNow(fan.id, show.id, key, 0, at("13:40"));
    unpassWhatNow(other.id, show.id);
    expect(keys(fan)).not.toContain(key);
    unpassWhatNow(fan.id, show.id);
    expect(keys(fan)).toContain(key);
  });
  it("keeps nothing it cannot use, and throws away what is old", () => {
    const rows = () => (getDb().prepare("SELECT key FROM what_now_passed").all() as { key: string }[]).map((r) => r.key);
    for (const bad of ["", "x".repeat(61), "<b>", "a b"]) passWhatNow(fan.id, show.id, bad, 0, at("10:00"));
    passWhatNow(fan.id, 9999, "stop:1", 0, at("10:00"));
    expect(rows()).toEqual([]);
    passWhatNow(fan.id, show.id, "stop:1", 7, at("10:00"));
    passWhatNow(fan.id, show.id, "stop:2", Number.NaN, at("12:00"));
    expect(rows()).toEqual(["stop:2"]);
  });
});

describe("other people and other times", () => {
  it("has one line for a visitor who is not signed in, and nothing when there is nothing to show", () => {
    expect(now(null).suggestions).toEqual([]);
    vendor("Pulls", "B07", Array.from({ length: 40 }, (_, i) => `Card ${i}`));
    expect(keys(null)).toEqual(["warmup"]);
    expect(whatNow(show, null, { hasTaste: true }, at("13:00")).suggestions.map((s) => s.key)).toEqual(["taste"]);
    expect(keys(fan)[0]).toBe("warmup");
  });
  it("before the doors: what to pack, what to ask for, and the plan", () => {
    const next = createShow(organizer.id, { name: "Next Show", starts_on: day(5), ends_on: day(6), timezone: "UTC" });
    const v = vendor("Pulls", "B07", ["Magikarp", ["Rayquaza", "off_site"]], next);
    createWant(fan.id, { query: "rayquaza" });
    createWant(fan.id, { query: "magikarp" });
    const r = now(fan, "13:00", next);
    expect(r.suggestions.map((s) => s.key)).toEqual([`ask:${v.id.Rayquaza}`, "plan"]);
    expect(r.suggestions[0].text).toBe("Pulls has the Rayquaza on your list, but is leaving it at home. Ask before the show and it may come along.");
    blockPerson(fan.id, v.user.id); // whom they cannot ask
    expect(whatNow(next, fan.id).suggestions.map((s) => s.key)).not.toContain(`ask:${v.id.Rayquaza}`);
    unblockPerson(fan.id, v.user.id);
    requestBring(fan.id, v.id.Rayquaza);
    expect(keys(fan, "13:00", next)).toEqual(["plan"]);
    answerBring(v.id.Rayquaza, "coming");
    expect(keys(fan, "13:00", next)[0]).toBe(`coming:${v.id.Rayquaza}`);
  });
  it("afterwards: cards to add, the next show, and nothing that presses", () => {
    const v = vendor("Pulls", "B07", ["Magikarp"]);
    completeReservation(v.user.id, confirmReservation(v.user.id, requestReservation(fan.id, v.id.Magikarp, "", "").id).id, "sold");
    const next = createShow(organizer.id, { name: "Next Show", starts_on: day(5), ends_on: day(6), timezone: "UTC" });
    const later = `${day(3)}T12:00:00.000Z`;
    const r = whatNow(show, fan.id, {}, later);
    expect(r.suggestions.map((s) => s.key)).toEqual(["add", expect.stringMatching(/^day:\d{8}$/), "next", "over"]);
    expect(r.suggestions.every((s) => s.level === 0)).toBe(true);
    expect(r.suggestions[2].href).toBe(`/shows/${next.slug}`);
    expect(whatNow(show, null, {}, later).suggestions[0].key).toBe("next");
  });
  it("gives the organizer what the show is missing, and only the organizer", () => {
    expect(keys(organizer)).toEqual(expect.arrayContaining(["org:map", "org:sign"]));
    expect(keys(organizer)).not.toContain("org:hours");
    expect(keys(fan).filter((k) => k.startsWith("org:"))).toEqual([]);
  });
  it("of a show that is called off, only what waits for an answer", () => {
    const v = vendor("Pulls", "B07", ["Magikarp"]);
    requestReservation(fan.id, v.id.Magikarp, "", "");
    const off = { ...show, called_off: "2027-01-01T00:00:00.000Z" };
    expect(keys(organizer, "18:00", off)).toEqual([]);
    expect(keys(null, "18:00", off)).toEqual([]);
    expect(keys(v.user, "18:00", off)).toEqual(["requests"]);
  });
  it("on the evening before, the organizer hears of the sign and the slips, not of another invitation", () => {
    const s = createShow(organizer.id, { name: "Hall Show", starts_on: day(1), ends_on: day(1), timezone: "UTC", table_count: 60 });
    vendor("Pulls", "B07", ["Mew"], s);
    const week = createShow(organizer.id, { name: "Later Show", starts_on: day(7), ends_on: day(7), timezone: "UTC", table_count: 60 });
    expect(keys(organizer, "18:00", week)[0]).toBe("org:invite");
    const r = now(organizer, "18:00", s).suggestions;
    expect(r.map((x) => x.key).slice(0, 2)).toEqual(["org:sign", "org:slips"]);
    expect(r[0].text).toContain("Your doors open tomorrow.");
  });
  it("on the day after, it sends the organizer to what people looked for, if enough of them did", () => {
    const later = `${day(3)}T12:00:00.000Z`, first = () => whatNow(show, organizer.id, {}, later).suggestions.map((x) => x.key);
    expect(first()).not.toContain("org:looked");
    for (const visit of ["a", "b", "c"]) recordAsk({ showId: show.id, visit: visit.repeat(32), q: "mewtwo", literal: false }, new Date(at("12:00")));
    expect(first()[0]).toBe("org:looked");
    expect(whatNow(show, fan.id, {}, later).suggestions.map((x) => x.key)).not.toContain("org:looked");
  });
  it("names a card once when a booth has it raw and in a slab", () => {
    vendor("Pulls", "B07", ["Lugia", "Lugia"]);
    createWant(fan.id, { query: "lugia" });
    expect(now(fan).suggestions.find((x) => x.key.startsWith("stop:"))!.text).toContain("Pulls: the Lugia.");
  });
});
