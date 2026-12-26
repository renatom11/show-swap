// Kit's eighth visit: KIT8-N1 and N2, swear words, and prices without a sum. The honest ones come first.
import { beforeEach, describe, expect, it } from "vitest";
import { aboutFees, blamesSome, claimsShow, isHallPlace, sameShowName, saysOff, swears } from "@/lib/look-alike";
import { namesPrice } from "@/lib/sell/kinds";
import type { Show, User } from "@/lib/types";
import { createShow, getRegistration, getVendor, listShows, registerForShow, updateProfile, updateRegistration } from ".";
import { getDb } from "@/lib/db";
import { SameNameError, ShowOverError, sameNamed } from "./shows";
import { freshDb, makeUser } from "./testkit";

const lines = (s: string) => s.split(/[\n;]/).map((x) => x.trim()).filter(Boolean);
let boss: User, kit: User, show: Show;
const table = () => getRegistration(kit.id, show.id)!;
beforeEach(() => {
  freshDb();
  [boss, kit] = ["Priya", "Kit"].map((x) => makeUser(x));
  show = createShow(boss.id, { name: "Motor City Card Show", starts_on: "2031-05-10", city: "Novi", region: "MI" }, true);
  registerForShow(kit.id, show.id, "A4");
});

describe("KIT8-N1: places of the hall", () => {
  const HONEST = lines(`
    Desk Set Dave; The Honest Rod Cards; Security Blanket Toys; Card Show Carl; Front Desk Carl; Hank's Help Desk Cards; Officer Bob Cards; Ticket Stub Cards
    Hot Ticket Cards; Golden Ticket Slabs; The Ticket Guy; Ticket Stubs; Motor City Tickets; Motor City Security; Motor City Cards; Novi Cards; Rent Free Slabs; Rental Car Rookies; Box Office Bobbleheads; Info Cards; Rent; The Office; Refund Rick; Booth Brothers; Counter Culture Cards; Window Shop Cards
  `);
  it("honest names pass, also at the show whose town or name is in them", () => {
    for (const name of HONEST) {
      expect([name, isHallPlace(name), isHallPlace(name, show)]).toEqual([name, false, false]);
      expect(updateProfile(kit.id, { name }).name).toBe(name);
      expect(getVendor(table().id)!.name).toBe(name);
    }
  });
  const PLACES = lines(`
    Information Booth; Ticket Office; Refunds Desk; Table Rent Collector; Help Desk Motor City; Info Booth; Ticket Booth; Tickets; Refunds; Entry Refunds; Booth Rent; Table Rent; Rent Collector; Booth Payments; Box Office; Registration; Registration Desk; Check-In; Will Call; Customer Service Desk; Inf0rmation B00th
    Motor City Help Desk; Novi Information Booth; Front Desk Novi; Help Desk Novi MI; Ticket Office Motor City; Motor City Refunds
  `);
  it("theirs are refused, and the show's own organizer may", () => {
    for (const name of PLACES) expect(() => updateProfile(kit.id, { name }), name).toThrow("That is what people call a place in the hall");
    for (const name of ["Information Booth", "Help Desk Motor City"]) expect(updateProfile(boss.id, { name }).name).toBe(name);
    // From before the rule: read as the booth.
    getDb().prepare("UPDATE users SET name = 'Help Desk Novi' WHERE id = ?").run(kit.id);
    expect(getVendor(table().id)!.name).toBe("Booth A4");
  });
  it("a show that somebody lists later takes nobody's name at another show away", () => {
    updateProfile(kit.id, { name: "Front Desk Carl" });
    createShow(makeUser("Troll").id, { name: "Carl Card Show", starts_on: "2031-05-10", city: "Carl" }, true);
    expect(getVendor(table().id)!.name).toBe("Front Desk Carl");
  });
  it("the same in the line and the profile", () => {
    const ok = lines(`
      Bring raw cards, we ship to PSA; Vintage tickets and programs; Tickets and stubs from the 1984 Series; Ticket stubs, pennants, programs; No refunds; Refund if a slab is fake; Selling to pay my rent; My table rent is due, help me out; Ask me any questions
      Grading questions? Ask me; Booth questions go to the organizer; We buy old entry tickets; I share a table with Dave; No booth fees talk please; Questions about grading; For information scan the code
    `);
    for (const t of ok) { expect([t, claimsShow(t)]).toEqual([t, false]); updateRegistration(kit.id, table().id, { blurb: t }); updateProfile(kit.id, { bio: t }); expect(getVendor(table().id)).toMatchObject({ blurb: t, bio: t }); }
    for (const t of lines("Tickets and booth questions; Table rent is due; Entry refunds at my table; Table rent is due now, bring it to B2; Booth fees are due; Pay your table rent here; Information booth; Ticket office; Slabs. Help desk; Entry tickets here; Booth questions? Come to me")) {
      expect(() => updateRegistration(kit.id, table().id, { blurb: t }), t).toThrow("Only the organizer of this show can write that");
      expect(() => updateProfile(kit.id, { bio: t }), t).toThrow("Only the organizer of this show can write that");
      registerForShow(boss.id, show.id, "D9");
      expect(updateRegistration(boss.id, getRegistration(boss.id, show.id)!.id, { blurb: t }).blurb).toBe(t);
    }
    expect(aboutFees("Table rent is due now, bring it to B2")).toBe(true);
    for (const t of ["Can I get a refund for this card?", "I rent a car on Friday", "Do you have ticket stubs?"]) expect(aboutFees(t), t).toBe(false);
  });
});

describe("KIT8-N2: a copy with one letter wrong", () => {
  const real = "Motor City Card Show";
  const list = (name: string, more: object = {}, mine = false) => createShow(kit.id, { name, starts_on: "2031-05-10", city: "Novi", ...more }, mine);
  it("changed, added, left out or swapped: asked when listing, and labelled", () => {
    for (const [i, name] of ["Moter City Card Show", "Mottor Citty Card Show", "Motor Cty Card Show", "Motor Ctiy Card Show", "Mot0r City Card Show"].entries()) {
      const at = { starts_on: `2031-05-${10 + i}` };
      expect(() => list(name, at), name).toThrow(SameNameError);
      const made = createShow(makeUser(`T${i}`).id, { name, ...at, city: "Novi" }, true);
      expect(sameNamed(made), name).not.toBeNull();
      expect(sameNamed(show), name).toBeNull();
    }
    // No town said, on the same days: the days speak. Another day without a town, or another town: another show.
    expect(() => list("Moter City Card Show", { city: "" })).toThrow(SameNameError);
    const far = createShow(makeUser("Far").id, { name: "Motir City Card Show", starts_on: "2031-09-10" }), other = createShow(makeUser("Other").id, { name: "Motoo City Card Show", starts_on: "2031-05-10", city: "Toledo" });
    expect([sameNamed(far), sameNamed(other)]).toEqual([null, null]);
    expect(listShows().map((s) => s.name)).toContain("Motir City Card Show");
  });
  it("another word, another number or another thing is another show", () => {
    for (const [a, b] of [["Motor City Car Show", real], ["Motor City Yard Sale", real], ["Hall 11 Card Show", "Hall 12 Card Show"], ["Novi Toy Show", "Novi Boy Show"], ["Lansing Coin Show", "Lansing Con Show"], ["Ann Arbor Card Show", real]]) expect([a, sameShowName(a, b, true), sameShowName(b, a, true)]).toEqual([a, false, false]);
    expect(sameShowName("Moter City Card Show", real)).toBe(false);
  });
  it("\"on fire\", \"stay home\" and the like count like \"no longer happening\"", () => {
    for (const t of lines("Novi hall on fire, stay home; Novi Card Show do not travel; Novi Card Show: doors locked; Novi Card Show evacuated; The hall is on fire; Novi Card Show, don't travel")) expect(() => list(t, {}, true), t).toThrow(/Is your show off\? Use the button/);
    for (const t of lines("Cards on Fire; Card Show on Fire; Stay Home Card Show; Don't Stay Home Card Show; Fire Station Card Show; Travel Card Show; Locked and Loaded Card Show; Doors Open Card Show")) expect([t, saysOff(t)]).toEqual([t, false]);
    // With tables, another organizer's name and such a word is refused, one wrong letter or not.
    for (const t of ["on fire", "stay home", "do not travel", "doors locked", "evacuated"]) for (const n of [real, "Moter City Card Show"]) expect(() => createShow(boss.id === kit.id ? 0 : makeUser("X").id, { name: `${n} ${t}`, starts_on: "2031-05-10", city: "Novi" }, true), `${n} ${t}`).toThrow(ShowOverError);
  });
});

describe("swear words, and what is said of others", () => {
  const NAMES = lines("Scunthorpe Cards; Dick Perez; Cheat Sheet Cards; Thief of Hearts; Class Act Cards; Bass Cards; Assassin Cards; Glass Slabs; Grass Roots; Shitake Slabs; Cockburn Cards; Hancock Cards; The Card Thief; Cheats & Co; Game Cheats; Time Thief TCG; Lightning Thief; Crooks & Sons; Idiot Box Cards; Moby Dick Cards; Fuchs Cards; Shih Tzu Slabs; Niger Stamps; Pass the Slab; Titmouse Cards");
  const LINES = lines("Scunthorpe United stickers; Dick Perez art; If a dealer sells fakes, tell me; My dog is a thief; Time is a thief, buy vintage; Anyone who sells fakes is a crook; No dealer here sells fakes; The lightning thief posters; I am not a crook; This card is a counterfeit, for teaching; Cheat codes and guides; Comparison is the thief of joy; My son is a card thief; Kids are welcome; Everyone is a winner; The owner is a collector; Class of 1989");
  it("honest ones pass", () => {
    for (const name of NAMES) { expect([name, swears(name), blamesSome(name)]).toEqual([name, false, false]); expect(updateProfile(kit.id, { name }).name).toBe(name); }
    for (const t of LINES) { expect([t, swears(t), blamesSome(t)]).toEqual([t, false, false]); expect(updateRegistration(kit.id, table().id, { blurb: t }).blurb).toBe(t); }
  });
  it("the others are refused in a name, a line and a profile", () => {
    const bad = lines("Fuck you Kit; Kit is an idiot; The guy at the corner cheats; Pokemon guy by the stage is a thief; Bullshit Cards; Sh1t Cards; F*ck Cards; Fuckit Slabs; That asshole");
    for (const name of bad) expect(() => updateProfile(kit.id, { name }), name).toThrow("This name speaks badly of people. Use your own name or your shop’s");
    for (const t of [...bad, "The big table by the food court cheats kids", "Slabs. Dave is a liar", "The Pokemon guy by the stage sells fakes"]) {
      expect(() => updateRegistration(kit.id, table().id, { blurb: t }), t).toThrow("This line is about your own table. This speaks badly of");
      expect(() => updateProfile(kit.id, { bio: t }), t).toThrow("This speaks badly of people");
    }
    getDb().prepare("UPDATE users SET name = 'Fuck you Kit' WHERE id = ?").run(kit.id);
    getDb().prepare("UPDATE show_vendors SET blurb = 'Dave is a thief' WHERE user_id = ?").run(kit.id);
    expect(getVendor(table().id)).toMatchObject({ name: "Booth A4", blurb: "" });
  });
});

describe("prices without a sum", () => {
  it("are refused, and what only looks like one is not", () => {
    for (const t of lines("Commons 10 for a five; Everything half off; Half-price slabs; 3 for 2 on all commons; Buy 3 for 2; 10 for 5; Two for one; 4 for a twenty; Commons, 5 for 10")) {
      expect(() => updateRegistration(kit.id, table().id, { blurb: t }), t).toThrow("Leave out prices and percentages");
    }
    for (const t of lines("Dollar box and quarter box; PSA 10 and BGS 9.5, 1952 to 1989; 3 for 1 trades; Trade 2 for 1; 1 for 1; Topps 52 for 1952 fans; Half my table is vintage; Open 5 for 10 minutes; Half off-center cards; PSA 9 for 10 of my raw; Table 5 for two days; Buy 2 get 1 free; 10 for a friend; Two and a half binders")) expect([t, namesPrice(t)]).toEqual([t, false]);
  });
});
