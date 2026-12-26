import { describe, expect, it } from "vitest";
import { organizerWays, waysIn, type WaysInput } from "@/app/shows/[slug]/_components/WaysIn";
import { countsLine, standingLine } from "./hall";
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
  const has: WaysInput["has"] = { booths: 0, stops: [], loops: 0, splits: 0, holes: 0, called: 0, canWarmUp: false, map: false, fresh: { today: 0, since: 0, tables: 0, at: "", mine: 0 }, day: "" };
  const titles = (f: Floor, o: Partial<WaysInput> = {}) => waysIn({ base: "/shows/x", slug: "x", phase: "live", has, hasTaste: false, called: 0, left: null, lots: 0, registered: false, night: null, floor: f, ...o }).map((w) => w.title);
  it("holds only what leads somewhere", () => {
    expect(titles(floor(0))).toEqual(["Across the table", "Lost something, or a problem?", "Set up my case"]);
    expect(titles(floor(3))).toEqual(["My walk", "What do I say?", "Sell or trade my cards", "Across the table", "Lost something, or a problem?", "Set up my case", "Give my cards to a vendor for the day"]);
  });
  it("keeps what somebody already has something in", () => {
    expect(titles(floor(1), { has: { ...has, booths: 1, loops: 1 }, hunt: { others: ["Sam"], waiting: 0 }, selling: 2 })).toEqual(expect.arrayContaining(["My walk", "Three-way trades", "Hunt together", "Sell or trade my cards"]));
  });
  it("sends somebody without an account to the short form", () => {
    const table = (guest: boolean) => waysIn({ base: "/shows/x", slug: "x", phase: "upcoming", has, hasTaste: false, called: 0, left: null, lots: 0, registered: false, night: null, guest }).find((w) => w.group === "table")!.href;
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
  it("names the size of the hall while most of it is missing", () => {
    expect(standingLine(3, 30, 3, 197, "upcoming")).toBe("3 of about 30 tables are on ShowSwap · 197 cards");
    expect(standingLine(1, 30, 1, 1, "live")).toBe("1 of about 30 tables is on ShowSwap · 1 card");
    expect(standingLine(3, 30, 3, 198, "past")).toBe("3 of about 30 tables were on ShowSwap · 198 cards");
    expect(standingLine(12, 200, 12, 620, "upcoming")).toBe("12 of about 200 tables are on ShowSwap · 620 cards");
    expect(standingLine(20, 30, 20, 900, "live")).toBe("20 of about 30 tables are on ShowSwap · 900 cards");
    expect(standingLine(27, 30, 27, 900, "live")).toBe("27 vendors · 900 cards");
    expect(standingLine(0, 0, 33, 4111, "live")).toBe("33 vendors · 4,111 cards");
  });
  it("never boasts of a zero", () => {
    expect([standingLine(0, 30, 0, 0, "upcoming"), standingLine(0, 0, 0, 0, "upcoming"), countsLine(2, 0), countsLine(0, 0, true)]).toEqual([
      "None of about 30 tables has cards on ShowSwap yet", "No table has listed its cards yet", "2 vendors, no cards listed", "No table listed its cards",
    ]);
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
