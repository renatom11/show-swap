// One name, two tables: whoever comes second is not accused, but adds what tells them apart. And what an organizer took off does not come back under the same name.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { senderTag } from "@/components/sender";
import { pointsAt, similarVendorName } from "@/lib/look-alike";
import type { Show, User } from "@/lib/types";
import {
  ClosedHereError, NameTakenError, STOP_KEPT_DAYS, addCardsToCase, askAboutName, assertNameFree, createCard, createShow, deleteAccount, fixBooth, freeTable, getCase, getOrCreateThread, getRegistration, joinUnder, leaveShow, letBack, listForVendor, listThreads, listNotifications, listVendors, nameTwins, openQuickTable, registerForShow, requestReservation, savePaper, sendMessage, sweepPastShows,
  tablesOff, takeOff, updateProfile, updateRegistration,
} from ".";
import { getDb } from "@/lib/db";
import { createUser, getUser } from "./accounts";
import { freshDb, makeNewcomer, makeUser } from "./testkit";

/** Everybody who stands behind a table in the demo. */
const PEOPLE = [...new Set(["aisles", "floor", "seed"].flatMap((f) => [...readFileSync(`src/lib/demo/${f}.ts`, "utf8").matchAll(/name: "([^"]+)", (?:booth|blurb|email)/g)].map((m) => m[1])))];
let boss: User, vault: User, show: Show;
const reg = (u: User) => getRegistration(u.id, show.id)!;
const heard = (u: User) => listNotifications(u.id).map((n) => n.text);
const taken = (f: () => unknown): NameTakenError => { try { f(); } catch (e) { expect(e).toBeInstanceOf(NameTakenError); return e as NameTakenError; } return expect.unreachable("no question"); };
beforeEach(() => {
  freshDb();
  [boss, vault] = ["Priya", "Vintage Vault"].map((n) => makeUser(n));
  show = createShow(boss.id, { name: "Hall", starts_on: "2031-05-10" });
  registerForShow(vault.id, show.id, "A12");
});

describe("the same name", () => {
  it("is asked for an addition, without an accusation, however it is written; and with one they are in at once", () => {
    for (const name of ["Vintage Vault", "vintage  VAULT.", "VintageVault", "V1ntage Vau1t", "The Real Vintage Vault", "Official Vintage Vault", "Vintage Vault Original"]) {
      const e = taken(() => registerForShow(makeNewcomer(name).id, show.id, "C3"));
      expect(e.message, name).toMatch(/^There is already a Vintage Vault at this show, booth A12\. Add what tells you apart, such as your town: /);
      expect(e.holder.show_vendor_id).toBe(reg(vault).id);
    }
    const twin = makeNewcomer("Vintage Vault"), e = taken(() => openQuickTable(twin.id, show.id, "C3"));
    expect(e.suggestion).toBe("Vintage Vault Toledo");
    joinUnder(twin.id, e.suggestion, () => openQuickTable(twin.id, show.id, "C3"));
    expect([getUser(twin.id)!.name, reg(twin).booth, getUser(vault.id)!.name]).toEqual(["Vintage Vault Toledo", "C3", "Vintage Vault"]);
    // "Real" in front of the addition is still the first one's name with a claim.
    taken(() => registerForShow(makeUser("Real Vintage Vault").id, show.id, "D1"));
  });
  it("renaming later meets the same question, with the show it is about; a name that stays what it was does not", () => {
    const late = makeUser("Slabs");
    registerForShow(late.id, show.id, "C3");
    expect(taken(() => updateProfile(late.id, { name: "VINTAGE VAULT" })).message).toContain("There is already a Vintage Vault at Hall, booth A12.");
    expect(getUser(late.id)!.name).toBe("Slabs");
    expect(updateProfile(late.id, { name: "Vintage Vault Toledo" }).name).toBe("Vintage Vault Toledo");
    expect(updateProfile(vault.id, { name: "VINTAGE Vault", bio: "Slabs" }).name).toBe("VINTAGE Vault");
  });
  it("whoever has the name already notices nothing: not at two shows, not when saving their booth, not beside another name", () => {
    const next = createShow(boss.id, { name: "Autumn hall", starts_on: "2031-09-10" });
    expect(registerForShow(vault.id, next.id, "A12").booth).toBe("A12");
    expect(registerForShow(vault.id, show.id, "A13").booth).toBe("A13");
    expect(updateRegistration(vault.id, reg(vault).id, { booth: "A12", blurb: "Slabs" }).booth).toBe("A12");
    for (const name of ["Vintage Cards", "Vault 9", "Big Vault"]) expect(registerForShow(makeUser(name).id, show.id, name).id).toBeGreaterThan(0);
  });
  it("neither the name nor the table changes when joining under another name does not work out", () => {
    const twin = makeNewcomer("Vintage Vault");
    expect(() => joinUnder(twin.id, "Vintage Vault Toledo", () => openQuickTable(twin.id, show.id, "A12"))).toThrow("Booth A12 is taken");
    expect([getUser(twin.id)!.name, getRegistration(twin.id, show.id)]).toEqual(["Vintage Vault", null]);
  });
  it("a table on the organizer's own list with name and number keeps the plain name, whoever came first", () => {
    const honest = makeUser("Vintage Vault");
    savePaper(boss.id, show.id, "17 Vintage Vault\n18 Slabs");
    taken(() => registerForShow(honest.id, show.id, "18"));
    expect(registerForShow(honest.id, show.id, "17").booth).toBe("17");
    // Nobody hears that there is a list, or what is on it.
    expect([heard(vault), heard(honest)]).toEqual([[], []]);
    // The one on the list came first: then the other one is asked, also at the same number.
    taken(() => registerForShow(makeUser("Vintage Vault").id, show.id, "17"));
  });
});

describe("a name that points at another table", () => {
  let rod: User;
  beforeEach(() => { rod = makeUser("Old Rod Vintage"); registerForShow(rod.id, show.id, "B4"); });
  const bad = [["Old Rod is a scammer", "Old Rod Vintage"], ["Vintage Vault A12", "booth A12"], ["Vintage Vault, booth B4", "booth B4"], ["Sc4mmer 0ld Rod", "Old Rod Vintage"], ["Vintage Vault closed", "Vintage Vault"]];
  const good = ["Old Rod Vintage Toledo", "Penny's Cards", "Rod's Cards", "Trash Cards", "Not a Scam Cards", "Idiot's Delight", "A12 Cards", "Vintage Vault Novi"];
  it("is refused when joining, before there is an account and when renaming, and says why and how", () => {
    for (const [name, what] of bad) {
      const says = `This names another table here (${what}). Use your own shop’s name`, late = makeUser("Slabs");
      expect(() => registerForShow(makeUser(name).id, show.id, "C3"), name).toThrow(says);
      expect(() => assertNameFree(show, name, "C3"), name).toThrow(says);
      registerForShow(late.id, show.id);
      expect(() => updateProfile(late.id, { name }), name).toThrow(`This names another table at Hall (${what})`);
      leaveShow(late.id, show.id);
    }
  });
  it("honest names pass, whatever words they have", () => {
    for (const name of good) {
      const u = makeUser(name), late = makeUser("Slabs");
      expect(registerForShow(u.id, show.id).id, name).toBeGreaterThan(0);
      leaveShow(u.id, show.id);
      registerForShow(late.id, show.id);
      expect(updateProfile(late.id, { name }).name).toBe(name);
      leaveShow(late.id, show.id);
    }
  });
  it("a table may have its own number in its name", () => {
    expect(updateProfile(vault.id, { name: "Vintage Vault A12" }).name).toBe("Vintage Vault A12");
    expect(updateRegistration(vault.id, reg(vault).id, { blurb: "Slabs" }).blurb).toBe("Slabs");
    expect(registerForShow(makeUser("Slabs C3").id, show.id, "C3").booth).toBe("C3");
  });
  it("nobody of the demo has such a name", () => {
    const others = PEOPLE.map((name, i) => ({ name, booth: `A${i + 1}` }));
    expect(others.flatMap((me) => pointsAt(me.name, { ...me, others: others.filter((o) => o !== me), labels: [] }, () => false) ?? [])).toEqual([]);
  });
  it("one from before stays as it is until the next save, which asks for another", () => {
    const kit = makeUser("Kit");
    registerForShow(kit.id, show.id);
    getDb().prepare("UPDATE users SET name = 'Old Rod is a scammer' WHERE id = ?").run(kit.id);
    expect(() => updateRegistration(kit.id, reg(kit).id, { booth: "Z9" })).toThrow("This names another table here");
    expect(() => updateProfile(kit.id, { bio: "Slabs" })).toThrow("This names another table at Hall");
    expect([getUser(kit.id)!.name, updateRegistration(kit.id, reg(kit).id, {}).booth]).toEqual(["Old Rod is a scammer", ""]);
    expect(joinUnder(kit.id, "Kit's Slabs", () => updateRegistration(kit.id, reg(kit).id, { booth: "Z9" })).booth).toBe("Z9");
  });
});

describe("a similar name", () => {
  it("stands on both pages in the same words, and the demo's vendors have none", () => {
    const twin = makeUser("Vintage Vault Toledo"), other = makeUser("Vintage Cards");
    registerForShow(twin.id, show.id); registerForShow(other.id, show.id, "B1");
    const seen = (u: User) => nameTwins(show.id, { id: reg(u).id, name: u.name }).map((t) => [t.name, t.booth]);
    expect([seen(vault), seen(twin), seen(other)]).toEqual([[["Vintage Vault Toledo", ""]], [["Vintage Vault", "A12"]], []]);
    expect(PEOPLE.length).toBeGreaterThan(25);
    expect(PEOPLE.flatMap((a, i) => PEOPLE.slice(i + 1).filter((b) => similarVendorName(a, b)).map((b) => [a, b]))).toEqual([]);
  });
  it("\"That table uses my name\" goes to the organizer, once, and only from a table with such a name", () => {
    const twin = makeUser("Vintage Vault Toledo"), other = makeUser("Slabs");
    registerForShow(twin.id, show.id, "C3"); registerForShow(other.id, show.id, "B1");
    askAboutName(twin.id, reg(vault).id); askAboutName(twin.id, reg(vault).id);
    expect(heard(boss)).toEqual([expect.stringMatching(/^Vintage Vault Toledo \(booth C3\) says that another table at Hall uses their name: Vintage Vault \(booth A12\)\./)]);
    expect(heard(vault)).toEqual([]);
    for (const [who, at] of [[other, vault], [boss, vault], [vault, vault], [twin, other]] as const) expect(() => askAboutName(who.id, reg(at).id)).toThrow("a name like yours");
  });
});

it("tables without a number stand after the others, and last those without cards", () => {
  const [none, tba, late] = ["Aaa", "Bbb", "Zzz"].map((n) => makeUser(n));
  registerForShow(none.id, show.id); registerForShow(tba.id, show.id, "TBA"); registerForShow(late.id, show.id, "Z9");
  addCardsToCase(tba.id, show.id, [createCard(tba.id, { name: "Lugia", category: "Pokemon" }).id]);
  expect(listVendors(show.id).map((v) => v.name)).toEqual(["Vintage Vault", "Zzz", "Bbb", "Aaa"]);
});

describe("after \"Take off this show\"", () => {
  let rudy: User;
  const closed = (f: () => unknown): string => { try { f(); } catch (e) { expect(e).toBeInstanceOf(ClosedHereError); return (e as ClosedHereError).what; } return expect.unreachable("open"); };
  beforeEach(() => {
    rudy = createUser({ email: "rudy@example.com", name: "Rude Rudy", password: "long enough" });
    registerForShow(rudy.id, show.id, "A2");
    takeOff(boss.id, reg(rudy).id);
  });
  it("neither a new account with that name nor one at that number gets a table there, by no way, until the organizer frees them", () => {
    expect(closed(() => openQuickTable(makeNewcomer("rude rudy").id, show.id, "B7"))).toBe("name");
    expect(closed(() => registerForShow(makeUser("Somebody").id, show.id, "Booth A2"))).toBe("booth");
    const other = makeUser("Other");
    registerForShow(other.id, show.id, "B1");
    expect(closed(() => updateProfile(other.id, { name: "RudeRudy" }))).toBe("name");
    expect(closed(() => updateRegistration(other.id, reg(other).id, { booth: "a2" }))).toBe("booth");
    expect(closed(() => registerForShow(other.id, show.id, "A2"))).toBe("booth");
    // Somewhere else it is a name like any other.
    const next = createShow(boss.id, { name: "Autumn hall", starts_on: "2031-09-10" });
    expect(registerForShow(makeUser("Rude Rudy").id, next.id, "A2").booth).toBe("A2");
    const [t] = tablesOff(boss.id, show.id);
    expect(t).toMatchObject({ name: "Rude Rudy", booth: "A2" });
    freeTable(boss.id, show.id, t.stop);
    expect(tablesOff(boss.id, show.id)).toMatchObject([{ name: "Rude Rudy", stop: 0 }]);
    expect(registerForShow(makeUser("Rude Rudy").id, show.id, "A2").booth).toBe("A2");
    expect(() => registerForShow(rudy.id, show.id, "A3")).toThrow("they can let you back");
  });
  it("another name, leaving and deleting the account do not free it, and then only the organizer's list says so, without the name", () => {
    updateProfile(rudy.id, { name: "Nice Rudy" });
    expect(closed(() => registerForShow(makeUser("Rude Rudy").id, show.id))).toBe("name");
    leaveShow(rudy.id, show.id);
    expect(tablesOff(boss.id, show.id)).toHaveLength(1);
    deleteAccount(rudy.id, "long enough");
    expect(closed(() => registerForShow(makeUser("Rude Rudy").id, show.id))).toBe("name");
    expect(JSON.stringify(getDb().prepare("SELECT * FROM table_stops").all())).not.toMatch(/rudy/i);
    const off = tablesOff(boss.id, show.id);
    expect(off).toMatchObject([{ id: 0, name: "An account that was deleted", booth: "A2" }]);
    freeTable(boss.id, show.id, off[0].stop);
    expect(tablesOff(boss.id, show.id)).toEqual([]);
  });
  it("letting them back frees it, the organizer may use the number, and it goes some time after the show", () => {
    const other = makeUser("Other");
    registerForShow(other.id, show.id, "B1");
    fixBooth(boss.id, reg(other).id, "A2", "B1");
    expect(reg(other).booth).toBe("A2");
    letBack(boss.id, reg(rudy).id);
    expect(getDb().prepare("SELECT 1 FROM table_stops").all()).toEqual([]);
    takeOff(boss.id, reg(rudy).id);
    sweepPastShows(new Date(Date.parse("2031-05-10") + (STOP_KEPT_DAYS - 2) * 86_400_000));
    expect(getDb().prepare("SELECT 1 FROM table_stops").all()).toHaveLength(1);
    sweepPastShows(new Date(Date.parse("2031-05-10") + (STOP_KEPT_DAYS + 3) * 86_400_000));
    expect(getDb().prepare("SELECT 1 FROM table_stops").all()).toEqual([]);
  });
});

it("a hold request and a message say where the sender's table is, from the show and not from their name", () => {
  const card = createCard(vault.id, { name: "Lugia", category: "Pokemon" }).id;
  addCardsToCase(vault.id, show.id, [card]);
  const at = getCase(reg(vault).id)[0].show_card_id, [kit, dealer, tba] = ["Kit", "Slabs", "Nina"].map((n) => makeUser(n));
  registerForShow(dealer.id, show.id, "B3"); registerForShow(tba.id, show.id);
  updateProfile(kit.id, { name: "Vintage Vault, booth A12" });
  for (const u of [kit, dealer, tba]) { requestReservation(u.id, at); sendMessage(u.id, getOrCreateThread(u.id, vault.id, { showCardId: at }).id, "Hi"); }
  const holds = () => Object.fromEntries(listForVendor(vault.id).map((r) => [r.requester_name, senderTag(r.requester_booth)]));
  expect(holds()).toEqual({ "Vintage Vault, booth A12": "visitor", Slabs: "booth B3", Nina: "vendor, no booth number" });
  expect(Object.fromEntries(listThreads(vault.id).map((t) => [t.other_name, senderTag(t.other_booth)]))).toEqual(holds());
  // Off the show they are a visitor there too, and the answer that is kept says so at once.
  takeOff(boss.id, reg(dealer).id);
  expect(holds().Slabs).toBe("visitor");
});
