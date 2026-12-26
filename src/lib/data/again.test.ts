import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addNumbers } from "@/lib/floormap";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, blockPerson, createShow, getCase, getRegistration, getShowHours, getShowMap, lastVendors, listNotifications, listVendors, myShowsToRepeat, noteToVendors, organizerDesk, registerForShow, repeatShow, report,
  requestReservation, saveImport, saveShowMap, setShowHours, updateShow,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

let organizer: User, other: User, vault: User, slabs: User, january: Show;
const told = (u: User) => listNotifications(u.id).filter((n) => n.kind === "organizer").map((n) => n.text.replace(/\u00a0/g, " "));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-01-10T15:00:00Z") });
  freshDb();
  [organizer, other, vault, slabs] = ["Org", "Other", "Vault", "Slabs"].map((x) => makeUser(x));
  january = createShow(organizer.id, {
    name: "Plano Card Show", starts_on: "2031-01-19", timezone: "America/Chicago", venue: "Civic Hall", city: "Plano", region: "TX", description: "35 tables, free parking.", table_count: 35, address: "2000 E Spring Creek Pkwy", entry: "5", entry_child: "0",
  });
  setShowHours(organizer.id, january.id, [{ opens: 600, closes: 960 }]);
  saveShowMap(organizer.id, january.id, addNumbers(EMPTY_MAP, { first: 1, last: 35, rows: 4, aisleEvery: 2, gapEvery: 0, direction: "across" }));
  registerForShow(vault.id, january.id, "17"); registerForShow(slabs.id, january.id, "3");
});
afterEach(() => { vi.useRealTimers(); });

describe("another date", () => {
  it("keeps a one-day show at one day, earlier or later, and a two-day show at two", () => {
    for (const d of ["2031-02-16", "2031-01-12"]) expect(updateShow(organizer.id, january.id, { starts_on: d })).toMatchObject({ starts_on: d, ends_on: d });
    const two = createShow(organizer.id, { name: "Two", starts_on: "2031-01-30", ends_on: "2031-01-31" });
    expect(updateShow(organizer.id, two.id, { starts_on: "2031-02-28" }).ends_on).toBe("2031-03-01");
    expect(updateShow(organizer.id, two.id, { starts_on: "2031-01-04" }).ends_on).toBe("2031-01-05");
  });
  it("is told to the vendors who joined, once a day with the latest dates, and to nobody when only a word changes", () => {
    updateShow(organizer.id, january.id, { description: "Bring your binders." });
    expect(told(vault)).toEqual([]);
    updateShow(organizer.id, january.id, { starts_on: "2031-02-16" });
    updateShow(organizer.id, january.id, { starts_on: "2031-02-23" });
    expect(told(vault)).toHaveLength(1);
    expect(told(vault)[0]).toMatch(/^New dates for Plano Card Show: .*Feb.* 23/);
    expect(told(slabs)).toHaveLength(1);
    expect([told(organizer), told(other)]).toEqual([[], []]);
  });
});

describe("same show, next date", () => {
  it("gives February's show from January's for one date, with its hall, map, times, entry and text", () => {
    const feb = repeatShow(organizer.id, january.id, "2031-02-16");
    expect(feb).toMatchObject({ name: "Plano Card Show", starts_on: "2031-02-16", ends_on: "2031-02-16", timezone: "America/Chicago", venue: "Civic Hall", city: "Plano", description: "35 tables, free parking.", table_count: 35, address: "2000 E Spring Creek Pkwy", entry: "$5", entry_child: "free" });
    expect(feb.slug).not.toBe(january.slug);
    expect(getShowHours(feb)).toEqual([{ opens: 600, closes: 960 }]);
    expect(getShowMap(feb.id)).toEqual(getShowMap(january.id));
    // Two maps from now on.
    saveShowMap(organizer.id, feb.id, EMPTY_MAP);
    expect(getShowMap(january.id)!.booths).toHaveLength(35);
  });
  it("signs nobody up and brings no card, hold, complaint or note; last time's vendors are only listed to be asked", () => {
    addCardsToCase(vault.id, january.id, saveImport(vault.id, "generic", [imported({ name: "Gengar" })]).cardIds);
    const reg = getRegistration(vault.id, january.id)!.id;
    requestReservation(other.id, getCase(reg)[0].show_card_id);
    report(other.id, "vendor", reg, "Rude", true);
    noteToVendors(organizer.id, january.id, "Hello");
    const before = [vault, slabs].map((u) => listNotifications(u.id).length), feb = repeatShow(organizer.id, january.id, "2031-02-16");
    expect(listVendors(feb.id)).toEqual([]);
    expect(organizerDesk(organizer.id, feb.id)).toEqual({ tables: [], reports: [], notes: [], left: 2, left_all: 4, left_fixes: 3, no_word: "You can write to everybody on the days of your show" });
    expect([vault, slabs].map((u) => listNotifications(u.id).length)).toEqual(before);
    expect(lastVendors(organizer.id, feb)!.vendors.map((v) => [v.name, v.booth])).toEqual([["Slabs", "3"], ["Vault", "17"]]);
    // Whoever has joined, blocked them, or wants no invitations is not in it.
    registerForShow(slabs.id, feb.id, "3"); blockPerson(vault.id, organizer.id);
    expect(lastVendors(organizer.id, feb)!.vendors).toEqual([]);
    expect(lastVendors(other.id, feb)).toBeNull();
    expect(lastVendors(organizer.id, january)).toBeNull();
  });
  it("is for the organizer, for a day to come, and once for a day", () => {
    expect(() => repeatShow(other.id, january.id, "2031-02-16")).toThrow("Only the organizer");
    expect(() => repeatShow(organizer.id, january.id, "2031-01-09")).toThrow("That day is over");
    expect(() => repeatShow(organizer.id, january.id, "soon")).toThrow("Pick the first day");
    repeatShow(organizer.id, january.id, "2031-02-16");
    expect(() => repeatShow(organizer.id, january.id, "2031-02-16")).toThrow("already");
    expect(getDb().prepare("SELECT COUNT(*) FROM shows").pluck().get()).toBe(2);
    expect([myShowsToRepeat(organizer.id).length, myShowsToRepeat(other.id)]).toEqual([2, []]);
  });
});
