import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { NOT_TODAY } from "@/lib/away";
import { parseFloorMap } from "@/lib/floormap";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, answerFix, blockPerson, breakAt, callNumber, confirmReservation, createShow, fixBooth, fromOrganizer, getCase, getRegistration, getShowMap, getVendor, getWalk, hushOrganizer,
  leaveShow, listNotifications, listThreads, markNotHere, myAway, myLine, noteToVendors, organizerDesk, registerForShow, report, requestReservation, saveImport, saveShowMap, sayHere, sendMessage, getOrCreateThread, setShowHours,
  setStatus, takeBackNotHere, takeNumber, tapAway, updateRegistration,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

// A Saturday, four hours behind UTC.
const T = (clock: string, day = 1) => new Date(`2030-06-0${day}T${clock}:00-04:00`);
const go = (clock: string, day = 1) => { vi.setSystemTime(T(clock, day)); };
let organizer: User, other: User, casey: User, dana: User, show: Show, theirs: Show, vault: ReturnType<typeof vendor>, slabs: ReturnType<typeof vendor>, n = 0;

function vendor(name: string, booth: string, at: Show = show, user = makeUser(name)) {
  registerForShow(user.id, at.id, booth);
  addCardsToCase(user.id, at.id, saveImport(user.id, "generic", ["Gengar", "Lugia"].map((c) => imported({ name: `${c} ${name}`, dedupe_key: `${at.id}${c}${name}` }))).cardIds);
  const reg = getRegistration(user.id, at.id)!.id;
  return { user, at: reg, cards: getCase(reg).map((e) => e.show_card_id) };
}
const heard = (u: User, kind = "organizer") => listNotifications(u.id).filter((x) => x.kind === kind).map((x) => x.text);
const booth = (id = vault.at) => getVendor(id)!.booth;
const desk = (id = vault.at) => organizerDesk(organizer.id, show.id).tables.find((t) => t.id === id)!;
const said = (v = vault) => fromOrganizer(getRegistration(v.user.id, show.id)!, show);
const away = () => breakAt(show, vault.at)?.about;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T("10:00") });
  freshDb();
  [organizer, other, casey, dana] = ["Org", "Other", "Casey", "Dana"].map((x) => makeUser(x));
  const mk = (who: User, name: string) => createShow(who.id, { name, starts_on: "2030-06-01", ends_on: "2030-06-02", timezone: "America/Detroit" });
  show = mk(organizer, "Big Show");
  theirs = mk(other, "Fake Show");
  setShowHours(organizer.id, show.id, [{ opens: 540, closes: 1020 }, { opens: 540, closes: 1020 }]);

  const booths = Array.from({ length: 36 }, (_, i) => ({ label: String(i + 1), x: (i % 12) + 1, y: Math.floor(i / 12) * 3 + 1 }));
  saveShowMap(organizer.id, show.id, parseFloorMap({ cols: 14, rows: 12, booths, landmarks: [{ kind: "entrance", x: 0, y: 11, w: 1, h: 1 }] }));
  vault = vendor("Vault", "47");
  slabs = vendor("Slabs", "12");
});
afterEach(() => { vi.useRealTimers(); });

describe("a wrong booth number", () => {
  it("becomes 17 everywhere: the table, the case, the walk and the way there on the map", () => {
    addToWalk(casey.id, vault.cards[0]);
    expect(getWalk(casey.id, show.id).stops[0]).toMatchObject({ booth: "47", on_map: false });
    expect(desk()).toMatchObject({ off_map: true });
    fixBooth(organizer.id, vault.at, " 17 ", "47");
    expect([booth(), getCase(vault.at)[0].booth, desk().off_map]).toEqual(["17", "17", false]);
    expect(getWalk(casey.id, show.id).stops[0]).toMatchObject({ booth: "17", on_map: true });
    expect(getShowMap(show.id)!.booths.some((b) => b.label === "17")).toBe(true);
  });
  it("tells the vendor who changed what and when, and is put back with one tap; then the organizer reads that they do not agree", () => {
    fixBooth(organizer.id, vault.at, "17", "47");
    expect(heard(vault.user)[0]).toBe("The organizer of Big Show changed your booth number from 47 to 17 at 10:00am. Not right? Put it back with one tap on My case.");
    expect(said().fix).toEqual({ was: "47", now: "17", when: "10:00am" });
    go("10:05");
    answerFix(vault.user.id, vault.at, false);
    expect([booth(), said().fix, desk().apart]).toEqual(["47", null, ["You changed the number to 17. Vault says 47."]]);
    expect(heard(organizer)[0]).toContain("Vault put their booth number back to 47 at 10:05am");
    expect(() => fixBooth(organizer.id, vault.at, "17", "47")).toThrow("Settle this one at the table");
    // The next day is another day.
    go("10:00", 2);
    fixBooth(organizer.id, vault.at, "17", "47");
    expect(booth()).toBe("17");
  });
  it("is not changed again and again: not after the vendor typed another one, and three times a day at most", () => {
    fixBooth(organizer.id, vault.at, "17", "47"); fixBooth(organizer.id, vault.at, "18", "17"); fixBooth(organizer.id, vault.at, "19", "18");
    // What they had themselves is what they get back.
    expect(said().fix).toMatchObject({ was: "47", now: "19" });
    expect(() => fixBooth(organizer.id, vault.at, "20", "19")).toThrow("3 times today");
    updateRegistration(vault.user.id, vault.at, { booth: "47" });
    expect(said().fix).toBeNull();
    expect(desk().apart).toEqual(["You changed the number to 19. Vault says 47."]);
    expect(() => fixBooth(organizer.id, vault.at, "19", "47")).toThrow("Settle this one at the table");
  });
  it("refuses a number somebody has, also when it is put back", () => {
    expect(() => fixBooth(organizer.id, vault.at, "12", "47")).toThrow("Booth 12 is taken by Slabs");
    expect(() => fixBooth(organizer.id, vault.at, "Table 12", "47")).toThrow("taken by Slabs");
    fixBooth(organizer.id, vault.at, "17", "47");
    updateRegistration(slabs.user.id, slabs.at, { booth: "47" });
    expect(() => answerFix(vault.user.id, vault.at, false)).toThrow("Slabs says they are at booth 47 now");
    expect(booth()).toBe("17");
  });
  it("does not overwrite what the vendor has just put right", () => {
    updateRegistration(vault.user.id, vault.at, { booth: "16" });
    expect(() => fixBooth(organizer.id, vault.at, "17", "47")).toThrow("Vault has changed it meanwhile. It is 16 now");
    expect(booth()).toBe("16");
  });
});

describe("whose tables they are", () => {
  it("lets the organizer of another show, a vendor and a visitor do none of it", () => {
    // Vault is at both shows.
    const there = vendor("Vault", "5", theirs, vault.user).at;
    for (const u of [other, slabs.user, casey, vault.user]) {
      expect(() => fixBooth(u.id, vault.at, "17", "47")).toThrow("Only the organizer");
      expect(() => markNotHere(u.id, vault.at)).toThrow("Only the organizer");
      expect(() => takeBackNotHere(u.id, vault.at)).toThrow("Only the organizer");
      expect(() => noteToVendors(u.id, show.id, "Hello")).toThrow("Only the organizer");
      expect(() => organizerDesk(u.id, show.id)).toThrow("Only the organizer");
    }
    // Their own show is theirs, and what they do there changes nothing here.
    fixBooth(other.id, there, "6", "5"); markNotHere(other.id, there);
    expect([booth(), away(), said().fix, said().gone]).toEqual(["47", undefined, null, null]);
    expect(() => answerFix(slabs.user.id, vault.at, false)).toThrow("another vendor");
    expect(() => sayHere(slabs.user.id, vault.at)).toThrow("another vendor");
    expect(() => hushOrganizer(slabs.user.id, vault.at, true)).toThrow("another vendor");
  });
  it("shows no holds, no messages and no names of visitors, and rings nobody", () => {
    confirmReservation(vault.user.id, requestReservation(casey.id, vault.cards[0], "for my secret album", "around 2").id);
    sendMessage(casey.id, getOrCreateThread(casey.id, vault.user.id, { showId: show.id }).id, "psst");
    const all = JSON.stringify(organizerDesk(organizer.id, show.id));
    for (const word of ["Casey", "secret", "psst", "around 2"]) expect(all).not.toContain(word);
  });
  it("marks a message of the true organizer of that show, and not of an account that is only called that", () => {
    const fake = makeUser("Organizer");
    for (const [from, at] of [[organizer, show], [fake, show], [other, show]] as const) sendMessage(from.id, getOrCreateThread(from.id, vault.user.id, { showId: at.id }).id, "Please move");
    expect(listThreads(vault.user.id).map((t) => [t.other_name, t.runs_show]).sort()).toEqual([["Org", 1], ["Organizer", 0], ["Other", 0]]);
  });
  it("is over with the show, and not for a table that is gone or their own", () => {
    registerForShow(organizer.id, show.id, "1");
    expect(() => fixBooth(organizer.id, getRegistration(organizer.id, show.id)!.id, "2", "1")).toThrow("your own table");
    leaveShow(slabs.user.id, show.id);
    expect(() => markNotHere(organizer.id, slabs.at)).toThrow();
    go("10:00", 3);
    expect(() => fixBooth(organizer.id, vault.at, "17", "47")).toThrow("over");
  });
});

describe("not here today", () => {
  it("is what visitors read, without a word about who said it; walks leave the table out and holds stay", () => {
    const hold = confirmReservation(vault.user.id, requestReservation(casey.id, vault.cards[0], "", "around 2").id);
    requestReservation(dana.id, vault.cards[1], "");
    addToWalk(casey.id, slabs.cards[0]);
    markNotHere(organizer.id, vault.at);
    expect(away()).toBe(NOT_TODAY);
    const walk = getWalk(casey.id, show.id);
    expect(walk.stops.map((s) => s.vendor_name)).toEqual(["Slabs"]);
    expect(walk.aside).toEqual([expect.objectContaining({ title: "Vault", text: "Not at the table today. What they hold for you stays on hold." })]);
    expect(walk.gone).toEqual([]);
    expect(getDb().prepare("SELECT status FROM reservations ORDER BY id").pluck().all()).toEqual(["confirmed", "pending"]);
    expect(hold.status).toBe("confirmed");
    for (const u of [casey, dana]) {
      expect(heard(u, "away")).toHaveLength(1);
      expect(heard(u, "away")[0]).toMatch(/^Vault \(booth 47\) is not at the table today\. Nothing changes about the /);
      expect(heard(u, "away")[0]).not.toMatch(/organizer/i);
    }
    expect(heard(vault.user)[0]).toContain("said at 10:00am that nobody is at your table today");
    expect(myAway(vault.user.id, show.id)).toBeNull();
  });
  it("ends when the vendor says they are here, and then the two do not agree for the rest of the day", () => {
    markNotHere(organizer.id, vault.at);
    expect(said().gone).toBe("10:00am");
    go("10:20");
    sayHere(vault.user.id, vault.at);
    expect([away(), said().gone]).toEqual([undefined, null]);
    expect(desk().apart).toEqual(["You said nobody is here today. Vault has been at the table since 10:20am."]);
    expect(heard(organizer)[0]).toContain("Vault says they are at the table");
    expect(() => markNotHere(organizer.id, vault.at)).toThrow("Settle this one at the table");
    // It was no break of theirs: all of the day's breaks are left.
    expect(myAway(vault.user.id, show.id)).toMatchObject({ state: "here", missed: null });
  });
  it("ends by itself when a card is sold at the table, when they step away, and at midnight", () => {
    markNotHere(organizer.id, vault.at);
    go("10:10");
    setStatus(vault.user.id, vault.cards[0], "sold");
    expect(away()).toBeUndefined();
    markNotHere(organizer.id, slabs.at);
    go("10:15");
    tapAway(slabs.user.id, show.id, { op: "away", minutes: 10, tap: "x", ageMs: 0 });
    expect(breakAt(show, slabs.at)?.about).toBe("10:25");
    vault = vendor("Late", "30");
    markNotHere(organizer.id, vault.at);
    go("09:30", 2);
    expect(away()).toBeUndefined();
  });
  it("does not go against a break the vendor has announced, and can be taken back by the organizer", () => {
    tapAway(vault.user.id, show.id, { op: "away", minutes: 20, tap: "a", ageMs: 0 });
    expect(() => markNotHere(organizer.id, vault.at)).toThrow("back about 10:20");
    markNotHere(organizer.id, slabs.at); markNotHere(organizer.id, slabs.at);
    takeBackNotHere(organizer.id, slabs.at);
    expect(breakAt(show, slabs.at)).toBeNull();
    expect(desk(slabs.at).apart).toEqual([]);
    markNotHere(organizer.id, slabs.at); takeBackNotHere(organizer.id, slabs.at); markNotHere(organizer.id, slabs.at); takeBackNotHere(organizer.id, slabs.at);
    expect(() => markNotHere(organizer.id, slabs.at)).toThrow("a few times today");
  });
  it("keeps the numbers: whoever was just called is first again, nobody new gets one, and calling somebody ends it", () => {
    takeNumber(casey.id, vault.at); takeNumber(dana.id, vault.at);
    callNumber(vault.user.id, show.id, { n: 1, tap: `t${n++}`, ageMs: 0 });
    const mine = (u: User) => myLine(u.id, show).numbers[0];
    expect(mine(casey).state).toBe("called");
    go("10:02");
    markNotHere(organizer.id, vault.at);
    expect([mine(casey), mine(dana)]).toMatchObject([{ state: "waiting", before: 0, away: NOT_TODAY }, { state: "waiting", before: 1 }]);
    expect(heard(casey, "away")[0]).toBe("Vault (booth 47) is not at the table today. You keep your number, in case they come. Their page can remind you when they are there.");
    const eve = makeUser("Eve");
    expect(() => takeNumber(eve.id, vault.at)).toThrow("Nobody is at that table");
    // Three hours are not held against anybody.
    go("13:00");
    expect(mine(casey)).toMatchObject({ state: "waiting", quiet: 0 });
    callNumber(vault.user.id, show.id, { n: 1, tap: `t${n++}`, ageMs: 0 });
    expect([mine(casey).state, away()]).toEqual(["called", undefined]);
    expect(heard(casey, "line")[0]).toContain("It is your turn");
  });
  it("is only for a day of the show, while the doors are not closed", () => {
    go("18:00");
    expect(() => markNotHere(organizer.id, vault.at)).toThrow("until the doors close");
  });
});

describe("a complaint", () => {
  it("goes to the people who run ShowSwap, and to the organizer only when the reporter chose that; never with a name", () => {
    report(casey.id, "vendor", vault.at, "Sold me a fake");
    expect(organizerDesk(organizer.id, show.id).reports).toEqual([]);
    report(dana.id, "vendor", vault.at, "Was rude", true);
    const read = organizerDesk(organizer.id, show.id).reports;
    expect(read).toMatchObject([{ what: "The case: Vault", words: "Was rude" }]);
    expect(JSON.stringify([read, heard(organizer)])).not.toContain("Dana");
    expect(heard(organizer)).toHaveLength(1);
    expect(getDb().prepare("SELECT COUNT(*) FROM reports").pluck().get()).toBe(2);
  });
  it("about the organizer never goes to the organizer, whatever the form says", () => {
    registerForShow(organizer.id, show.id, "1");
    report(casey.id, "vendor", getRegistration(organizer.id, show.id)!.id, "Their own table", true);
    report(casey.id, "show", show.id, "Fake show", true);
    expect([organizerDesk(organizer.id, show.id).reports, heard(organizer)]).toEqual([[], []]);
  });
});

describe("a word to all vendors", () => {
  it("goes to each of them once, not to who turned it off or blocked them, and twice a day at most", () => {
    const quiet = vendor("Quiet", "20"), gone = vendor("Gone", "21");
    hushOrganizer(quiet.user.id, quiet.at, true); blockPerson(gone.user.id, organizer.id);
    expect(noteToVendors(organizer.id, show.id, "Doors open  at 9\ntomorrow")).toBe(2);
    expect([vault.user, slabs.user, quiet.user, gone.user].map((u) => heard(u))).toEqual([["From the organizer of Big Show: “Doors open at 9 tomorrow”"], ["From the organizer of Big Show: “Doors open at 9 tomorrow”"], [], []]);
    // What is changed about their own table they still hear.
    fixBooth(organizer.id, quiet.at, "22", "20");
    expect(heard(quiet.user)).toHaveLength(1);
    noteToVendors(organizer.id, show.id, "Second");
    expect(() => noteToVendors(organizer.id, show.id, "Third")).toThrow("2 notes a day");
    go("10:00", 2);
    expect(noteToVendors(organizer.id, show.id, "Third")).toBe(2);
  });
  it("is short and has no link", () => {
    expect(() => noteToVendors(organizer.id, show.id, "Pay here: www.example.test")).toThrow("No links");
    expect(() => noteToVendors(organizer.id, show.id, "pay at evil.com now")).toThrow("No links");
    expect(() => noteToVendors(organizer.id, show.id, "x".repeat(201))).toThrow("under 200");
    expect(() => noteToVendors(organizer.id, show.id, "  ")).toThrow("Write a few words");
  });
});
