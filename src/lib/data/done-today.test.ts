// "Done for today": gone until the doors open next, and still a table of the show.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, breakAt, callNumber, completeReservation, confirmReservation, createShow, getCase, getRegistration, getVendorCase, getWalk, giveNumber, lineAt, listNotifications, markNotHere,
  numberCame,   myAway, organizerDesk, registerForShow, remindWhenBack, requestReservation, saveImport, setNumbers, setShowHours, setStatus, sweepBreaks, tableLine, takeNumber, tapAway,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

// A Friday and a Saturday, four hours behind UTC. Both days from 10 to 6.
const T = (day: number, clock: string) => new Date(`2030-05-${day}T${clock}:00-04:00`);
const go = (day: number, clock: string) => { vi.setSystemTime(T(day, clock)); };
let organizer: User, casey: User, dana: User, vault: User, show: Show, table: number, card: Record<string, number>, n = 0;

const done = (line: "" | "last" | "off" = "", ageMs = 0) => tapAway(vault.id, show.id, { op: "done", line, tap: `d${n++}`, ageMs });
const back = () => tapAway(vault.id, show.id, { op: "back", tap: `d${n++}`, ageMs: 0 });
const about = () => breakAt(show, table)?.about;
const told = (u: User, kind: string) => listNotifications(u.id).filter((x) => x.kind === kind).map((x) => x.text);
const reg = () => getRegistration(vault.id, show.id)!;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T(31, "17:00") });
  freshDb();
  [organizer, casey, dana, vault] = ["Org", "Casey", "Dana", "Vault"].map((x) => makeUser(x));
  show = createShow(organizer.id, { name: "Big Show", starts_on: "2030-05-31", ends_on: "2030-06-01", timezone: "America/Detroit" });
  setShowHours(organizer.id, show.id, [{ opens: 600, closes: 1080 }, { opens: 600, closes: 1080 }]);
  registerForShow(vault.id, show.id, "A3");
  addCardsToCase(vault.id, show.id, saveImport(vault.id, "generic", ["Gengar", "Umbreon"].map((name) => imported({ name }))).cardIds);
  table = reg().id;
  card = Object.fromEntries(getCase(table).map((e) => [e.name, e.show_card_id]));
});
afterEach(() => { vi.useRealTimers(); });
const saturday = (clock: string) => { vi.setSystemTime(new Date(`2030-06-01T${clock}:00-04:00`)); };

describe("done for today", () => {
  it("is one tap on Friday evening, and on Saturday the table is there again without one", () => {
    expect(myAway(vault.id, show.id)!.done).toEqual({ says: "Gone for today. Back Saturday, 10 AM", due: [] });
    done();
    expect(about()).toBe("Gone for today. Back Saturday, 10 AM");
    expect(myAway(vault.id, show.id)).toMatchObject({ state: "gone", about: "Gone for today. Back Saturday, 10 AM" });
    // Taps again, a late tap on "Stepping away" and what is sold at home in the evening change nothing.
    done();
    expect(tapAway(vault.id, show.id, { op: "away", minutes: 15, tap: "late", ageMs: 0 }).note).toMatch(/I’m back/);
    setStatus(vault.id, card.Umbreon, "sold");
    expect(about()).toMatch(/^Gone for today/);
    // In the morning it is a table like the others, before the doors as well.
    saturday("08:00");
    expect(about()).toBeUndefined();
    saturday("10:00");
    expect([about(), myAway(vault.id, show.id)!.state]).toEqual([undefined, "here"]);
    tapAway(vault.id, show.id, { op: "away", minutes: 15, tap: "sat", ageMs: 0 });
    expect(about()).toBe("10:15 AM");
  });
  it("is over with “I’m back”, and takes nothing from the breaks of the day", () => {
    done();
    go(31, "17:10");
    back();
    expect(about()).toBeUndefined();
    expect(myAway(vault.id, show.id)).toMatchObject({ state: "here", missed: null });
    expect(myAway(vault.id, show.id)!.forecast!.options.map((o) => o.minutes)).toEqual([5, 15, 30, 45]);
  });
  it("says that they went home on the last day, and offers nobody a reminder", () => {
    saturday("17:00");
    done();
    expect(about()).toBe("Gone home");
    expect(() => remindWhenBack(casey.id, show.id, table, true)).toThrow(/show is over for them/);
  });
  it("says the day alone when nobody has entered when the doors open", () => {
    setShowHours(organizer.id, show.id, []);
    done();
    expect(about()).toBe("Gone for today. Back Saturday");
  });
  it("leaves the table on the show, its number with it, and walks go elsewhere", () => {
    addToWalk(casey.id, card.Gengar);
    expect(getWalk(casey.id, show.id)!.stops.map((s) => s.show_vendor_id)).toEqual([table]);
    done();
    const walk = getWalk(casey.id, show.id)!;
    expect(walk.stops).toEqual([]);
    expect(JSON.stringify(walk)).toContain("Gone for today. Back Saturday, 10 AM.");
    expect(reg()).toMatchObject({ removed_at: "", booth: "A3" });
    expect(getVendorCase(table)).toBeTruthy();
    // The number is still theirs on the organizer's page, and it is not the organizer who said it.
    expect(organizerDesk(organizer.id, show.id).tables.find((t) => t.id === table)).toMatchObject({ booth: "A3", away: "break", about: "Gone for today. Back Saturday, 10 AM" });
    expect(() => markNotHere(organizer.id, table)).toThrow("Vault says: Gone for today. Back Saturday, 10 AM");
    saturday("10:00");
    expect(getWalk(casey.id, show.id)!.stops.map((s) => s.show_vendor_id)).toEqual([table]);
  });
  it("keeps a hold for tomorrow, and its owner reads when the table is back", () => {
    const hold = requestReservation(casey.id, card.Gengar, "", "Saturday at 11").id;
    confirmReservation(vault.id, hold);
    done();
    expect(getCase(table).find((e) => e.name === "Gengar")!.status).toBe("reserved");
    expect(told(casey, "away")).toEqual(["Vault (booth A3) is gone for today. Back Saturday, 10 AM. Nothing changes about the Gengar: what is on hold stays on hold."]);
    expect(told(dana, "away")).toEqual([]);
    // A tap by mistake leaves nothing behind that is not true.
    back();
    expect(told(casey, "away")).toEqual([]);
    done();
    completeReservation(vault.id, hold);
    expect(about()).toMatch(/^Gone for today/);
  });
  it("tells whoever asked when the doors have opened, not at midnight", () => {
    done();
    remindWhenBack(casey.id, show.id, table, true);
    saturday("00:05"); sweepBreaks(show.id);
    saturday("09:59"); sweepBreaks(show.id);
    expect(told(casey, "away")).toEqual([]);
    saturday("10:01"); sweepBreaks(show.id);
    expect(told(casey, "away")).toEqual(["Vault said they would be back at booth A3 about now."]);
  });
  it("takes a tap from the evening for nothing when it arrives in the morning", () => {
    saturday("10:30");
    expect(done("", 17 * 3_600_000).note).toMatch(/yesterday/);
    expect(about()).toBeUndefined();
  });
});

describe("with people in the line", () => {
  beforeEach(() => { takeNumber(casey.id, table); giveNumber(vault.id, show.id, "foot"); });
  it("asks first what becomes of them", () => {
    expect(tableLine(table, show)).toMatchObject({ waiting: 2, called: [] });
    expect(() => done()).toThrow("2 people have a number at your table. Say first what happens with them");
    expect(about()).toBeUndefined();
  });
  it("can still call them: nobody new gets a number, and nobody is gone yet", () => {
    expect(done("last").note).toMatch(/Call the last ones/);
    expect(about()).toBeUndefined();
    expect(tableLine(table, show)).toMatchObject({ off: "last", waiting: 2 });
    expect(() => takeNumber(dana.id, table)).toThrow(/no numbers today/);
    // Nobody is asked to walk up while others wait, whoever they are, signed in or not: they read when the table is back.
    for (const who of [dana.id, null]) expect(lineAt(who, show, reg())).toMatchObject({ can: false, ended: true, last: "Saturday, 10 AM" });
    saturday("10:30"); takeNumber(casey.id, table); done("last");
    expect(lineAt(dana.id, show, reg())).toMatchObject({ ended: true, last: "" });
    callNumber(vault.id, show.id, { n: 1, tap: "c", ageMs: 0 });
    expect(lineAt(dana.id, show, reg()).last).toBe("");
    numberCame(vault.id, show.id, 1);
    // The last one was served: they still take nobody new, and are asked once whether that was the day.
    expect(lineAt(dana.id, show, reg())).toMatchObject({ ended: true, last: "", served: true });
    expect(tableLine(table, show)).toMatchObject({ off: "last", asks: true });
    done();
    expect(about()).toBe("Gone home");
    expect(tableLine(table, show)!.asks).toBeUndefined();
  });
  it("can send them away, and says why", () => {
    done("off");
    expect(about()).toMatch(/^Gone for today/);
    expect(told(casey, "line")).toEqual(["Vault (booth A3) is done for today, so the numbers there have ended."]);
    expect(tableLine(table, show)).toMatchObject({ off: "vendor", feet: [2] });
  });
  it("gives no numbers while they are gone", () => {
    done("off");
    expect(() => takeNumber(dana.id, table)).toThrow(/You can still walk up|Nobody is at that table/);
    expect(() => giveNumber(vault.id, show.id, "x")).toThrow();
    expect(() => setNumbers(vault.id, show.id, true)).toThrow(/I’m back/);
    expect(lineAt(dana.id, show, reg())).toMatchObject({ can: false, word: "" });
  });
});

it("gives no number at a table where nobody waited either", () => {
  done();
  expect(() => takeNumber(casey.id, table)).toThrow("Nobody is at that table just now");
  expect(() => giveNumber(vault.id, show.id, "x")).toThrow(/I’m back/);
  expect(getDb().prepare("SELECT COUNT(*) AS n FROM table_lines").get()).toEqual({ n: 0 });
});
