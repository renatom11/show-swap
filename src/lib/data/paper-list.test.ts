import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { type LineTakenError, PAPER_KEPT_DAYS, addCardsToCase, addLine, changeLine, sayWhoLineIs, createCard, createShow, deleteAccount, deletePaper, getRegistration, letBack, organizerDesk, paperOf, registerForShow, repeatShow, savePaper, sweepPastShows, takeLastPaper, takeOff, todayIso, updateProfile, updateShow } from ".";
import { createUser } from "./accounts";
import { freshDb, makeUser } from "./testkit";

let organizer: User, other: User, dot: User, slabs: User, show: Show;
const PAPER = Array.from({ length: 35 }, (_, i) => `${i + 1} ${i === 16 ? "Dot" : i === 11 ? "Slabs" : `Zebra Table ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${i > 25 ? "x" : ""}`}`).join("\n");
const rows = () => (getDb().prepare("SELECT COUNT(*) AS n FROM paper_lists").get() as { n: number }).n;

beforeEach(() => {
  freshDb();
  organizer = createUser({ email: "org@example.com", name: "Org", password: "long enough" });
  [other, dot, slabs] = ["Other", "Dot Kowalski", "Slabs"].map((n) => makeUser(n));
  show = createShow(organizer.id, { name: "Hall", starts_on: todayIso() });
  registerForShow(dot.id, show.id, "47"); registerForShow(slabs.id, show.id, "12");
  addCardsToCase(slabs.id, show.id, [createCard(slabs.id, { name: "Lugia", category: "Pokemon" }).id]);
});

describe("the organizer's paper list", () => {
  it("takes 35 lines at once, and says who has joined with cards, without, or not", () => {
    expect(savePaper(organizer.id, show.id, PAPER)).toBe(35);
    const p = paperOf(organizer.id, show.id);
    expect([p.total, p.missing.length, p.bare.map((l) => l.name), p.ready.map((l) => l.name), p.extra]).toEqual([35, 33, ["Dot"], ["Slabs"], []]);
    expect(p.bare[0]).toMatchObject({ booth: "17", sameBooth: false, on: { booth: "47" } });
    expect(p.missing.map((l) => l.booth).slice(0, 3)).toEqual(["1", "2", "3"]);
    // One row, whatever its length. Saved again, it is the new one.
    savePaper(organizer.id, show.id, "1 Ann");
    expect([rows(), paperOf(organizer.id, show.id).total]).toEqual([1, 1]);
  });
  it("is for nobody else: not another account, a vendor of the show or another organizer", () => {
    savePaper(organizer.id, show.id, PAPER);
    for (const who of [other, dot]) {
      expect(() => paperOf(who.id, show.id)).toThrow("Only the organizer");
      expect(() => savePaper(who.id, show.id, "1 X")).toThrow("Only the organizer");
      deletePaper(who.id, show.id);
    }
    expect(paperOf(organizer.id, show.id).total).toBe(35);
  });
  it("does not call a table that was taken off \"not joined\", also under another name since, and somebody else at its number still is", () => {
    savePaper(organizer.id, show.id, "47 Dot\n12 Slabs\n12 Zebra");
    const at = (u: User) => getRegistration(u.id, show.id)!.id, seen = () => { const p = paperOf(organizer.id, show.id); return [p.missing.map((l) => l.name), p.nameless, p.off.map((l) => l.name || l.booth), p.extra.length]; };
    expect(seen()).toEqual([["Zebra"], [], [], 0]);
    takeOff(organizer.id, at(dot)); takeOff(organizer.id, at(slabs));
    expect(seen()).toEqual([["Zebra"], [], ["Slabs", "Dot"], 0]);
    updateProfile(slabs.id, { name: "Somebody" });
    expect(seen()[2]).toEqual(["Slabs", "Dot"]);
    letBack(organizer.id, at(dot));
    expect(seen()).toEqual([["Zebra"], [], ["Slabs"], 0]);
  });
  it("takes on somebody who signed up and is not on it, with one tap, and tells nobody", () => {
    const hank = makeUser("Hank's Hoops LLC"), at = () => getRegistration(hank.id, show.id)!.id, seen = () => paperOf(organizer.id, show.id);
    registerForShow(hank.id, show.id, "12"); savePaper(organizer.id, show.id, "47 Dot\n30 Zebra");
    expect(seen().extra.map((v) => [v.name, v.user])).toEqual([["Slabs", slabs.id], ["Hank's Hoops LLC", hank.id]]);
    const alerts = () => (getDb().prepare("SELECT COUNT(*) AS n FROM notifications").get() as { n: number }).n, before = alerts();
    expect(addLine(organizer.id, show.id, at())).toBe("Hank's Hoops LLC, 12, is on your list now."); addLine(organizer.id, show.id, at());
    expect(seen()).toMatchObject({ total: 3, extra: [{ name: "Slabs" }] }); expect(seen().text.split("\n")[2]).toBe("12, Hank's Hoops LLC");
    expect([...seen().bare].find((l) => l.on?.id === at())).toMatchObject({ booth: "12", sameBooth: true });
    expect(addLine(organizer.id, show.id, getRegistration(slabs.id, show.id)!.id)).toBe("Slabs, 12, is on your list now. Hank's Hoops LLC has 12 there too.");
    expect([alerts(), seen().extra]).toEqual([before, []]);
    // Without a number it is a line with a name alone.
    const tba = makeUser("Fly By Night Cards"); registerForShow(tba.id, show.id, "TBA"); addLine(organizer.id, show.id, getRegistration(tba.id, show.id)!.id);
    expect([...seen().bare].find((l) => l.name === "Fly By Night Cards")).toMatchObject({ booth: "", on: { name: "Fly By Night Cards" } });
    expect(() => addLine(dot.id, show.id, at())).toThrow("Only the organizer"); expect(() => addLine(organizer.id, show.id, 999)).toThrow("not at this show");
  });
  it("is read by no other part of the site, and signs nobody up", () => {
    const src = join(__dirname, "../.."), users = [] as string[];
    for (const f of readdirSync(src, { recursive: true, encoding: "utf8" })) if (/\.tsx?$/.test(f) && !/\.test\./.test(f) && /\bpaper_lists\b|\bpaperOf\b/.test(readFileSync(join(src, f), "utf8"))) users.push(f);
    // The list itself, and what the organizer prints from it: both ask who runs the show, and paperOf refuses everybody else.
    expect(users.sort()).toEqual(["app/shows/[slug]/edit/tables/PaperList.tsx", "app/shows/[slug]/slips/page.tsx", "lib/data/index.ts", "lib/data/leave-account.ts", "lib/data/paper-list.ts", "lib/db/schema.ts"]);
    savePaper(organizer.id, show.id, PAPER);
    expect(() => paperOf(dot.id, show.id)).toThrow();
    expect(organizerDesk(organizer.id, show.id).tables).toHaveLength(2);
    expect(JSON.stringify(getDb().prepare("SELECT name FROM users").all())).not.toContain("Zebra");
  });
  it("has one of 300 lines changed or taken out, and the other 299 are as they were", () => {
    const shops = Array.from({ length: 300 }, (_, i) => `${"ABCDEFGHIJKLMNOPQRST"[i % 20]}${Math.floor(i / 20) + 1}\tShop ${i} Hobby\tPerson ${i}\t(313) 555-0${100 + i}\t${i % 3 ? "Paid" : "Not paid"}`);
    savePaper(organizer.id, show.id, `Booth\tBusiness name\tContact name\tPhone\tPaid\n${shops.join("\n")}`);
    const all = () => paperOf(organizer.id, show.id).text.split("\n"), before = all(), seen = { booth: "A2", name: "Shop 20 Hobby, Person 20, Paid" };
    changeLine(organizer.id, show.id, seen, { booth: "a2, a3", name: "3 Brothers, Person 20, paid at the door (313) 555-0120" }, "both A2, A3");
    expect(all().filter((l, i) => l !== before[i])).toEqual(["A2, A3, 3 Brothers, Person 20, paid at the door"]);
    expect(() => changeLine(organizer.id, show.id, seen, null)).toThrow("not on your list any more");
    changeLine(organizer.id, show.id, { booth: "A1", name: "Shop 0 Hobby, Person 0, Not paid" }, null);
    expect(all()).toEqual(before.slice(1).map((l) => (l.startsWith("A2, ") ? "A2, A3, 3 Brothers, Person 20, paid at the door" : l)));
    const one = { booth: "B1", name: "Shop 1 Hobby, Person 1, Paid" };
    for (const who of [other, dot]) { expect(() => changeLine(who.id, show.id, one, null)).toThrow("Only the organizer"); expect(() => sayWhoLineIs(who.id, show.id, one, 1)).toThrow("Only the organizer"); }
    expect(() => changeLine(organizer.id, show.id, one, { booth: "by the door", name: "X" })).toThrow("Type the booth like A4");
    expect(() => changeLine(organizer.id, show.id, one, { booth: "", name: " " })).toThrow("Type a booth or a name");
  });
  it("swaps with a line that has no number, says of two others who they are, and offers no swap that puts a third one twice", () => {
    savePaper(organizer.id, show.id, "1 Ann\n2 Bea\n3, 4, Cy\n1 Dee\nEve");
    const text = () => paperOf(organizer.id, show.id).text.split("\n").sort(), taken = (seen: { booth: string; name: string }, booth: string) => { try { changeLine(organizer.id, show.id, seen, { booth, name: seen.name }); } catch (e) { return e as LineTakenError; } throw new Error("went through"); };
    expect(taken({ booth: "", name: "Eve" }, "2").swap).toEqual({ with: "2\tBea", note: "Eve goes to 2, and Bea has no number then. This changes your list and nobody’s table on ShowSwap." });
    expect(taken({ booth: "2", name: "Bea" }, "4").message).toBe("Cy has 3, 4 on your list. Swap the two?");
    expect(taken({ booth: "2", name: "Bea" }, "2, 3, 1")).toMatchObject({ message: "2, 3, 1 is taken on your list, by Ann (1) and Cy (3, 4) and Dee (1)", swap: undefined });
    // Dee would still be at Ann's old number.
    expect(taken({ booth: "1", name: "Ann" }, "2").swap).toBeUndefined();
    changeLine(organizer.id, show.id, { booth: "2", name: "Bea" }, { booth: "4", name: "Bea, Paid" }, "3, 4\tCy");
    expect(text()).toEqual(["1, Ann", "1, Dee", "2, Cy", "3, 4, Bea, Paid", "Eve"]);
  });
  it("does not count a stranger on somebody's number, until the organizer says it is the same vendor", () => {
    savePaper(organizer.id, show.id, "47 Linda Garcia Cards\n12 Slabs");
    const at = getRegistration(dot.id, show.id)!.id, p = () => paperOf(organizer.id, show.id), linda = { booth: "47", name: "Linda Garcia Cards" };
    expect(p()).toMatchObject({ missing: [linda], extra: [{ id: at, at: linda }], ready: [{ on: { name: "Slabs" } }] });
    sayWhoLineIs(organizer.id, show.id, linda, at);
    expect(p()).toMatchObject({ missing: [], extra: [], bare: [{ on: { id: at }, by: "said" }] });
    // It stays with the line when the whole list is pasted again.
    savePaper(organizer.id, show.id, "12 Slabs\n47 Linda Garcia Cards\n50 New");
    expect(p().bare).toMatchObject([{ by: "said" }]);
    expect(() => sayWhoLineIs(organizer.id, show.id, linda, 999)).toThrow("not at this show");
    sayWhoLineIs(organizer.id, show.id, linda, 0);
    expect(p().extra).toMatchObject([{ id: at }]);
  });
  it("can be deleted, goes with the account, and goes by itself after the show", () => {
    savePaper(organizer.id, show.id, PAPER);
    deletePaper(organizer.id, show.id);
    expect([rows(), paperOf(organizer.id, show.id).total]).toEqual([0, 0]);
    savePaper(organizer.id, show.id, PAPER);
    sweepPastShows(new Date(Date.now() + (PAPER_KEPT_DAYS - 2) * 86_400_000));
    expect(rows()).toBe(1);
    sweepPastShows(new Date(Date.now() + (PAPER_KEPT_DAYS + 2) * 86_400_000));
    expect(rows()).toBe(0);
    savePaper(organizer.id, show.id, PAPER);
    // The show stays, because vendors are part of it. The list does not.
    deleteAccount(organizer.id, "long enough");
    expect([rows(), getDb().prepare("SELECT id FROM shows").all().length]).toEqual([0, 1]);
  });
  it("starts the next show's field with the lines of this one, and saves nothing by itself", () => {
    savePaper(organizer.id, show.id, "17 Dot");
    const next = repeatShow(organizer.id, show.id, "2099-02-01");
    expect(paperOf(organizer.id, next.id)).toMatchObject({ text: "17, Dot", from: "Hall", total: 0, missing: [] });
    expect(rows()).toBe(1);
  });
  it("keeps the tables without a name apart from who has not joined", () => {
    savePaper(organizer.id, show.id, ["12 Slabs", "47 Dot", ...Array.from({ length: 27 }, (_, i) => `${60 + i} Zebra ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${i > 25 ? "x" : ""}`), "1", "2", "3", "4", "5", "6"].join("\n"));
    const p = paperOf(organizer.id, show.id);
    expect([p.total, p.missing.length, p.nameless]).toEqual([35, 27, ["1", "2", "3", "4", "5", "6"]]);
  });
  it("gives the next show last time's list in one tap, only to its organizer, and each list is deleted by itself", () => {
    savePaper(organizer.id, show.id, "17 Dot\n12 Slabs");
    const next = repeatShow(organizer.id, show.id, "2099-02-01");
    expect(paperOf(organizer.id, next.id)).toMatchObject({ offer: 2, total: 0 });
    expect(() => takeLastPaper(other.id, next.id, true)).toThrow("Only the organizer");
    expect([takeLastPaper(organizer.id, next.id, true), rows()]).toEqual([2, 2]);
    expect(paperOf(organizer.id, next.id)).toMatchObject({ offer: 0, total: 2, text: "17, Dot\n12, Slabs" });
    expect(() => takeLastPaper(organizer.id, next.id, false)).toThrow("already");
    deletePaper(organizer.id, next.id);
    expect([paperOf(organizer.id, next.id).total, paperOf(organizer.id, show.id).total]).toEqual([0, 2]);
    takeLastPaper(organizer.id, next.id, true);
    deletePaper(organizer.id, show.id);
    expect([paperOf(organizer.id, next.id).total, paperOf(organizer.id, show.id).total]).toEqual([2, 0]);
  });
  it("takes no for an answer, and a list can still be pasted", () => {
    savePaper(organizer.id, show.id, "17 Dot");
    const next = repeatShow(organizer.id, show.id, "2099-02-01");
    takeLastPaper(organizer.id, next.id, false);
    expect(paperOf(organizer.id, next.id)).toMatchObject({ offer: 0, total: 0, text: "", from: "" });
    expect(paperOf(organizer.id, show.id).total).toBe(1);
    expect(savePaper(organizer.id, next.id, "3 Ann")).toBe(1);
  });
  it("says what is wrong with an empty or a far too long one, and keeps the old one", () => {
    savePaper(organizer.id, show.id, "17 Dot");
    for (const [text, why] of [["  \n", "at least one line"], ["1 A\n".repeat(501), "500 lines is the most"], [`1 ${"x".repeat(200)}`, "too long for a name"]]) expect(() => savePaper(organizer.id, show.id, text)).toThrow(why);
    expect(paperOf(organizer.id, show.id).total).toBe(1);
    updateShow(organizer.id, show.id, { name: "Hall 2" });
    expect(paperOf(organizer.id, show.id).total).toBe(1);
  });
});
