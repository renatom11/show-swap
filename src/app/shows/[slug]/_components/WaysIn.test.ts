import { describe, expect, it } from "vitest";
import { waysIn, type WaysInput } from "./WaysIn";

const has: WaysInput["has"] = { booths: 4, stops: [1], loops: 0, splits: 0, holes: 3, called: 0, exhibits: 7, stamps: 1, canWarmUp: true, map: true, fresh: { today: 12, since: 0, tables: 0, at: "", mine: 0 }, day: "?day=all" };
const all = (o: Partial<WaysInput> = {}) => waysIn({ base: "/shows/x", slug: "x", phase: "live", has, hasTaste: true, called: 9, left: 40, lots: 2, registered: false, night: { note: "", mine: false }, copies: { id: 1, count: 2 }, selling: 2, hunt: { others: ["Sam"], waiting: 0 }, away: 0, ...o });
const titles = (o?: Partial<WaysInput>) => all(o).map((w) => w.title);

describe("everything at a show", () => {
  it("has no group longer than a phone's screen, and no page twice", () => {
    const ways = all();
    for (const g of new Set(ways.map((w) => w.group))) expect(ways.filter((w) => w.group === g).length, g).toBeLessThanOrEqual(6);
    expect(new Set(ways.map((w) => w.href)).size).toBe(ways.length);
  });
  it("sends nobody to the tables on the evening of the last day", () => {
    const evening = titles({ closed: "over", called: 0, left: 0 });
    for (const t of ["My walk", "Hunt together", "Kids’ hunt", "Sell my cards", "Three-way trades", "Trade up", "Set up my case"]) {
      expect(titles()).toContain(t);
      expect(evening).not.toContain(t);
    }
    expect(evening).toEqual(expect.arrayContaining(["Your day, as a picture", "Cards just to see", "Floor map"]));
  });
  it("tells somebody with a box from an attic, on the closed list too, and not whoever has a list of their own", () => {
    const line = (selling: number | null) => all({ selling }).find((w) => w.title === "Sell my cards")!;
    expect(line(null)).toMatchObject({ outside: "Found a box of cards?", note: "Know your cards, or found a box of them? The tables to go to" });
    expect(line(2).outside).toBeUndefined();
  });
  it("has one line for the cards that got away, and none without any", () => {
    const line = (away: number) => all({ phase: "past", away }).filter((w) => w.title === "The ones that got away").map((w) => w.note);
    expect([line(0), line(1), line(4)]).toEqual([[], ["1 card you came close to"], ["4 cards you came close to"]]);
  });
  it("says in one line what came in, and first what came in where they have been", () => {
    const line = (fresh: Partial<WaysInput["has"]["fresh"]>, o: Partial<WaysInput> = {}) => all({ has: { ...has, fresh: { today: 0, since: 0, tables: 0, at: "", mine: 0, ...fresh } }, ...o }).filter((w) => w.href === "/shows/x/new").map((w) => w.note);
    expect(line({})).toEqual([]);
    expect(line({ today: 1 })).toEqual(["1 card put out since the doors opened today"]);
    expect(line({ today: 9, since: 6, tables: 1, at: "B07" })).toEqual(["6 at B07 since you were there"]);
    expect(line({ since: 6, tables: 1, at: "B07", mine: 1 })).toEqual(["6 at B07 since you were there, 1 for you"]);
    expect(line({ since: 6, tables: 2 })).toEqual(["6 at 2 tables since you were there"]);
    expect(line({ today: 9 }, { closed: "over" })).toEqual([]);
  });
  it("offers Two binders only while people are at the show", () => {
    expect([titles(), titles({ closed: "today" }), titles({ closed: "over" }), titles({ phase: "upcoming" }), titles({ phase: "past" })].map((t) => t.includes("Two binders"))).toEqual([true, true, false, false, false]);
  });
  it("still plans for tomorrow when another day is to come", () => {
    const evening = titles({ closed: "today", called: 0, left: 0 });
    expect(evening).toEqual(expect.arrayContaining(["My walk", "Hunt together", "Trade up", "Sell my cards"]));
    expect(evening).not.toContain("Kids’ hunt");
  });
  it("keeps the way to my own case until the show is in the past", () => {
    const mine = (o: Partial<WaysInput>) => all({ registered: true, ...o }).find((w) => w.title === "My case")!.note;
    expect([mine({}), mine({ closed: "over" }), mine({ phase: "past" })]).toEqual(["Your cards at this show, and what people ask", "Your cards at this show, and what people ask", "How it went"]);
  });
});
