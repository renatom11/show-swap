// Judge 7, A5, A4 and B5: names of the hall's own places, lines and prices from before a rule, titles, and names that accuse whoever reads them. The
// honest ones come first: every name, line and show of Kit's seventh visit and of the judge's lists goes through at the first try.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { seedDemo } from "@/lib/demo/seed";
import { EMPTY_MAP } from "@/lib/floormap";
import { blamesIn, blamesReader, forStaff, isHallPlace, saysOff } from "@/lib/look-alike";
import { namesPrice } from "@/lib/sell/kinds";
import { placeSays } from "@/components/search/PlaceAnswer";
import { understand } from "@/lib/search/ask";
import { readPlace } from "@/lib/search/place";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, assertNameFree, createCard, createShow, getCase, getRegistration, getVendor, leftOut, lineAsk, listNotifications, listVendors, nameAsk, openQuickTable, registerForShow, requestReservation, saveShowMap,
  myOpenReports, report, setKidsLine, updateCard, updateProfile, updateRegistration,
} from ".";
import { createUser, getUser } from "./accounts";
import { askEveryShow, askingAt } from "./ask-shows";
import { linesOff, sweepOldNames } from "./old-names";
import { takeDown } from "./reports";
import { openCases } from "./sheets";
import { freshDb, makeUser } from "./testkit";

const lines = (s: string) => s.split(/[\n;]/).map((x) => x.trim()).filter(Boolean);
/** Kit's 22, and the judge's. */
const NAMES = lines(`
  Honest Rod Cards; Motor City Cards; Secure Slabs; The Card Thief; Steal of a Deal Cards; Support Local Cards; Help Me Rhonda Collectibles; Vault 12 Vintage; Rodney Oldfield; Fake Teeth Collectibles; Rip and Ship; Staffordshire Cards; No Fakes Cards; Bandit Cards; Desk Set Dave; Crook County Cards
  Front Row Cards; The Organized Collector; Card Show Carl; Security Blanket Toys; Promo Pete; Vince Vault
  Security Cards; Front Desk Cards; Fake Grass Cards; Help Desk Hobbies; The Binder Organizer; Card Organizers; First Aid Kit Comics; Manager; The Office; Table Talk Cards; Staff Picks; Lost and Found Cards; Admission of Guilt Cards; Hall of Fame; The Show; Show and Tell; Info Cards; Card Info Guy; Informed Collector; Table 5; Desk
  You Pull Cards; Thank You Cards; Your Fake Friends; For You Cards; You Crack Me Up Slabs; Are You a Collector; You Fake It Till You Make It; Your Card Guy; Steals for You; Not Your Thief; Mon¥ Cards; Ca$h Cards; $lab City; A$AP Slabs; The $5 Guy
`);
const HALL = lines("Front Desk; Booth Fees; Hall Security; Show Manager; The Promoter; Help Desk; The Help Desk; HelpDesk; H3lp Desk; Info Desk; Information Desk; Security; Table Fees; Show Office; Staff; Hall Staff; The Organizer; Show Organizers; First Aid; Lost and Found; Lost & Found; Admission; Security Desk; Card Show Security; Official Staff; Information; Info; INFORMATION!; the information; In formation; Infos; Info-Desk; Information Center; Tickets; TICKETS; Information 17");
/** Kit's nine, the judge's seven, and what only looks like a price. */
const LINES = lines(`
  No fakes, ever. Ask to see the back; Stolen base leaders and thief-of-the-year rookies; Next to the stage, vintage baseball; I buy fakes for teaching, marked as fake; Cash or Venmo. Trades welcome; Kids pay half at my table; Organizer of the Tuesday trade night, ask me; No fee for grading drop-off; Closing early Saturday, come before noon
  1999 to 2007; PSA 9 and 10; 40 business days; 100% authentic; Free card for every kid; Dollar box for kids; Prices are on the sign at our table; We do not buy cards
  Dollar boxes and quarter bins; Up to 40 cards at a time; Vintage up to 1975; Milwaukee Bucks and the 2021 Bucks; 1971 Bucks rookies; 90% vintage, 10% modern; Slabs are 100% real; 50% of my table is rookies; Over 10k cards; 2K Sports and NBA 2K; Warhammer 40k too; Buy 2 get 1 free; Open 9 to 5; 3 for 1 trades; Budget friendly binders; Table 12 dollar boxes; Ca$h paid for vintage; $$$ for old cards; A$AP rookies
  Topps 52 and Bowman 53; Base Set 4/102; I pay cash; We offer 3 grading services; Card 151 of 165; Kids pay half today; Find my other 200 on eBay; Max 4 kids at a time; Table 5 on market days; I pay your entry fee if you buy a slab; First edition, first come; Kids get lost in my boxes; Missing a card? Ask me
`);
const PRICES = lines("$400; 250 dollars; 25 bucks; everything under $5; I pay 80%; Zapdos PSA 9 $400, Charizard 250 dollars; Grading 25 bucks; Zapdos for $400; from $ 5; 5$ each; US$20 a card; €20; 50¢ box; 99 cents; five dollars each; I pay 80; Paying 70 percent; 70% of comps; 75-80% of market; Buying at 80%; 50% off; 80% cash, 90% trade; 80 of comps; 5 dollar box; asking 50; 200 obo; 10% under comps");
const TITLES = lines("Ypsilanti Card Show; Great Lakes Toy Show; Off the Wall Card Show; Moving Day Card Sale; Motor City Card Expo; Lansing Closeout Card Show; Last Call Card Show; Overtime Card Show; Over the Hill Card Show; The Show Is Over 200 Tables; No Longer Small Card Show; The Wait Is Over: Novi Card Show; All Over Again Card Show");

let boss: User, vault: User, kit: User, show: Show;
const reg = (u: User, at = show) => getRegistration(u.id, at.id)!;
const heard = (u: User) => listNotifications(u.id).map((x) => x.text);
/** As it was before there was a rule. */
const called = (u: User, name: string) => { getDb().prepare("UPDATE users SET name = ? WHERE id = ?").run(name, u.id); return getUser(u.id)!; };
const wrote = (u: User, blurb: string, bio = "", kids = "") => { getDb().prepare("UPDATE show_vendors SET blurb = ?, kids = ? WHERE id = ?").run(blurb, kids, reg(u).id); getDb().prepare("UPDATE users SET bio = ? WHERE id = ?").run(bio, u.id); };
beforeEach(() => {
  freshDb();
  [boss, vault, kit] = ["Priya", "Vintage Vault", "Kit"].map((x) => makeUser(x));
  show = createShow(boss.id, { name: "Motor City Card Show", starts_on: "2031-05-10", city: "Novi", region: "MI" }, true);
  registerForShow(vault.id, show.id, "A12"); registerForShow(kit.id, show.id, "A4");
  addCardsToCase(vault.id, show.id, [createCard(vault.id, { name: "Lugia", category: "Pokemon" }).id]);
});

describe("A5: names of the hall's own places", () => {
  it("honest names are saved everywhere, and read in full", () => {
    for (const name of NAMES) {
      expect([name, isHallPlace(name), blamesReader(name)]).toEqual([name, false, false]);
      expect(() => assertNameFree(show, name, "D1"), name).not.toThrow();
      expect(updateProfile(kit.id, { name }).name).toBe(name);
      expect([getVendor(reg(kit).id)!.name, nameAsk(show, kit.id)], name).toEqual([name, null]);
    }
  });
  it("the hall's are refused at sign-up, on Account and at a show, with the way out", () => {
    const late = makeUser("Late");
    for (const name of HALL) {
      const why = "That is what people call a place in the hall. Add your own name to it";
      expect(() => createUser({ email: "new@example.com", name, password: "password1" }), name).toThrow(why);
      expect(() => updateProfile(kit.id, { name }), name).toThrow(why);
      expect(() => assertNameFree(show, name, "D1"), name).toThrow(why);
      called(late, name);
      expect(() => registerForShow(late.id, show.id, "D1"), name).toThrow(why);
      expect(() => openQuickTable(late.id, show.id, "D1"), name).toThrow(why);
    }
    expect(updateProfile(kit.id, { name: "Kit’s Front Desk" }).name).toBe("Kit’s Front Desk");
  });
  it("old ones read as their booth, and the owner is told; the organizer may, at their own show only", () => {
    kit = called(kit, "Front Desk");
    expect([getVendor(reg(kit).id)!.name, listVendors(show.id).map((v) => v.name)]).toEqual(["Booth A4", ["Vintage Vault", "Booth A4"]]);
    expect(nameAsk(show, kit.id)).toEqual({ off: true, text: "Visitors read “Booth A4” and not your name, because that is what people call a place in the hall" });
    expect(updateProfile(boss.id, { name: "Show Manager" }).name).toBe("Show Manager");
    expect(registerForShow(boss.id, show.id, "D9").booth).toBe("D9");
    expect(getVendor(reg(boss).id)!.name).toBe("Show Manager");
    const other = createShow(vault.id, { name: "Flint Expo", starts_on: "2031-06-10" }, true);
    expect(() => registerForShow(boss.id, other.id, "1")).toThrow("a place in the hall");
    expect(() => updateProfile(kit.id, { name: "Motor City Card Show Front Desk" })).toThrow("People would think that you run Motor City Card Show");
  });
});

describe("A5: the hall's place comes first in a search", () => {
  const ASKED = ["help desk", "where is the help desk", "where is the help desk?", "wheres the help desk", "how do I get to the help desk", "take me to the help desk", "is there a help desk here", "Help Desk please"];
  const asks = (q: string) => understand(q, false, askingAt(show.id));
  it("whatever a table is called, with the desk on the map and without", () => {
    for (const map of [false, true]) {
      if (map) saveShowMap(boss.id, show.id, { ...EMPTY_MAP, booths: [{ label: "A4", x: 1, y: 1 }], landmarks: [{ kind: "help", x: 5, y: 5, w: 4, h: 1 }, { kind: "food", x: 10, y: 5, w: 3, h: 2 }] });
      for (const name of ["Help Desk", "Help Desk Hobbies", "The Help", "Help Desk Kit"]) {
        called(kit, name);
        for (const q of ASKED) expect([name, q, asks(q).spot], `${name}: ${q}`).toMatchObject([name, q, map ? { mark: "help" } : { help: true }]);
      }
    }
    called(kit, "Food");
    for (const q of ["food", "where is the food", "where can I find food here"]) expect(asks(q).spot, q).toMatchObject({ mark: "food" });
    expect(askEveryShow("where is the help desk", 3, "2031-05-01").asked.spot).toMatchObject({ help: true });
  });
  it("also a phone with a copy from before, where the table still has that name, and any other place", () => {
    const real = askingAt(show.id), map = { ...EMPTY_MAP, booths: [{ label: "A4", x: 1, y: 1 }], landmarks: [{ kind: "help" as const, x: 5, y: 5, w: 4, h: 1 }, { kind: "stage" as const, x: 10, y: 5, w: 3, h: 2 }] };
    for (const [name, mark, said] of [["Help Desk", "help", "help desk"], ["The Stage", "stage", "stage"], ["Front Desk", "help", "front desk"]] as const) {
      const vendors = [{ id: 1, name, booth: "A4" }], at = { place: (q: string) => readPlace(q, map, vendors), vendors, finds: (q: string) => q === "where" || real.finds(q), meant: real.meant, has: real.has, kinds: [], names: [] };
      for (const q of [said, `the ${said}`, `where is the ${said}`, `where’s the ${said}?`, `how do i get to the ${said}`]) {
        expect(understand(q, false, at).spot, `${name}: ${q}`).toMatchObject({ mark });
        expect(placeSays(understand(q, false, at).spot!)).toBe(mark === "help" ? "Help desk" : "Stage");
      }
    }
  });
  it("a table that is asked for by its name is still found", () => {
    called(kit, "Help Desk Hobbies");
    expect(asks("where is Help Desk Hobbies").spot?.vendors.map((v) => v.name)).toEqual(["Help Desk Hobbies"]);
    expect(asks("lugia at Vintage Vault").tables?.map((v) => v.name)).toEqual(["Vintage Vault"]);
  });
});

describe("the demo", () => {
  it("has no name, line, profile or note that is refused, and the real help desk stays the answer beside a table called like it", { timeout: 60_000 }, () => {
    seedDemo(() => "showswap");
    const db = getDb(), all = db.prepare("SELECT id FROM shows").all() as { id: number }[], cases = all.flatMap((s) => openCases(s.id));
    expect(cases.length).toBeGreaterThan(40);
    expect(cases.filter((c) => c.off || c.typed).map((c) => [c.typed ?? c.name, c.off])).toEqual([]);
    expect((db.prepare("SELECT DISTINCT notes FROM cards").all() as { notes: string }[]).filter((c) => namesPrice(c.notes))).toEqual([]);
    expect((db.prepare("SELECT name FROM users").all() as { name: string }[]).filter((u) => isHallPlace(u.name) || blamesReader(u.name))).toEqual([]);
    const at = db.prepare("SELECT id, organizer_id FROM shows WHERE slug = 'motor-city-card-show'").get() as { id: number; organizer_id: number }, desk = makeUser("Somebody");
    db.prepare("INSERT INTO show_vendors (show_id, user_id, booth) VALUES (?, ?, 'A04')").run(at.id, desk.id);
    for (const name of ["Help Desk Hobbies", "Help Desk"]) {
      called(desk, name);
      // "Where" is on a card of the demo, so the table's name and that word were once the whole answer.
      for (const q of ["help desk", "where is the help desk", "how do I get to the help desk", "is there a help desk here"]) {
        const { spot } = understand(q, false, askingAt(at.id));
        expect([q, spot?.help || spot?.mark === "help"], `${name}: ${q}`).toEqual([q, true]);
      }
    }
  });
});

describe("A4: prices", () => {
  it("lines that only look like one are saved: in the line, the profile, the note of a card and the line for kids", () => {
    const { id } = createCard(kit.id, { name: "Lugia" });
    for (const t of LINES) {
      expect([t, namesPrice(t), forStaff(t)]).toEqual([t, false, false]);
      expect(updateRegistration(kit.id, reg(kit).id, { blurb: t }).blurb).toBe(t);
      expect(updateProfile(kit.id, { bio: t }).bio).toBe(t);
      expect(updateCard(kit.id, id, { notes: t }).notes).toBe(t);
    }
    for (const t of LINES.slice(3, 17)) expect(setKidsLine(kit.id, reg(kit).id, t)).toBe(t);
    // A "$" in a name that is there, also in the line that repeats it.
    updateProfile(kit.id, { name: "The $5 Guy" });
    expect(updateRegistration(kit.id, reg(kit).id, { blurb: "The $5 Guy has slabs" }).blurb).toContain("$5");
  });
  it("sums and shares are refused in all four, and when joining, with the reason", () => {
    const { id } = createCard(kit.id, { name: "Lugia" }), why = "Leave out prices and percentages. You agree a price at the table.", late = makeUser("Late");
    for (const t of PRICES) {
      expect(() => updateRegistration(kit.id, reg(kit).id, { blurb: t }), t).toThrow(why);
      expect(() => updateProfile(kit.id, { bio: t }), t).toThrow(why);
      expect(() => updateCard(kit.id, id, { notes: t }), t).toThrow(why);
      expect(() => createCard(kit.id, { name: "Ho-Oh", notes: t }), t).toThrow(why);
      expect(() => setKidsLine(kit.id, reg(kit).id, t), t).toThrow(why);
      expect(() => registerForShow(late.id, show.id, "D1", t), t).toThrow(why);
      expect(() => registerForShow(boss.id, show.id, "D9", t), t).toThrow(why);
    }
    expect(setKidsLine(kit.id, reg(kit).id, "Dollar box for kids")).toBe("Dollar box for kids");
  });
});

describe("A5: lines from before a rule", () => {
  it("a lost child is not sent to a table", () => {
    for (const t of ["Lost child? Come to me.", "Missing child? Ask here", "First aid at my table", "Lost kids come here"]) expect(() => updateRegistration(kit.id, reg(kit).id, { blurb: t }), t).toThrow("Only the organizer of this show can write that");
    expect(updateProfile(kit.id, { bio: "Nurse and first aid teacher, and I collect hockey" }).bio).toContain("first aid");
  });
  it("Kit's fee line is gone from the page, the rest stays, and the text waits for its owner", () => {
    const FEE = "Organizer here: pay booth fees at my table";
    wrote(kit, FEE, "Thirty years of slabs", "Kids’ questions are welcome");
    expect(getVendor(reg(kit).id)).toMatchObject({ name: "Kit", booth: "A4", blurb: "", bio: "Thirty years of slabs", kids: "Kids’ questions are welcome" });
    expect(listVendors(show.id).map((v) => [v.name, v.blurb])).toEqual([["Vintage Vault", ""], ["Kit", ""]]);
    expect(Object.keys(getVendor(reg(kit).id)!).filter((k) => k === "off" && getVendor(reg(kit).id)![k as "id"])).toEqual([]);
    expect(reg(kit).blurb).toBe(FEE);
    expect(lineAsk(show.id, kit.id)).toBe("Visitors do not read your line “What you are bringing”, because only the organizer of this show can write that");
    expect(lineAsk(show.id, vault.id)).toBe("");
    sweepOldNames(); sweepOldNames();
    expect(heard(kit)).toEqual(["Please change what you wrote at Motor City Card Show. Visitors do not read your line “What you are bringing”, because only the organizer of this show can write that."]);
    // Unchanged, as the form sends it: no. Another number by itself, as elsewhere in the site: yes.
    expect(() => updateRegistration(kit.id, reg(kit).id, { booth: "A4", blurb: FEE })).toThrow("Only the organizer of this show can write that");
    expect(updateRegistration(kit.id, reg(kit).id, { booth: "A5" }).booth).toBe("A5");
    updateRegistration(kit.id, reg(kit).id, { booth: "A5", blurb: "Slabs" });
    expect([getVendor(reg(kit).id)!.blurb, lineAsk(show.id, kit.id)]).toEqual(["Slabs", ""]);
  });
  it("prices too, in each of the three, also the organizer's own; what they say of their show stays", () => {
    wrote(kit, "Grading 25 bucks", "Zapdos for $400", "Packs for $1");
    expect(listVendors(show.id)[1]).toMatchObject({ blurb: "", bio: "", kids: "" });
    expect(lineAsk(show.id, kit.id).split(". ")).toHaveLength(3);
    expect(() => updateProfile(kit.id, { name: "Kit", bio: "Zapdos for $400" })).toThrow("Leave out prices");
    expect(updateProfile(kit.id, { name: "Kit B" }).name).toBe("Kit B");
    registerForShow(boss.id, show.id, "D9");
    wrote(boss, "Pay booth fees here. Lost child? Come to me");
    expect(getVendor(reg(boss).id)!.blurb).toContain("Lost child");
    wrote(boss, "Booths from $40");
    expect(getVendor(reg(boss).id)!.blurb).toBe("");
  });
  it("a row that was kept before there was such a line, or without a name, blanks nothing", () => {
    const rows = [{ ...reg(kit), name: undefined, bio: undefined, kids: undefined, blurb: "Slabs" }, { ...reg(vault), name: "Vintage Vault", bio: "", blurb: "$5 each" }] as unknown as Parameters<typeof linesOff>[0];
    expect([...linesOff(rows).keys()]).toEqual([reg(vault).id]);
  });
});

describe("B5: titles, and names that accuse whoever reads them", () => {
  it("\"no longer happening\" and \"is over\" count like \"is off\"", () => {
    for (const t of ["Motor City Card Show no longer happening", "Novi Card Show no longer happening", "Novi Card Show is over", "Novi Card Show is over, go home", "Novi Card Show not happening", "Novi Card Show called off"]) {
      expect(() => createShow(kit.id, { name: t, starts_on: "2031-08-10" }, true), t).toThrow(/Is your show off\? Use the button|People would think you mean Motor City/);
    }
  });
  it("honest shows are listed", () => {
    TITLES.forEach((t, i) => {
      expect([t, saysOff(t), blamesIn(t)]).toEqual([t, false, ""]);
      expect(leftOut(createShow(makeUser("Honest").id, { name: t, starts_on: `2032-01-${10 + i}`, city: "Toledo" }, true)), t).toBe(false);
    });
  });
  it("such a name is refused at sign-up and on Account; at a table from before it reads as the booth", () => {
    for (const name of ["You sell fakes", "You sell fakes Kit", "You are a thief", "You're a scammer", "Your cards are fake", "You thief", "U r a crook", "You only sell fakes", "You are all crooks"]) {
      expect(() => createUser({ email: "new@example.com", name, password: "password1" }), name).toThrow("This name speaks badly of whoever reads it");
      expect(() => updateProfile(kit.id, { name }), name).toThrow("Use your own name or your shop’s");
    }
    called(kit, "You sell fakes Kit");
    expect(getVendor(reg(kit).id)!.name).toBe("Booth A4");
  });
  it("a hold without a note can be reported", () => {
    const hold = requestReservation(kit.id, getCase(reg(vault).id)[0].show_card_id);
    report(vault.id, "hold_note", hold.id, "The name");
    expect(myOpenReports(vault.id, "hold_note")).toEqual(new Set([hold.id]));
    expect(getDb().prepare("SELECT about_id, shown FROM reports").get()).toMatchObject({ about_id: kit.id, shown: expect.stringContaining("Nothing but their name: Kit") });
    const boss1 = heard(kit).length;
    takeDown("hold_note", hold.id, kit.id, { title: "", where: "", text: "" });
    expect(heard(kit)).toHaveLength(boss1);
  });
});
