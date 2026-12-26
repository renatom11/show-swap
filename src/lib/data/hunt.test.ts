// Friends who share a hall: what they learn about each other, that every table is somebody's, and that nothing is left when one goes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { clockText } from "@/lib/clock";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import {
  HUNT_LINK_OFF, answerMeeting, updateRegistration, addCardsToCase, addMissingList, addToWalk, answerHunt, blockPerson, bulkUpdateCase, createShow, createWant, deleteWant, finishStop, getCase, getHunt, getRegistration, getWalk, goMyself, huntMeeting, huntNote, huntOnWalk, huntSets, isOwnHunt, joinHunt, leaveHunt,
  listNotifications, peekHunt, registerForShow, reopenStop, replyHunt, requestReservation, restartWalk, saveImport, saveShowMap, setHuntLink, setHuntMeeting, setHuntSolo, setWalkHere, shareHuntWants, skipStop, startHunt, stopSet, sweepHunts, tapAway, tickSlot,
} from ".";
import { buyIt, tickedBy, unbuyIt } from "./bought";
import { deleteAccount } from "./leave-account";
import { minuteAt, reasonsAt } from "./walk";
import { freshDb, imported, makeUser, numberComesAgain } from "./testkit";

const ZONE = "America/Detroit";
let organizer: User, casey: User, sam: User, riley: User;
let show: Show;
const at = new Date(`${showToday(ZONE)}T16:00:00Z`);
const min = (n: number) => new Date(at.getTime() + n * 60_000);

function vendor(name: string, booth: string, cards: string[]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  for (const c of cards) addCardsToCase(user.id, show.id, saveImport(user.id, "generic", [imported({ name: c })]).cardIds, "on_floor");
  getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(user.id);
  const reg = getRegistration(user.id, show.id)!;
  return { user, at: reg.id, id: Object.fromEntries(getCase(reg.id).map((e) => [e.name, e.show_card_id])) as Record<string, number> };
}
const want = (u: User, query: string) => createWant(u.id, { query }).id;
const wantsOf = (u: User) => (getDb().prepare("SELECT id FROM wants WHERE user_id = ?").all(u.id) as { id: number }[]).map((r) => r.id);
/** All in one group, everything shared. */
function together(...people: User[]): string {
  const [first, ...rest] = people;
  startHunt(first.id, show.id, { name: first.name, wants: wantsOf(first) }, at);
  const code = getHunt(first.id, show.id, at)!.code!;
  for (const p of rest) joinHunt(p.id, show.id, code, { name: p.name, wants: wantsOf(p) }, at);
  return code;
}
const stops = (u: User, when: Date = at) => getWalk(u.id, show.id, when).stops;
const booths = (u: User, when: Date = at) => stops(u, when).map((s) => s.booth).sort();
const rows = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const plan = () => (getDb().prepare("SELECT plan FROM hunt_groups").get() as { plan: string }).plan;
/** Whoever has this table on their walk as something to look at for a friend. */
const helperAt = (v: number, among: User[], when: Date = at) => among.find((u) => stops(u, when).some((s) => s.show_vendor_id === v && s.items.some((i) => i.reason === "friend")));

// What the code writes down is timed by the real clock: in the first hours after midnight that is long before `at`, and a walk counts as left behind.
afterEach(() => { vi.useRealTimers(); });
beforeEach(() => {
  vi.useFakeTimers({ now: at, toFake: ["Date"] });
  freshDb();
  organizer = makeUser("Org"); casey = makeUser("Casey"); sam = makeUser("Sam"); riley = makeUser("Riley");
  show = createShow(organizer.id, { name: "Big Show", starts_on: showToday(ZONE), ends_on: showToday(ZONE), timezone: ZONE });
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }, { kind: "food", x: 10, y: 12, w: 3, h: 1 }] }));
});

/** Six tables, each with an Umbreon and a Lugia. Casey wants the one, Sam the other. */
function six() {
  const v = ["A1", "A6", "B11", "D3", "E9", "F2"].map((b, i) => vendor(`Vendor ${i}`, b, ["Umbreon", "Lugia"]));
  want(casey, "umbreon"); want(sam, "lugia");
  return v;
}

describe("one hall between friends", () => {
  it("has every table on exactly one walk, and everybody walks less", () => {
    const v = six();
    expect([stops(casey).length, stops(sam).length]).toEqual([6, 6]);
    together(casey, sam);
    const [a, b] = [booths(casey), booths(sam)];
    expect([...a, ...b].sort()).toEqual(["A1", "A6", "B11", "D3", "E9", "F2"]);
    expect([a.length, b.length]).toEqual([3, 3]);
    expect(getHunt(casey.id, show.id, at)!.count).toEqual({ all: 6, mine: 3, alone: 6, only: 0 });
    const items = stops(casey)[0].items;
    expect(items.map((i) => i.reason).sort()).toEqual(["friend", "want"]);
    expect(items.find((i) => i.reason === "friend")!.ask).toBe("Sam is looking for this Lugia. Have a look for them.");
    expect(items.find((i) => i.reason === "friend")!.title).toBe("For Sam: Lugia");
    void v;
  });
  it("goes to a table in person for a hold, a card picked by hand, a want kept private, and when they say so", () => {
    const v = six();
    requestReservation(casey.id, v[0].id.Umbreon);
    addToWalk(casey.id, v[1].id.Umbreon);
    const secret = vendor("Quiet", "C5", ["Snorlax", "Lugia"]);
    const hidden = want(casey, "snorlax");
    startHunt(casey.id, show.id, { name: "Casey", wants: wantsOf(casey).filter((w) => w !== hidden) }, at);
    joinHunt(sam.id, show.id, getHunt(casey.id, show.id, at)!.code!, { name: "Sam", wants: wantsOf(sam) }, at);
    for (const b of ["A1", "A6", "C5"]) expect(booths(casey)).toContain(b);
    const other = getHunt(casey.id, show.id, at)!.elsewhere[0];
    goMyself(casey.id, show.id, other.show_vendor_id, true, at);
    expect(booths(casey)).toContain(other.booth);
    expect(getHunt(casey.id, show.id, at)!.self.map((t) => t.booth)).toEqual([other.booth]);
    goMyself(casey.id, show.id, other.show_vendor_id, false, at);
    expect(getHunt(casey.id, show.id, at)!.self).toEqual([]);
    // None of the reasons is told to Sam.
    const seen = JSON.stringify([getHunt(sam.id, show.id, at), getWalk(sam.id, show.id, at), huntOnWalk(sam.id, show.id, at)]).toLowerCase();
    expect(seen).not.toContain("snorlax");
    expect(getHunt(sam.id, show.id, at)!.others).toEqual([{ name: "Casey", next: null, wants: ["umbreon"] }]);
    void secret;
  });
  it("is shared fairly also with a friend who looks for nothing, and names the friend when there is one", () => {
    ["A1", "A6", "B11", "F12"].forEach((b, i) => vendor(`Vendor ${i}`, b, ["Umbreon"]));
    want(casey, "umbreon");
    together(casey, sam);
    expect([booths(casey).length, booths(sam).length]).toEqual([2, 2]);
    // Whoever is done at a table keeps it, and a table stays with the one it was given to.
    const [mine, yours] = [booths(casey), booths(sam)], first = stops(sam)[0];
    finishStop(sam.id, show.id, first.show_vendor_id, min(1));
    expect(booths(casey, min(2)).filter((b) => !mine.includes(b) && b !== first.booth)).toEqual([]);
    expect(booths(sam, min(2)).every((b) => yours.includes(b))).toBe(true);
    // Sam goes on alone for a while: everything is Casey's, and theirs again afterwards. The news says who goes there.
    setHuntSolo(sam.id, show.id, true, min(3));
    setWalkHere(casey.id, show.id, "", min(4));
    getDb().prepare("UPDATE walks SET updated_at = ?").run(min(4).toISOString());
    setHuntSolo(sam.id, show.id, false, min(5));
    expect(huntOnWalk(casey.id, show.id, min(5))!.news).toMatch(/off your walk: Sam goes there\.$/);
  });
  it("puts their own walk back, and shares again", () => {
    six();
    const alone = booths(casey);
    together(casey, sam);
    setHuntSolo(casey.id, show.id, true, at);
    expect(booths(casey)).toEqual(alone);
    expect(booths(sam)).toHaveLength(6);
    expect(stops(sam).flatMap((s) => s.items).some((i) => i.friends)).toBe(false);
    setHuntSolo(casey.id, show.id, false, at);
    expect(booths(casey).length + booths(sam).length).toBe(6);
  });
  it("changes nothing for anybody without a group", () => {
    six();
    const before = JSON.stringify(getWalk(riley.id, show.id, at));
    together(casey, sam);
    expect(JSON.stringify(getWalk(riley.id, show.id, at))).toBe(before);
    expect([getHunt(riley.id, show.id, at), huntNote(riley.id, show.id, at), huntOnWalk(riley.id, show.id, at)]).toEqual([null, null, null]);
  });
});

describe("answers", () => {
  /** A table Casey wants a card from and Sam goes to. */
  function sent() {
    const v = six();
    together(casey, sam);
    const t = v.find((x) => helperAt(x.at, [sam]) === sam)!;
    return { v, t, card: t.id.Umbreon };
  }
  it("reach the friend, who asks for a hold in their own name", () => {
    const { t, card } = sent();
    answerHunt(sam.id, show.id, card, "good", at);
    expect(stops(sam).find((s) => s.show_vendor_id === t.at)!.items.find((i) => i.reason === "friend")!.friends).toEqual({ names: ["Casey"], says: "good", coming: [] });
    expect(getHunt(casey.id, show.id, at)!.waiting).toMatchObject([{ by: "Sam", says: "good", title: "Umbreon" }]);
    expect(huntNote(casey.id, show.id, at)).toEqual({ others: ["Sam"], waiting: 1 });
    expect(huntNote(sam.id, show.id, at)!.waiting).toBe(0);
    expect(booths(casey)).not.toContain(getRegistration(t.user.id, show.id)!.booth);
    replyHunt(casey.id, show.id, card, "hold", at);
    replyHunt(casey.id, show.id, card, "hold", at);
    expect(getDb().prepare("SELECT requester_id, status, note FROM reservations").all()).toEqual([{ requester_id: casey.id, status: "pending", note: "" }]);
    expect(huntNote(casey.id, show.id, at)!.waiting).toBe(0);
    // It is theirs to pick up now. Sam reads nothing about the hold.
    expect(booths(casey)).toContain(getRegistration(t.user.id, show.id)!.booth);
    expect(JSON.stringify([getHunt(sam.id, show.id, at), getWalk(sam.id, show.id, at)])).not.toMatch(/hold|held/i);
  });
  it("coming puts the table on their walk and tells the one who looked, a pass takes the card off", () => {
    const { v, t, card } = sent();
    const other = v.find((x) => x !== t && helperAt(x.at, [sam]) === sam)!;
    answerHunt(sam.id, show.id, card, "good", at);
    replyHunt(casey.id, show.id, card, "coming", at);
    expect(stops(casey).some((s) => s.show_vendor_id === t.at)).toBe(true);
    expect(stops(sam).find((s) => s.show_vendor_id === t.at)!.items.find((i) => i.friends)!.friends!.coming).toEqual(["Casey"]);
    answerHunt(sam.id, show.id, other.id.Umbreon, "poor", at);
    replyHunt(casey.id, show.id, other.id.Umbreon, "pass", at);
    expect(stops(casey).some((s) => s.show_vendor_id === other.at)).toBe(false);
    finishStop(sam.id, show.id, other.at, at);
    expect(stops(casey).some((s) => s.show_vendor_id === other.at)).toBe(false);
  });
  it("a double tap writes nothing, the latest of two answers counts and is asked about again", () => {
    const { card } = sent();
    joinHunt(riley.id, show.id, getHunt(casey.id, show.id, at)!.code!, { name: "Riley", wants: [] }, at);
    answerHunt(sam.id, show.id, card, "good", at);
    const first = getDb().prepare("SELECT * FROM hunt_looks").all();
    answerHunt(sam.id, show.id, card, "good", min(1));
    answerHunt(riley.id, show.id, card, "good", min(1));
    expect(getDb().prepare("SELECT * FROM hunt_looks").all()).toEqual(first);
    replyHunt(casey.id, show.id, card, "coming", min(2));
    answerHunt(riley.id, show.id, card, "gone", min(3));
    expect(rows("hunt_looks")).toBe(1);
    expect(getHunt(casey.id, show.id, min(3))!.waiting).toMatchObject([{ by: "Riley", says: "gone" }]);
    expect(() => replyHunt(casey.id, show.id, card, "hold", min(4))).toThrow("gone");
    replyHunt(casey.id, show.id, card, "pass", min(4));
    expect(getHunt(casey.id, show.id, min(4))!.waiting).toEqual([]);
  });
  it("one look serves two friends who want the same card, and each answers for themselves", () => {
    const { card } = sent();
    want(riley, "umbreon");
    joinHunt(riley.id, show.id, getHunt(casey.id, show.id, at)!.code!, { name: "Riley", wants: wantsOf(riley) }, at);
    answerHunt(sam.id, show.id, card, "good", at);
    for (const u of [casey, riley]) expect(huntNote(u.id, show.id, at)!.waiting).toBe(1);
    replyHunt(casey.id, show.id, card, "pass", at);
    expect(huntNote(riley.id, show.id, at)!.waiting).toBe(1);
  });
  it("only for cards friends share, by people in the group, about what is there", () => {
    const { v, t, card } = sent();
    expect(() => answerHunt(riley.id, show.id, card, "good", at)).toThrow("not in a group");
    expect(() => answerHunt(casey.id, show.id, card, "good", at)).toThrow("not looking for that card");
    expect(() => replyHunt(sam.id, show.id, card, "coming", at)).toThrow("not here any more");
    expect(() => answerHunt(sam.id, show.id, card, "nice" as never, at)).toThrow("three answers");
    shareHuntWants(casey.id, show.id, [], at);
    expect(() => answerHunt(sam.id, show.id, card, "good", at)).toThrow("not looking for that card");
    void v; void t;
  });
  it("that a friend forgot do not bring the table back by themselves: whoever wants the card is told, and goes if they say so", () => {
    const { t } = sent(), booth = getRegistration(t.user.id, show.id)!.booth;
    setWalkHere(casey.id, show.id, "", at);
    getDb().prepare("UPDATE walks SET updated_at = ?").run(min(-1).toISOString());
    finishStop(sam.id, show.id, t.at, at);
    expect(stops(casey, min(1)).some((s) => s.show_vendor_id === t.at)).toBe(false);
    expect(getHunt(casey.id, show.id, min(1))!.quiet).toEqual([{ show_vendor_id: t.at, booth, vendor_name: t.user.name, cards: ["Umbreon"] }]);
    expect(huntOnWalk(casey.id, show.id, min(1))!.quiet).toEqual([booth]);
    expect(getHunt(sam.id, show.id, min(1))!.quiet).toEqual([]);
    goMyself(casey.id, show.id, t.at, true, min(1));
    expect(stops(casey, min(1)).some((s) => s.show_vendor_id === t.at)).toBe(true);
    expect(getHunt(casey.id, show.id, min(1))!).toMatchObject({ quiet: [], self: [{ booth }] });
    goMyself(casey.id, show.id, t.at, false, min(1));
    expect(getHunt(casey.id, show.id, min(1))!.quiet).toHaveLength(1);
    // A card that is put out there afterwards is a new one: nobody has been asked about it.
    addCardsToCase(t.user.id, show.id, saveImport(t.user.id, "generic", [imported({ name: "Umbreon", dedupe_key: "another" })]).cardIds, "on_floor");
    getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(t.user.id);
    expect(stops(casey, min(1)).some((s) => s.show_vendor_id === t.at)).toBe(true);
    // "Done here" taken back: they can still say something.
    reopenStop(sam.id, show.id, t.at, min(2));
    restartWalk(sam.id, show.id);
    expect((getDb().prepare("SELECT been || quiet AS been FROM hunt_people WHERE user_id = ?").get(sam.id) as { been: string }).been).toBe("[][]");
  });
  it("a card put out after a friend was at the table is for whoever wants it to see, and they are told why", () => {
    const { t } = sent();
    setWalkHere(casey.id, show.id, "", at);
    getDb().prepare("UPDATE walks SET updated_at = ?").run(min(-1).toISOString());
    answerHunt(sam.id, show.id, t.id.Umbreon, "gone", at);
    finishStop(sam.id, show.id, t.at, at);
    expect(booths(casey, min(1))).toHaveLength(3);
    addCardsToCase(t.user.id, show.id, saveImport(t.user.id, "generic", [imported({ name: "Umbreon", dedupe_key: "another" })]).cardIds, "on_floor");
    getDb().prepare("UPDATE cards SET intent = 'sale_or_trade' WHERE owner_id = ?").run(t.user.id);
    expect(booths(casey, min(1))).toHaveLength(4);
    expect(huntOnWalk(casey.id, show.id, min(1))!.news).toMatch(/^One of you was there and could not look for you\. .+ is yours now\.$/);
  });
  it("a sold card is no longer asked about", () => {
    const { t, card } = sent();
    answerHunt(sam.id, show.id, card, "good", at);
    bulkUpdateCase(t.user.id, [card], { status: "sold" });
    expect(getHunt(casey.id, show.id, at)!.waiting).toEqual([]);
  });
});

describe("when something changes", () => {
  it("a friend who leaves gives their tables back, and takes everything they said along", () => {
    six();
    together(casey, sam, riley);
    const card = stops(sam).flatMap((s) => s.items).find((i) => i.reason === "friend")!.cards[0].show_card_id;
    answerHunt(sam.id, show.id, card, "good", at);
    for (const u of [casey, riley]) setWalkHere(u.id, show.id, "", at);
    getDb().prepare("UPDATE walks SET updated_at = ?").run(min(-1).toISOString());
    leaveHunt(sam.id, show.id);
    leaveHunt(sam.id, show.id);
    expect(rows("hunt_looks")).toBe(0);
    expect(rows("hunt_people")).toBe(2);
    expect(booths(sam)).toHaveLength(6);
    expect([...booths(casey), ...booths(riley)].sort()).toEqual(["A1", "A6", "B11", "D3", "E9", "F2"]);
    expect([huntOnWalk(casey.id, show.id, at)!.news, huntOnWalk(riley.id, show.id, at)!.news].some((n) => n?.startsWith("Somebody left the group."))).toBe(true);
    leaveHunt(casey.id, show.id); leaveHunt(riley.id, show.id);
    expect(rows("hunt_groups")).toBe(0);
  });
  it("nobody who is on their way is sent somewhere else", () => {
    six();
    together(casey, sam, riley);
    for (const u of [casey, sam, riley]) setWalkHere(u.id, show.id, "", at);
    const next = () => [casey, riley].map((u) => stops(u, min(1))[0].booth);
    const before = next();
    leaveHunt(sam.id, show.id);
    expect(next()).toEqual(before);
    // A vendor who goes away changes the rest of the plan, not the way of somebody who walks to another table.
    const taken = stops(casey, min(2)).at(-1)!;
    const who = getDb().prepare("SELECT user_id AS id FROM show_vendors WHERE id = ?").get(taken.show_vendor_id) as { id: number };
    tapAway(who.id, show.id, { op: "away", minutes: 20, tap: "tap-number-1", ageMs: 0 }, min(2));
    expect(next()).toEqual(before);
    expect([...booths(casey, min(3)), ...booths(riley, min(3))].sort()).toHaveLength(6);
  });
  it("somebody who falls behind keeps the table they walk to and loses others", () => {
    const more = ["A3", "B2", "B7", "C4", "C9", "E1", "F8", "F11"].map((b, i) => vendor(`More ${i}`, b, ["Umbreon", "Lugia"]));
    six();
    together(casey, sam);
    setWalkHere(casey.id, show.id, "", at); setWalkHere(sam.id, show.id, "", at);
    getDb().prepare("UPDATE walks SET updated_at = ?").run(at.toISOString());
    const n = booths(casey).length, first = stops(casey)[0].booth;
    // Sam goes on, Casey is still at the first table an hour later.
    getDb().prepare("UPDATE walks SET updated_at = ? WHERE user_id = ?").run(min(58).toISOString(), sam.id);
    const later = min(60);
    expect(booths(casey, later).length).toBeLessThan(n);
    expect(booths(casey, later)).toContain(first);
    expect(booths(casey, later).length + booths(sam, later).length).toBe(14);
    expect(huntOnWalk(sam.id, show.id, later)!.news).toMatch(/^The tables were split again, so that you are done together\./);
    void more;
  });
  it("is settled: looking again, or from the other phone, writes nothing", () => {
    six();
    together(casey, sam, riley);
    for (const u of [casey, sam, riley]) getWalk(u.id, show.id, at);
    const before = plan(), changes = getDb().prepare("SELECT total_changes() AS n");
    const n = (changes.get() as { n: number }).n;
    for (const u of [riley, casey, sam]) { getWalk(u.id, show.id, min(1)); getHunt(u.id, show.id, min(1)); huntOnWalk(u.id, show.id, min(1)); huntNote(u.id, show.id, min(1)); }
    expect((changes.get() as { n: number }).n).toBe(n);
    expect(plan()).toBe(before);
  });
  it("a whole walk ends with every table seen once", () => {
    six();
    together(casey, sam);
    const visited: string[] = [];
    for (let i = 0; i < 20; i++) {
      for (const u of [casey, sam]) {
        const [stop] = stops(u, min(i * 6));
        if (!stop) continue;
        if (i === 1 && u === casey && stops(u, min(i * 6)).length > 1) { skipStop(u.id, show.id, stop.show_vendor_id, min(i * 6)); continue; }
        for (const item of stop.items) if (item.friends && item.friends.says === null) answerHunt(u.id, show.id, item.cards[0].show_card_id, "poor", min(i * 6));
        finishStop(u.id, show.id, stop.show_vendor_id, min(i * 6));
        visited.push(stop.booth);
      }
    }
    expect(visited.sort()).toEqual(["A1", "A6", "B11", "D3", "E9", "F2"]);
    for (const u of [casey, sam]) expect(getHunt(u.id, show.id, min(130))!.count).toEqual({ all: 0, mine: 0, alone: 0, only: 0 });
    expect(huntNote(casey.id, show.id, min(130))!.waiting + huntNote(sam.id, show.id, min(130))!.waiting).toBe(6);
  });
});

describe("the link", () => {
  it("shows first names and nothing else, and says the same whenever it does not work", () => {
    six();
    startHunt(casey.id, show.id, { name: "Casey Collector", wants: wantsOf(casey) }, at);
    startHunt(casey.id, show.id, { name: "Again", wants: [] }, at);
    expect(rows("hunt_groups")).toBe(1);
    const code = getHunt(casey.id, show.id, at)!.code!;
    expect(peekHunt(sam.id, show.id, code, at)).toEqual(["Casey"]);
    const no = (u: User, c = code) => { expect(peekHunt(u.id, show.id, c, at)).toBeNull(); expect(() => joinHunt(u.id, show.id, c, { name: u.name, wants: [] }, at)).toThrow(HUNT_LINK_OFF); };
    no(sam, "AAAAAAAAAAAAAAAA"); no(sam, "' OR 1=1 --");
    // Blocked, whichever of the two did it.
    blockPerson(casey.id, sam.id); no(sam);
    blockPerson(riley.id, casey.id); no(riley);
    const more = ["Ana", "Bo", "Cy", "Di"].map((n) => makeUser(n)), late = makeUser("Late");
    more.forEach((u) => { joinHunt(u.id, show.id, code, { name: u.name, wants: [] }, at); joinHunt(u.id, show.id, code, { name: u.name, wants: [] }, at); });
    expect(rows("hunt_people")).toBe(5);
    expect(getHunt(casey.id, show.id, at)).toMatchObject({ code: null, full: true });
    no(late);
    leaveHunt(more[3].id, show.id);
    expect(peekHunt(late.id, show.id, code, at)).toHaveLength(4);
    setHuntLink(casey.id, show.id, false, at); no(late);
    setHuntLink(casey.id, show.id, true, at); no(late);
    expect(peekHunt(late.id, show.id, getHunt(casey.id, show.id, at)!.code!, at)).toHaveLength(4);
    const over = new Date(at.getTime() + 3 * 86_400_000);
    expect(peekHunt(late.id, show.id, getHunt(casey.id, show.id, at)!.code!, over)).toBeNull();
    expect(getHunt(casey.id, show.id, over)).toBeNull();
    sweepHunts(new Date(at.getTime() + 5 * 86_400_000));
    expect([rows("hunt_groups"), rows("hunt_people"), rows("hunt_looks")]).toEqual([0, 0, 0]);
  });
  it("takes one group for each person and show, and two different names", () => {
    const code = together(casey, sam);
    expect(() => joinHunt(riley.id, show.id, code, { name: " sam ", wants: [] }, at)).toThrow("goes by that name");
    expect(() => joinHunt(riley.id, show.id, code, { name: "  ", wants: [] }, at)).toThrow("first name");
  });
  it("a friend's link moves them out of another group: an empty one without a word, one with people only after a yes to that", () => {
    const code = together(casey, sam), mia = makeUser("Mia"), join = (more = {}) => joinHunt(riley.id, show.id, code, { name: "Riley", wants: [], ...more }, at), names = () => getHunt(riley.id, show.id, at)!.others.map((o) => o.name);
    startHunt(riley.id, show.id, { name: "Riley", wants: [] }, at);
    const old = getHunt(riley.id, show.id, at)!.code!;
    expect([isOwnHunt(riley.id, show.id, old), isOwnHunt(riley.id, show.id, code), peekHunt(riley.id, show.id, code, at)]).toEqual([true, false, ["Casey", "Sam"]]);
    joinHunt(mia.id, show.id, old, { name: "Mia", wants: [] }, at);
    expect(() => join()).toThrow("already in a group");
    // What does not work out leaves everything as it was.
    expect(() => join({ leave: true, name: " sam " })).toThrow("goes by that name");
    expect(names()).toEqual(["Mia"]);
    join({ leave: true });
    expect(names()).toEqual(["Casey", "Sam"]);
    expect(getHunt(mia.id, show.id, at)!.others).toEqual([]);
    leaveHunt(riley.id, show.id);
    startHunt(riley.id, show.id, { name: "Riley", wants: [] }, at);
    const groups = () => (getDb().prepare("SELECT COUNT(*) AS n FROM hunt_groups").get() as { n: number }).n, before = groups();
    join();
    expect([names(), groups()]).toEqual([["Casey", "Sam"], before - 1]);
  });
  it("a block, a pause and a deleted account end it for the one who does it, without a word to the others", () => {
    six();
    together(casey, sam, riley);
    blockPerson(sam.id, casey.id);
    expect(getHunt(sam.id, show.id, at)).toBeNull();
    expect(getHunt(casey.id, show.id, at)!.others.map((o) => o.name)).toEqual(["Riley"]);
    expect([casey, sam, riley].flatMap((u) => listNotifications(u.id))).toEqual([]);
  });
});

describe("what the others may know", () => {
  it("shares the ticked wants only, never somebody else's, and not what is written later", () => {
    six();
    const mine = want(casey, "charizard"), sams = wantsOf(sam);
    startHunt(casey.id, show.id, { name: "Casey", wants: [mine, ...sams] }, at);
    joinHunt(riley.id, show.id, getHunt(casey.id, show.id, at)!.code!, { name: "Riley", wants: [] }, at);
    want(casey, "a birthday present");
    expect(getHunt(riley.id, show.id, at)!.others[0].wants).toEqual(["charizard"]);
    expect(getHunt(casey.id, show.id, at)!.me.wants.map((w) => [w.query, w.shared])).toEqual([["a birthday present", false], ["charizard", true], ["umbreon", false]]);
  });
  it("does not share a new want that gets the number of a deleted one", () => {
    const old = want(casey, "umbreon");
    together(casey, sam);
    deleteWant(casey.id, old);
    numberComesAgain("wants");
    expect(want(casey, "a birthday present")).toBe(old);
    expect(getHunt(sam.id, show.id, at)!.others[0].wants).toEqual([]);
  });
  it("asks again about an answer that was taken back and given anew", () => {
    const t = vendor("One", "A1", ["Umbreon"]);
    want(casey, "umbreon");
    together(casey, sam);
    answerHunt(sam.id, show.id, t.id.Umbreon, "good", at);
    replyHunt(casey.id, show.id, t.id.Umbreon, "pass", at);
    answerHunt(sam.id, show.id, t.id.Umbreon, null, at);
    answerHunt(sam.id, show.id, t.id.Umbreon, "good", min(1));
    expect(huntNote(casey.id, show.id, min(1))!.waiting).toBe(1);
  });
  it("shows the next stop only once they have tapped something", () => {
    six();
    together(casey, sam);
    getWalk(sam.id, show.id, at);
    expect(getHunt(casey.id, show.id, at)!.others[0].next).toBeNull();
    const next = setWalkHere(sam.id, show.id, "", at).stops[0];
    expect(getHunt(casey.id, show.id, at)!.others[0].next).toEqual({ show_vendor_id: next.show_vendor_id, booth: next.booth, vendor_name: next.vendor_name });
  });
  it("tells the vendor nothing: a friend's card is no reason of mine at the table", () => {
    six();
    together(casey, sam);
    const stop = stops(sam).find((s) => s.items.some((i) => i.reason === "friend"))!;
    expect(reasonsAt(sam.id, stop.show_vendor_id, show, at).map((r) => r.entry.name)).toEqual(["Lugia"]);
  });
  it("meets at a place on the map, today", () => {
    together(casey, sam);
    setHuntMeeting(sam.id, show.id, { where: "food", minute: 13 * 60 }, at);
    expect(huntOnWalk(casey.id, show.id, at)!.meeting).toBe("Meet at the food court at 1:00 PM");
    expect(() => setHuntMeeting(sam.id, show.id, { where: "stage", minute: 60 }, at)).toThrow("on the map");
    expect(() => setHuntMeeting(sam.id, show.id, { where: "constructor", minute: 60 }, at)).toThrow("on the map");
    expect(() => setHuntMeeting(sam.id, show.id, { where: "food", minute: 1.5 }, at)).toThrow("Give a time");
    setHuntMeeting(casey.id, show.id, null, at);
    expect(getHunt(sam.id, show.id, at)!.meeting).toBeNull();
  });
  it("tells the others where they meet, once for each change, and nobody else", () => {
    together(casey, sam);
    const alerts = (u: User) => listNotifications(u.id).filter((n) => n.kind === "meet"), says = (u: User, when = at) => huntMeeting(u.id, show, when);
    expect(says(casey)).toEqual({ with: true, text: "", time: "", line: "" });
    setHuntMeeting(sam.id, show.id, { where: "food", minute: 13 * 60 }, at);
    setHuntMeeting(sam.id, show.id, { where: "food", minute: 13 * 60 }, at);
    expect(alerts(casey)).toMatchObject([{ href: `/shows/${show.slug}/together`, read_at: null }]);
    expect(alerts(casey)[0].text).toMatch(/^Sam: Meet at the food court at 1:00 PM\. /);
    expect([alerts(sam), alerts(riley)]).toEqual([[], []]);
    const said = { with: true, text: "Meet at the food court at 1:00 PM", time: "1:00 PM" };
    expect([says(casey), says(sam)]).toEqual([{ ...said, line: "Meet at the food court at 1:00 PM. Tap to answer." }, { ...said, line: "Meet at the food court at 1:00 PM. Casey: no answer yet." }]);
    expect(says(riley)).toEqual({ with: false, text: "", time: "", line: "" });
    // A change takes the place of what was said before.
    setHuntMeeting(sam.id, show.id, { where: "food", minute: 13 * 60 + 30 }, at);
    expect(alerts(casey).map((n) => n.text)).toEqual([expect.stringContaining("at 1:30 PM")]);
    setHuntMeeting(casey.id, show.id, null, at);
    expect([alerts(casey), alerts(sam).map((n) => n.text)]).toEqual([[], [expect.stringMatching(/called it off: Meet at the food court at 1:30 PM/)]]);
    expect(says(sam).text).toBe("");
  });
  it("meets at a booth now, on the map or not, for half an hour, and keeps the number that was said", () => {
    const b12 = vendor("Moves", "B11", []);
    together(casey, sam);
    const clock = clockText(minuteAt(show, at)), text = (when = at) => huntMeeting(casey.id, show, when).text, set = (booth: string) => setHuntMeeting(sam.id, show.id, { where: "booth", booth, in: 0 }, at);
    set(" booth b11 ");
    expect(text()).toBe(`Meet at booth B11 now, said at ${clock}`);
    updateRegistration(b12.user.id, b12.at, { booth: "D3" });
    expect([text(), text(min(30)) !== "", text(min(31))]).toEqual([`Meet at booth B11 now, said at ${clock}`, true, ""]);
    set("Z99");
    expect(text()).toBe(`Meet at booth Z99 now, said at ${clock}`);
    for (const no of ["", "  ", "by the big stairs", "<b>1</b>", "B12B12B12B12B12"]) expect(() => set(no), no).toThrow("number of the booth");
    setHuntMeeting(sam.id, show.id, { where: "food", in: 15 }, at);
    expect(text()).toBe(`Meet at the food court at ${clockText(minuteAt(show, min(15)))}`);
    for (const n of [-1, 1.5, 61, NaN]) expect(() => setHuntMeeting(sam.id, show.id, { where: "food", in: n }, at)).toThrow("Give a time");
  });
  it("has “On my way” and “Later” from the others, each with its time, for the group and nobody else", () => {
    together(casey, sam, riley);
    setHuntMeeting(sam.id, show.id, { where: "booth", booth: "B12", in: 0 }, at);
    const of = (u: User, when = min(5)) => getHunt(u.id, show.id, when)!.meeting!, key = of(casey).key, t = (n: number) => clockText(minuteAt(show, min(n)));
    const alerts = () => (getDb().prepare("SELECT COUNT(*) AS n FROM notifications").get() as { n: number }).n, was = alerts();
    expect(of(sam)).toMatchObject({ by: null, asked: true, mine: null, answers: ["Casey: no answer yet", "Riley: no answer yet"] });
    // Who has not answered is told to whoever asked alone.
    expect(of(casey)).toMatchObject({ by: "Sam", asked: false, mine: null, answers: [] });
    answerMeeting(casey.id, show.id, key, "way", min(4));
    answerMeeting(casey.id, show.id, key, "way", min(5));
    expect(of(sam).answers).toEqual([`Casey: on my way, ${t(4)}`, "Riley: no answer yet"]);
    expect(of(casey).mine).toEqual({ says: "way", text: `You: on my way, ${t(4)}` });
    expect(of(riley).answers).toEqual([`Casey: on my way, ${t(4)}`]);
    expect(huntMeeting(sam.id, show, min(5)).line).toBe(`Meet at booth B12 now, said at ${t(0)}. Casey: on my way, ${t(4)}. Riley: no answer yet.`);
    expect(huntMeeting(casey.id, show, min(5)).line).toBe(`Meet at booth B12 now, said at ${t(0)}.`);
    answerMeeting(casey.id, show.id, key, "later", min(5));
    expect(of(sam).answers[0]).toBe(`Casey: later, ${t(5)}`);
    // No alert for an answer, and whoever asked has none to give.
    expect(alerts()).toBe(was);
    answerMeeting(sam.id, show.id, key, "way", min(5));
    expect(of(sam).asked).toBe(true);
    const stranger = makeUser("Stranger");
    expect(() => answerMeeting(stranger.id, show.id, key, "way", min(5))).toThrow("not in a group");
    expect([getHunt(stranger.id, show.id, min(5)), huntMeeting(stranger.id, show, min(5)).line]).toEqual([null, ""]);
    expect(() => answerMeeting(casey.id, show.id, key, "seen" as never, min(5))).toThrow("one of the two");
    // Another place asks everybody again, and an answer to the one before does not count for it.
    setHuntMeeting(casey.id, show.id, { where: "food", in: 15 }, min(6));
    expect(of(casey, min(6)).answers).toEqual(["Sam: no answer yet", "Riley: no answer yet"]);
    expect(() => answerMeeting(sam.id, show.id, key, "way", min(6))).toThrow("has changed");
    setHuntMeeting(casey.id, show.id, null, min(7));
    expect(() => answerMeeting(sam.id, show.id, key, "way", min(7))).toThrow("called off");
  });
  it("loses the answers with whoever leaves or deletes their account, and all of it with the group", () => {
    together(casey, sam, riley);
    setHuntMeeting(sam.id, show.id, { where: "booth", booth: "B12", in: 0 }, at);
    const of = (u: User) => getHunt(u.id, show.id, at)!.meeting!;
    for (const u of [casey, riley]) answerMeeting(u.id, show.id, of(u).key, "way", at);
    deleteAccount(casey.id, "password1");
    expect(of(sam).answers).toEqual([expect.stringMatching(/^Riley: on my way/)]);
    leaveHunt(sam.id, show.id);
    expect(of(riley)).toMatchObject({ by: null, asked: false, answers: [] });
    leaveHunt(riley.id, show.id);
    expect(["hunt_groups", "hunt_people"].map((t) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n)).toEqual([0, 0]);
  });
  it("forgets a meeting when its time has passed", () => {
    together(casey, sam);
    const clock = minuteAt(show, at);
    setHuntMeeting(sam.id, show.id, { where: "food", minute: clock + 10 }, at);
    expect([min(10), min(11)].map((t) => [huntMeeting(casey.id, show, t).text !== "", huntOnWalk(casey.id, show.id, t)!.meeting !== null, getHunt(casey.id, show.id, t)!.meeting !== null])).toEqual([[true, true, true], [false, false, false]]);
    expect(() => setHuntMeeting(sam.id, show.id, { where: "food", minute: clock - 1 }, at)).toThrow("passed already");
  });
});

describe("missing numbers of a set", () => {
  /** Casey builds the 151 of these numbers, and tables have some of them. */
  function builds(numbers: string, tables: [string, string[]][]) {
    const set = addMissingList(casey.id, { name: "151", numbers });
    const at = tables.map(([booth, cards]) => {
      const user = makeUser(`Table ${booth}`);
      registerForShow(user.id, show.id, booth);
      const ids = saveImport(user.id, "generic", cards.map((n) => imported({ name: `Card ${n}`, set_name: "151", card_number: `${n}/165`, dedupe_key: `${booth}-${n}` }))).cardIds;
      addCardsToCase(user.id, show.id, ids, "on_floor");
      return { user, at: getRegistration(user.id, show.id)!.id };
    });
    return { set, at };
  }
  const start = (sets?: Record<string, string[] | "all">) => {
    startHunt(casey.id, show.id, { name: "Casey", wants: [], sets }, at);
    joinHunt(sam.id, show.id, getHunt(casey.id, show.id, at)!.code!, { name: "Sam", wants: [] }, at);
  };
  const all = () => [...stops(casey), ...stops(sam)].flatMap((s) => s.items.map((i) => i.cards[0].name)).sort();

  it("one that was bought is off the list, off the friend's walk and off the tables that are left, and Undo brings it back", () => {
    const { set, at: tables } = builds("6, 9", [["A1", ["9"]], ["F2", ["9"]], ["D3", ["6"]]]);
    start({ [set.id]: "all" });
    const missing = () => huntSets(casey.id).flatMap((s) => s.missing.map((m) => m.slot)), left = () => getHunt(sam.id, show.id, at)!.count.all;
    const card = getCase(tables[0].at)[0].show_card_id, own = rows("cards"), before = all();
    expect([missing(), before, left()]).toEqual([["6", "9"], ["Card 6", "Card 9", "Card 9"], 3]);
    buyIt(casey.id, card, { tap: "buynine00001" }, at);
    expect([missing(), all(), left()]).toEqual([["6"], ["Card 6"], 1]);
    expect(tickedBy(casey.id, show.id)).toEqual({ "buynine00001": "#9 is off your missing list for 151" });
    expect(rows("cards")).toBe(own);
    // A second copy, and the first taken back: they still have one.
    buyIt(casey.id, card, { tap: "buynine00002" }, at);
    unbuyIt(casey.id, "buynine00001");
    expect([missing(), all()]).toEqual([["6"], ["Card 6"]]);
    unbuyIt(casey.id, "buynine00002");
    expect([missing(), all(), left()]).toEqual([["6", "9"], before, 3]);
    // For somebody else: Casey still needs it.
    const tom = createWant(casey.id, { query: "Charizard", note: "For Tom" }).id;
    buyIt(casey.id, card, { tap: "buynine00003", wantId: tom }, at);
    expect(missing()).toEqual(["6", "9"]);
    unbuyIt(casey.id, "buynine00003");
    // One they had ticked themselves stays ticked.
    tickSlot(casey.id, set.id, "9", true);
    buyIt(casey.id, card, { tap: "buynine00004" }, at);
    unbuyIt(casey.id, "buynine00004");
    expect(missing()).toEqual(["6"]);
  });
  it("shares the ticked ones, keeps the others to themselves, and somebody looks for each", () => {
    const { set } = builds("6, 9, 150, 151", [["A1", ["6", "9"]], ["F2", ["150"]], ["D3", ["25"]]]);
    // Theirs to look at before anything is shared.
    expect(huntSets(casey.id)).toMatchObject([{ id: set.id, name: "151", missing: [{ slot: "6" }, { slot: "9" }, { slot: "150" }, { slot: "151" }] }]);
    expect([stops(casey), stops(sam)]).toEqual([[], []]);
    start({ [set.id]: ["6", "150", "25"] });
    expect(getHunt(sam.id, show.id, at)!.others).toEqual([{ name: "Casey", next: null, wants: [], sets: [{ name: "151", count: 2, numbers: "6, 150" }] }]);
    expect(all()).toEqual(["Card 150", "Card 6"]);
    expect(JSON.stringify([getHunt(sam.id, show.id, at), getWalk(sam.id, show.id, at)])).not.toContain("Card 9");
    expect(getHunt(casey.id, show.id, at)!.me.sets[0].missing.filter((m) => m.shared).map((m) => m.slot)).toEqual(["6", "150"]);
    const own = stops(casey).flatMap((s) => s.items), theirs = stops(sam).flatMap((s) => s.items);
    expect(own.map((i) => i.reason)).toEqual(["call"]);
    expect(own[0].ask).toMatch(/Fills #(6|150) in your 151\./);
    expect(theirs[0]).toMatchObject({ reason: "friend", friends: { names: ["Casey"] } });
    // What a friend finds is told, and a number they have by now is looked for no more.
    const card = theirs[0].cards[0].show_card_id;
    answerHunt(sam.id, show.id, card, "good", at);
    expect(getHunt(casey.id, show.id, at)!.waiting.map((w) => w.entry.show_card_id)).toEqual([card]);
    replyHunt(casey.id, show.id, card, "coming", at);
    // That table is Casey's now, and the other one is for Sam to see to.
    expect(stops(casey).flatMap((s) => s.items.map((i) => i.cards[0].show_card_id))).toEqual([card]);
    expect(stops(sam).flatMap((s) => s.items).filter((i) => !i.friends?.says)).toHaveLength(1);
    tickSlot(casey.id, set.id, "6", true);
    expect(getHunt(sam.id, show.id, at)!.others[0].sets).toEqual([{ name: "151", count: 1, numbers: "150" }]);
  });
  it("shares nothing that was not ticked, and stops when they say so or stop building", () => {
    const { set } = builds("6, 9", [["A1", ["6", "9"]]]);
    start();
    expect(getHunt(sam.id, show.id, at)!.others[0]).not.toHaveProperty("sets");
    expect(all()).toEqual([]);
    shareHuntWants(casey.id, show.id, [], at, { [set.id]: "all" });
    expect(all()).toEqual(["Card 6", "Card 9"]);
    shareHuntWants(casey.id, show.id, [], at, {});
    expect(all()).toEqual([]);
    shareHuntWants(casey.id, show.id, [], at, { [set.id]: "all" });
    shareHuntWants(casey.id, show.id, [], at); // wants alone: the numbers stay
    expect(all()).toHaveLength(2);
    // Somebody else's set, or one of nobody's.
    shareHuntWants(sam.id, show.id, [], at, { [set.id]: "all", 99: "all" });
    expect(getHunt(casey.id, show.id, at)!.others[0]).not.toHaveProperty("sets");
    stopSet(casey.id, set.id);
    addMissingList(casey.id, { name: "151", numbers: "6, 9" });
    expect(getHunt(sam.id, show.id, at)!.others[0]).not.toHaveProperty("sets");
    expect(all()).toEqual([]);
  });
  it("is one line for a friend, and one copy at each table, however many are missing", () => {
    const { set } = builds("1-150", [["A1", ["6", "9", "10"]]]);
    start({ [set.id]: "all" });
    expect(getHunt(sam.id, show.id, at)!.others[0].sets).toEqual([{ name: "151", count: 150, numbers: "1-150" }]);
    expect(all()).toHaveLength(3);
  });
});
