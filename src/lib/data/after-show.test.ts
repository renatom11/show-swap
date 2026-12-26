// What must be gone: plans once their show is over, and what was noted about a table or a card once it is no more. A database from before
// numbers were written down gave the number of the newest row that went to the next one that came.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addSellLine, beenBefore, beforePage, createCard, createShow, createWant, deleteAccount, deleteCard, finishStop, getHunt, getMyCard, getRegistration, getWalk, kidsHuntsPast, leaveShow, listMyCards,
  openQuickTable, quickView, registerForShow, saveImport, saveQuick, searchShow, setKidsLine, startHunt, sweepPastShows,
} from "./index";
import { freshDb, imported, makeUser, numberComesAgain } from "./testkit";

let org: User, me: User, them: User, show: Show;
/** Noon on the day of the show in Detroit, and 8:20 that morning. */
const NOON = "2027-01-16T17:00:00.000Z", MORNING = "2027-01-16T13:20:00.000Z";
const count = (table: string) => (getDb().prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const fill = (u: User, ...names: string[]) => {
  registerForShow(u.id, show.id, "B1");
  addCardsToCase(u.id, show.id, saveImport(u.id, "generic", names.map((name) => imported({ name, category: "Pokemon", set_name: "Jungle", market_cents: 5000 }))).cardIds);
  return getRegistration(u.id, show.id)!.id;
};
beforeEach(() => {
  freshDb();
  [org, me, them] = ["Org", "Me", "Them"].map((n) => makeUser(n));
  show = createShow(org.id, { name: "Expo", starts_on: "2027-01-16", timezone: "America/Detroit" });
});

describe("after a show", () => {
  it("groups, plans and lists go two days later, without anybody starting another", () => {
    startHunt(me.id, show.id, { name: "Me", wants: [] }, NOON);
    addSellLine(me.id, show.id, "A box of baseball", "", NOON);
    getDb().prepare("INSERT INTO trade_ups (user_id, show_id, plan, updated_at) VALUES (?, ?, '{}', '')").run(me.id, show.id);
    sweepPastShows("2027-01-17T17:00:00.000Z");
    expect(["hunt_groups", "hunt_people", "trade_ups", "selling_lists"].map(count)).toEqual([1, 1, 1, 1]);
    sweepPastShows("2027-01-19T17:00:00.000Z");
    expect(["hunt_groups", "hunt_people", "trade_ups", "selling_lists"].map(count)).toEqual([0, 0, 0, 0]);
  });
});

describe("a table that joins after another has left", () => {
  const away: [string, () => void][] = [["left the show", () => leaveShow(them.id, show.id)], ["deleted their account", () => deleteAccount(them.id, "password1")]];
  it.each(away)("is on the walk of a group that had been to the one that %s", (_, go) => {
    const old = fill(them, "Umbreon");
    createWant(me.id, { query: "umbreon" }); createWant(org.id, { query: "umbreon" });
    const wants = (u: User) => (getDb().prepare("SELECT id FROM wants WHERE user_id = ?").all(u.id) as { id: number }[]).map((w) => w.id);
    startHunt(me.id, show.id, { name: "Me", wants: wants(me) }, NOON);
    finishStop(me.id, show.id, old, NOON);
    go();
    numberComesAgain("show_vendors");
    const next = makeUser("Next");
    expect(fill(next, "Umbreon")).toBe(old);
    expect(getHunt(me.id, show.id, NOON)!.count.mine).toBe(1);
    expect(getWalk(me.id, show.id, NOON).stops.map((s) => s.vendor_name)).toEqual(["Next"]);
  });
  it.each(away)("is not ticked on another dealer's round for the one that %s", (_, go) => {
    registerForShow(me.id, show.id, "A1");
    const old = fill(them, "Lugia");
    beenBefore(me.id, show.id, [{ id: old, been: true }], MORNING);
    go();
    numberComesAgain("show_vendors");
    expect(fill(makeUser("Next"), "Lugia")).toBe(old);
    expect(beenBefore(me.id, show.id, [], MORNING)).toEqual([]);
    expect(beforePage(me.id, show.id, MORNING)!.view).not.toBeNull();
  });
  it.each(away)("starts its own count of kids' hunts after the one that %s", (_, go) => {
    const old = fill(them, "Lugia");
    getDb().prepare("INSERT INTO kids_hunts (show_id, day, led) VALUES (?, ?, ?)").run(show.id, show.starts_on, JSON.stringify({ [old]: 7 }));
    setKidsLine(them.id, old, "Dollar box for kids");
    expect(kidsHuntsPast(them.id, old)).toBe(7);
    go();
    numberComesAgain("show_vendors");
    const next = makeUser("Next");
    expect(fill(next, "Lugia")).toBe(old);
    setKidsLine(next.id, old, "Dollar box for kids");
    expect(kidsHuntsPast(next.id, old)).toBeNull();
  });
});

describe("a card added after a quick one was deleted in My cards", () => {
  it("is not changed or taken out by a phone that still has the line", () => {
    openQuickTable(me.id, show.id, "A1", NOON);
    saveQuick(me.id, show.id, [{ key: "line-1", text: "lugia neo genesis" }], NOON);
    const [quick] = listMyCards(me.id);
    deleteCard(me.id, quick.id);
    numberComesAgain("cards");
    const other = createCard(me.id, { name: "Honus Wagner", category: "Baseball" });
    expect(other.id).toBe(quick.id);
    addCardsToCase(me.id, show.id, [other.id]);
    expect(quickView(me.id, show, getRegistration(me.id, show.id)!, NOON).lines).toEqual([]);
    saveQuick(me.id, show.id, [{ key: "line-1", text: "lugia neo genesis psa 9" }], NOON);
    expect(getMyCard(me.id, other.id)).toMatchObject({ name: "Honus Wagner", grade: "" });
    saveQuick(me.id, show.id, [{ key: "line-1", text: "", gone: true }], NOON);
    expect(searchShow(show.id).map((e) => e.name)).toEqual(["Honus Wagner"]);
  });
});
