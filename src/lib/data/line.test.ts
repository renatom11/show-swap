import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import type { Show, User } from "@/lib/types";
import type { Told } from "@/lib/line/words";
import { keepMinutes, turnSays } from "@/lib/line/words";
import {
  addCardsToCase, answerLine, blockPerson, callNumber, createShow, getCase, giveNumber, getRegistration, helpAct, helpingNow, joinHelp, leaveShow, lineAt, listNotifications, myHelp, myLine, numberCame, openHelp, registerForShow, saveImport,
  saveShowMap, sayLineCard, setNumbers, setShowHours, setStatus, setWalkHere, sweepLines, tableLine, takeBackNumber, takeNumber, tapAway, turnAhead,
} from ".";
import { endOpen } from "./ending";
import { demoLineAt, leavingLine } from "./line";
import { freshDb, imported, makeUser } from "./testkit";

// A Saturday, four hours behind UTC.
const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const go = (clock: string, day = 1) => { vi.setSystemTime(T(clock, day)); };
const later = (min: number) => { vi.setSystemTime(Date.now() + min * 60_000); };
let organizer: User, casey: User, dana: User, eli: User, fay: User, show: Show, vault: ReturnType<typeof vendor>, n = 0;

function vendor(name: string, booth: string, cards: string[] = ["Gengar", "Lugia"]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  addCardsToCase(user.id, show.id, saveImport(user.id, "generic", cards.map((c) => imported({ name: c }))).cardIds);
  const at = getRegistration(user.id, show.id)!.id;
  return { user, at, id: Object.fromEntries(getCase(at).map((e) => [e.name, e.show_card_id])) as Record<string, number> };
}
const take = (u: User, at = vault.at) => takeNumber(u.id, at);
const mine = (u: User, at = vault.at) => myLine(u.id, show).numbers.find((x) => x.table === at);
const say = (u: User, what: Told, at = vault.at) => answerLine(u.id, mine(u, at)!.id, what);
const line = () => tableLine(vault.at, show);
const free = (number = line()!.next, more: { tap?: string; ageMs?: number } = {}) => callNumber(vault.user.id, show.id, { n: number, tap: `t${n++}`, ageMs: 0, ...more });
const alerts = (u: User) => listNotifications(u.id).filter((x) => x.kind === "line").map((x) => x.text);
const people = (count: number) => Array.from({ length: count }, (_, i) => { const u = makeUser(`P${i}x${n++}`); take(u); return u; });
const called = () => (getDb().prepare("SELECT number FROM line_places WHERE called_at <> '' ORDER BY number").all() as { number: number }[]).map((r) => r.number);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb();
  [organizer, casey, dana, eli, fay] = ["Org", "Casey", "Dana", "Eli", "Fay"].map((x) => makeUser(x));
  show = createShow(organizer.id, { name: "Big Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(organizer.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);
  vault = vendor("Vault", "A3");
});
afterEach(() => { vi.useRealTimers(); });

describe("a number", () => {
  it("goes up by one, says how many are before, and is the same one on a second phone", () => {
    take(casey); take(dana); take(casey);
    expect([mine(casey), mine(dana)]).toMatchObject([{ number: 1, before: 0, state: "waiting" }, { number: 2, before: 1, untried: true }]);
    expect(line()).toMatchObject({ waiting: 2, next: 1, called: [] });
  });
  it("comes before the walk once it is next or called, with the way there", () => {
    saveShowMap(organizer.id, show.id, addRows({ ...EMPTY_MAP, cols: 14, rows: 14 }, { from: "A", to: "D", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" }));
    expect(turnAhead(casey.id, show, "D1")).toBeNull();
    take(dana); take(casey);
    expect(turnAhead(casey.id, show, "D1")).toBeNull();
    const far = turnAhead(dana.id, show, "D1")!, at = turnAhead(dana.id, show, "A3")!;
    expect(far).toMatchObject({ n: { number: 1 }, there: false, spot: "A3" });
    expect(far.steps[0]).toMatch(/^Facing D1, /);
    expect(turnSays(far.n, false).title).toBe("Your turn is close at A3. Go there first");
    expect(at).toMatchObject({ there: true, steps: [] });
    later(1); free(1);
    const called = turnAhead(dana.id, show, "D1")!;
    expect(turnSays(called.n, called.there)).toEqual({ title: "It is your turn at A3. Go there first", text: `Number 1. Your place is kept until ${called.n.until}.` });
    expect(turnAhead(casey.id, show, "D1")!.n.number).toBe(2);
  });
  it("leaves nothing behind at a table where nobody takes one", () => {
    lineAt(casey.id, show, vault.user && getRegistration(vault.user.id, show.id)!);
    expect(line()).toBeNull();
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM table_lines").get()).toEqual({ n: 0 });
  });
  it("is called, kept, answered and done", () => {
    take(casey); later(3); free(1);
    expect(mine(casey)).toMatchObject({ state: "called", until: "1:08 PM", coming: false, map: "" });
    expect(alerts(casey)).toEqual(["It is your turn at Vault (booth A3). Show number 1. Your place is kept until 1:08 PM."]);
    later(4); say(casey, "coming");
    expect(mine(casey)).toMatchObject({ coming: true, until: "1:10 PM" });
    // Once only.
    later(2); say(casey, "coming");
    expect(mine(casey)?.until).toBe("1:10 PM");
    expect(line()).toMatchObject({ called: [{ n: 1, coming: true, until: "1:10 PM" }] });
    say(casey, "done"); expect(mine(casey)).toBeUndefined();
    expect(line()).toBeNull();
  });
  it("is kept longer for somebody who is far away, when they said lately where they are", () => {
    expect([null, 10, 400, 5000].map(keepMinutes)).toEqual([5, 5, 9, 10]);
    const m = addRows({ ...EMPTY_MAP, cols: 60, rows: 40 }, { from: "A", to: "L", perRow: 50, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
    saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 39, w: 1, h: 1 }] }));
    setWalkHere(casey.id, show.id, "L50");
    take(casey); take(dana); free(1); later(1); free(2);
    expect(mine(casey)!.until_ms - Date.parse(T("13:00").toISOString())).toBeGreaterThan(5 * 60_000);
    expect(mine(casey)!.way.length).toBeGreaterThan(0);
    expect(mine(dana)!.until_ms - Date.now()).toBe(5 * 60_000);
    // Half an hour later nobody knows where they are.
    const eve = makeUser("Eve"); setWalkHere(eve.id, show.id, "L50"); later(31); take(eve); free();
    expect(mine(eve)!.until_ms - Date.now()).toBe(5 * 60_000);
    expect(mine(eve)!.way).toEqual([]);
  });
  it("says a wait only once there is a pace to go by", () => {
    const [, , , d, e] = people(5);
    free(1); expect(mine(e)?.about).toBe(0);
    later(6); free(2); later(6); free(3);
    expect(mine(d)?.about).toBe(10);
    expect(mine(e)?.about).toBe(15);
  });
});

describe("missing the call", () => {
  it("passes over, tells them in the same alert, and lets them back near the front once", () => {
    take(casey); const [a, b, c] = people(3); free(1); later(5);
    expect(mine(casey)).toMatchObject({ state: "passed", back: true });
    expect(line()).toMatchObject({ waiting: 3, next: 2, called: [], missed: { n: 1, left: false } });
    expect(alerts(casey)).toHaveLength(1);
    expect(alerts(casey)[0]).toMatch(/Been there\? Then all is well\. Missed it\?/);
    say(casey, "again");
    expect([a, casey, b, c].map((u) => mine(u)?.before)).toEqual([0, 1, 2, 3]);
    expect(mine(casey)).toMatchObject({ number: 1, state: "waiting" });
    free(); later(1); free();
    expect(alerts(casey)[0]).toMatch(/^It is your turn/);
    expect(alerts(casey)).toHaveLength(2);
    later(6);
    expect(mine(casey)).toMatchObject({ state: "passed", back: false });
    expect(() => say(casey, "again")).toThrow(/can’t be had back/);
  });
  it("puts two who come back one behind the other", () => {
    const [a, b, c, d] = people(4); free(1); free(2, { ageMs: -1 }); later(1); free(2); later(6);
    say(a, "again"); say(b, "again");
    expect([c, a, b, d].map((u) => mine(u)?.before)).toEqual([0, 1, 2, 3]);
  });
  it("is over after half an hour, and coming late says so", () => {
    take(casey); free(1); const { id } = mine(casey)!; later(6);
    expect(() => answerLine(casey.id, id, "coming")).toThrow(/near the front/);
    later(31);
    expect(mine(casey)).toBeUndefined();
    expect(() => answerLine(casey.id, id, "again")).toThrow(/new one/);
  });
  it("lets the next one up when somebody says no right after the call", () => {
    take(casey); take(dana); take(eli); free(1); later(1); say(casey, "leave");
    expect(mine(dana)?.state).toBe("called");
    expect(line()).toMatchObject({ waiting: 1, next: 3, missed: { n: 1, left: true }, called: [{ n: 2 }] });
    // Later on the vendor talks to somebody else.
    later(5); free(3); later(4.5); say(eli, "leave"); expect(called()).toEqual([1, 2, 3]);
  });
  it("does not call for a number that was given up while waiting", () => {
    take(casey); take(dana); say(casey, "leave");
    expect(called()).toEqual([]);
    expect(line()).toMatchObject({ waiting: 1, next: 2 });
  });
  it("gives a number back that was given up by accident, in the same place, for a few minutes", () => {
    take(casey); take(dana); take(eli);
    const id = mine(casey)!.id;
    say(casey, "leave");
    expect(mine(dana)).toMatchObject({ before: 0 });
    later(2); answerLine(casey.id, id, "back"); answerLine(casey.id, id, "back");
    expect([mine(casey), mine(dana), mine(eli)]).toMatchObject([{ number: 1, before: 0, state: "waiting" }, { number: 2, before: 1 }, { number: 3, before: 2 }]);
    say(casey, "leave"); later(6);
    expect(() => answerLine(casey.id, id, "back")).toThrow(/new one/);
    // Nobody has two at one table, and no one else has a say in it.
    take(casey); expect(mine(casey)!.number).toBe(4);
    expect(() => answerLine(casey.id, id, "back")).toThrow();
    expect(() => answerLine(dana.id, id, "back")).toThrow();
  });
  it("gives a called number back once, as the next one, and takes nothing from whoever was called for it", () => {
    take(casey); take(dana); free(1); later(1);
    const id = mine(casey)!.id;
    say(casey, "leave");
    expect(mine(dana)?.state).toBe("called");
    answerLine(casey.id, id, "back");
    expect([mine(casey)?.state, mine(casey)?.before, mine(dana)?.state]).toEqual(["waiting", 0, "called"]);
    later(5); expect(line()!.next).toBe(1); free(); expect(mine(casey)?.state).toBe("called");
    say(casey, "leave");
    expect(() => answerLine(casey.id, id, "back")).toThrow(/new one/);
  });
  it("gives none back at a table that stopped calling, or to somebody it is closed to", () => {
    take(casey); const id = mine(casey)!.id; say(casey, "leave");
    setNumbers(vault.user.id, show.id, false);
    expect(() => answerLine(casey.id, id, "back")).toThrow();
    setNumbers(vault.user.id, show.id, true); blockPerson(vault.user.id, casey.id);
    expect(() => answerLine(casey.id, id, "back")).toThrow();
  });
});

describe("two people pressing at once", () => {
  it("gives two visitors two numbers, and one visitor one", () => {
    for (const u of [casey, dana, casey, eli, dana]) take(u);
    expect(getDb().prepare("SELECT number FROM line_places ORDER BY id").all()).toEqual([{ number: 1 }, { number: 2 }, { number: 3 }]);
  });
  it("calls one person for one free moment", () => {
    people(4); later(1);
    free(1); free(1); free(1, { tap: "other phone" });
    expect(called()).toEqual([1]);
    // The same movement of the thumb, after the screen has moved on.
    later(0.01); free(2); expect(called()).toEqual([1]);
    later(1); free(2, { tap: "x" }); later(1); free(3, { tap: "x" });
    expect(called()).toEqual([1, 2]);
  });
  it("calls nobody for a tap that was made before the last call, or that waited for too long", () => {
    people(4); later(10); free(1); later(1);
    free(2, { ageMs: 2 * 60_000 }); expect(called()).toEqual([1]);
    later(9); expect(() => free(2, { ageMs: 5 * 60_000 })).toThrow(/no signal for 5 minutes.*nobody was called/);
    expect(called()).toEqual([1]);
    // A short gap in the signal is no trouble.
    free(2, { ageMs: 60_000 }); expect(called()).toEqual([1, 2]);
  });
  it("calls the one who is first now, when the number on the screen has just gone", () => {
    const [a] = people(3); later(1); say(a, "leave"); free(1);
    expect(called()).toEqual([2]);
  });
});

describe("nobody calls", () => {
  it("tells the people who wait, and ends by itself for the day", () => {
    people(4); free(1); later(1);
    take(casey); later(20);
    expect(mine(casey)).toMatchObject({ quiet: 21 });
    expect(line()?.quiet).toBe(21);
    later(24);
    expect(mine(casey)).toMatchObject({ state: "over" });
    expect(alerts(casey)[0]).toMatch(/^Nobody was called at Vault \(booth A3\) for a long time/);
    expect(() => take(dana)).toThrow(/gives no numbers today/);
    expect(line()).toMatchObject({ off: "quiet", waiting: 0, undo: false });
    setNumbers(vault.user.id, show.id, true); take(dana);
    expect(mine(dana)?.state).toBe("waiting");
  });
  it("does so sooner where nobody at the table has called anybody yet", () => {
    take(casey); later(10); expect(mine(casey)?.quiet).toBe(10);
    later(20); expect(mine(casey)?.state).toBe("over");
  });
  it("rings the vendor once a day, for the first number", () => {
    people(3); expect(alerts(vault.user)).toHaveLength(1);
    go("13:00", 2); people(2); expect(alerts(vault.user)).toHaveLength(2);
  });
});

describe("the vendor", () => {
  it("says no with one tap, and can take it back at once", () => {
    take(casey); take(dana); later(1); setNumbers(vault.user.id, show.id, false);
    expect(mine(casey)).toMatchObject({ state: "over", why: "Vault (booth A3) gives no more numbers today. You can still walk up to the table." });
    expect(line()).toMatchObject({ off: "vendor", undo: true });
    expect(() => take(eli)).toThrow(/no numbers today/);
    later(2); setNumbers(vault.user.id, show.id, true);
    expect([mine(casey), mine(dana)]).toMatchObject([{ number: 1, state: "waiting" }, { number: 2, before: 1 }]);
    setNumbers(vault.user.id, show.id, false); later(6); setNumbers(vault.user.id, show.id, true);
    expect(line()).toBeNull();
    // Said before anybody took one, it counts for the day and not for the next.
    setNumbers(vault.user.id, show.id, false); go("13:00", 2); take(casey);
    expect(mine(casey)?.number).toBe(1);
  });
  it("ends a break by calling, and a helper does not", () => {
    people(3); tapAway(vault.user.id, show.id, { op: "away", minutes: 10, tap: "a", ageMs: 0 }); later(2);
    callNumber(vault.user.id, show.id, { n: 1, tap: "h", ageMs: 0 }, new Date(), true);
    expect(mine(makeUser("Z"))).toBeUndefined();
    expect(getDb().prepare("SELECT ended_at FROM booth_breaks").get()).toEqual({ ended_at: null });
    later(1); free(2);
    expect(getDb().prepare("SELECT ended_by FROM booth_breaks").get()).toEqual({ ended_by: "tap" });
  });
  it("sees numbers and a card somebody chose to say, never who", () => {
    take(casey); sayLineCard(casey.id, mine(casey)!.id, vault.id.Lugia);
    expect(line()).toMatchObject({ next: 1, card: "Lugia" });
    expect(JSON.stringify(line())).not.toMatch(/Casey|user/);
    free(1); expect(line()?.called[0]).toMatchObject({ n: 1, card: "Lugia" });
    expect(alerts(vault.user)).toHaveLength(1);
    expect(alerts(vault.user)[0]).not.toMatch(/Casey/);
    sayLineCard(casey.id, mine(casey)!.id, 0); expect(line()?.called[0].card).toBe("");
    const other = vendor("Other", "B1");
    expect(() => sayLineCard(casey.id, mine(casey)!.id, other.id.Gengar)).toThrow(/not in the case/);
    expect(() => sayLineCard(dana.id, mine(casey)!.id, vault.id.Lugia)).toThrow(/not there/);
  });
  it("can say that a number is here, for this table only", () => {
    take(casey); free(1); const other = vendor("Other", "B1");
    numberCame(other.user.id, show.id, 1); expect(mine(casey)?.state).toBe("called");
    numberCame(vault.user.id, show.id, 1); expect(mine(casey)).toBeUndefined();
    expect(() => callNumber(casey.id, show.id, { n: 1, tap: "", ageMs: 0 })).toThrow(/not a vendor/);
  });
  it("can leave the calling to a helper, who takes no number there", () => {
    openHelp(vault.user.id, show.id); joinHelp(eli.id, show.id, myHelp(vault.user.id, show.id)!.code!.code);
    const help = myHelp(vault.user.id, show.id)!.helpers[0].id;
    expect(() => take(eli)).toThrow(/You help/);
    take(casey); take(dana);
    expect(helpingNow(eli.id, show.id).line).toMatchObject({ waiting: 2, next: 1 });
    expect(helpingNow(dana.id, show.id).line).toBeNull();
    const act = (say: string, ref: number) => helpAct(eli.id, { help, act: "line", ref, say, sure: false, tap: `h${n++}`, ageMs: 0 });
    act("free", 1); free(1); expect(called()).toEqual([1]);
    act("came", 1); expect(mine(casey)).toBeUndefined();
    expect(() => helpAct(dana.id, { help, act: "line", ref: 2, say: "free", sure: false, tap: "z", ageMs: 0 })).toThrow();
  });
});

describe("somebody without a phone", () => {
  const give = (tap = `f${n++}`) => giveNumber(vault.user.id, show.id, tap);
  const back = (k: number) => takeBackNumber(vault.user.id, show.id, k);
  const stop = (how: boolean | "last") => setNumbers(vault.user.id, show.id, how);
  const seen = () => lineAt(null, show, getRegistration(vault.user.id, show.id)!);
  it("stands in the same line: app, table, app are 1, 2 and 3, called in that order", () => {
    take(casey); expect(give()).toBe(2); take(dana);
    expect(mine(dana)).toMatchObject({ number: 3, before: 2 });
    expect(line()).toMatchObject({ waiting: 3, next: 1, feet: [2] });
    expect(seen().word).toBe("3 are waiting");
    later(1); free(1); later(1); expect(line()).toMatchObject({ next: 2, waiting: 2 }); expect(mine(dana)?.before).toBe(1);
    free(2); expect(line()).toMatchObject({ next: 3, waiting: 1, called: [{ n: 1 }, { n: 2, until: "1:07 PM", card: "" }] });
    expect(mine(dana)?.before).toBe(0);
    free(2); expect(called()).toEqual([1]);
    numberCame(vault.user.id, show.id, 2); expect(line()?.called.map((c) => c.n)).toEqual([1]);
    later(1); free(3); expect(mine(dana)?.state).toBe("called");
  });
  it("is a number and nothing else: no place, no alert, nobody", () => {
    const rows = () => ["users", "line_places", "notifications", "rings", "threads", "reservations"].map((t) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n), before = rows();
    expect([give(), give()]).toEqual([1, 2]); later(1); free(1); later(6); expect(line()).toMatchObject({ waiting: 1, next: 2, missed: { n: 1, left: false } });
    free(2); numberCame(vault.user.id, show.id, 2);
    expect(rows()).toEqual(before);
    // The first who takes one on a phone is still news, and only the first.
    take(casey); take(dana); expect(alerts(vault.user)).toHaveLength(1);
    expect(getDb().prepare("SELECT feet FROM table_lines").get()).toEqual({ feet: "[]" });
  });
  it("gives one number for one tap that was sent again, and none at a table that has stopped or a full line", () => {
    expect([give("same"), give("same")]).toEqual([1, 1]);
    for (let i = 0; i < 19; i++) give();
    expect(() => give()).toThrow(/^20 people are waiting there already$/);
    expect(() => take(casey)).toThrow(/20 people are waiting/);
    stop(false); expect(() => give()).toThrow(/gives no numbers today$/);
    expect(() => giveNumber(casey.id, show.id, "x")).toThrow(/not a vendor/);
    go("16:50"); stop(true); expect(() => give()).toThrow(/^The doors are about to close, so there are no new numbers$/);
  });
  it("can be taken back, the last one only and not once it was called", () => {
    take(casey); give(); give(); back(2); expect(line()).toMatchObject({ waiting: 3, feet: [2, 3] });
    back(3); expect(line()).toMatchObject({ waiting: 2, feet: [2] });
    take(dana); expect(mine(dana)).toMatchObject({ number: 3, before: 2 });
    back(2); expect(mine(dana)?.before).toBe(1); take(eli); expect(mine(eli)?.number).toBe(4);
    const k = give(); for (const x of [1, 3, 4, k]) { later(1); free(x); }
    back(k); expect(line()?.called.map((c) => c.n)).toContain(k);
  });
  it("comes before whoever gets back near the front after them, and behind whoever is next", () => {
    take(casey); give(); give(); take(dana); free(1); later(6); say(casey, "again");
    expect(mine(casey)).toMatchObject({ state: "waiting", before: 1 }); expect(line()?.next).toBe(2);
    free(2); later(1); expect(line()?.next).toBe(1); free(1); later(1); expect(line()?.next).toBe(3);
  });
  it("keeps the place in a break, and is gone on the next day", () => {
    give(); give(); free(1); later(1); tapAway(vault.user.id, show.id, { op: "away", minutes: 20, tap: "a", ageMs: 0 });
    later(15); expect(line()?.called).toMatchObject([{ n: 1, until: "1:24 PM" }]);
    go("10:00", 2); expect(line()).toBeNull(); expect(give()).toBe(1);
  });
  it("is given and taken back by a helper too, who does not stop the line", () => {
    openHelp(vault.user.id, show.id); joinHelp(eli.id, show.id, myHelp(vault.user.id, show.id)!.code!.code);
    const help = myHelp(vault.user.id, show.id)!.helpers[0].id, act = (what: string, ref = 0) => helpAct(eli.id, { help, act: "line", ref, say: what, sure: false, tap: `h${n++}`, ageMs: 0 });
    take(casey); expect(act("foot")).toBe(2); expect(helpingNow(eli.id, show.id).line).toMatchObject({ waiting: 2, feet: [2] });
    act("unfoot", 2); expect(line()).toMatchObject({ waiting: 1, feet: [] });
    act("last"); expect(line()?.off).toBe("");
    expect(() => helpAct(dana.id, { help, act: "line", ref: 0, say: "foot", sure: false, tap: "z", ageMs: 0 })).toThrow();
  });
  it("is told by the vendor when it is all over, and is back with the others when that was a mistake", () => {
    take(casey); give(); give(); later(1); free(1); later(1); free(2); stop(false);
    expect(line()).toMatchObject({ off: "vendor", undo: true, waiting: 0, called: [], feet: [2, 3] }); expect(seen()).toMatchObject({ can: false, word: "" });
    later(1); stop(true);
    expect(line()).toMatchObject({ off: "", waiting: 1, next: 3, called: [{ n: 1 }, { n: 2 }] });
    stop(false); later(6); stop(true); expect(line()).toMatchObject({ waiting: 0, called: [], feet: [] });
    expect(give()).toBe(4);
  });
  it("may be the next one at a table where nobody waits any more, while the doors are open", () => {
    give(); free(1); numberCame(vault.user.id, show.id, 1); expect(line()).toMatchObject({ waiting: 0, called: [], off: "" });
    go("17:01"); expect(line()).toBeNull();
  });
});

describe("no new numbers", () => {
  const stop = (how: boolean | "last") => setNumbers(vault.user.id, show.id, how);
  const seen = () => lineAt(eli.id, show, getRegistration(vault.user.id, show.id)!);
  it("gives nobody a new one, and those who have one are called as usual", () => {
    take(casey); take(dana); stop("last");
    expect(line()).toMatchObject({ off: "last", waiting: 2, next: 1 });
    expect(() => take(eli)).toThrow(/no numbers today/); expect(() => giveNumber(vault.user.id, show.id, "f")).toThrow(/no numbers today/);
    expect(seen()).toMatchObject({ can: false, ended: true, word: "" });
    expect(alerts(casey)).toEqual([]); expect([mine(casey)?.state, mine(dana)?.before]).toEqual(["waiting", 1]);
    free(1); expect(mine(casey)?.state).toBe("called");
    // Given up by accident and missed: back as on any day.
    const id = mine(dana)!.id; say(dana, "leave"); answerLine(dana.id, id, "back"); expect(mine(dana)?.state).toBe("waiting");
    later(6); say(casey, "again"); expect(mine(casey)?.state).toBe("waiting");
    later(1); free(2); say(dana, "done"); later(1); free(1); say(casey, "done");
    expect(line()).toMatchObject({ off: "last", waiting: 0, called: [] }); expect(() => take(eli)).toThrow(/no numbers today/);
    stop(true); take(eli); expect(mine(eli)?.number).toBe(3);
  });
  it("can still become everybody, or be taken back, and with nobody waiting it is the same as none", () => {
    take(casey); stop("last"); stop(true); expect(line()?.off).toBe(""); expect(mine(casey)?.state).toBe("waiting");
    stop("last"); stop(false); expect(mine(casey)?.state).toBe("over"); stop("last"); expect(line()?.off).toBe("vendor");
    go("13:00", 2); stop("last"); expect(line()?.off).toBe("vendor");
  });
  it("stays closed after the last one was served, until they give numbers again or the next day, and asks once", () => {
    const served = { can: false, ended: true, served: true };
    take(casey); stop("last"); expect(seen().served).toBeUndefined(); expect(line()?.asks).toBeUndefined();
    later(1); free(1); expect([seen().served, line()?.asks]).toEqual([undefined, undefined]);
    numberCame(vault.user.id, show.id, 1); expect(seen()).toMatchObject(served); expect(seen().last).toBe("Sunday, 9 AM"); expect(line()?.asks).toBe(true);
    expect(() => take(eli)).toThrow(/^Vault gives no numbers today any more\. They take nobody new$/);
    // "Not yet": the question is over, the table stays closed.
    tapAway(vault.user.id, show.id, { op: "stay", tap: "s", ageMs: 0 }); later(90);
    expect(line()).toMatchObject({ off: "last" }); expect(line()?.asks).toBeUndefined(); expect(seen().served).toBe(true);
    stop(true); expect(seen()).toMatchObject({ can: true }); expect(seen().ended).toBeUndefined();
    take(dana); stop("last"); later(1); free(2); numberCame(vault.user.id, show.id, 2); expect(line()?.asks).toBe(true);
    go("13:00", 2); expect(seen()).toMatchObject({ can: true }); expect(seen().ended).toBeUndefined(); expect(line()).toBeNull();
  });
  it("stays closed too when nobody calls the last ones, or the tap comes just after the last one was served", () => {
    take(casey); stop("last"); later(31); expect(mine(casey)?.state).toBe("over");
    expect(line()).toMatchObject({ off: "quiet" }); expect(line()?.asks).toBeUndefined(); expect(seen()).toMatchObject({ ended: true, served: true });
    stop(true); expect(seen()).toMatchObject({ can: true });
    take(casey); later(1); free(2); numberCame(vault.user.id, show.id, 2); stop("last"); expect(line()).toMatchObject({ off: "last", asks: true });
  });
});

describe("limits", () => {
  it("is two numbers at a time, three at one table and ten a day", () => {
    const tables = ["B1", "B2", "B3", "B4", "B5"].map((b) => vendor(`V${b}`, b));
    take(casey, tables[0].at); take(casey, tables[1].at);
    expect(() => take(casey, tables[2].at)).toThrow(/2 numbers already/);
    say(casey, "leave", tables[1].at);
    for (let i = 0; i < 3; i++) { take(casey); say(casey, "leave"); }
    expect(() => take(casey)).toThrow(/3 numbers here today/);
    for (const t of [2, 2, 2, 3, 3]) { take(casey, tables[t].at); say(casey, "leave", tables[t].at); }
    expect(() => take(casey, tables[4].at)).toThrow(/10 numbers today/);
    go("13:00", 2); take(casey);
  });
  it("is one at a time for somebody who let three calls go by without a word", () => {
    const tables = ["B1", "B2", "B3", "B4", "B5"].map((b) => vendor(`V${b}`, b));
    for (const t of tables.slice(0, 3)) { take(casey, t.at); callNumber(t.user.id, show.id, { n: 1, tap: "", ageMs: 0 }); later(6); mine(casey); }
    take(casey, tables[3].at);
    expect(() => take(casey, tables[4].at)).toThrow(/one number at a time/);
  });
  it("is twenty people, and nobody at their own table", () => {
    people(20); expect(() => take(casey)).toThrow(/20 people are waiting/);
    expect(() => take(vault.user)).toThrow(/your own table/);
  });
  it("is while the doors are open, and not at the very end", () => {
    go("08:30"); expect(() => take(casey)).toThrow(/not open yet/);
    go("16:46"); expect(() => take(casey)).toThrow(/about to close/);
    go("16:44"); take(casey);
    go("17:01"); expect(mine(casey)).toMatchObject({ state: "over" });
    expect(alerts(casey)).toEqual([]);
    expect(line()).toBeNull();
    go("13:00", 5); expect(() => take(casey)).toThrow(/while the show is on/);
  });
});

describe("what others see", () => {
  const seen = (u: User | null = eli) => lineAt(u?.id ?? null, show, getRegistration(vault.user.id, show.id)!);
  it("is how many wait, before they take a number, and who never; the button is in sight only once the table calls numbers itself", () => {
    expect(seen(null)).toEqual({ can: true, used: false, word: "", mine: null });
    people(6); expect(seen(null)).toEqual({ can: true, used: false, word: "6 are waiting", mine: null });
    later(1); free(1); expect(seen(null)).toMatchObject({ used: true, word: "5 are waiting" });
    later(1); free(2); later(1); free(3); expect(seen().word).toBe("3 are waiting");
    later(1); free(4); later(1); free(5); expect(seen()).toMatchObject({ used: true, word: "1 is waiting" });
    later(31); expect(seen().used).toBe(false);
  });
  it("offers none at an empty table, one that wants none, and one's own", () => {
    tapAway(vault.user.id, show.id, { op: "away", minutes: 10, tap: "a", ageMs: 0 }); expect(seen().can).toBe(false);
    expect(() => take(casey)).toThrow(/Nobody is at that table/);
    later(11); expect(seen().can).toBe(true);
    setNumbers(vault.user.id, show.id, false); expect(seen()).toMatchObject({ can: false, used: false });
    expect(seen(vault.user).can).toBe(false);
  });
  it("says that there are none any more where there were some or they were switched off, and nothing at a table that never had any", () => {
    expect(seen().ended).toBeUndefined();
    setNumbers(vault.user.id, show.id, false); expect([seen().ended, seen(null).ended]).toEqual([true, true]);
    tapAway(vault.user.id, show.id, { op: "away", minutes: 10, tap: "a", ageMs: 0 }); expect(seen().ended).toBeUndefined();
    later(11); setNumbers(vault.user.id, show.id, true); expect(seen()).toMatchObject({ can: true }); expect(seen().ended).toBeUndefined();
  });
});

it("the card somebody comes for is not named to the vendor once it is gone", () => {
  take(casey); sayLineCard(casey.id, mine(casey)!.id, vault.id.Gengar);
  expect(line()?.card).toBe("Gengar");
  for (const status of ["sold", "traded"] as const) {
    setStatus(vault.user.id, vault.id.Gengar, status);
    expect([line()?.card, line()?.next]).toEqual(["", 1]);
    setStatus(vault.user.id, vault.id.Gengar, "available");
    expect(line()?.card).toBe("Gengar");
  }
});

describe("a break", () => {
  it("costs nobody their place", () => {
    take(casey); take(dana); free(1); later(1);
    tapAway(vault.user.id, show.id, { op: "away", minutes: 20, tap: "a", ageMs: 0 });
    expect(mine(dana)?.away).toBe("1:25 PM");
    later(10); expect(mine(casey)).toMatchObject({ state: "called", until: "1:24 PM" });
    later(35); expect(mine(dana)?.state).toBe("waiting");
  });
});

describe("what ends it from outside", () => {
  it("a block, which reads like any table that gives no more numbers", () => {
    take(casey); take(dana); blockPerson(vault.user.id, casey.id);
    expect(mine(casey)).toMatchObject({ state: "over", why: expect.stringMatching(/gives no more numbers today/) });
    expect(line()).toMatchObject({ waiting: 1, next: 2 });
    expect(() => take(casey)).toThrow("Vault gives no numbers today. You can still walk up to the table");
    expect(lineAt(casey.id, show, getRegistration(vault.user.id, show.id)!)).toMatchObject({ can: false, ended: true });
  });
  it("a visitor who blocks the vendor just goes", () => {
    take(casey); take(dana); blockPerson(casey.id, vault.user.id);
    expect(mine(casey)).toBeUndefined(); expect(line()?.next).toBe(2);
  });
  it("a paused account, on either side", () => {
    // What the desk does (./desk).
    const pause = (u: User) => { endOpen(u.id, { agreed: false }); getDb().prepare("INSERT INTO accounts_off (user_id, why, note, at) VALUES (?, 'paused', '', '')").run(u.id); };
    take(casey); take(dana); pause(casey);
    expect(line()).toMatchObject({ waiting: 1 }); expect(() => take(casey)).toThrow(/paused/);
    pause(vault.user); expect(mine(dana)?.state).toBe("over");
    expect(() => free(2)).toThrow(/paused/);
  });
  it("a table that is taken down or leaves the show", () => {
    take(casey); leavingLine(vault.at); expect(mine(casey)?.why).toMatch(/not at this show any more/);
    take(dana); leaveShow(vault.user.id, show.id);
    expect(alerts(dana)[0]).toMatch(/not at this show any more/);
    expect(myLine(dana.id, show).numbers).toEqual([]);
  });
  it("the next day, which begins with number one", () => {
    people(3); go("10:00", 2); expect(line()).toBeNull();
    take(casey); expect(mine(casey)).toMatchObject({ number: 1, before: 0 });
    expect(line()).toMatchObject({ waiting: 1, next: 1 });
  });
  it("and two days after the show nothing is left", () => {
    people(3); sweepLines(T("13:00", 3)); const left = () => ["table_lines", "line_places"].map((t) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
    expect(left()).toEqual([1, 3]);
    sweepLines(T("13:00", 5)); expect(left()).toEqual([0, 0]);
  });
});

describe("a phone that asks again and again", () => {
  it("hears that nothing has moved, and when something has", () => {
    take(casey); take(dana); const { v } = myLine(dana.id, show);
    expect(myLine(dana.id, show, v)).toEqual({ v, same: true, numbers: [] });
    say(casey, "leave"); expect(myLine(dana.id, show, v).numbers[0]).toMatchObject({ before: 0 });
    const now = myLine(dana.id, show).v; later(10); expect(myLine(dana.id, show, now).numbers[0].quiet).toBe(10);
  });
});

describe("the demo's line", () => {
  const demo = () => demoLineAt(vault.at, [dana.id, eli.id, fay.id]);
  it("is always there, and calls by the clock while a visitor waits", () => {
    demo(); expect(line()).toMatchObject({ waiting: 3, next: 4 });
    const writes = () => (getDb().prepare("SELECT v FROM table_lines").get() as { v: number }).v, before = writes();
    later(90); expect(lineAt(casey.id, show, getRegistration(vault.user.id, show.id)!)).toMatchObject({ used: true, word: "3 are waiting" }); expect(writes()).toBe(before);
    take(casey); expect(mine(casey)).toMatchObject({ number: 7, before: 3 });
    later(1); expect(mine(casey)?.before).toBe(1);
    later(1); expect(mine(casey)).toMatchObject({ state: "called" });
    say(casey, "done"); later(11); expect(line()).toMatchObject({ waiting: 3, next: 8 });
  });
  it("leaves the calling to whoever is at the table, once they do it", () => {
    demo(); take(casey); free(4); later(3);
    expect(mine(casey)).toMatchObject({ state: "waiting", before: 2 });
  });
});
