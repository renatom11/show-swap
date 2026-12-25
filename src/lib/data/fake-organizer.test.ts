// Judge 6, A2, A7 and B8: the fake organizer in the hall, titles and lines that scare people off, and copies of a vendor's name. Kit's own words, and every
// honest name, line and show Kit tried: those have to go through at the first try and carry no mark.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { aboutFees, blamesAll, blamesIn, claimsShow, notWho, sameShopName, saysOff, saysThisOff } from "@/lib/look-alike";
import type { Show, User } from "@/lib/types";
import {
  SameNameError, addCardsToCase, assertNameFree, callOffShow, createCard, createShow, getCase, getOrCreateThread, getRegistration, getShowBySlug, getShowOnly, getThread, getVendor, homeShows, joinUnder, leftOut, listForVendor, listNotifications, listShows, listVendors, listedApart, nameAsk,
  nameTwins, openQuickTable, registerForShow, requestReservation, sameNamed, sendMessage, titleAsk, titleWords, updateProfile, updateRegistration, updateShow,
} from ".";
import { createUser, getUser } from "./accounts";
import { askingAt } from "./ask-shows";
import { hallFacts } from "./preview";
import { assertNotPosing, sweepOldNames } from "./old-names";
import { freshDb, makeUser } from "./testkit";

const lines = (s: string) => s.split(/[\n;]/).map((x) => x.trim()).filter(Boolean);
/** Kit's sixteen, and the judge's. */
const NAMES = lines(`
  Honest Rod Cards; Motor City Cards; Secure Slabs; The Card Thief; Steal of a Deal Cards; Support Local Cards; Help Me Rhonda Collectibles; Vault 12 Vintage; Rodney Oldfield; Fake Teeth Collectibles; Rip and Ship; Staffordshire Cards; No Fakes Cards; Bandit Cards; Desk Set Dave; Crook County Cards
  Security Cards; Vintage Cards; Vintage Vault Novi; Crooks & Sons; Kick-Off Cards; Off the Wall Cards; Rip Off the Wrapper; The Show Thieves; Dave's Card Organizers; Organizer Dave; This Old Hall Cards; Half Moon Cards; Whole Hall Hobbies
`);
const LINES = [
  "No fakes, ever. Ask to see the back", "Stolen base leaders and thief-of-the-year rookies", "Next to the stage, vintage baseball", "I buy fakes for teaching, marked as fake", "Cash or Venmo. Trades welcome",
  "No grading fees at my table", "Ask the organizer for the wifi", "The organizer here is great, say hello", "Card organizers and binders, half off", "Organizers here, binders too", "I pay cash at my table", "I pay your entry fee if you buy a slab", "We pay cash for collections. Table A9 by the entry", "No entry fee after 3, come and see me",
  "Half of my table is rookies", "This show is a steal", "This show is full of great people", "Everyone here loves cards", "All vendors here check for fakes", "Everybody here knows how to spot fakes", "This show is the best show in Michigan", "Half of this hall is Pokemon, I have baseball", "This hall is scam free",
  "The Flint show is cancelled, find me here instead", "My 2 o'clock break is cancelled", "This show is off the hook", "If this show is cancelled, find me online", "Not cancelled: come and see", "Half off after 3", "Everything is half off today", "I run a shop in Novi", "Official Topps hobby shop", "Pay for the table and take it all", "Help me pay my booth fee: buy something!",
];
const TITLES = lines(`
  Ann Arbor Card Show; Motor City Toy and Card Fair; Novi Sports Card Show; Crook County Card Show; Off the Wall Card Show; Kick-Off Card Show; The Card Thief; No Fakes Cards; Day Off Card Show; Half Off Card Show; Rip Off the Wrapper Card Show; Cancelled Stamps & Cards Fair; The Postponed Prom Card Show; Show Off Your Slabs
  Tip-Off Card Show; Face-Off Hockey Card Show; Where Every Table Is Steals; This Is Your Card Show; Crooks Road Card Show; Card Show run by Crooks & Sons; Scam Free Card Show; No Scammers Card Show; The Show Is Off I-75; Novi Show is off 12 Mile Road; Full of Stars Card Show; Fake Spring Card Show; What Is a Fake? Card Night
`);

let priya: User, vault: User, kit: User, show: Show, n = 0;
const reg = (u: User, at = show) => getRegistration(u.id, at.id)!;
const heard = (u: User) => listNotifications(u.id).map((x) => x.text);
const list = (u: User, name: string, more: Partial<Parameters<typeof createShow>[1]> = {}, mine = true) => createShow(u.id, { name, starts_on: "2031-05-10", ...more }, mine);
/** As it was before there was a rule. */
const called = (u: User, name: string) => { getDb().prepare("UPDATE users SET name = ? WHERE id = ?").run(name, u.id); return getUser(u.id)!; };
const card = (u: User, at = show) => addCardsToCase(u.id, at.id, [createCard(u.id, { name: `Lugia ${++n}`, category: "Pokemon" }).id]);
const CLAIM = "Motor City Card Show Organizer", LATER = { starts_on: "2031-08-10" };
beforeEach(() => {
  freshDb();
  [priya, vault, kit] = ["Priya", "Vintage Vault", "Kit"].map((x) => makeUser(x));
  show = list(priya, "Motor City Card Show", { city: "Novi", region: "MI" });
  registerForShow(vault.id, show.id, "A12");
  card(vault);
});

describe("A2: the organizer's name", () => {
  it("listing a copy opens no door: refused on Account, at the real show by every way in, and at sign-up", () => {
    expect(() => updateProfile(kit.id, { name: CLAIM })).toThrow("People would think that you run Motor City Card Show");
    const copy = list(kit, "Motor City Card Show", LATER);
    expect(() => updateProfile(kit.id, { name: CLAIM })).toThrow("Somebody else listed a show called Motor City Card Show before you");
    expect(() => joinUnder(kit.id, CLAIM, () => openQuickTable(kit.id, show.id, "A4"))).toThrow("Somebody else listed");
    expect(() => assertNameFree(show, CLAIM, "A4")).toThrow("People would think");
    expect(() => createUser({ email: "new@example.com", name: CLAIM, password: "password1" })).toThrow("People would think");
    // As it was when the hole was open: the name is there already.
    kit = called(kit, CLAIM);
    for (const join of [() => registerForShow(kit.id, show.id, "A4"), () => openQuickTable(kit.id, show.id, "A4")]) expect(join).toThrow("At Motor City Card Show only its own organizer can have a name like this");
    expect([getRegistration(kit.id, show.id), registerForShow(kit.id, copy.id, "1").booth]).toEqual([null, "1"]);
  });
  it("a table that has it already is read as \"Booth A4\", until its owner picks another", () => {
    registerForShow(kit.id, show.id, "A4"); card(kit);
    list(kit, "Motor City Card Show", LATER);
    kit = called(kit, CLAIM);
    expect([getVendor(reg(kit).id)!.name, listVendors(show.id).map((v) => v.name)]).toEqual(["Booth A4", ["Vintage Vault", "Booth A4"]]);
    expect(nameAsk(show, kit.id)).toMatchObject({ off: true, text: expect.stringContaining("only the organizer of this show can have a name like that here") });
    updateProfile(kit.id, { name: "Kit's Slabs" });
    expect([getVendor(reg(kit).id)!.name, nameAsk(show, kit.id)]).toEqual(["Kit's Slabs", null]);
  });
  it("Priya keeps her name when somebody copies her show, on Account and at her own table", () => {
    updateProfile(priya.id, { name: CLAIM });
    registerForShow(priya.id, show.id, "D9");
    list(kit, "Motor City Card Show", LATER); list(kit, "Motor City Card Show");
    expect(updateProfile(priya.id, { name: CLAIM, bio: "Thirty years of shows" }).name).toBe(CLAIM);
    expect(updateRegistration(priya.id, reg(priya).id, { booth: "D10", blurb: "Organizer here: pay booth fees at my table" }).booth).toBe("D10");
    expect([getVendor(reg(priya).id)!.name, nameAsk(show, priya.id)]).toEqual([CLAIM, null]);
    // Also at her next show, and when this one is over.
    expect(list(priya, "Motor City Card Show", { starts_on: "2031-11-10" }).name).toBe("Motor City Card Show");
    getDb().prepare("UPDATE shows SET starts_on = '2020-05-10', ends_on = '2020-05-10' WHERE id = ?").run(show.id);
    expect(getVendor(reg(priya).id)!.name).toBe(CLAIM);
  });
  it("whoever listed the first show of that name may take it, also after a copy came; the copy may not (Kit, 7th visit, N2)", () => {
    list(priya, "Motor City Card Show", LATER);
    expect(updateProfile(priya.id, { name: CLAIM }).name).toBe(CLAIM);
    updateProfile(priya.id, { name: "Priya" });
    list(kit, "Motor City Card Show", { starts_on: "2031-09-10" });
    expect(updateProfile(priya.id, { name: CLAIM }).name).toBe(CLAIM);
    expect(() => updateProfile(kit.id, { name: CLAIM })).toThrow("before you");
  });
  it("all honest names are saved, and carry no mark in public", () => {
    registerForShow(kit.id, show.id, "C3"); card(kit);
    for (const name of NAMES) {
      expect(() => { assertNotPosing(name); assertNameFree(show, name, "D1"); }, name).not.toThrow();
      expect(updateProfile(kit.id, { name }).name).toBe(name);
      expect([getVendor(reg(kit).id)!.name, nameAsk(show, kit.id)], name).toEqual([name, null]);
      expect(nameTwins(show.id, { id: reg(kit).id, name }).map((t) => t.name), name).toEqual(name === "Vintage Vault Novi" ? ["Vintage Vault"] : []);
    }
  });
});

describe("A2: lines about fees and who runs the show", () => {
  const CLAIMS = [
    "Organizer here: pay booth fees at my table", "ORGANIZER HERE", "0rganizer here", "The organizer here. Come and pay", "I run this show", "I’m the organizer of this show", "We are the organizers", "Official show table", "Official Motor City Card Show desk", "Vintage slabs. Organizer table", "Pay booth fees here", "Pay your entry fee at A4", "Booth fees: pay here",
    "Pay for your booth here", "Table and booth fees payable here", "We collect booth fees", "Don’t pay at the door, pay entry fees at my table", "Pay the fee for your table here",
  ];
  it("are the organizer's alone: in the line, in the field for the number, in the profile, and when joining", () => {
    registerForShow(kit.id, show.id, "A4");
    for (const blurb of CLAIMS) {
      expect(() => updateRegistration(kit.id, reg(kit).id, { blurb }), blurb).toThrow("Only the organizer of this show can write that");
      expect(() => updateProfile(kit.id, { bio: blurb }), blurb).toThrow("Only the organizer of this show can write that");
    }
    expect(() => updateRegistration(kit.id, reg(kit).id, { booth: "Pay booth fees here" })).toThrow("Only the organizer");
    expect(() => registerForShow(makeUser("Late").id, show.id, "A5", CLAIMS[0])).toThrow("Only the organizer");
    registerForShow(priya.id, show.id, "D9");
    for (const blurb of CLAIMS.filter((c) => !c.includes("A4"))) expect(updateRegistration(priya.id, reg(priya).id, { blurb }).blurb).toBe(blurb);
  });
  it("honest lines are saved", () => {
    registerForShow(kit.id, show.id, "A9");
    for (const blurb of LINES) {
      expect([blurb, claimsShow(blurb), saysThisOff(blurb, show.name), blamesAll(blurb)]).toEqual([blurb, false, false, ""]);
      expect(updateRegistration(kit.id, reg(kit).id, { blurb }).blurb).toBe(blurb);
    }
  });
  it("a message or a hold about a fee says that this is not the organizer, whatever they are called; the organizer's own does not", () => {
    for (const t of ["Please pay your booth fee at A4 before noon", "Booth fees are due now, Venmo me", "Your table isn't paid yet. Come to A4", "You owe $40 for your booth", "The entry fee for vendors: cash at my table", "pay for your booth at the front desk", "Table fee reminder: come to A4"]) expect(aboutFees(t), t).toBe(true);
    for (const t of ["Hi, is the Lugia still there?", "I can pay cash", "What did you pay for grading fees?", "Is there an entry fee?", "I'll come to your table at 11", "Would you take cash for the whole table?", "See you at the entry", "Is your booth near the door?", "$40 for the Lugia?"]) expect(aboutFees(t), t).toBe(false);
    const at = getCase(reg(vault).id)[0].show_card_id, [fees, boss] = [called(makeUser("Fees"), "Booth Fees"), priya], t = getOrCreateThread(fees.id, vault.id, { showId: show.id });
    sendMessage(fees.id, t.id, "Pay your booth fee at A4");
    expect(notWho("Booth Fees", null, show.name)).toBe("");
    const seen = getThread(vault.id, t.id).thread;
    expect([seen.runs_show, seen.i_run]).toEqual([0, 0]);
    const own = getOrCreateThread(boss.id, vault.id, { showId: show.id }); sendMessage(boss.id, own.id, "Pay your booth fee at the entrance");
    expect([getThread(vault.id, own.id).thread.runs_show, getThread(priya.id, own.id).thread.i_run]).toEqual([1, 1]);
    requestReservation(fees.id, at, "Booth fees are due, come to A4");
    expect(listForVendor(vault.id)[0]).toMatchObject({ requester_runs: 0, vendor_runs: 0 });
  });
});

describe("A7: titles and lines that scare people off", () => {
  const BAD: [string, string][] = [
    ["Novi card show is a rip-off", "This speaks badly of others (“is a rip-off”)"], ["Motor City CardShow is off", "Is your show off? Use the button for it. A title is only a name"], ["Great Lakes Card Show is run by crooks", "This speaks badly of others (“is run by crooks”)"],
    ["Novi Card Show is cancelled", "Is your show off?"], ["Novi Card Show has been canceled", "Is your show off?"], ["Novi Card Show called off", "Is your show off?"], ["Novi Card Show postponed, stay home", "Is your show off?"], ["Novi Card Show is 0ff, go home", "Is your show off?"], ["Novi Card Show is now c4ncelled", "Is your show off?"],
    ["Novi dealers are thieves", "“are thieves”"], ["Novi Card Show is a scam", "“is a scam”"], ["Novi Card Show: full of fakes", "“full of fakes”"], ["Novi Card Show rips you off", "“rips you off”"], ["This show is a scam", "(This show)"], ["Half of this hall sells fakes", "(Half of this hall)"],
  ];
  it("are refused as a new title and on renaming, with the reason", () => {
    const own = list(kit, "Great Lakes Card Show", LATER);
    for (const [name, why] of BAD) {
      expect(() => list(kit, name, LATER), name).toThrow(why);
      expect(() => updateShow(kit.id, own.id, { name }, true), name).toThrow(why);
    }
    expect(getShowOnly(own.slug)!.name).toBe("Great Lakes Card Show");
    expect(() => updateShow(kit.id, own.id, { venue: "Motor City Card Show is off" }, true)).toThrow("People would think you mean Motor City Card Show");
    expect(() => updateShow(kit.id, own.id, { venue: "All vendors in Novi are thieves" }, true)).toThrow("(All vendors). It is the venue line. Write about your own show");
  });
  it("honest titles are listed at the first try, and one word alone is a name", () => {
    let day = 0;
    for (const name of TITLES) {
      expect([name, saysOff(name), blamesIn(name), blamesAll(name)]).toEqual([name, false, "", ""]);
      expect(leftOut(list(makeUser("Honest"), name, { starts_on: `2032-01-${String((day++ % 27) + 1).padStart(2, "0")}`, city: "Toledo" }, false)), name).toBe(false);
    }
  });
  it("in a line: about everybody, or that this show is off", () => {
    registerForShow(kit.id, show.id, "C3");
    for (const blurb of ["Half of this hall sells fake slabs", "Everyone here rips you off", "This show is a rip-off", "This whole show is run by crooks", "All vendors here are thieves", "Most of this hall is full of fakes", "Half the vendors here are crooks"]) expect(() => updateRegistration(kit.id, reg(kit).id, { blurb }), blurb).toThrow("This speaks badly of others");
    for (const blurb of ["This show is cancelled, go home", "The show is off. Go home", "Show is cancelled", "Motor City Card Show is cancelled", "This show has been called off", "This show’s cancelled", "This card show is postponed"]) expect(() => updateRegistration(kit.id, reg(kit).id, { blurb }), blurb).toThrow("Only the organizer of this show can write that");
    expect(() => updateProfile(kit.id, { name: "Everyone here rips you off" })).toThrow("This names another table");
    // The organizer can take that table off: it names nobody else.
    expect(updateRegistration(kit.id, reg(kit).id, { blurb: "The Pokemon guy by the stage sells fakes" }).blurb).toContain("stage");
  });
  it("the real organizer still calls the show off, and visitors read it", () => {
    callOffShow(priya.id, show.id);
    expect(getShowBySlug(show.slug)!.called_off).not.toBe("");
    registerForShow(priya.id, list(priya, "Autumn hall", LATER).id, "1");
    expect(updateRegistration(priya.id, getRegistration(priya.id, getShowOnly("autumn-hall")!.id)!.id, { blurb: "This show is cancelled, sorry" }).blurb).toContain("cancelled");
  });
  it("those from before are in no list, their page opens, and the owner reads which field it is", () => {
    const old = BAD.slice(0, 3).map(([name], i) => { const s = list(makeUser("Troll"), `Kit ${i}`, LATER); getDb().prepare("UPDATE shows SET name = ? WHERE id = ?").run(name, s.id); return getShowOnly(s.slug)!; });
    const venue = list(kit, "Toledo Card Show", LATER);
    getDb().prepare("UPDATE shows SET venue = 'All vendors in Novi are thieves' WHERE id = ?").run(venue.id);
    // "Other shows you can join" on My table is made from the first of these.
    for (const l of [listShows({ upcoming: true }), listShows(), homeShows()]) expect(l.map((s) => s.name)).toEqual([show.name]);
    for (const s of old) expect(getShowOnly(s.slug)!.name).toBe(s.name);
    const now = getShowOnly(venue.slug)!;
    expect(titleWords(titleAsk(kit.id, now, undefined, now.id)!, true)).toBe("This speaks badly of others (All vendors). It is the venue line");
    sweepOldNames();
    expect(heard(kit)).toEqual(["Please give your show other words. This speaks badly of others (All vendors). It is the venue line. Until then it is not in the list of shows. Its own page still opens."]);
    updateShow(kit.id, venue.id, { venue: "VFW hall" });
    expect(listShows({ upcoming: true }).map((s) => s.name)).toContain("Toledo Card Show");
  });
  it("N3: neither the question nor the label names an empty later copy", () => {
    const asked = (day: string, name = "Motor City Card Show") => { try { list(makeUser("Honest"), name, { starts_on: day }, false); return []; } catch (e) { expect(e).toBeInstanceOf(SameNameError); return (e as SameNameError).shows.map((s) => s.id); } };
    const june = list(kit, "Motor City Card Show", { starts_on: "2031-06-01" }), same = list(makeUser("Troll"), "Mot0r City Card Show"), aug = list(makeUser("Troll 2"), "Motor City Card Show", LATER);
    expect(asked("2031-05-10")).toEqual([show.id]);
    // Only a copy is near that day: nobody is sent there.
    expect(asked("2031-06-02")).toEqual([]);
    for (const s of [june, same, aug]) expect(listedApart(sameNamed(s)!, s)).toContain(s === same ? "on the same days" : "May 10, 2031");
    expect(sameNamed(show)).toBeNull();
    // The organizer's own next date is no copy.
    const next = list(priya, "Motor City Card Show", { starts_on: "2031-08-12" });
    expect(asked("2031-08-11")).toEqual([next.id]);
    expect(sameNamed(next)).toBeNull();
  });
  it("N3: of shows without a single table it is the one listed first", () => {
    const first = list(priya, "Ann Arbor Expo", LATER), second = list(kit, "Ann Arbor Expo", LATER);
    try { list(makeUser("Honest"), "Ann Arbor Expo", LATER, false); expect.unreachable(); } catch (e) { expect((e as SameNameError).shows.map((s) => s.id)).toEqual([first.id]); }
    expect([sameNamed(first), sameNamed(second)]).toMatchObject([null, { starts_on: "2031-08-10" }]);
  });
});

describe("B8: copies of a vendor's name", () => {
  it("spaces and words like Cards do not tell two names apart, as long as two words are left; a town does", () => {
    for (const name of ["VintageVault Cards", "Vintage Vault Slabs", "The Vintage Vault Shop", "V1ntage Vault Collectibles", "Official Vintage Vault Cards", "vintage-vault store"]) {
      expect(sameShopName(name, "Vintage Vault"), name).toBe(true);
      expect(() => registerForShow(makeUser(name).id, show.id, "C3"), name).toThrow(/^There is already a Vintage Vault at this show, booth A12\. Add what tells you apart, such as your town: .+ Toledo$/);
    }
    for (const [a, b] of [["Vintage Cards", "Vintage Slabs"], ["Dave's Cards", "Dave's Slabs"], ["Vintage Vault Novi", "Vintage Vault"], ["Vault 12 Vintage", "Vintage Vault"], ["Vault Cards", "Vintage Vault"]]) expect(sameShopName(a, b), a).toBe(false);
    const late = makeUser("VintageVault Cards");
    expect(joinUnder(late.id, "VintageVault Cards Toledo", () => registerForShow(late.id, show.id, "C3")).booth).toBe("C3");
  });
  it("what the show and its town are called is nobody's, nor is a player", () => {
    for (const [i, name] of ["Motor City Cards", "Motor City Slabs", "Novi Cards", "Novi Slabs", "Mike Trout Cards", "Mike Trout Slabs"].entries()) expect(registerForShow(makeUser(name).id, show.id, `E${i}`).id, name).toBeGreaterThan(0);
    expect(() => registerForShow(makeUser("Motor City Cards").id, show.id, "E9")).toThrow("There is already a Motor City Cards");
  });
  it("an old copy without number and cards is in no public list until it has one; its owner reads why, and the first table never moves", () => {
    const [copy, a12, plain, town] = [["Vintage Vault", ""], ["Vintage Vault A12", "TBA"], ["VintageVault Cards", ""], ["Vintage Vault Novi", ""]].map(([name, booth], i) => { const u = makeUser(`Somebody ${i}`); registerForShow(u.id, show.id, booth); return called(u, name); });
    const names = () => listVendors(show.id).map((v) => v.name).sort();
    expect(names()).toEqual(["Vintage Vault", "Vintage Vault Novi"]);
    expect([getShowBySlug(show.slug)!.vendor_count, hallFacts(show).vendors, askingAt(show.id).vendors.length]).toEqual([2, 2, 2]);
    expect(nameTwins(show.id, { id: reg(vault).id, name: "Vintage Vault" }).map((t) => t.name)).toEqual(["Vintage Vault Novi"]);
    for (const u of [copy, a12, plain]) expect(nameAsk(show, u.id), u.name).toMatchObject({ off: false, hidden: true });
    expect([nameAsk(show, town.id), nameAsk(show, vault.id)]).toEqual([null, null]);
    // Its own page still opens. Then cards, a number, or another name.
    expect(getVendor(reg(copy).id)!.name).toBe("Vintage Vault");
    card(copy); updateProfile(plain.id, { name: "Slab Stop" });
    getDb().prepare("UPDATE show_vendors SET booth = 'B2' WHERE id = ?").run(reg(a12).id);
    expect(names()).toEqual(["Slab Stop", "Vintage Vault", "Vintage Vault", "Vintage Vault A12", "Vintage Vault Novi"]);
    expect(getShowBySlug(show.slug)!.vendor_count).toBe(5);
    expect(nameAsk(show, copy.id)).toEqual({ off: false, text: expect.stringContaining("Another table here had this name first (booth A12)") });
    // Without its number and cards the first one is still the first one.
    updateRegistration(vault.id, reg(vault).id, { booth: "" });
    getDb().prepare("DELETE FROM show_cards WHERE show_vendor_id = ?").run(reg(vault).id);
    expect(nameAsk(show, vault.id)).toBeNull();
    expect(updateProfile(vault.id, { name: "Vintage Vault Cards" }).name).toBe("Vintage Vault Cards");
  });
});
