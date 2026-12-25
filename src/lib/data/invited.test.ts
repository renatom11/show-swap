// The invitation of one line on the organizer's list: its own code, one account, and the booth the organizer gave away.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { addCardsToCase, assertTableFree, changeLine, createCard, createShow, fixBooth, getRegistration, getShow, invitedAs, leaveShow, listNotifications, openInvited, paperOf, putLineBack, registerForShow, savePaper, sayWhoLineIs, takeOff, todayIso } from ".";
import { freshDb, makeUser } from "./testkit";

let organizer: User, rudy: User, pam: User, show: Show;
const booth = (u: User) => getRegistration(u.id, show.id)?.booth, told = (u: User) => listNotifications(u.id).map((n) => n.text).join("\n");
const line = (name: string) => { const p = paperOf(organizer.id, show.id); return [...p.missing, ...p.bare, ...p.ready].find((l) => l.name.startsWith(name))!; };

beforeEach(() => {
  freshDb();
  [organizer, rudy, pam] = ["Org", "Rudy Rude", "Pam Pokemon"].map((n) => makeUser(n));
  show = getShow(createShow(organizer.id, { name: "Kit Swap", starts_on: todayIso(), timezone: "UTC" }).id)!;
  savePaper(organizer.id, show.id, "B7\tPam Pokemon\tPam Poe\t\tNot paid\nB8\tTim's Slabs\tTim");
});

describe("an invitation with a code", () => {
  it("says the booth and the shop of its line, each line another one, and nothing for a code that is made up", () => {
    const a = line("Pam").code!, b = line("Tim").code!;
    expect([a, b].every((c) => /^[0-9a-f]{16}$/.test(c)) && a !== b).toBe(true);
    expect(invitedAs(show, a)).toEqual({ booth: "B7", name: "Pam Pokemon" });
    for (const no of ["", "0".repeat(16), a.slice(0, 15), `${a}0`, a.toUpperCase().replace(/\d/g, "A")]) expect(invitedAs(show, no)).toBeNull();
    const other = createShow(organizer.id, { name: "Another", starts_on: todayIso(), timezone: "UTC" });
    expect(invitedAs(other, a)).toBeNull();
  });
  it("gets its booth from a table that only typed the number, and both that one and the organizer are told", () => {
    registerForShow(rudy.id, show.id, "B7");
    const card = createCard(rudy.id, { name: "Lugia", category: "Pokemon" }).id, code = line("Pam").code!;
    addCardsToCase(rudy.id, show.id, [card]);
    expect(() => assertTableFree(show, "Pam Pokemon", "B7")).toThrow("taken by Rudy Rude");
    assertTableFree(show, "Pam Pokemon", "B7", code);
    openInvited(pam.id, show.id, "B7", code);
    expect([booth(pam), booth(rudy)]).toEqual(["B7", ""]);
    expect(told(rudy)).toContain("This number was given to another table. The organizer tells you yours.");
    expect(told(rudy)).not.toContain("Pam");
    expect(told(organizer)).toContain("Pam Pokemon joined Kit Swap with your invitation and has booth B7. Rudy Rude had typed that number before.");
    expect(getDb().prepare("SELECT 1 FROM show_cards WHERE card_id = ?").get(card)).toBeTruthy();
    // Asked twice, it is done once.
    openInvited(pam.id, show.id, "B7", code);
    expect(listNotifications(rudy.id)).toHaveLength(1);
  });
  it("also wins against somebody who took the name along with the number", () => {
    const fake = makeUser("Pam  Pokemon");
    registerForShow(fake.id, show.id, "B7");
    const code = line("Pam").code!;
    assertTableFree(show, "Pam Pokemon", "B7", code);
    openInvited(pam.id, show.id, "B7", code);
    expect([booth(pam), booth(fake)]).toEqual(["B7", ""]);
  });
  it("leaves a table of several its other numbers", () => {
    registerForShow(rudy.id, show.id, "B6, B7");
    openInvited(pam.id, show.id, "B7", line("Pam").code!);
    expect([booth(pam), booth(rudy)]).toEqual(["B7", "B6"]);
  });
  it("works for one account, and only for its own booth", () => {
    const code = line("Pam").code!, tim = makeUser("Tim's Slabs");
    registerForShow(tim.id, show.id, "B8");
    expect(() => openInvited(pam.id, show.id, "B8", code)).toThrow("taken by Tim's Slabs");
    openInvited(pam.id, show.id, "B7", code);
    expect([invitedAs(show, code), line("Pam")]).toMatchObject(["used", { on: { name: "Pam Pokemon" }, by: "said" }]);
    expect(() => openInvited(rudy.id, show.id, "B7", code)).toThrow("taken by Pam Pokemon");
    // Whoever left can come back with it.
    leaveShow(pam.id, show.id);
    expect(openInvited(pam.id, show.id, "B7", code).booth).toBe("B7");
  });
  it("does not move a table the organizer put there, or has on another line with that number", () => {
    registerForShow(rudy.id, show.id, "C1");
    fixBooth(organizer.id, getRegistration(rudy.id, show.id)!.id, "B7", "C1");
    expect(() => openInvited(pam.id, show.id, "B7", line("Pam").code!)).toThrow("taken by Rudy Rude");
    freshRudy("B9\tPam Pokemon\nB9\tRudy Rude");
    expect(() => openInvited(pam.id, show.id, "B9", line("Pam").code!)).toThrow("taken by Rudy Rude");
    expect(booth(rudy)).toBe("B9");
  });
  const freshRudy = (list: string) => { leaveShow(rudy.id, show.id); savePaper(organizer.id, show.id, list); registerForShow(rudy.id, show.id, "B9"); };
  it("stays with its line when a note, the booth or the rest of the list changes, and is a new one once the table that used it is not there", () => {
    const code = line("Pam").code!, tims = line("Tim").code!;
    changeLine(organizer.id, show.id, line("Pam"), { booth: "B9", name: "Pam Pokemon, Pam Poe, Paid" });
    expect(invitedAs(show, code)).toEqual({ booth: "B9", name: "Pam Pokemon" });
    savePaper(organizer.id, show.id, "A1 Ann\nB10\tPam Pokemon\tPam Poe\t\tPaid\nB8\tTim's Slabs\tTim");
    expect([invitedAs(show, code), invitedAs(show, tims)]).toEqual([{ booth: "B10", name: "Pam Pokemon" }, { booth: "B8", name: "Tim's Slabs" }]);
    changeLine(organizer.id, show.id, line("Tim"), null);
    expect(invitedAs(show, tims)).toBeNull();
    // Rudy used Pam's link.
    openInvited(rudy.id, show.id, "B10", code);
    takeOff(organizer.id, getRegistration(rudy.id, show.id)!.id);
    const again = line("Pam").code!;
    expect([again === code, invitedAs(show, code), invitedAs(show, again)]).toEqual([false, null, { booth: "B10", name: "Pam Pokemon" }]);
  });
  it("still works for a line that was taken out by mistake and put back, or that swapped its booth on the list", () => {
    const was = line("Pam"), at = changeLine(organizer.id, show.id, was, null);
    expect(invitedAs(show, was.code!)).toBeNull();
    putLineBack(organizer.id, show.id, was, at);
    expect(invitedAs(show, was.code!)).toEqual({ booth: "B7", name: "Pam Pokemon" });
    // A code that another line has, or that is none, is not taken over.
    putLineBack(organizer.id, show.id, { booth: "B9", name: "Zoe", code: was.code }, 2);
    putLineBack(organizer.id, show.id, { booth: "C1", name: "Quinn", code: "crooks" }, 3);
    expect(new Set(["Pam", "Tim", "Zoe", "Quinn"].map((n) => line(n).code)).size).toBe(4);
    expect(line("Quinn").code).toMatch(/^[0-9a-f]{16}$/);
  });
  it("is a new one when the organizer says it is not the same vendor, and lists from before get codes", () => {
    const code = line("Pam").code!;
    openInvited(rudy.id, show.id, "B7", code);
    sayWhoLineIs(organizer.id, show.id, line("Pam"), 0);
    expect(line("Pam").on).toBeNull();
    expect(invitedAs(show, line("Pam").code!)).toEqual({ booth: "B7", name: "Pam Pokemon" });
    getDb().prepare("UPDATE paper_lists SET lines = ?").run('[["B7","Pam Pokemon"],["B8","Tim"]]');
    expect(invitedAs(show, line("Pam").code!)).toEqual({ booth: "B7", name: "Pam Pokemon" });
    expect(line("Pam").code).toBe(line("Pam").code);
  });
});
