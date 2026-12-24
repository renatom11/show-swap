import { describe, expect, it } from "vitest";
import { waysIn, type WaysInput } from "./WaysIn";

const has: WaysInput["has"] = { booths: 4, stops: [1], loops: 0, splits: 0, holes: 3, called: 0, exhibits: 7, stamps: 1, canWarmUp: true, map: true, day: "?day=all" };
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
  it("has one line for the cards that got away, and none without any", () => {
    const line = (away: number) => all({ phase: "past", away }).filter((w) => w.title === "The ones that got away").map((w) => w.note);
    expect([line(0), line(1), line(4)]).toEqual([[], ["1 card you came close to"], ["4 cards you came close to"]]);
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
