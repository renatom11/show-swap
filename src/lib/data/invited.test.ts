// The invitation of one line on the organizer's list: its own code, one account, and the booth the organizer gave away.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { asksWho } from "@/lib/paper-list";
import { addCardsToCase, assertTableFree, changeLine, createCard, createShow, fixBooth, getRegistration, getShow, invitedAs, leaveShow, listNotifications, openInvited, paperOf, putLineBack, registerForShow, savePaper, sayWhoLineIs, takeOff, todayIso, sameVendor, notThem, updateRegistration } from ".";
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
    expect(told(rudy)).toContain("This number was given to another table. If you have booked a table, ask the organizer.");
    expect(told(rudy)).not.toContain("Pam");
    expect(told(organizer)).toContain("Pam Pokemon joined Kit Swap with your invitation and has booth B7. Rudy Rude had that number before.");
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
  it("gets its booth from a table the organizer moved there, which can be given another number the same day", () => {
    registerForShow(rudy.id, show.id, "C1");
    const id = getRegistration(rudy.id, show.id)!.id;
    fixBooth(organizer.id, id, "B7", "C1");
    const code = line("Pam").code!;
    assertTableFree(show, "Pam Pokemon", "B7", code);
    openInvited(pam.id, show.id, "B7", code);
    expect([booth(pam), booth(rudy)]).toEqual(["B7", ""]);
    expect(told(rudy)).toContain("This number was given to another table. If you have booked a table, ask the organizer.");
    expect(told(organizer)).toContain("Rudy Rude had that number before");
    fixBooth(organizer.id, id, "C2", "");
    expect(booth(rudy)).toBe("C2");
  });
  it("also gets a booth the organizer closed with the table they took off, and the name stays closed", () => {
    registerForShow(rudy.id, show.id, "B7");
    takeOff(organizer.id, getRegistration(rudy.id, show.id)!.id);
    const code = line("Pam").code!;
    assertTableFree(show, "Pam Pokemon", "B7", code);
    expect(openInvited(pam.id, show.id, "B7", code).booth).toBe("B7");
    expect(() => registerForShow(makeUser("Rudy Rude").id, show.id, "D1")).toThrow("closed this name");
  });
  it("joins without a number where two lines have one booth, and beside a table the organizer is sure of or their own. The organizer is told", () => {
    const joins = () => { const code = line("Pam").code!; assertTableFree(show, "Pam Pokemon", "B9", code); return openInvited(pam.id, show.id, "B9", code).booth; };
    savePaper(organizer.id, show.id, "B9\tPam Pokemon\nB9\tRudy Rude");
    openInvited(rudy.id, show.id, "B9", line("Rudy").code!);
    expect([joins(), booth(rudy)]).toEqual(["", "B9"]);
    expect(told(organizer)).toContain("Pam Pokemon joined Kit Swap with your invitation for booth B9, where Rudy Rude is already. Pam Pokemon has no number yet: give them one under Your tables.");
    expect(told(rudy)).toBe("");
    leaveShow(pam.id, show.id); leaveShow(rudy.id, show.id);
    savePaper(organizer.id, show.id, "B9\tPam Pokemon\nC1\tSlab City");
    registerForShow(rudy.id, show.id, "B9");
    sayWhoLineIs(organizer.id, show.id, line("Slab"), getRegistration(rudy.id, show.id)!.id);
    expect([joins(), booth(rudy)]).toEqual(["", "B9"]);
    leaveShow(pam.id, show.id); leaveShow(rudy.id, show.id);
    registerForShow(organizer.id, show.id, "B9");
    expect([joins(), booth(organizer)]).toEqual(["", "B9"]);
  });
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
    expect(invitedAs(show, code)).toBeNull();
    expect(invitedAs(show, line("Pam").code!)).toEqual({ booth: "B7", name: "Pam Pokemon" });
    getDb().prepare("UPDATE paper_lists SET lines = ?").run('[["B7","Pam Pokemon"],["B8","Tim"]]');
    expect(invitedAs(show, line("Pam").code!)).toEqual({ booth: "B7", name: "Pam Pokemon" });
    expect(line("Pam").code).toBe(line("Pam").code);
  });
});

describe("somebody else has used the invitation", () => {
  const used = (name: string) => { const u = makeUser(name); openInvited(u.id, show.id, "B7", line("Pam").code!); return u; }, asked = (l = line("Pam")) => l.on !== null && asksWho(l, l.on.name);
  it("keeps the booth and asks the organizer once. One tap says yes", () => {
    const pams = used("Pam's Pokemon LLC");
    expect(booth(pams)).toBe("B7");
    expect(told(organizer)).toContain("Pam's Pokemon LLC used the invitation for Pam Pokemon, B7, at Kit Swap. Same vendor?");
    expect(asked()).toBe(true);
    sameVendor(organizer.id, show.id, line("Pam"));
    expect([asked(), booth(pams), line("Pam").on?.name]).toEqual([false, "B7", "Pam's Pokemon LLC"]);
    // Also after a note, the whole list again, or a line taken out of it.
    changeLine(organizer.id, show.id, line("Pam"), { booth: "B7", name: "Pam Pokemon, Pam Poe, Paid" });
    savePaper(organizer.id, show.id, "B7\tPam Pokemon\nB8\tTim's Slabs\tTim");
    expect(asked()).toBe(false);
    // Now the organizer is sure of them: a second line at that booth does not get it.
    savePaper(organizer.id, show.id, "B7\tPam Pokemon\nB7\tTim's Slabs");
    expect(openInvited(makeUser("Tim's Slabs").id, show.id, "B7", line("Tim").code!).booth).toBe("");
    expect(booth(pams)).toBe("B7");
  });
  it("asks nothing about the shop or the person of the line", () => {
    used("PAM  POKEMON"); expect(asked()).toBe(false);
    freshDb(); organizer = makeUser("Org"); show = getShow(createShow(organizer.id, { name: "Kit Swap", starts_on: todayIso(), timezone: "UTC" }).id)!;
    savePaper(organizer.id, show.id, "B7\tPam Pokemon\tPam Poe");
    used("Pam Poe"); expect(asked()).toBe(false);
    expect(told(organizer)).not.toContain("Same vendor");
  });
  it.each(["Swap King", "Pam Pokemon Cards"])("“No, not them” takes the booth back from %s, and the vendor joins with the new invitation", (name) => {
    const old = line("Pam").code!, king = used(name);
    expect(() => notThem(king.id, show.id, line("Pam"))).toThrow("Only the organizer");
    expect(notThem(organizer.id, show.id, line("Pam"))).toBe(`${name} does not have booth B7 any more, and has been told.`);
    expect([booth(king), line("Pam").on]).toEqual(["", null]);
    expect(told(king)).toContain("This number was given to another table. If you have booked a table, ask the organizer.");
    expect(told(king)).not.toContain("Pam Poe");
    const again = line("Pam").code!;
    expect([again === old, invitedAs(show, old), invitedAs(show, again)]).toEqual([false, null, { booth: "B7", name: "Pam Pokemon" }]);
    // Typed again meanwhile: it goes to Pam all the same.
    updateRegistration(king.id, getRegistration(king.id, show.id)!.id, { booth: "B7" });
    expect(openInvited(pam.id, show.id, "B7", again).booth).toBe("B7");
    expect([booth(king), line("Pam").on?.name]).toEqual(["", "Pam Pokemon"]);
  });
});
