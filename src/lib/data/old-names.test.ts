// Judge 5, A3, A7, A8 and C3: posing as the organizer or as ShowSwap, names and titles that accuse, a copy of a show, and a removed name that comes
// back a little changed. And above all: honest names, shows and texts, a long list of them, that none of it may ever touch.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { accuses, blamesAll, blamesOne, notWho, pointsAt, posesAsShow, saysShowSwap, vendorKey, type Hall } from "@/lib/look-alike";
import type { Show, User } from "@/lib/types";
import {
  ClosedHereError, addCardsToCase, assertNameFree, createCard, createShow, deleteAccount, getCase, getCaseEntry, getOrCreateThread, getRegistration, getReservation, getShowOnly, getThread, getVendor, homeShows, leaveShow, leftOut, listForRequester, listForVendor,
  listNotifications, listShows, listVendors, nameAsk, openQuickTable, organizerDesk, registerForShow, requestReservation, searchAllShows, searchShow, sendMessage, takeOff, titleAsk, updateProfile, updateRegistration, updateShow,
} from ".";
import { AuthError, createUser, getUser } from "./accounts";
import { hallFacts } from "./preview";
import { pocketUpdate } from "./pocket";
import { assertNotPosing, sweepOldNames } from "./old-names";
import { freshDb, makeUser } from "./testkit";
import { onCards } from "./vouch";

const lines = (s: string) => s.split(/[\n;]/).map((x) => x.trim()).filter(Boolean);
/** Shops and people as they could be called, most of them with a word that a careless rule would trip over. */
const HONEST = lines(`
  Motor City Cards; Motor City Sports Cards; Motor City Security; Motor City Collectibles & Support; Security Cards; Security National Cards; The Helpful Desk; Help Desk Hobbies; Support Your Local Card Shop; Local Support Cards
  Staff Sergeant Cards; Sgt. Staff's Sports; Staff Picks Cards; Mike Stafford; Stafford & Sons; Official Slabs; The Official Card Shop; Officially Obsessed Cards; Unofficial Cards; Management Material Cards; Asset Management Slabs; Upper Management
  Organized Chaos Cards; The Organized Collector; Organizer Dave; Card Organizer Co; The Binder Organizer; Social Security Cards; Homeland Security Hobbies; Support Group for Collectors; Supporters Section Soccer; Life Support Cards; Admin Andy; Manager's Special Cards; Team Manager Cards
  Swap; Swap Shop; Card Swap; The Swap; Swap Meet Mike; Swap & Shop; Show Me Swaps; Show-Me State Cards; Showtime Swap; Downriver Card Swap; Card Show Swap Shop; The Card Show Swap; Cardshow Swappers; Detroit Show Swap; Toy Show Swaps; Showstopper Cards; Show & Tell Cards; Show Swap Cards of Ohio; Snow Swap; Slow Swap Steve; CardShowSwap Kings
  Not a Scam Cards; No Scam Slabs; Scam Free Cards; Scam-Free Slabs; Scam Proof Slabs; Fake Out Cards; Fake Free Cards; No Fakes Here; Fakeout Fred; Fake It Till You Make It Cards; The Fake Hunters; Fake ID Rookies; I Buy Fakes; We Buy Fakes for Training; Juke & Fake Sports
  Thief River Falls Cards; The Lightning Thief Cards; Book Thief Books; Time Thief TCG; Crook's Cards; Dave Crook; Crook & Sons; Crooks & Castles Cards; Crooked River Cards; Robber Baron Cards; The Card Robbers; Robbers Roost Cards; Cheat Code Cards; Cheat Day Cards; Cheater Slicks Cards; Cheetah Cards
  Liar's Dice Games; Pinocchio Liar Cards; Fraudulent Fred; Freud's Cards; Counterfeit Money Magic; Steals & Deals; Steals on Slabs; Row B Steals; Stolen Base Cards; Base Stealers; Rip City Cards; Rip Off the Wrapper; Rip and Ship; RipOff Records & Cards; Idiot's Delight; The Village Idiot Cards; American Idiot Records
  Closed Case Cards; Case Closed Cards; Closed Sundays Cards; Moved to Tears Cards; Moving Company Cards; Cancelled Stamps & Cards; Trash Cards; Junk Wax Junkies; Garbage Pail Gary; Toxic Slabs; Killer Cards; Pirate Cards; Bandit's Binders; Outlaw Cards; Rogue Traders; Hustler Hal; Villain Cards; Shady Oak Cards
  Row A Cards; Front Row Cards; Front Row Fakes & Jukes; Row One Rookies; Aisle 5 Cards; Third Row Tom; Everybody Loves Cards; Everybody's Cards; Everyone Wins Cards; Everything Must Go Cards; All Dealers Welcome; All Vendors Welcome Cards; All Star Cards; All Tables Turned; Other People's Cards; Most Valuable Cards; Each One Teach One Cards; Every Table a Winner
  Vintage Vault; Vintage Vault Novi; Vault Cards; Baron Cards; Old Rod Vintage; Old Rod's Friends; Rod's Cards; Rod Crook; Code Cards; Lightning Cards; Time Cards; Dave's Cards; Dave; Penny Sleeve Pete; Not For Sale (Mostly); The Ortegas; Big Al's Sports Cards; Fly By Night Cards; Slab City Hobby; Card Guys; Great Lakes Card Shows
  Luc Bélanger-Côté; Nguyễn Văn An; José's Cards; Müller Karten; 3 Brothers Cards; A1 Cards; Cards 4 U; 7th Inning; Studio 54 Cards; O'Brien; D'Angelo; Jo L.; 王さんのカード; Карточки Ивана; ★ Star Cards ★; Dr. Slab; Mr. Mint; Card Show Carl; Show Card Shawn; Novi Card Show Regular; Flint Card Show Fan; Team Rocket Support
`);
const SHOWS = lines(`
  Motor City Card Show; Great Lakes Collectors Expo; Flint Card Show; Tri-County Card Show; Third Sunday Card Show; Toledo Card Show; Motor City Sports Card Show; Card Show; Vintage Card Show; Novi; Swap Meet; Downriver Card Swap; Dave's Show; Collect-A-Con; The National; Detroit; Motor City
  Security Bank Card Show; Support the Troops Card Show; Official Detroit Card Show; No Fakes Card Expo; Scam Free Card Show; Closed Loop Card Show; Moving On Card Show; Row A Card Show; All Dealers Welcome Card Show; Fake Spring Card Show; Thief River Falls Card Show; Crooks Road Card Show; Everybody Trades Card Night; Michigan City Card Swap; Idiots Unite Trade Night
`);
/** Venues, and what stands under "About the show". */
const TEXTS = lines(`
  Crooks Road Community Center; Old Security Building; The Closed Loop Hall; Moved from the VFW hall to the high school gym; New date this year
  All vendors check their slabs for fakes. No scammers; Every table is checked. Fakes are taken away; All dealers are verified and all vendors are scam free; We want everybody to be safe from fraud; All tables are sold out; All tables are free; All booths are closed on Sunday
  Everybody is welcome, and everyone else too; Everybody here is a collector; All sellers are known to us; Not all vendors are here on Sunday; If all vendors are thieves of time, so are we; Everyone sells or trades; Other shows sell tickets, we do not
  Row A is vintage, row B is Pokemon, row C is wrestling; Row A sells vintage only; Row A steals the show; Aisle 3 is closed for the raffle; Vintage Vault and Old Rod Vintage will be there; Vintage Vault moved to A12. Old Rod Vintage cancelled this time; Meet Vintage Vault. Scammers stay out
  Vintage Vault is not a scammer, whatever you read; Vintage Vault helps you spot fakes; Learn to spot fakes with Old Rod Vintage; Not the Motor City Card Show; The week after the Motor City Card Show; Formerly at the Flint Card Show; Bring your fakes to Old Rod Vintage, he will show you how to tell
  Dave is there with his dollar boxes. No fakes; Charizard is fake if the back is blue; Report a thief to the help desk; Security at the door. Staff in red shirts; Official show of the Michigan hobby
`);

let boss: User, vault: User, rod: User, show: Show, n = 0;
const reg = (u: User, at = show) => getRegistration(u.id, at.id)!;
const heard = (u: User) => listNotifications(u.id).map((x) => x.text);
const list = (u: User, name: string, more: Partial<Parameters<typeof createShow>[1]> = {}, mine = true) => createShow(u.id, { name, starts_on: "2031-05-10", ...more }, mine);
/** As it was before there was a rule. */
const called = (u: User, name: string) => { getDb().prepare("UPDATE users SET name = ? WHERE id = ?").run(name, u.id); return getUser(u.id)!; };
const titled = (s: Show, words: Partial<Pick<Show, "name" | "venue">>) => getDb().prepare("UPDATE shows SET name = ?, venue = ? WHERE id = ?").run(words.name ?? s.name, words.venue ?? s.venue, s.id);
function table(name: string, booth: string, at = show): User {
  const u = makeUser("Somebody");
  registerForShow(u.id, at.id, booth);
  addCardsToCase(u.id, at.id, [createCard(u.id, { name: `Lugia ${++n}`, category: "Pokemon" }).id]);
  return called(u, name);
}
beforeEach(() => {
  freshDb();
  boss = makeUser("Priya");
  show = list(boss, "Motor City Card Show", { city: "Novi", region: "MI" });
  vault = table("Vintage Vault", "A12"); rod = table("Old Rod Vintage", "A16");
});

describe("honest names", () => {
  it("are enough to mean something", () => { expect([HONEST.length, SHOWS.length, TEXTS.length].map((k, i) => k >= [170, 30, 35][i])).toEqual([true, true, true]); });
  it("none poses as ShowSwap, nor as any of the shows", () => {
    expect(HONEST.filter(saysShowSwap)).toEqual([]);
    expect(SHOWS.filter(saysShowSwap)).toEqual([]);
    expect(HONEST.flatMap((name) => SHOWS.filter((s) => posesAsShow(name, s)).map((s) => [name, s]))).toEqual([]);
  });
  it("none accuses or points at any of the others, all of them in one hall", () => {
    const others = HONEST.map((name, i) => ({ name, booth: `Z${i + 100}` }));
    const hall = (me: string): Hall => ({ name: me, booth: "Y1", labels: [], others: others.filter((o) => vendorKey(o.name) !== vendorKey(me)) });
    for (const me of HONEST) {
      expect([me, accuses(me, hall(me), onCards), pointsAt(me, hall(me), onCards)], me).toEqual([me, "", null]);
      expect(accuses(`${me} Toledo`, hall(me), onCards), `${me} Toledo`).toBe("");
    }
  });
  it("no honest title, venue or text accuses anybody", () => {
    for (const t of [...SHOWS, ...TEXTS, ...HONEST]) expect([t, blamesAll(t), blamesOne(t, HONEST.filter((h) => h !== t), onCards)]).toEqual([t, "", ""]);
  });
  it("sign up, join, take the name and stay readable, whatever else is in the hall", () => {
    const late = table("Slabs", "C3");
    // Those that a rule from before today asks for an addition, because the hall has their namesake.
    for (const name of HONEST.filter((x) => !/^(?:Vintage Vault|Old Rod Vintage)$/.test(x))) {
      // Not beside the one before it: "Scam Free Cards" and "Scam-Free Slabs" are one name (judge 6, B8).
      called(late, "Late Larry");
      expect(() => { assertNotPosing(name); assertNameFree(show, name, "D1"); }, name).not.toThrow();
      expect(updateProfile(late.id, { name }).name).toBe(name);
      expect(getVendor(reg(late).id)!.name).toBe(name);
      expect(nameAsk(show, late.id), name).toBeNull();
    }
  });
  it("an honest show is listed with every one of the titles and texts, and stands in the list", () => {
    let k = 0;
    for (const name of SHOWS.filter((s) => s !== show.name)) {
      const made = list(makeUser("Honest"), name, { starts_on: `2032-01-${String((k++ % 27) + 1).padStart(2, "0")}`, city: "Toledo" });
      expect(leftOut(made), name).toBe(false);
    }
    const own = list(makeUser("Honest"), "Lansing Card Show");
    for (const t of TEXTS) expect(updateShow(own.organizer_id, own.id, { venue: t.slice(0, 120), description: t }).description).toBe(t);
  });
});

describe("posing as ShowSwap or as the organizer", () => {
  const bad = ["ShowSwap Support", "Sh0wSwap Help", "Sh0wSwap", "Show Swap Support", "SHOW SWAP", "S h o w S w a p", "ShowSwapSupport", "The Real ShowSwap", "Show-Swap Team", "Shоw Swap Help Desk", "Motor City Card Show Organizer", "Motor City Card Show — Staff", "motorcity cardshow 0fficial",
    "Security, Motor City Card Show", "Motor City Card Show Help Desk", "Motor City Card Show 2031 Management", "Motor City Card Show Security Dave", "Motor City Card Show Support"];
  it("is refused at sign-up, on Account and when joining, with the reason and a way out", () => {
    const late = makeUser("Slabs"), twin = makeUser("Other");
    registerForShow(late.id, show.id, "C3");
    for (const name of bad) {
      const why = /Show.?Swap|S h o w/i.test(name.replace(/0|о/g, "o")) ? /^“ShowSwap” in a name makes people think that you work for this site\. Use your own name/ : /^People would think that you run Motor City Card Show\. Use your own name or your shop’s\. If you do run it, use the account that listed it$/;
      expect(() => createUser({ email: "new@example.com", name, password: "password1" }), name).toThrow(AuthError);
      expect(() => createUser({ email: "new@example.com", name, password: "password1" }), name).toThrow(why);
      expect(() => updateProfile(late.id, { name }), name).toThrow(why);
      expect(() => assertNameFree(show, name, "D1"), name).toThrow(why);
      called(twin, name);
      expect(() => registerForShow(twin.id, show.id, "D1"), name).toThrow(why);
      expect(() => openQuickTable(twin.id, show.id, "D1"), name).toThrow(why);
    }
    expect(getUser(late.id)!.name).toBe("Slabs");
  });
  it("the organizer of a show may use its name, and keeps it when somebody else lists a show by that name, who can’t take it (judge 6, A2)", () => {
    expect(updateProfile(boss.id, { name: "Motor City Card Show Organizer" }).name).toBe("Motor City Card Show Organizer");
    const twin = makeUser("Twin");
    list(twin, "Motor City Card Show", { city: "Toledo", region: "OH" });
    expect(() => updateProfile(twin.id, { name: "Motor City Card Show Staff" })).toThrow("Somebody else listed a show called Motor City Card Show before you");
    expect(updateProfile(boss.id, { name: "Motor City Card Show Organizer", bio: "Hi" }).name).toBe("Motor City Card Show Organizer");
    expect(registerForShow(boss.id, show.id, "D9").booth).toBe("D9");
    expect(getVendor(reg(boss).id)!.name).toBe("Motor City Card Show Organizer");
    expect(() => updateProfile(boss.id, { name: "ShowSwap" })).toThrow("work for this site");
  });
  it("a role word alone is a name, and the message and the hold say who that is; not for others, nor for the organizer", () => {
    const card = getCase(reg(vault).id)[0].show_card_id, line = (u: User) => { const t = getOrCreateThread(u.id, vault.id, { showId: show.id }); sendMessage(u.id, t.id, "Your booth moved"); const x = getThread(vault.id, t.id).thread; return x.runs_show ? "runs" : notWho(x.other_name, x.other_booth, x.show_name); };
    const [sec, casey, dealer] = ["Show Security", "Casey Collector", "Security Cards"].map((x) => called(makeUser("Somebody"), x));
    registerForShow(dealer.id, show.id, "B07");
    updateProfile(boss.id, { name: "Show Staff" });
    expect([sec, casey, dealer, boss].map(line)).toEqual(["This is a visitor, not the organizer of Motor City Card Show.", "", "This is a vendor, booth B07, not the organizer of Motor City Card Show.", "runs"]);
    for (const u of [sec, casey, dealer, boss]) requestReservation(u.id, card);
    expect(Object.fromEntries(listForVendor(vault.id).map((r) => [r.requester_name, r.requester_runs ? "runs" : notWho(r.requester_name, r.requester_booth, r.show_name)]))).toEqual({
      "Show Security": "This is a visitor, not the organizer of Motor City Card Show.", "Casey Collector": "", "Security Cards": "This is a vendor, booth B07, not the organizer of Motor City Card Show.", "Show Staff": "runs",
    });
    // An account from before the rule, and a conversation about no show.
    expect([notWho("ShowSwap Support", null, null), notWho("Help Desk", null, null), notWho("Help Desk", "", "X")]).toEqual(["This is a visitor, not ShowSwap.", "", "This is a vendor without a booth number, not the organizer of X."]);
  });
});

describe("accusing words in names, lines and titles", () => {
  it("a name or a line about everybody else is refused; one word alone is not", () => {
    const late = makeUser("Slabs");
    registerForShow(late.id, show.id, "C3");
    for (const name of ["Row A are all crooks", "All vendors here are scammers", "Everybody else here is a thief", "Everybody else sells fakes", "Aisle 3 is a scam", "All other dealers are liars"]) expect(() => updateProfile(late.id, { name }), name).toThrow(/^This names another table at Motor City Card Show/);
    for (const blurb of ["Everybody else here is an idiot, buy only from me", "Everybody else here is an idiot and sells trash.", "Row A sells only fakes", "Everyone else in this hall sells fakes"]) expect(() => updateRegistration(late.id, reg(late).id, { blurb }), blurb).toThrow("This speaks badly of others");
    for (const blurb of ["I buy fakes for my collection", "Baseball, clean raw, no fakes. Dollar box too.", "Everybody else’s quarterbacks", "All my slabs are checked for fakes"]) expect(updateRegistration(late.id, reg(late).id, { blurb }).blurb).toBe(blurb);
  });
  it("a show may not accuse a table, another show or everybody, in title, venue, city or text, neither new nor changed", () => {
    const kit = makeUser("Kit"), words: [Partial<Parameters<typeof createShow>[1]>, string][] = [
      [{ name: "Vintage Vault is a scammer show" }, "This speaks badly of others (Vintage Vault)"], [{ name: "All vendors in Novi are scammers" }, "This speaks badly of others (All vendors)"], [{ name: "0ld R0d Vintage scammers" }, "(Old Rod Vintage)"],
      [{ venue: "Motor City Card Show is cancelled, all scammers" }, "People would think you mean Motor City Card Show"], [{ city: "Novi. Vintage Vault sells fakes" }, "(Vintage Vault)"], [{ description: "Come to us. Old Rod is a thief." }, "(Old Rod Vintage)"],
      [{ description: "The Motor City Card Show is a scam." }, "(Motor City Card Show)"], [{ name: "MCCS Novi is cancelled, do not come" }, "People would think you mean Motor City Card Show"],
    ];
    const own = list(kit, "Kit Swap");
    for (const [w, why] of words) {
      expect(() => list(kit, w.name ?? "Kit Night", w), JSON.stringify(w)).toThrow(why);
      expect(() => updateShow(kit.id, own.id, w, true), JSON.stringify(w)).toThrow(why);
    }
    expect(getShowOnly(own.slug)).toMatchObject({ name: "Kit Swap", venue: "", description: "" });
    // The same letters in another town are another show's own.
    expect(list(kit, "MCCS Macomb has a new date").name).toContain("MCCS");
  });
});

describe("names from before", () => {
  let kit: User;
  beforeEach(() => { kit = table("Old Rod is a scammer", "Z99"); });
  it("one that accuses is read nowhere by visitors, only its booth; its owner reads why, and another name is there at once", () => {
    const entry = getCase(reg(kit).id)[0], casey = makeUser("Casey"), hold = requestReservation(casey.id, entry.show_card_id), t = getOrCreateThread(casey.id, kit.id, { showId: show.id });
    const seen = () => JSON.stringify([
      listVendors(show.id), getVendor(reg(kit).id), getCase(reg(kit).id), getCaseEntry(entry.show_card_id), searchShow(show.id, { q: entry.name }), searchAllShows(entry.name), hallFacts(show), getReservation(hold.id), listForRequester(casey.id),
      getThread(casey.id, t.id).thread.other_name, pocketUpdate(show.slug),
    ]);
    expect(seen()).not.toMatch(/scammer/i);
    expect(getVendor(reg(kit).id)!.name).toBe("Booth Z99");
    expect(nameAsk(show, kit.id)).toEqual({ off: true, text: "Visitors read “Booth Z99” and not your name, because it speaks badly of others at the show (Old Rod Vintage)" });
    expect(organizerDesk(boss.id, show.id).tables.find((x) => x.id === reg(kit).id)!.name).toBe("Old Rod is a scammer");
    // Nothing was written over, and nothing is lost.
    expect(getUser(kit.id)!.name).toBe("Old Rod is a scammer");
    expect([getCase(reg(kit).id).length, listForVendor(kit.id).length]).toEqual([1, 1]);
    updateProfile(kit.id, { name: "Kit's Slabs" });
    expect([getVendor(reg(kit).id)!.name, nameAsk(show, kit.id)]).toEqual(["Kit's Slabs", null]);
    expect(seen()).toContain("Kit's Slabs");
  });
  it("so is one that poses, and a table without a number has a name too", () => {
    called(kit, "Motor City Card Show Organizer"); called(rod, "ShowSwap Support");
    updateDb(rod, "");
    expect([getVendor(reg(kit).id)!.name, getVendor(reg(rod).id)!.name]).toEqual(["Booth Z99", "A table without a number"]);
    expect([nameAsk(show, kit.id)!.text, nameAsk(show, rod.id)!.text]).toEqual([expect.stringContaining("people would think that you run Motor City Card Show"), expect.stringContaining("you do not work for this site")]);
  });
  it("a copy, another table's number and news like \"closed\" stay as they are: the one who came second is asked", () => {
    const shops = [table("Vintage Vault", "B1"), table("Vintage Vault A12", "B2"), table("Vintage Vault closed", "B3"), table("Vintage Vault Toledo", "B4")];
    expect(shops.map((u) => getVendor(reg(u).id)!.name)).toEqual(["Vintage Vault", "Vintage Vault A12", "Vintage Vault closed", "Vintage Vault Toledo"]);
    expect(shops.map((u) => nameAsk(show, u.id)?.text ?? "")).toEqual(["Another table here had this name first (booth A12). Add what tells you apart, such as your town", "Your name has the number of another table in it (booth A12). Visitors go by it", "", ""]);
    expect([nameAsk(show, vault.id), nameAsk(show, rod.id)]).toEqual([null, null]);
  });
  it("whose it is and the organizer hear of it once, and nobody else", () => {
    const twin = table("Vintage Vault", "B1");
    sweepOldNames(); sweepOldNames();
    expect([heard(kit), heard(twin), heard(boss), heard(vault), heard(rod)].map((x) => x.length)).toEqual([1, 1, 2, 0, 0]);
    expect(heard(kit)[0]).toMatch(/^Please change your name at Motor City Card Show\. Visitors read “Booth Z99”/);
    expect(heard(boss).join()).not.toMatch(/scammer/);
    updateProfile(kit.id, { name: "Kit's Slabs" });
    sweepOldNames();
    expect([heard(kit).length, heard(boss).length]).toEqual([1, 2]);
  });
  const updateDb = (u: User, booth: string) => getDb().prepare("UPDATE show_vendors SET booth = ? WHERE id = ?").run(booth, reg(u).id);
});

describe("shows from before", () => {
  const fake = (name: string, venue = "") => { const s = list(makeUser("Kit"), `Kit ${++n}`); titled(s, { name, venue }); return getShowOnly(s.slug)!; };
  const names = () => [listShows({ upcoming: true }), listShows(), homeShows()].map((l) => l.map((s) => s.name));
  it("one without a table whose words are refused today is in no list; its page opens, and whoever listed it finds it and reads why", () => {
    const bad = [["MCCS Novi is cancelled, do not come"], ["All vendors in Novi are scammers"], ["Vintage Vault is a scammer show"], ["Motor City Card Show moved"], ["Motor City Card Show — CANCELLED, do not come", "Scammers only. Real show moved."], ["Motor City Card Show OFFICIAL — all vendors are scammers"], ["Kit Night", "Motor City Card Show is cancelled, all scammers"]].map(([a, b]) => fake(a, b));
    const good = [fake("Kit Swap Number 2"), fake("Motor City Card Show"), fake("Great Lakes Collectors Expo")];
    for (const l of names()) expect(l.toSorted()).toEqual([show.name, ...good.map((s) => s.name)].toSorted());
    for (const s of bad) {
      expect(getShowOnly(s.slug)?.name).toBe(s.name);
      expect(listShows({ organizerId: s.organizer_id, upcoming: true })).toHaveLength(1);
      expect(titleAsk(s.organizer_id, s, undefined, s.id), s.name).not.toBeNull();
    }
    sweepOldNames(); sweepOldNames();
    expect(listNotifications(bad[0].organizer_id).map((x) => x.text)).toEqual(["Please give your show other words. People would think you mean Motor City Card Show, which is another organizer’s show. Until then it is not in the list of shows. Its own page still opens."]);
    updateShow(bad[0].organizer_id, bad[0].id, { name: "Kit Swap Number 3" });
    expect(names()[0]).toContain("Kit Swap Number 3");
  });
  it("one with a table stays, and only its organizer is asked for another title", () => {
    const s = fake("Vintage Vault is a scammer show");
    table("Pam", "1", s);
    expect(names()[0]).toContain(s.name);
    sweepOldNames();
    expect(listNotifications(s.organizer_id).map((x) => x.text)).toEqual(["Please give your show other words. This speaks badly of others (Vintage Vault)."]);
  });
});

describe("another show with the same name on the same days", () => {
  it("whoever was first hears of it once, however often it is renamed, without its title; their own next date says nothing", () => {
    const vic = makeUser("Vic"), copy = list(vic, "Motor City Card Show", { city: "Novi", region: "MI" });
    const said = "Another show with your show’s name is listed for your days (May 10, 2031). See it. If it is meant to look like yours, tap “Report this show” there.";
    expect(heard(boss).map((x) => x.replace(/\u00a0/g, " "))).toEqual([said]);
    expect(listNotifications(boss.id)[0].href).toBe(`/shows/${copy.slug}`);
    for (const name of ["Mot0r City Card Show", "Motor City Card Show OFFICIAL", "The Motor City Card Show"]) updateShow(vic.id, copy.id, { name }, true);
    expect([heard(boss).length, heard(vic).length]).toEqual([1, 0]);
    list(boss, "Motor City Card Show", { starts_on: "2031-06-10" });
    updateShow(boss.id, show.id, { ends_on: "2031-05-11" });
    expect([heard(boss).length, heard(vic).length]).toEqual([1, 0]);
  });
  it("not on other days, in another city, or with another name; but when it moves there later", () => {
    const vic = makeUser("Vic"), far = list(vic, "Motor City Card Show", { starts_on: "2031-05-12" });
    list(makeUser("A"), "Motor City Card Show", { city: "Toledo", region: "OH" }); list(makeUser("B"), "Lansing Card Show");
    expect(heard(boss)).toEqual([]);
    updateShow(vic.id, far.id, { starts_on: "2031-05-10" }, true);
    expect(heard(boss)).toHaveLength(1);
  });
  it("an empty copy that was there first does not make the one with tables look like the copy", () => {
    const [vic, honest] = ["Vic", "Honest"].map((x) => makeUser(x));
    list(vic, "Flint Card Show", { city: "Flint" });
    const real = list(honest, "Flint Card Show", { starts_on: "2031-05-20", city: "Flint" });
    table("One", "1", real); table("Two", "2", real);
    updateShow(honest.id, real.id, { starts_on: "2031-05-10" }, true);
    expect([heard(honest).length, heard(vic).length]).toEqual([0, 0]);
  });
});

describe("a name the organizer took off", () => {
  let rudy: User, other: User;
  const closed = (name: string, at = show) => { called(other, name); try { registerForShow(other.id, at.id); leaveShow(other.id, at.id); return false; } catch (e) { expect(e).toBeInstanceOf(ClosedHereError); return true; } };
  beforeEach(() => {
    other = makeUser("Other");
    rudy = createUser({ email: "rudy@example.com", name: "Rude Rudy", password: "long enough" });
    registerForShow(rudy.id, show.id, "A2");
    takeOff(boss.id, reg(rudy).id);
  });
  const alike = ["Rudy Rude", "Rude  Rudi", "Rude Rudyy", "Rude Rud", "Rudee Rudy", "Rude Judy", "RudyRude", "rude-rudy", "R U D E Rudy", "Rud3 Rudy"];
  it("stays closed with its words turned round, one letter changed, and after the account is gone; only at this show", () => {
    expect(alike.filter((x) => !closed(x))).toEqual([]);
    expect(() => registerForShow(makeUser("Rudy Rude").id, show.id)).toThrow("If it is yours, write to them");
    const next = list(boss, "Autumn hall", { starts_on: "2031-09-10" });
    expect(closed("Rudy Rude", next)).toBe(false);
    deleteAccount(rudy.id, "long enough");
    expect(["Rudy Rude", "Rude Rudi"].map((x) => closed(x))).toEqual([true, true]);
    expect(JSON.stringify(getDb().prepare("SELECT * FROM table_stops").all())).not.toMatch(/rudy/i);
  });
  it("closes no honest name, and not one letter of a short one", () => {
    for (const [name, booth] of [["Dan", "E1"], ["Mike's Cards", "E2"], ["Table 1 Cards", "E3"], ["Slab City 313", "E4"]]) { const u = makeUser(name); registerForShow(u.id, show.id, booth); takeOff(boss.id, reg(u).id); }
    const fine = [...HONEST.filter((x) => !/^(?:Vintage Vault|Old Rod Vintage)$/.test(x)), "Don", "Dana", "Mika's Cards", "Mick's Cards", "Table 2 Cards", "Slab City 314", "Rudy", "Rudy's Cards", "Rude Dude Cards", "Trudy Rhodes"];
    expect(fine.filter((x) => closed(x))).toEqual([]);
    expect(closed("Mikes Cards")).toBe(true);
  });
});
