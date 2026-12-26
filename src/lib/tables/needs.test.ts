import { describe, expect, it } from "vitest";
import { organizerWays, waysIn, type WaysInput } from "@/app/shows/[slug]/_components/WaysIn";
import { hallShare } from "@/lib/hall-gaps/words";
import { hallNumbers } from "@/lib/post-art/hall";
import { hallLine, notHereLine, standingLine, standingWords } from "./hall";
import { isSmall, knownSmall, needsVendors, works, type Feature, type Floor } from "./needs";
import { inviteText } from "./words";

const floor = (joined: number, tables = 30, o: Partial<Floor> = {}): Floor => ({ hall: { joined, tables }, trade: 0, looking: 0, open: 0, ...o });
const ALL: Feature[] = ["walk", "sell", "loops", "tradeUp", "together", "kids"];
const working = (f: Floor) => ALL.filter((x) => works(x, f));

describe("what a show has to have before a page is offered", () => {
  it("offers nothing from an empty hall, and everything from a full one", () => {
    expect(working(floor(0))).toEqual([]);
    expect(working(floor(3))).toEqual(["walk", "sell"]);
    expect(working(floor(3, 30, { trade: 5, looking: 1, open: 2 }))).toEqual(["walk", "sell", "loops", "tradeUp", "kids"]);
    expect(working(floor(12, 0, { trade: 5, looking: 1, open: 9 }))).toEqual(ALL);
  });
  it("calls a show small below four tables, unless that is all there are", () => {
    expect([isSmall({ joined: 3, tables: 30 }), isSmall({ joined: 4, tables: 30 }), isSmall({ joined: 3, tables: 3 }), isSmall({ joined: 3, tables: 0 })]).toEqual([true, false, false, true]);
    expect([knownSmall({ joined: 3, tables: 30 }), knownSmall({ joined: 3, tables: 0 })]).toEqual([true, false]);
  });
  it("asks for the next vendor until half the hall or ten tables are here", () => {
    expect([[0, 30], [9, 30], [10, 30], [5, 10], [4, 10], [3, 0], [4, 0], [12, 192]].map(([joined, tables]) => needsVendors({ joined, tables }))).toEqual([true, true, false, false, true, true, false, false]);
  });
});

describe("the list of ways into a thin show", () => {
  const has: WaysInput["has"] = { booths: 0, stops: [], loops: 0, holes: 0, called: 0, canWarmUp: false, map: false, fresh: { today: 0, since: 0, tables: 0, at: "", mine: 0 }, day: "" };
  const titles = (f: Floor, o: Partial<WaysInput> = {}) => waysIn({ base: "/shows/x", slug: "x", phase: "live", has, hasTaste: false, called: 0, left: null, registered: false, night: null, floor: f, ...o }).map((w) => w.title);
  it("holds only what leads somewhere", () => {
    expect(titles(floor(0))).toEqual(["Across the table", "Lost something, or a problem?", "Set up my case"]);
    expect(titles(floor(3))).toEqual(["My walk", "My money and prices", "What do I say?", "Sell or trade my cards", "Across the table", "Lost something, or a problem?", "Set up my case", "Give my cards to a vendor for the day"]);
  });
  it("keeps what somebody already has something in", () => {
    expect(titles(floor(1), { has: { ...has, booths: 1, loops: 1 }, hunt: { others: ["Sam"], waiting: 0 }, selling: 2 })).toEqual(expect.arrayContaining(["My walk", "Three-way trades", "Here together? Split the hall, and agree where to meet", "Sell or trade my cards"]));
  });
  it("sends somebody without an account to the short form", () => {
    const table = (guest: boolean) => waysIn({ base: "/shows/x", slug: "x", phase: "upcoming", has, hasTaste: false, called: 0, left: null, registered: false, night: null, guest }).find((w) => w.group === "table")!.href;
    expect([table(true), table(false)]).toEqual(["/my-shows/x/quick", "/my-shows/x"]);
  });
  it("gives the organizer something to post before the first vendor, and no sign to print after", () => {
    const run = (...a: Parameters<typeof organizerWays>) => organizerWays(...a).map((w) => w.title);
    expect(run("/shows/x", "upcoming")).toContain("Picture to post");
    expect(run("/shows/x", "live")).toContain("Picture to post");
    expect(run("/shows/x", "past")).toEqual(["Your tables", "Edit the details", "Same show, next date", "What people ask for", "What this hall was missing"]);
  });
});

describe("how much of a hall is said to be here", () => {
  const line = (tables: number, vendors: number, cards: number, phase: "upcoming" | "live" | "past") => standingLine({ tables, vendors, cards, phase });
  it("names the size of the hall first, as the organizer said it", () => {
    expect(line(35, 2, 3, "upcoming")).toBe("About 35 tables · 2 on ShowSwap so far · 3 cards");
    expect(line(30, 1, 1, "live")).toBe("About 30 tables · 1 on ShowSwap · 1 card");
    expect(line(30, 3, 198, "past")).toBe("About 30 tables · 3 were on ShowSwap · 198 cards");
    expect(line(1200, 20, 4111, "live")).toBe("About 1,200 tables · 20 on ShowSwap · 4,111 cards");
    expect(line(35, 2, 0, "upcoming")).toBe("About 35 tables · 2 on ShowSwap so far, no cards listed");
  });
  it("counts vendors where nobody gave a number, or as many have joined", () => {
    expect([line(0, 33, 4111, "live"), line(30, 30, 900, "live"), line(30, 34, 900, "live")]).toEqual(["33 vendors · 4,111 cards", "30 vendors · 900 cards", "34 vendors · 900 cards"]);
  });
  it("never boasts of a zero", () => {
    expect([line(30, 0, 0, "upcoming"), line(30, 0, 0, "past"), line(0, 0, 0, "upcoming"), line(0, 2, 0, "live"), line(0, 0, 0, "past")]).toEqual([
      "About 30 tables · none on ShowSwap yet", "About 30 tables · none was on ShowSwap", "No table has listed its cards yet", "2 vendors, no cards listed", "No table listed its cards",
    ]);
  });
  it("says the same in sentences", () => {
    const said = (tables: number, vendors: number, cards: number, phase: "upcoming" | "live" | "past") => standingWords({ tables, vendors, cards, phase });
    expect([said(35, 2, 3, "upcoming"), said(35, 1, 0, "live"), said(35, 2, 3, "past"), said(35, 0, 0, "upcoming"), said(0, 2, 3, "upcoming"), said(0, 1, 1, "past"), said(0, 0, 0, "live")]).toEqual([
      "About 35 tables. 2 are on ShowSwap so far, with 3 cards.", "About 35 tables. 1 is on ShowSwap.", "About 35 tables. 2 were on ShowSwap, with 3 cards.", "About 35 tables.",
      "2 vendors are on ShowSwap so far, with 3 cards.", "1 vendor was on ShowSwap, with 1 card.", "",
    ]);
  });
  it("counts a table without cards as one that is on ShowSwap, also where a search finds nothing", () => {
    expect(hallLine({ joined: 1, here: 2, tables: 35 }, "upcoming")).toBe("2 of about 35 tables are on ShowSwap so far, so it may well turn up.");
    expect(notHereLine({ joined: 0, here: 2, tables: 35 }, "live")).toContain("2 of about 35 tables are, so");
    expect(hallShare({ joined: 1, here: 2, tables: 35 }, "upcoming")).toMatch(/^2 of about 35 tables are on ShowSwap, so/);
  });
});

describe("the organizer's picture", () => {
  const facts = { tables: 35, vendors: 2, cards: 3, sold: false, about: ["Doors: 9 AM to 3 PM"], early: true, over: false };
  it("never has a few vendors for its large number", () => {
    expect(hallNumbers(facts)).toEqual({ big: [["About 35", "tables"]], small: ["2 on ShowSwap so far", "3 cards to look up"], lines: [] });
    expect(hallNumbers({ ...facts, tables: 0 })).toEqual({ big: [], small: ["2 vendors on ShowSwap so far", "3 cards to look up"], lines: ["Doors: 9 AM to 3 PM"] });
    expect(hallNumbers({ ...facts, vendors: 0, cards: 0 })).toEqual({ big: [], small: [], lines: ["About 35 tables", "Doors: 9 AM to 3 PM"] });
  });
  it("shows the cards large once many have joined", () => {
    expect(hallNumbers({ ...facts, vendors: 12, cards: 1620, sold: true, early: false })).toEqual({ big: [["About 35", "tables"], ["1,620", "cards still there"]], small: ["12 on ShowSwap"], lines: [] });
    expect(hallNumbers({ ...facts, tables: 0, vendors: 33, cards: 4111 }).big).toEqual([["33", "vendors"], ["4,111", "cards to look up"]]);
  });
});

describe("the message for the next vendor", () => {
  const text = (most: Parameters<typeof inviteText>[0]["most"]) => inviteText({ show: "VFW Show", when: "Jan 9, 2027", most, phase: "upcoming", url: "u" });
  it("says what people looked for from three people on, and no number below that", () => {
    expect(text({ kind: "sport:old", people: 11, today: 0 })).toBe("Do you have a table at VFW Show, Jan 9, 2027? Eleven people looked for sports cards from before 1980 at this show already, and no table on ShowSwap has listed what they want. List ten cards in three minutes, and people find your booth: u");
    expect(text({ kind: "", card: "Michael Jordan", people: 3, today: 0 })).toContain("Three people looked for “Michael Jordan” at this show already");
    for (const t of [text(null), text({ kind: "hockey", people: 2, today: 0 })]) expect(t).toContain("? Visitors look up a card on ShowSwap and walk to the table that has it. List");
  });
});
