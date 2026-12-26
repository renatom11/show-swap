// Attack on "Take a number" (round N225): what happens around a line, not in the middle of it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, answerLine, callNumber, createShow, deleteAccount, getRegistration, lineAt, listNotifications, myLine, numberCame, registerForShow, saveImport, setNumbers, setShowHours, tableLine, takeNumber, tapAway, updateRegistration,
} from ".";
import { createUser } from "./accounts";
import { freshDb, imported, makeUser } from "./testkit";

const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const go = (clock: string, day = 1) => { vi.setSystemTime(T(clock, day)); };
const later = (min: number) => { vi.setSystemTime(Date.now() + min * 60_000); };
let casey: User, dana: User, organizer: User, show: Show, n = 0;
function table(name: string, booth: string, at = show) {
  const user = createUser({ email: `${name}@t.test`, name, password: "password12" });
  registerForShow(user.id, at.id, booth);
  addCardsToCase(user.id, at.id, saveImport(user.id, "generic", [imported({ name: "Mew" })]).cardIds);
  return { user, at: getRegistration(user.id, at.id)!.id };
}
let vault: ReturnType<typeof table>, bench: ReturnType<typeof table>;
const mine = (u: User, t = vault) => myLine(u.id, show).numbers.find((x) => x.table === t.at);
const free = (t = vault) => callNumber(t.user.id, show.id, { n: tableLine(t.at, show)!.next, tap: `t${n++}`, ageMs: 0 });
const hours = [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("13:00") });
  freshDb();
  [organizer, casey, dana] = ["Org", "Casey", "Dana"].map((x) => makeUser(x));
  show = createShow(organizer.id, { name: "Big Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  setShowHours(organizer.id, show.id, hours);
  vault = table("Vault", "A3"); bench = table("Bench", "B1");
});
afterEach(() => { vi.useRealTimers(); });

describe("numbers at other tables", () => {
  it("are not used up for everybody by the many people who share a demo account", () => {
    const shared = createUser({ email: "fan@showswap.test", name: "Fan", password: "password12" });
    for (let i = 0; i < 12; i++) { takeNumber(shared.id, vault.at); answerLine(shared.id, mine(shared)!.id, "leave"); later(1); }
    takeNumber(shared.id, vault.at);
    expect(mine(shared)).toMatchObject({ state: "waiting" });
    // Somebody with an account of their own still has three a table.
    for (let i = 0; i < 3; i++) { takeNumber(casey.id, vault.at); answerLine(casey.id, mine(casey)!.id, "leave"); later(1); }
    expect(() => takeNumber(casey.id, vault.at)).toThrow("You had 3 numbers here today");
  });
  it("that ended by the clock while nobody looked are not counted against a new one", () => {
    const third = table("Third", "C1");
    takeNumber(casey.id, vault.at); takeNumber(casey.id, bench.at);
    // Nobody at either table ever called: both lines ended after half an hour, in a pocket.
    later(40);
    takeNumber(casey.id, third.at);
    expect(mine(casey, third)).toMatchObject({ number: 1, state: "waiting" });
    expect(mine(casey)).toMatchObject({ state: "over" });
  });
  it("are of the show they were taken at, for somebody at two shows in one day", () => {
    const other = createShow(organizer.id, { name: "Small Show", starts_on: "2030-06-01", ends_on: "2030-06-01", timezone: "America/Detroit" }), far = table("Far", "Z9", other);
    takeNumber(casey.id, vault.at); takeNumber(casey.id, far.at);
    expect(myLine(casey.id, show).numbers.map((x) => x.vendor)).toEqual(["Vault"]);
    expect(myLine(casey.id, other).numbers.map((x) => [x.vendor, x.href])).toEqual([["Far", `/shows/${other.slug}/vendors/${far.at}`]]);
  });
});

describe("the table", () => {
  it("moves to another booth: a phone that waits hears where to go", () => {
    takeNumber(casey.id, vault.at);
    const { v } = myLine(casey.id, show);
    expect(myLine(casey.id, show, v).same).toBe(true);
    updateRegistration(vault.user.id, vault.at, { booth: "D7" });
    expect(myLine(casey.id, show, v)).toMatchObject({ numbers: [{ booth: "D7" }] });
  });
  it("takes back “No numbers today”: somebody who had been called has time to come", () => {
    takeNumber(casey.id, vault.at); free();
    later(3); setNumbers(vault.user.id, show.id, false);
    later(4); setNumbers(vault.user.id, show.id, true);
    expect(mine(casey)).toMatchObject({ state: "called", until: "1:10 PM" });
    later(2);
    expect(mine(casey)?.state).toBe("called");
  });
  it("is not switched off for today by a tap from yesterday that had no signal", () => {
    go("22:30"); const ageMs = 11 * 3600_000;
    go("09:30", 2); takeNumber(casey.id, vault.at);
    setNumbers(vault.user.id, show.id, false, new Date(), ageMs);
    expect(tableLine(vault.at, show)).toMatchObject({ off: "", waiting: 1 });
    free(); numberCame(vault.user.id, show.id, 1, new Date(), ageMs);
    expect(tableLine(vault.at, show)).toMatchObject({ called: [{ n: 1 }] });
    setNumbers(vault.user.id, show.id, false, new Date(), 60_000);
    expect(tableLine(vault.at, show)?.off).toBe("vendor");
  });
  it("goes with its vendor's account, and whoever waits hears it with a page that is there", () => {
    takeNumber(casey.id, vault.at);
    deleteAccount(vault.user.id, "password12");
    const [alert] = listNotifications(casey.id).filter((x) => x.kind === "line");
    expect(alert).toMatchObject({ href: `/shows/${show.slug}`, text: "Somebody who left (booth A3) is not at this show any more, so the numbers there have ended." });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM line_places WHERE state IN ('waiting','called')").get()).toEqual({ n: 0 });
  });
  it("is left alone by midnight: a new day begins with number one, also without door times", () => {
    const night = createShow(organizer.id, { name: "Night Show", starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" }), stall = table("Stall", "N1", night);
    go("23:58"); takeNumber(casey.id, stall.at); takeNumber(dana.id, stall.at);
    go("00:03", 2);
    expect(myLine(casey.id, night)).toMatchObject({ numbers: [] });
    expect(tableLine(stall.at, night)).toBeNull();
    // A tap from the screen of the day before calls nobody of today.
    takeNumber(dana.id, stall.at);
    expect(() => callNumber(stall.user.id, night.id, { n: 1, tap: "late", ageMs: 10 * 60_000 })).toThrow("no signal");
    expect(myLine(dana.id, night).numbers).toMatchObject([{ number: 1, state: "waiting" }]);
    expect(lineAt(casey.id, night, getRegistration(stall.user.id, night.id)!)).toMatchObject({ can: true, mine: null });
  });
  it("on a break in the middle of a line keeps the place of whoever was called", () => {
    takeNumber(casey.id, vault.at); takeNumber(dana.id, vault.at); free();
    tapAway(vault.user.id, show.id, { op: "away", minutes: 10, tap: "a1", ageMs: 0 } as never);
    later(9);
    expect(mine(casey)?.state).toBe("called");
    answerLine(casey.id, mine(casey)!.id, "done");
    expect(mine(dana)).toMatchObject({ state: "waiting", before: 0 });
  });
});
