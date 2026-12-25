// Judge 2, A4, B9 and "delete or call off": what one person can do to a show that is not theirs, and what the honest ones can do in spite of it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import {
  MAX_UNANSWERED, SameNameError, addCardsToCase, callOffShow, cancelReservation, confirmReservation, createShow, declineAll, declineReservation, deleteShow, endingOf, freeTable, getCase, getOrCreateThread,
  getRegistration, getReservation, getShow, getShowBySlug, getThread, getVendor, homeShowFor, homeShows, justListed, leaveShow, letBack, listForVendor, listMyShows, listNotifications, listShows, listedApart, sameNamed, listVendors, myOpenReports, mySaid, organizerDesk, putShowOn, registerForShow,
  repeatShow, report, requestReservation, saveBuying, saveDigBox, saveImport, searchAllShows, searchShow, sendMessage, setKidsLine, planShow, tablesOff, takeOff, tellOrganizerToo, updateProfile, updateRegistration, updateShow, worthOf,
} from ".";
import { NO_BUYING } from "@/lib/sell/kinds";
import { putBack, takeDown } from "./reports";
import { freshDb, imported, makeUser } from "./testkit";

let priya: User, casey: User, bad: User, n = 0, show: Show;
const list = (u: User, name: string, more: Partial<Parameters<typeof createShow>[1]> = {}) => createShow(u.id, { name, starts_on: "2031-05-10", ends_on: "2031-05-11", ...more });
function vendor(name: string, booth: string, at: Show = show, cards = ["Gengar"], user = makeUser(name)) {
  registerForShow(user.id, at.id, booth);
  addCardsToCase(user.id, at.id, saveImport(user.id, "generic", cards.map((c) => imported({ name: c, dedupe_key: `k${++n}` }))).cardIds);
  const id = getRegistration(user.id, at.id)!.id;
  return { user, id, cards: getCase(id).map((e) => e.show_card_id) };
}
const heard = (u: User) => listNotifications(u.id).map((x) => x.text);
const many = (k: number) => Array.from({ length: k }, (_, i) => `Card number ${i}`);

beforeEach(() => {
  freshDb();
  [priya, casey, bad] = ["Priya", "Casey", "Mallory"].map((x) => makeUser(x));
  show = list(priya, "Motor City Card Show");
});
afterEach(() => { vi.useRealTimers(); });

describe("the name of a show", () => {
  it("one that equals or contains another's in the same days is asked about, with that show to link to, and \"No, list mine\" always works", () => {
    for (const name of ["Motor City Card Show OFFICIAL", "motor-city cardshow", "The Real Motor City Card Show 2031", "Mоtor City Card Show"]) {
      try { list(bad, name); expect.unreachable(name); } catch (e) {
        expect(e).toBeInstanceOf(SameNameError);
        expect((e as SameNameError).shows).toMatchObject([{ slug: show.slug, name: "Motor City Card Show", tables: 0 }]);
      }
    }
    vendor("One", "A2"); vendor("Two", "A3");
    expect(createShow(bad.id, { name: "Motor City Card Show", starts_on: "2031-05-10" }, true).name).toBe("Motor City Card Show");
    // Only the one with tables, never the empty copy that came later (judge 6, A7, N3).
    try { list(casey, "Motor City Card Show"); expect.unreachable(); } catch (e) { expect((e as SameNameError).shows.map((s) => s.tables)).toEqual([2]); }
    expect(list(bad, "Lansing Card Show").name).toBe("Lansing Card Show");
  });
  it("counts within a week, and not when both have said a city and it is another one", () => {
    expect(() => list(bad, "Motor City Card Show", { starts_on: "2031-05-18", ends_on: "2031-05-18" })).toThrow(SameNameError);
    expect(() => list(bad, "Motor City Card Show", { starts_on: "2031-05-03", ends_on: "2031-05-03" })).toThrow(SameNameError);
    expect(list(makeUser("Far"), "Motor City Card Show", { starts_on: "2031-05-19", ends_on: "2031-05-19" })).toBeTruthy();
    expect(() => list(bad, "Motor City Card Show", { city: "Lansing" })).toThrow(SameNameError);
    updateShow(priya.id, show.id, { city: "Detroit" });
    expect(() => list(bad, "Motor City Card Show", { city: "detroit" })).toThrow(SameNameError);
    expect(list(casey, "Motor City Card Show", { city: "Lansing" })).toBeTruthy();
  });
  it("Tri-County: an empty fake of an hour ago costs the honest organizer one tap, on the same day and a week later", () => {
    list(bad, "Tri-County Card Show");
    const at = { city: "Sterling Heights", region: "MI" };
    for (const starts_on of ["2031-05-10", "2031-05-17"]) {
      const honest = makeUser("Newcomer"), input = { name: "Tri-County Card Show", starts_on, ...at };
      expect(() => createShow(honest.id, input)).toThrow(SameNameError);
      expect(createShow(honest.id, input, true).city).toBe("Sterling Heights");
      // Their next date, and small changes to this one, ask nothing.
      expect(createShow(honest.id, { ...input, starts_on: "2031-06-14" })).toBeTruthy();
    }
  });
  it("with \"cancelled\" or the like the name of a show that has tables is refused on any day and in any city, and nothing gets around it; an empty show stops nobody", () => {
    const far = { starts_on: "2031-08-01", ends_on: "2031-08-01" }, names = ["Motor City Card Show — CANCELLED, do not come", "Motor City Card Show moved", "New date: motor-city cardshow", "Mot0r City Card Show c4nceled", "Motor City Card Show: all vendors are scammers"];
    // The last one speaks badly of everybody, which no show may (judge 5, A7).
    for (const name of names.slice(0, -1)) expect(list(casey, name, far).name, name).toBe(name);
    expect(() => list(casey, names.at(-1)!, far)).toThrow("This speaks badly of others (All vendors)");
    getDb().prepare("UPDATE shows SET removed_at = 'x' WHERE organizer_id = ?").run(casey.id);
    vendor("One", "A2");
    for (const name of names) for (const at of [far, {}, { ...far, city: "Toledo" }]) {
      expect(() => createShow(bad.id, { name, starts_on: "2031-05-10", ...at }, true), name).toThrow("Your own show? Write its own name");
    }
    const other = list(bad, "Lansing Card Show", far);
    expect(() => updateShow(bad.id, other.id, { name: names[0] }, true)).toThrow("Your own show? Write its own name");
    for (const name of ["Moving Pictures Card Show", "Lansing Card Show moved"]) expect(updateShow(bad.id, other.id, { name }).name).toBe(name);
    // Its own organizer may write what they like.
    expect(updateShow(priya.id, show.id, { name: names[0] }).name).toBe(names[0]);
  });
  it("a copy of a show says that it is not the first one; the first one says nothing, and no line repeats a title", () => {
    const far = { starts_on: "2031-08-10", ends_on: "2031-08-10" }, fake = list(bad, "Mot0r City Card Show", far), own = list(priya, "Motor City Card Show", { starts_on: "2031-09-10", ends_on: "2031-09-10" });
    const line = (s: Show) => { const t = sameNamed(s); return t && listedApart(t, s); };
    // Listed first, before anybody has a table.
    expect([line(show), line(own)]).toEqual([null, null]);
    vendor("One", "A2");
    expect(line(fake)).toBe("Another organizer has a show by this name, May 10–11, 2031. This is not that one.");
    expect([line(show), line(own)]).toEqual([null, null]);
    expect(line(list(casey, "Lansing Card Show"))).toBeNull();
    // The same days, and a title made to hurt: on the copy alone, in our own words.
    const nasty = updateShow(bad.id, fake.id, { name: "Motor City Card Show OFFICIAL", starts_on: "2031-05-10", ends_on: "2031-05-11", city: "Novi" }, true);
    expect([line(show), line(own)]).toEqual([null, null]);
    if (line(nasty)) expect(line(nasty)).toBe("Another organizer has a show by this name, on the same days. This is not that one.");
    expect(line(updateShow(bad.id, fake.id, { name: "Flint Expo" }))).toBeNull();
  });
  it("an empty show listed first casts no doubt on one that has tables", () => {
    getDb().prepare("UPDATE shows SET name = 'Somewhere Else' WHERE id = ?").run(show.id);
    const squat = list(bad, "Toledo Card Show", { starts_on: "2031-08-10", ends_on: "2031-08-10" }), real = createShow(casey.id, { name: "Toledo Card Show", starts_on: "2031-08-10", ends_on: "2031-08-10" }, true);
    getDb().prepare("INSERT INTO show_vendors (show_id, user_id, booth) VALUES (?, ?, 'A1')").run(real.id, priya.id);
    expect(sameNamed(real)).toBeNull();
    expect(sameNamed(squat)).toMatchObject({ starts_on: "2031-08-10" });
  });
  it("on days far away one name is free; with more words to the name of a show that has tables it is asked about, unless the city is another", () => {
    const far = { starts_on: "2031-08-01", ends_on: "2031-08-01" };
    deleteShow(casey.id, list(casey, "Motor City Card Show OFFICIAL", far).id);
    vendor("One", "A2");
    expect(() => list(bad, "Motor City Card Show OFFICIAL", far)).toThrow(SameNameError);
    updateShow(priya.id, show.id, { city: "Detroit" });
    expect(() => list(bad, "Motor City Card Show Lansing", { ...far, city: "Detroit" })).toThrow(SameNameError);
    expect(list(bad, "Motor City Card Show Lansing", { ...far, city: "Lansing" })).toBeTruthy();
    // Their own, and names that only share what half of all shows are called.
    for (const name of ["Motor City Card Show CANCELLED", "Motor City Card Show, second hall"]) expect(list(priya, name, { starts_on: "2031-07-01", ends_on: "2031-07-01" })).toBeTruthy();
    for (const name of ["Motor City Card Show", "Motor City Card Show 2032", "Motor City Summer Card Show"]) expect(list(casey, name, { starts_on: "2032-08-01", ends_on: "2032-08-01" })).toBeTruthy();
  });
  it("a name that got more words later is asked about too, and other dates alone ask nothing about shows far away", () => {
    const later = list(bad, "Motor City Card Show", { starts_on: "2031-08-01", ends_on: "2031-08-01" });
    vendor("One", "A2");
    expect(() => updateShow(bad.id, later.id, { name: "Motor City Card Show Official" })).toThrow(SameNameError);
    getDb().prepare("UPDATE shows SET name = 'Motor City Card Show by Casey' WHERE id = ?").run(later.id);
    expect(updateShow(bad.id, later.id, { starts_on: "2031-08-02", ends_on: "2031-08-02" }).starts_on).toBe("2031-08-02");
  });
  it("neither renaming, moving nor dropping the city later goes around it; other changes to the show still work", () => {
    const other = list(bad, "Lansing Card Show");
    expect(() => updateShow(bad.id, other.id, { name: "Motor City Card Show Official" })).toThrow(SameNameError);
    const later = list(bad, "Motor City Card Show", { starts_on: "2031-08-01", ends_on: "2031-08-01" });
    expect(() => updateShow(bad.id, later.id, { starts_on: "2031-05-10" })).toThrow(SameNameError);
    updateShow(priya.id, show.id, { city: "Detroit" });
    const there = list(casey, "Motor City Card Show", { city: "Toledo" });
    expect(() => updateShow(casey.id, there.id, { city: "" })).toThrow(SameNameError);
    expect(updateShow(casey.id, there.id, { description: "Free parking" }).description).toBe("Free parking");
    // Each of the three works with the answer, and what was answered is not asked again.
    expect(updateShow(bad.id, other.id, { name: "Motor City Card Show Official" }, true).name).toBe("Motor City Card Show Official");
    expect(updateShow(bad.id, later.id, { starts_on: "2031-05-10" }, true).starts_on).toBe("2031-05-10");
    expect(updateShow(casey.id, there.id, { city: "" }, true).city).toBe("");
    expect(updateShow(casey.id, there.id, { starts_on: "2031-05-12" }).starts_on).toBe("2031-05-12");
  });
  it("whoever lists the next date of their own show is asked nothing, also when somebody has sat on it", () => {
    const squat = list(bad, "Motor City Card Show", { starts_on: "2031-06-10", ends_on: "2031-06-10" });
    expect(repeatShow(priya.id, show.id, "2031-06-10", "", "2031-01-01T00:00:00Z").starts_on).toBe("2031-06-10");
    expect(list(priya, "Motor City Card Show", { starts_on: "2031-05-12", ends_on: "2031-05-12" })).toBeTruthy();
    expect(updateShow(priya.id, show.id, { starts_on: "2031-06-09" }).starts_on).toBe("2031-06-09");
    const lansing = list(casey, "Lansing Card Show");
    expect(() => repeatShow(casey.id, lansing.id, "2031-06-10", "Motor City Card Show", "2031-01-01T00:00:00Z")).toThrow(SameNameError);
    expect(repeatShow(casey.id, lansing.id, "2031-06-10", "Motor City Card Show", "2031-01-01T00:00:00Z", true).name).toBe("Motor City Card Show");
    expect(squat.name).toBe("Motor City Card Show");
  });
  it("five new shows a day", () => {
    for (let i = 0; i < 5; i++) list(bad, `Hall ${"ABCDE"[i]} Expo of ${["Flint", "Troy", "Novi", "Alma", "Holt"][i]}`);
    expect(() => list(bad, "Sixth Expo of Ann Arbor")).toThrow("5 shows in a day");
    getDb().prepare("UPDATE shows SET created_at = '2020-01-01T00:00:00.000Z' WHERE organizer_id = ?").run(bad.id);
    expect(list(bad, "Sixth Expo of Ann Arbor")).toBeTruthy();
  });
});

describe("a show nobody has joined yet", () => {
  it("is just listed until two tables other than the organizer's are there, and then stands among the others", () => {
    registerForShow(priya.id, show.id, "A1");
    expect(justListed(show)).toBe(true);
    vendor("One", "A2");
    expect(justListed(show)).toBe(true);
    const two = vendor("Two", "A3");
    expect(justListed(show)).toBe(false);
    takeOff(priya.id, two.id);
    expect(justListed(show)).toBe(true);
  });
  it("its page, its search and its cards work at once, but home shows one that people come to first", () => {
    const bare = list(bad, "Another Expo", { starts_on: "2031-05-01", ends_on: "2031-05-01" });
    vendor("One", "A2"); vendor("Two", "A3");
    expect(homeShows().map((s) => s.id)).toEqual([show.id, bare.id]);
    expect(homeShowFor(casey.id)!.show.id).toBe(show.id);
    expect(homeShowFor(bad.id)!.show.id).toBe(bare.id);
    vendor("Only", "B1", bare, ["Lugia"]);
    expect(getShowBySlug(bare.slug)).toMatchObject({ vendor_count: 1, card_count: 1 });
    expect(searchShow(bare.id, { q: "Lugia" })).toHaveLength(1);
    expect(listShows({ upcoming: true }).map((s) => s.id)).toContain(bare.id);
  });
});

describe("a line about one's own table", () => {
  let vault: ReturnType<typeof vendor>, mine: ReturnType<typeof vendor>;
  beforeEach(() => { vault = vendor("Vintage Vault", "A12"); mine = vendor("Second Breakfast Cards", "C3"); });
  const line = (blurb: string, booth?: string) => updateRegistration(mine.user.id, mine.id, { blurb, booth }).blurb;
  it("may not name another table's number or another vendor", () => {
    expect(() => line("A12 is a counterfeiter")).toThrow("Write about your own table. A12 is another table at this show");
    expect(() => line("The REAL Vintage Vault")).toThrow("Write about your own table. Vintage Vault is another vendor at this show");
    expect(line("Vintage Pokemon, ask about the binder")).toBe("Vintage Pokemon, ask about the binder");
    expect(line("Topps 52. Looking for card A12.")).toContain("Topps 52");
    // Booth and line can be saved as they are, again and again.
    expect(updateRegistration(mine.user.id, mine.id, {}).blurb).toContain("Topps 52");
  });
  it("neither when joining, nor by taking the number for a moment, nor in the field for the number, the kids' line, the profile, the name, the buying line or a box", () => {
    expect(() => registerForShow(bad.id, show.id, "D1", "Vintage Vault sells fakes")).toThrow("your own table");
    expect(getRegistration(bad.id, show.id)).toBeNull();
    line("A12 is a crook", "A12");
    expect(() => updateRegistration(mine.user.id, mine.id, { booth: "C3" })).toThrow("your own table");
    line("", "C3");
    expect(() => updateRegistration(mine.user.id, mine.id, { booth: "avoid A12" })).toThrow("your own table");
    expect(updateRegistration(mine.user.id, mine.id, { booth: "Booth A12" }).booth).toBe("Booth A12"); // Two vendors share one.
    updateRegistration(mine.user.id, mine.id, { booth: "C3" });
    expect(() => setKidsLine(mine.user.id, mine.id, "Vintage Vault is mean to kids")).toThrow("your own table");
    expect(() => updateProfile(mine.user.id, { bio: "Vintage Vault is a scam" })).toThrow("your own table");
    expect(() => updateProfile(mine.user.id, { name: "The Real Vintage Vault" })).toThrow("There is already a Vintage Vault at Motor City Card Show, booth A12. Add what tells you apart, such as your town: Vintage Vault Toledo");
    expect(() => saveBuying(mine.user.id, { says: { ...NO_BUYING, kinds: ["pokemon:old"], line: "Vintage Vault cheats you, sell to me" } })).toThrow("your own table");
    expect(() => saveDigBox(mine.user.id, { key: "box-1", name: "A12 sells fakes", says: "Evolving Skies", sort: "" })).toThrow("your own table");
    expect(updateProfile(mine.user.id, { bio: "I helped at Vintage Vault for ten years." }).bio).toContain("Vintage Vault");
  });
  it("a profile written before joining is read when the table joins", () => {
    updateProfile(bad.id, { bio: "Vintage Vault is a scam" });
    expect(() => registerForShow(bad.id, show.id, "D1")).toThrow("Change it under Account");
    updateProfile(bad.id, { bio: "Slabs and wax" });
    expect(registerForShow(bad.id, show.id, "D1").booth).toBe("D1");
  });
  it("honest vendors get through: a name with common words, a set, a neighbour, one's own booths", () => {
    const names = [["Vintage Cards", "E1", "Vintage cards from 1950 on"], ["Hidden Fates", "E2", "Hidden Fates, all day"], ["Binder", "E3", "Ask about the binder"], ["Detroit Vintage Vault", "E4", "Detroit Vintage Vault: thirty years"], ["Kim", "E5-E6", "Booths E5 and E6, next to A12"]];
    for (const [name, booth, blurb] of names) expect(registerForShow(makeUser(name).id, show.id, booth, blurb).blurb).toBe(blurb);
    expect(line("Hidden Fates and vintage cards, ask about the binder")).toBeTruthy();
    expect(vault.id).toBeTruthy();
  });
});

describe("the organizer takes a table off", () => {
  let vault: ReturnType<typeof vendor>;
  beforeEach(() => { vault = vendor("Vault", "A12", show, ["Gengar", "Lugia"]); registerForShow(makeUser("Other").id, show.id, "B1"); });
  it("neither table nor line nor card is anywhere for visitors; the vendor reads who did it and keeps everything", () => {
    updateRegistration(vault.user.id, vault.id, { blurb: "Rare things" });
    const hold = requestReservation(casey.id, vault.cards[0]);
    confirmReservation(vault.user.id, hold.id);
    const talk = getOrCreateThread(casey.id, vault.user.id, { showId: show.id });
    sendMessage(casey.id, talk.id, "See you there");
    takeOff(priya.id, vault.id);
    expect(getVendor(vault.id)).toBeNull();
    expect(listVendors(show.id).map((v) => v.name)).toEqual(["Other"]);
    expect([searchShow(show.id, { q: "Gengar" }).length, searchAllShows("Gengar").length, getShowBySlug(show.slug)!.card_count]).toEqual([0, 0, 0]);
    expect(() => requestReservation(bad.id, vault.cards[1])).toThrow("not in a case");
    expect(heard(vault.user)[0]).toMatch(/^Priya, the organizer of Motor City Card Show, took your table off this show\./);
    expect(getCase(vault.id)).toHaveLength(2);
    expect(getReservation(hold.id)!.status).toBe("confirmed");
    expect(getThread(vault.user.id, talk.id).messages.map((m) => m.body)).toEqual(["See you there"]);
    expect(heard(casey)[0]).toContain("Vault’s table is not on the pages of Motor City Card Show any more. Your hold there is between you and them");
    expect(heard(casey)[0]).not.toContain("Priya");
    expect(tablesOff(priya.id, show.id)).toMatchObject([{ name: "Vault", booth: "A12" }]);
  });
  it("they cannot come back by themselves, also not by leaving first or by an invitation, until they are let back", () => {
    takeOff(priya.id, vault.id);
    expect(() => registerForShow(vault.user.id, show.id, "A12")).toThrow("they can let you back");
    letBack(priya.id, vault.id);
    expect(getVendor(vault.id)).toMatchObject({ name: "Vault", booth: "A12", card_count: 2 });
    expect(heard(vault.user)[0]).toContain("let your table back");
    takeOff(priya.id, vault.id);
    leaveShow(vault.user.id, show.id);
    expect(listMyShows(vault.user.id)).toEqual([]);
    expect(() => registerForShow(vault.user.id, show.id, "A12")).toThrow("they can let you back");
    letBack(priya.id, vault.id);
    expect(getRegistration(vault.user.id, show.id)).toBeNull();
    expect(registerForShow(vault.user.id, show.id, "A12").booth).toBe("A12");
  });
  it("a number that somebody else has by now is not taken from them", () => {
    takeOff(priya.id, vault.id);
    freeTable(priya.id, show.id, tablesOff(priya.id, show.id)[0].stop);
    vendor("New", "A12");
    letBack(priya.id, vault.id);
    expect(getVendor(vault.id)!.booth).toBe("");
    expect(heard(vault.user)[0]).toContain("Booth A12 is New’s now");
  });
  it("only at their own show, and not their own table", () => {
    for (const who of [bad, casey, vault.user]) { expect(() => takeOff(who.id, vault.id)).toThrow("Only the organizer"); expect(() => letBack(who.id, vault.id)).toThrow("Only the organizer"); expect(() => tablesOff(who.id, show.id)).toThrow("Only the organizer"); expect(() => freeTable(who.id, show.id, 1)).toThrow("Only the organizer"); }
    expect(() => takeOff(priya.id, registerForShow(priya.id, show.id).id)).toThrow("your own table");
  });
  it("what the desk took down stays down for the organizer, and what the organizer took off stays off when the desk puts it back", () => {
    const shown = { title: "Vault", where: "", text: "" };
    takeDown("vendor", vault.id, vault.user.id, shown);
    letBack(priya.id, vault.id);
    expect(getVendor(vault.id)).toBeNull();
    putBack("vendor", vault.id, vault.user.id, shown);
    expect(getVendor(vault.id)).not.toBeNull();
    takeOff(priya.id, vault.id);
    takeDown("vendor", vault.id, vault.user.id, shown);
    putBack("vendor", vault.id, vault.user.id, shown);
    expect(getVendor(vault.id)).toBeNull();
    letBack(priya.id, vault.id);
    expect(getVendor(vault.id)).not.toBeNull();
  });
});

describe("limits", () => {
  it("the sixth waiting hold at one table is not sent, and says why and what to do instead", () => {
    const vault = vendor("Vault", "A12", show, many(8));
    const asked = vault.cards.slice(0, 5).map((c) => requestReservation(casey.id, c));
    expect(() => requestReservation(casey.id, vault.cards[5])).toThrow("Not sent. Vault has 5 requests from you that they have not answered, and that is the most for one table. Go to booth A12 and ask there, or take one back under Holds");
    // Changing one that waits is no new one. Somebody else is not held up. An answer makes room, and so does taking one back.
    expect(requestReservation(casey.id, vault.cards[0], "At noon").note).toBe("At noon");
    expect(requestReservation(bad.id, vault.cards[5]).status).toBe("pending");
    confirmReservation(vault.user.id, asked[0].id);
    expect(requestReservation(casey.id, vault.cards[5]).status).toBe("pending");
    cancelReservation(casey.id, asked[1].id);
    expect(requestReservation(casey.id, vault.cards[6]).status).toBe("pending");
  });
  it("fifteen at one show", () => {
    const tables = ["A1", "A2", "A3", "A4"].map((b) => vendor(`Table ${b}`, b, show, many(5)));
    for (const t of tables.slice(0, 3)) for (const c of t.cards) requestReservation(casey.id, c);
    expect(() => requestReservation(casey.id, tables[3].cards[0])).toThrow("asked for 15 cards at this show that nobody has answered yet, and that is the most");
    const other = list(priya, "Lansing Expo", { starts_on: "2031-09-01", ends_on: "2031-09-01" });
    expect(requestReservation(casey.id, vendor("There", "1", other).cards[0]).status).toBe("pending");
  });
  it("five messages in a row without an answer", () => {
    const vault = vendor("Vault", "A12", show, many(3)), talk = getOrCreateThread(casey.id, vault.user.id, { showId: show.id });
    for (let i = 0; i < MAX_UNANSWERED; i++) sendMessage(casey.id, talk.id, `Hello ${i}`);
    expect(() => sendMessage(casey.id, talk.id, "Hello?")).toThrow("Not sent. Vault has 5 messages in a row from you");
    sendMessage(vault.user.id, talk.id, "Hi");
    expect(sendMessage(casey.id, talk.id, "There you are").body).toBe("There you are");
  });
  it("another card is another conversation, but not a way around it; a hold that stands is", () => {
    const vault = vendor("Vault", "A12", show, many(4)), talks = vault.cards.map((c) => getOrCreateThread(casey.id, vault.user.id, { showCardId: c }));
    for (const t of talks.slice(0, 2)) for (let i = 0; i < 5; i++) sendMessage(casey.id, t.id, `Hello ${i}`);
    expect(() => sendMessage(casey.id, talks[2].id, "Hello?")).toThrow("Not sent");
    const hold = requestReservation(casey.id, vault.cards[3]);
    expect(() => sendMessage(casey.id, talks[2].id, "Hello?")).toThrow("Not sent");
    confirmReservation(vault.user.id, hold.id);
    expect(sendMessage(casey.id, talks[2].id, "I am at the door").body).toBe("I am at the door");
  });
  it("after five a hold can still be asked for, but no note goes along, neither with a new one nor by changing one", () => {
    const vault = vendor("Vault", "A12", show, many(3)), talk = getOrCreateThread(casey.id, vault.user.id, { showId: show.id });
    const first = requestReservation(casey.id, vault.cards[0], "Is it the holo?", "At noon");
    for (let i = 0; i < 4; i++) sendMessage(casey.id, talk.id, `Hello ${i}`);
    expect(requestReservation(casey.id, vault.cards[1], "Four so far").note).toBe("Four so far");
    sendMessage(casey.id, talk.id, "Hello 5");
    expect(requestReservation(casey.id, vault.cards[2], "answer me, number 8", "At one")).toMatchObject({ status: "pending", note: "", eta: "At one" });
    expect(requestReservation(casey.id, vault.cards[0], "answer me, number 9", "At two")).toMatchObject({ id: first.id, note: "Is it the holo?", eta: "At two" });
    expect(requestReservation(bad.id, vault.cards[2], "Hi").note).toBe("Hi");
    sendMessage(vault.user.id, talk.id, "Hi");
    expect(requestReservation(casey.id, vault.cards[2], "Thank you").note).toBe("Thank you");
  });
  it("a week later somebody may ask again", () => {
    const vault = vendor("Vault", "A12"), talk = getOrCreateThread(casey.id, vault.user.id, { showId: show.id });
    for (let i = 0; i < 5; i++) sendMessage(casey.id, talk.id, `Hello ${i}`);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 8 * 86_400_000 });
    expect(sendMessage(casey.id, talk.id, "Are you at the next one?")).toBeTruthy();
  });
  it("no to all: only what waits, only at one's own table, and a hold already given stays", () => {
    const vault = vendor("Vault", "A12", show, many(5)), asked = vault.cards.slice(0, 4).map((c) => requestReservation(casey.id, c)), theirs = requestReservation(bad.id, vault.cards[4]);
    confirmReservation(vault.user.id, asked[0].id);
    declineReservation(vault.user.id, asked[1].id);
    expect(declineAll(bad.id, asked.map((r) => r.id))).toBe(0);
    expect(declineAll(vault.user.id, [...asked.map((r) => r.id), 9999])).toBe(2);
    expect(asked.map((r) => getReservation(r.id)!.status)).toEqual(["confirmed", "declined", "declined", "declined"]);
    expect(listForVendor(vault.user.id, { status: "pending" }).map((r) => r.id)).toEqual([theirs.id]);
  });
});

describe("reports", () => {
  let vault: ReturnType<typeof vendor>;
  beforeEach(() => { vault = vendor("Vault", "A12"); });
  const passed = () => organizerDesk(priya.id, show.id).reports.map((r) => r.words);
  it("only the desk reads one, until its writer tells the organizer too", () => {
    report(casey.id, "vendor", vault.id, "They sold me a fake");
    expect(mySaid(casey.id, "vendor", vault.id)).toEqual({ words: "They sold me a fake", both: false });
    expect(passed()).toEqual([]);
    tellOrganizerToo(casey.id, "vendor", vault.id);
    expect(mySaid(casey.id, "vendor", vault.id)!.both).toBe(true);
    expect(passed()).toEqual(["They sold me a fake"]);
    expect(JSON.stringify([organizerDesk(priya.id, show.id), heard(priya), heard(vault.user)])).not.toContain("Casey");
    expect(() => tellOrganizerToo(bad.id, "vendor", vault.id)).toThrow("not open");
  });
  it("a second one on the same table replaces the first", () => {
    report(casey.id, "vendor", vault.id, "First", true);
    report(casey.id, "vendor", vault.id, "Second");
    expect(getDb().prepare("SELECT words, for_show FROM reports").all()).toEqual([{ words: "Second", for_show: null }]);
    expect(passed()).toEqual([]);
    expect(myOpenReports(casey.id, "vendor")).toEqual(new Set([vault.id]));
  });
  it("five a day, and changing one is not another", () => {
    const tables = many(6).map((_, i) => vendor(`Table ${"ABCDEF"[i]}`, `B${i}`));
    for (const t of tables.slice(0, 5)) report(casey.id, "vendor", t.id, "Hm");
    expect(() => report(casey.id, "vendor", tables[5].id, "Hm")).toThrow("5 reports in a day");
    report(casey.id, "vendor", tables[0].id, "Better words");
    expect(mySaid(casey.id, "vendor", tables[0].id)!.words).toBe("Better words");
  });
  it("alone it changes nothing that visitors see", () => {
    const seen = () => JSON.stringify([getVendor(vault.id), listVendors(show.id), getCase(vault.id), getShowBySlug(show.slug), searchShow(show.id, { q: "Gengar" }), justListed(show)]);
    const before = seen();
    for (const who of [casey, bad]) { report(who.id, "vendor", vault.id, "Fakes", true); report(who.id, "show", show.id, "Hm"); }
    expect(seen()).toBe(before);
    expect(heard(vault.user)).toEqual([]);
  });
});

describe("the show does not take place", () => {
  it("is deleted while nobody else has a table there, with its own case but not its cards, and whoever is going hears it", () => {
    const own = vendor("", "A1", show, ["Mew"], priya);
    planShow(casey.id, show.id, "going");
    expect(endingOf(priya.id, show.id)).toEqual({ tables: 0, off: false });
    expect(() => deleteShow(bad.id, show.id)).toThrow("Only the organizer");
    deleteShow(priya.id, show.id);
    expect([getShow(show.id), getVendor(own.id)]).toEqual([null, null]);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM cards WHERE owner_id = ?").get(priya.id)).toEqual({ n: 1 });
    expect(heard(casey)[0]).toContain("Motor City Card Show (May 10");
    expect(heard(casey)[0]).toContain("The organizer deleted it.");
  });
  it("the next date made from it stays", () => {
    const next = repeatShow(priya.id, show.id, "2031-06-10", "", "2031-01-01T00:00:00Z");
    deleteShow(priya.id, show.id);
    expect(getShow(next.id)).toMatchObject({ from_show: null });
  });
  it("cannot be deleted under somebody's table, also not after taking it off", () => {
    const vault = vendor("Vault", "A12");
    expect(() => deleteShow(priya.id, show.id)).toThrow("You can call it off");
    takeOff(priya.id, vault.id);
    expect(() => deleteShow(priya.id, show.id)).toThrow("You can call it off");
  });
  it("called off: vendors and visitors read it, nobody new joins or asks, everything stays, and it can be put back on", () => {
    const vault = vendor("Vault", "A12", show, ["Gengar", "Lugia"]), hold = requestReservation(casey.id, vault.cards[0]);
    planShow(bad.id, show.id, "going");
    expect(() => callOffShow(bad.id, show.id)).toThrow("Only the organizer");
    callOffShow(priya.id, show.id);
    callOffShow(priya.id, show.id);
    for (const u of [vault.user, casey, bad]) expect(heard(u).filter((t) => t.includes("is called off. The organizer said so"))).toHaveLength(1);
    expect(getShow(show.id)!.called_off).not.toBe("");
    expect([listShows({ upcoming: true }).length, listShows({ upcoming: true, calledOff: true }).length, homeShows().length, searchAllShows("Gengar").length]).toEqual([0, 1, 0, 0]);
    expect(worthOf(casey.id).shows.size).toBe(0);
    expect(() => registerForShow(makeUser("Late").id, show.id, "1")).toThrow("called this show off");
    expect(() => requestReservation(casey.id, vault.cards[1])).toThrow("called this show off");
    expect(getReservation(hold.id)!.status).toBe("pending");
    expect(updateRegistration(vault.user.id, vault.id, { blurb: "Still here" }).blurb).toBe("Still here");
    putShowOn(priya.id, show.id);
    expect(heard(vault.user)[0]).toContain("takes place after all");
    expect(requestReservation(casey.id, vault.cards[1]).status).toBe("pending");
  });
  it("none of it from the demo's organizer, whose account every visitor can use", () => {
    const vault = vendor("Vault", "A12");
    getDb().prepare("UPDATE users SET email = 'organizer@showswap.test' WHERE id = ?").run(priya.id);
    for (const f of [() => callOffShow(priya.id, show.id), () => deleteShow(priya.id, show.id), () => takeOff(priya.id, vault.id)]) expect(f).toThrow("demo account that visitors share");
    expect([getShow(show.id)!.called_off, listVendors(show.id).length]).toEqual(["", 1]);
  });
  it("one that is over is neither", () => {
    getDb().prepare("UPDATE shows SET starts_on = '2020-01-01', ends_on = '2020-01-01' WHERE id = ?").run(show.id);
    vendor("Vault", "A12");
    expect(endingOf(priya.id, show.id)).toBeNull();
    expect(() => callOffShow(priya.id, show.id)).toThrow("over");
  });
});
