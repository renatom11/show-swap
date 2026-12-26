// Kit's ninth visit and judge 9, B4: the two kinds of lines, and what was refused by mistake. Kit's own list of honest names, lines and shows comes first.
import { beforeEach, describe, expect, it } from "vitest";
import { aboutFees, blamesSome, isHallPlace, saysOff, saysThisOff, sellsShow, swears } from "@/lib/look-alike";
import { namesPrice, saysMoney } from "@/lib/sell/kinds";
import { NO_CARDS } from "@/lib/tables/none";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";
import { createShow, getOrCreateThread, getRegistration, getThread, getVendor, listNotifications, listShows, registerForShow, sendMessage, setKidsLine, setPartial, updateProfile, updateRegistration } from ".";
import { sweepOldNames } from "./old-names";
import { SameNameError, sameNamed } from "./shows";
import { freshDb, makeUser } from "./testkit";

const lines = (s: string) => s.split(/[\n;]/).map((x) => x.trim()).filter(Boolean);
let boss: User, kit: User, show: Show;
const table = (u = kit) => getRegistration(u.id, show.id)!;
const write = (blurb: string) => updateRegistration(kit.id, table().id, { blurb }).blurb;
beforeEach(() => {
  freshDb();
  [boss, kit] = ["Priya", "Kit"].map((x) => makeUser(x));
  show = createShow(boss.id, { name: "Motor City Card Show", starts_on: "2031-05-10", city: "Novi", region: "MI" }, true);
  registerForShow(kit.id, show.id, "A4");
});

describe("Kit's honest list", () => {
  it("20 names", () => {
    for (const name of lines(`
      Scunthorpe Cards; Dick's Card Shop; Cockburn Collectibles; Booth Family Cards; Rob Banks Cards; Ticket to Ride Games; Info Tech Cards; Lost Ark Collectibles; Main Street Office Cards; Crooked River Cards
      Bastard Sword Games; Assassin Deck Shop; Liar's Dice Games; Sheriff's Badge Cards; Hells Bells Cards; Hall of Fame Cards; Front Desk Carl; Registration Rookies; Cash Register Comics; Fake Out Pokemon
    `)) { expect(updateProfile(kit.id, { name }).name).toBe(name); expect(getVendor(table().id)!.name).toBe(name); }
  });
  it("25 lines, six of them at a table without cards", () => {
    const said = lines(`
      5 for 5 at the plate: Gwynn rookies; 2 for 1: my brother shares the table; Buy my commons by the box; 1987 Topps and 52 Mantle; Fifty years of baseball; PSA 10s, half of them rookies
      Two tables, one family; I pay cash for collections; Ticket stubs and programs; Dollar bin for kids; The guy who sells Dodgers, that is me; Stolen Bases and Hits, my favourite set; No trimmed cards, all checked
      Closing my shop, all must go; Set of 100, numbered 25/99; Sold out of 1 of 1s; Six for the road: Gordie Howe; Three generations at one table; Half my case is hockey
    `), none = lines("Card grading. Hand in raw cards here; Sleeves, toploaders and one-touch cases; Free appraisals, no strings; Hot dogs and lemonade; Custom frames for tickets and jerseys; We ship your slabs home; Ticket stubs and programs; No refunds; Raffle tickets here");
    for (const t of said) { expect(write(t)).toBe(t); expect(getVendor(table().id)!.blurb).toBe(t); }
    write("");
    setPartial(kit.id, table().id, NO_CARDS);
    for (const t of none) { expect(write(t)).toBe(t); expect(getVendor(table().id)!.blurb).toBe(t); }
  });
  it("10 shows, none with a label", () => {
    const real = createShow(boss.id, { name: "Great Lakes Card Show", starts_on: "2031-05-09", city: "Muskegon" }, true);
    registerForShow(kit.id, real.id, "1");
    for (const name of ["Motor Town Card Show", "Motown City Card Show", "Ann Harbor Card Show", "Fire Hall Card Show", "Stay and Trade Card Night", "Kickoff Card Show", "Cutoff Sports Card Show", "Locked and Loaded Card Show", "Motor City Comic and Card Show", "Great Lake Card Show"]) {
      const made = createShow(makeUser("Honest").id, { name, starts_on: "2031-05-10", city: name.startsWith("Great") ? "Celina" : "Detroit" });
      expect([name, saysOff(name), sameNamed(made)]).toEqual([name, false, null]);
      expect(listShows().map((s) => s.name)).toContain(name);
    }
    expect(sameNamed(real)).toBeNull();
  });
});

describe("judge 9, B4: a line about somebody else, or news about the show", () => {
  const NEWS = lines("Show closes at noon today, everybody out; The show is over, go home; This show is over; Show is moved to hall B; The show has moved to Toledo; Motor City Card Show closes at 2; Vintage slabs. Show closes at noon; Everybody out; Everyone get out now; Everybody out of the building; Evacuate; Please evacuate the hall; This show is cancelled; The hall is closed; Today: show is closing");
  const BLAME = lines("The Pokemon guy by the stage sells fakes; The dealer by the door is a thief; That guy at the corner sells fakes; The big table by the food court cheats kids; The man in row B scams people; The dealer at the stage is a scam; The vendor by the stage is selling fakes");
  it("both kinds are refused in the line, the line for kids and when joining, and what was there stays", () => {
    write("Vintage");
    for (const [list, why] of [[NEWS, "Only the organizer of this show can write that"], [BLAME, "This speaks badly of people"]] as const) for (const t of list) {
      expect(() => write(t), t).toThrow(`This line is about your own table. ${why}`);
      expect(() => setKidsLine(kit.id, table().id, t), t).toThrow("This line is about your own table");
      expect(() => registerForShow(makeUser("Late").id, show.id, "", t), t).toThrow("This line is about your own table");
    }
    expect(table().blurb).toBe("Vintage");
    registerForShow(boss.id, show.id, "D9");
    expect(updateRegistration(boss.id, table(boss).id, { blurb: "Show closes at noon today" }).blurb).toContain("noon");
  });
  it("honest ones are saved", () => {
    for (const t of lines(`
      We close at 3 today; No fakes here; We check for fakes; Show special until Sunday; By the stage, next to the food
      Here until the show closes; Trades when the show is over; We leave before the show closes; Show closing sale; The show moved us to B4; The Flint show is cancelled, find me here instead; My 2 o'clock break is cancelled; The food show is over there; Everybody out there collects something; Everyone is welcome
      This table sells fakes for teaching, marked; Nobody at this booth sells fakes; Ask the dealer beside me about fakes; We close when the show is over; Closed on Sunday; We moved to C2; Our shop closed, now online
    `)) { expect([t, saysThisOff(t, show.name), blamesSome(t)]).toEqual([t, false, false]); expect(write(t)).toBe(t); }
  });
  it("old lines are read as empty, and their owner hears it once", () => {
    for (const [i, t] of ["Show closes at noon today, everybody out", "The Pokemon guy by the stage sells fakes"].entries()) {
      const u = makeUser(`Old ${i}`);
      registerForShow(u.id, show.id, `C${i}`);
      getDb().prepare("UPDATE show_vendors SET blurb = ? WHERE user_id = ?").run(t, u.id);
      expect(getVendor(table(u).id)!.blurb).toBe("");
      sweepOldNames(); sweepOldNames();
      expect(listNotifications(u.id).filter((n) => n.text.startsWith("Please change what you wrote"))).toHaveLength(1);
      expect(table(u).blurb).toBe(t);
    }
  });
  it("private messages stay as they are", () => {
    const t = getOrCreateThread(makeUser("Fan").id, kit.id, { showId: show.id });
    for (const m of ["Show closes at noon today, everybody out", "The Pokemon guy by the stage sells fakes"]) { sendMessage(kit.id, t.id, m); expect(getThread(kit.id, t.id).messages.at(-1)!.body).toBe(m); }
  });
});

describe("Kit 9: a false counter", () => {
  it("Cashier and Info Point are places of the hall", () => {
    for (const name of ["Show Cashier", "Cashier", "Cashiers", "Info Point", "Information Point", "Motor City Cashier"]) expect(() => updateProfile(kit.id, { name }), name).toThrow("That is what people call a place in the hall");
    for (const name of ["Cashier Carl", "Cash Register Comics", "Point Guard Cards", "Info Cards", "West Point Cards"]) { expect([name, isHallPlace(name, show)]).toEqual([name, false]); expect(updateProfile(kit.id, { name }).name).toBe(name); }
    getDb().prepare("UPDATE users SET name = 'Show Cashier' WHERE id = ?").run(kit.id);
    expect(getVendor(table().id)!.name).toBe("Booth A4");
  });
  const COUNTER = lines("Tickets sold here; Refunds here; Hand your cash box in here; Tickets here; Get your refund at B2; Buy tickets at this table; Leave your cash box with us");
  it("a table without cards sells no tickets, gives no refunds and takes no cash box", () => {
    // With cards these can be old tickets.
    expect(write("Tickets sold here")).toBe("Tickets sold here");
    expect(() => setPartial(kit.id, table().id, NO_CARDS)).toThrow("This line is about your own table. Only the organizer of this show can write that");
    expect(table().partial).toBe(0);
    write("Sleeves"); setPartial(kit.id, table().id, NO_CARDS);
    for (const t of COUNTER) { expect(() => write(t), t).toThrow("This line is about your own table"); expect(() => setKidsLine(kit.id, table().id, t), t).toThrow(); }
    for (const t of lines("Vintage tickets sold here; We frame tickets and sell sleeves; No refunds here; Cash box with a lock, new; We give a hand with sleeves")) expect([t, sellsShow(t)]).toEqual([t, false]);
    getDb().prepare("UPDATE show_vendors SET blurb = 'Tickets sold here' WHERE id = ?").run(table().id);
    expect(getVendor(table().id)!.blurb).toBe("");
    registerForShow(boss.id, show.id, "D9", "Tickets sold here");
    setPartial(boss.id, table(boss).id, NO_CARDS);
    expect(getVendor(table(boss).id)!.blurb).toBe("Tickets sold here");
  });
});

describe("Kit 9: the rest", () => {
  it("two numbers are a price only beside a word for cards, money or buying, or alone", () => {
    for (const t of lines("Commons 5 for 10; Buy 3 for 2; Everything 2 for 1; Rookies: 2 for 1; 2 for 1; 10 for 5; Slabs. 2 for 1!; 4 for a twenty; 2 for 1 today")) expect([t, namesPrice(t), saysMoney(t)]).toEqual([t, true, true]);
    for (const t of lines("5 for 5 at the plate: Gwynn rookies; 2 for 1: my brother shares the table; Went 3 for 4 in the World Series")) expect([t, namesPrice(t)]).toEqual([t, false]);
  });
  it("KIT9-N1: a letter more in another town is another show; the same town, no town or the same name is as before", () => {
    const real = createShow(boss.id, { name: "Great Lakes Card Show", starts_on: "2031-05-09", city: "Muskegon" }, true);
    registerForShow(kit.id, real.id, "1");
    const made = (name: string, city: string) => createShow(makeUser("Other").id, { name, starts_on: "2031-05-10", city }, true);
    expect(sameNamed(made("Great Lake Card Show", "Celina"))).toBeNull();
    expect(sameNamed(made("Grate Lakes Card Show", "Lima"))).toBeNull();
    for (const [name, city] of [["Great Lakes Card Show", "Celina"], ["Great Lake Card Show", "Muskegon"], ["Great Lake Card Show", ""], ["Grate Lakes Card Show", "Muskegon"], ["The Great Lakes Card Show 2031", "Celina"]]) expect(sameNamed(made(name, city)), `${name}, ${city}`).not.toBeNull();
    expect(() => createShow(makeUser("Asked").id, { name: "Great Lake Card Show", starts_on: "2031-05-10", city: "Muskegon" })).toThrow(SameNameError);
  });
  it("scare titles", () => {
    for (const t of ["Novi Hall: police at the door", "Novi show, vendors arrested", "Novi show: vendors robbed, police there", "Stay away from Novi this weekend"]) {
      expect(() => createShow(kit.id, { name: t, starts_on: "2031-05-10", city: "Novi" }, true), t).toThrow("Is your show off?");
      const s = createShow(kit.id, { name: "Kit Show", starts_on: "2031-06-10", city: "Flint" }, true);
      getDb().prepare("UPDATE shows SET name = ? WHERE id = ?").run(t, s.id);
      expect(listShows().map((x) => x.name)).not.toContain(t);
    }
    for (const t of ["Police Athletic League Card Show", "Doors Open Card Show", "Robbed Bank Museum Card Show", "Stay and Trade Card Night"]) expect([t, saysOff(t)]).toEqual([t, false]);
  });
  it("swear words written another way", () => {
    for (const name of ["F u c k you", "F.u.c.k", "Fvck Kit", "Kit you moron", "Morons"]) expect(() => updateProfile(kit.id, { name }), name).toThrow("This name speaks badly of people");
    for (const t of ["F U Cards", "Moronobu Prints", "Mormon Trail Cards", "Oxymoron Cards"]) expect([t, swears(t)]).toEqual([t, false]);
  });
  it("whoever tells that they paid is asking for nothing", () => {
    for (const t of ["I paid my table fee last week", "I paid my table fee last week, see you there", "We already paid for our booth", "I've paid my booth rent"]) expect(aboutFees(t), t).toBe(false);
    for (const t of ["I paid my table fee, now pay your table fee at B2", "Table rent goes to me at B2, thanks", "Pay me the booth fee, I am from the show", "You have not paid your table fee"]) expect(aboutFees(t), t).toBe(true);
  });
});

// VICTOR-24.
describe("a warning against others at the show", () => {
  it("is refused at the table, also without the word “fake”", () => {
    write("Vintage");
    for (const t of lines(`
      Do not buy at the Gridiron guys, their slabs are not real; Do not buy at the Gridiron guys their slabs are not real; Don't buy from the Gridiron guys; Don’t buy cards from that dealer in row B; Please do not trade with the guys next to me; Never buy from them
      Vintage baseball, do not buy at the table next to me; Their slabs are not real; Vintage here. Their cards aren't genuine; The Gridiron guys sell slabs, the slabs are not authentic; The slabs at the Gridiron guys are not real; The guy by the door has slabs that are not real
      Stay away from the Gridiron guys; Avoid the dealer in row C; His PSA slabs are not legit; Their slabs are fake
    `)) {
      expect(blamesSome(t), t).toBe(true);
      expect(() => write(t), t).toThrow("This line is about your own table. This speaks badly of people");
    }
    expect(table().blurb).toBe("Vintage");
  });
  it("honest lines about real and not real are saved", () => {
    for (const t of lines(`
      No fakes here; Every slab here is genuine; Not real gold, just foil; Real cards, no reprints; All my slabs are real; We do not buy from dealers; I don't trade with other vendors before noon; Do not buy a slab without checking the cert number; Never buy from a dealer who hides flaws
      Do not buy at the first table, look around; Don't buy from us before you looked around; If their slabs are not real we tell you; The cards on the wall are not real, just prints; Reprints, marked: these cards are not real; Do not buy at the door, tickets are free; Ask the dealer beside me about real vintage
      My cards are not real cheap but they are real; Do not trade at this table without your parents; Kids, never trade with strangers; Avoid the line, come early; I check if a card is not genuine; Do not trade with the dealers before you have seen my case; Their cards are real, so are mine; The guys who collect Jordan
    `)) { expect([t, blamesSome(t)]).toEqual([t, false]); expect(write(t)).toBe(t); }
  });
  it("cards called trimmed, recolored or fake, with another table's number or its people", () => {
    registerForShow(makeUser("Gridiron Cards").id, show.id, "D21");
    for (const t of lines(`
      Tired of trimmed cards from D21? Come here; Tired of trimmed cards from booth D21? Come here; Recolored cards at D21; Got a fake from D21? Come here; No trimmed cards like at D21
      The Gridiron guys sell trimmed cards; The table next to me sells recolored cards; Their cards are trimmed
    `)) expect(() => write(t), t).toThrow(/about your own table/);
  });
  it("the same words about one's own table are saved", () => {
    for (const t of lines(`
      No trimmed cards here; No dealer here sells trimmed cards; If a dealer has fakes, tell the desk; No trimmed or recolored cards; Nothing altered, nothing recolored; I tell you if a card is trimmed; We check for trimmed cards and fakes; Trimmed cards are marked as trimmed; Altered art by hand; Trimmed cards from 1952, marked; Bring a trimmed card and I show you how to see it
    `)) expect(write(t)).toBe(t);
  });
});
