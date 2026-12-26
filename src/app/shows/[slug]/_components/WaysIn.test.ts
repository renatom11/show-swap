import { describe, expect, it } from "vitest";
import { GROUP_TITLE, sorted, type WayGroup } from "@/components/WayList";
import type { Floor } from "@/lib/tables/needs";
import { TOGETHER } from "@/lib/search/place";
import { organizerWays, waysIn, type WaysInput } from "./WaysIn";

const has: WaysInput["has"] = { booths: 4, stops: [1], loops: 0, holes: 3, called: 0, canWarmUp: true, map: true, fresh: { today: 12, since: 0, tables: 0, at: "", mine: 0 }, day: "?day=all" };
const all = (o: Partial<WaysInput> = {}) => waysIn({ base: "/shows/x", slug: "x", phase: "live", has, hasTaste: true, called: 9, left: 40, registered: false, night: { note: "", mine: false }, copies: { id: 1, count: 2 }, selling: 2, swaps: true, hunt: { others: ["Sam"], waiting: 0 }, away: 0, ...o });
const titles = (o?: Partial<WaysInput>) => all(o).map((w) => w.title);

describe("everything at a show", () => {
  // The way to help comes on top of the six: it is there for everybody, always.
  it("has no group longer than a phone's screen, and no page twice", () => {
    const ways = all();
    for (const g of new Set(ways.map((w) => w.group))) expect(ways.filter((w) => w.group === g && w.href !== "/shows/x/help").length, g).toBeLessThanOrEqual(6);
    expect(new Set(ways.map((w) => w.href)).size).toBe(ways.length);
  });
  // A booth to meet at and the answers to it (judge 12, C1) are on the page of the group.
  it("has one line for a group and where it meets, and as many in all as before that could be answered", () => {
    expect(titles().filter((t) => /meet|on my way|answer/i.test(t))).toEqual(["Here together? Split the hall, and agree where to meet"]);
    expect(all()).toHaveLength(17);
  });
  it("leads to help in every phase, also with nothing on the tables, and in sight", () => {
    for (const o of [{}, { closed: "today" as const }, { closed: "over" as const }, { phase: "upcoming" as const }, { phase: "past" as const }, { guest: true }]) {
      const help = all(o).filter((w) => w.href === "/shows/x/help");
      expect(help.map((w) => [w.title, Boolean(w.rest)])).toEqual([["Lost something, or a problem?", false]]);
      // What nobody looks for behind something lost, while people are in the hall.
      expect(help[0].note).toBe("phase" in o && o.phase === "past" ? "Where to go, and whom to ask first" : "Leaving the hall, help without hearing or voice");
    }
  });
  it("has the friends who came together in sight, while a table can be walked to, and not whom the help page leads to", () => {
    for (const o of [{}, { hunt: null }, { closed: "today" as const }, { phase: "upcoming" as const }]) expect(all(o).filter((w) => w.href === "/shows/x/together").map((w) => [w.title, w.group, Boolean(w.rest)])).toEqual([["Here together? Split the hall, and agree where to meet", "hall", false]]);
    expect(all({ closed: "over" }).map((w) => w.href)).not.toContain("/shows/x/together");
    for (const phase of ["upcoming", "live", "past"] as const) expect(titles({ phase })).not.toContain("Write to the organizer");
  });
  it("has the tables page in the organizer's part before, during and after the show", () => {
    for (const p of ["upcoming", "live", "past"] as const) expect(organizerWays("/shows/x", p).filter((w) => w.href === "/shows/x/edit/tables" && !w.rest).map((w) => w.title), p).toEqual(["Your tables"]);
  });
  it("brings nobody to a show that is called off: no table can join, and the sign and the picture say so", () => {
    expect(titles({ phase: "upcoming" })).toContain("Set up my case");
    expect(titles({ phase: "upcoming", off: true })).not.toContain("Set up my case");
    const run = organizerWays("/shows/x", "upcoming", true);
    expect(run.map((w) => w.href.replace("/shows/x", ""))).toEqual(["/edit/tables", "/edit", "/edit/asks", "/sign", "/post"]);
    for (const w of run.slice(-2)) expect(w.note).toContain("It says that the show is called off");
  });
  it("sends nobody to the tables on the evening of the last day", () => {
    const evening = titles({ closed: "over", called: 0, left: 0 });
    for (const t of ["My walk", TOGETHER, "For a child", "Sell or trade my cards", "Three-way trades", "Set up my case"]) {
      expect(titles()).toContain(t);
      expect(evening).not.toContain(t);
    }
    expect(evening).toEqual(expect.arrayContaining(["Your day, as a picture", "Floor map"]));
  });
  it("has one line for selling, trading and a box from an attic", () => {
    const line = (selling: number | null) => all({ selling }).find((w) => w.title === "Sell or trade my cards")!;
    expect(line(null)).toMatchObject({ href: "/shows/x/sell", note: "Know your cards, or found a box of them? The tables to go to" });
    expect(line(2).note).toBe("The tables for the 2 entries on your list");
    expect(all({ selling: null }).filter((w) => /\/sell/.test(w.href) || /box/i.test(w.outside ?? ""))).toHaveLength(1);
  });
  it("leads to the money and the prices right after the walk, to everybody, until the show is past", () => {
    for (const o of [{}, { guest: true }, { registered: true }, { phase: "upcoming" as const }, { closed: "over" as const }]) expect(all(o).filter((w) => w.href === "/shows/x/told").map((w) => [w.title, w.note, Boolean(w.rest)])).toEqual([["My money and prices", "What I brought, what I paid, what is left. Only on this phone.", false]]);
    expect(titles().indexOf("My money and prices")).toBe(titles().indexOf("My walk") + 1);
    expect(titles({ phase: "past" })).not.toContain("My money and prices");
  });
  it("has one line for the cards that got away, and none without any", () => {
    const line = (away: number) => all({ phase: "past", away }).filter((w) => w.title === "The ones that got away").map((w) => w.note);
    expect([line(0), line(1), line(4)]).toEqual([[], ["1 card you came close to"], ["4 cards you came close to"]]);
  });
  it("has one line for a child, never two: at every show to come, while the doors are open, and on the evening between two days", () => {
    const line = (o: Partial<WaysInput>) => all(o).filter((w) => /child|kids/i.test(`${w.title} ${w.outside ?? ""} ${w.href}`)).map((w) => { expect(w.title).toBe("For a child"); return [w.href, w.note]; });
    const none = [["/shows/x/kids?tables=1", "Which tables are glad to see kids, and when the kids’ hunt starts"]];
    expect([line({ phase: "upcoming" }), line({ closed: "today" })]).toEqual([none, none]);
    expect(line({ phase: "upcoming", kind: 1, floor: undefined })).toEqual([["/shows/x/kids?tables=1", "1 table where a beginner is welcome, and which of them trade"]]);
    expect(line({})).toEqual([["/shows/x/kids", "A few cards to find together"]]);
    expect(line({ kind: 2 })).toEqual([["/shows/x/kids", "A few cards to find together, and 2 tables where a beginner is welcome"]]);
    // Too little on the tables for a hunt.
    expect(line({ kind: 2, floor: { hall: { joined: 5, tables: 0 } as Floor["hall"], trade: 0, looking: 0, open: 1 } })).toEqual([["/shows/x/kids?tables=1", "2 tables where a beginner is welcome, and which of them trade"]]);
    expect([line({ phase: "past" }), line({ closed: "over" })]).toEqual([[], []]);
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
  it("has one line for a card in somebody else's case, which stays until it is back", () => {
    const line = (o: Partial<WaysInput>) => all(o).find((w) => w.href === "/shows/x/lent"), lent = (n: number, sold = 0) => ({ n, sold, booths: n ? ["A12"] : [] });
    expect(line({})).toMatchObject({ title: "Give my cards to a vendor for the day", mine: false });
    for (const o of [{ registered: true }, { guest: true }, { closed: "over" as const }, { phase: "past" as const }]) expect(line(o)).toBeUndefined();
    expect(line({ lent: lent(2), registered: true })).toMatchObject({ mine: true, note: "2 cards of yours are in a case at A12" });
    expect(line({ lent: lent(1), closed: "over" })!.note).toBe("1 card of yours is in a case at A12. Pick it up");
    expect(line({ lent: lent(0, 1), phase: "past" })!.note).toBe("1 card of yours went. See the vendor");
  });
  it("has no line for what belongs to one card or one table: those have their link there", () => {
    for (const o of [{}, { closed: "today" as const }, { closed: "over" as const }, { phase: "upcoming" as const }, { phase: "past" as const }, { registered: true }])
      for (const t of ["Trade up", "Two binders", "Guess the grade", "Next to one in a slab", "The best copy", "Cards just to see", "Share a lot"]) expect(titles(o), t).not.toContain(t);
  });
  it("has Guess the grade and Cards just to see under More, when there is something to guess or to see", () => {
    const line = (title: string, o: Partial<WaysInput>) => all(o).find((w) => w.title === title);
    expect(line("Guess the grade", { guess: 2 })).toMatchObject({ rest: true, note: "2 tables have a slab with its label covered", href: "/shows/x/guess" });
    expect(line("Cards just to see", { exhibits: 7 })).toMatchObject({ rest: true, note: "7 not for sale, and their owners will show you", href: "/shows/x/trail" });
    expect([line("Guess the grade", { guess: 0 }), line("Cards just to see", { exhibits: 0 })]).toEqual([undefined, undefined]);
  });
  it("offers three-way trades to whoever has a card marked for trade or an answer to give", () => {
    const line = (title: string, o: Partial<WaysInput>) => all(o).find((w) => w.title === title);
    expect(line("Three-way trades", { swaps: false })).toBeUndefined();
    expect(line("Three-way trades", {})).toMatchObject({ rest: true, mine: false });
    expect(line("Three-way trades", { swaps: false, has: { ...has, loops: 1 } })).toMatchObject({ mine: true });
    expect(line("Trade night", { night: null })).toBeUndefined();
  });
  it("says what to say to somebody who may be new, and not to whoever has talked at a table before", () => {
    const line = (o: Partial<WaysInput>) => all({ copies: null, selling: null, ...o }).find((w) => w.title === "What do I say?");
    expect(line({})).toMatchObject({ href: "#say", rest: true });
    expect(line({ phase: "upcoming" })).toBeDefined();
    for (const o of [{ registered: true }, { selling: 2 }, { copies: { id: 1, count: 2 } }, { phase: "past" as const }, { closed: "over" as const }]) expect(line(o)).toBeUndefined();
  });
  it("still plans for tomorrow when another day is to come", () => {
    const evening = titles({ closed: "today", called: 0, left: 0 });
    expect(evening).toEqual(expect.arrayContaining(["My walk", TOGETHER, "Sell or trade my cards"]));
    expect(all({ closed: "today" }).map((w) => w.href)).not.toContain("/shows/x/kids");
  });
  it("keeps the way to my own case until the show is in the past", () => {
    const mine = (o: Partial<WaysInput>) => all({ registered: true, ...o }).find((w) => w.title === "My case")!.note;
    expect([mine({}), mine({ closed: "over" }), mine({ phase: "past" })]).toEqual(["Your cards at this show, and what people ask", "Your cards at this show, and what people ask", "How it went"]);
  });
  it("keeps in sight what most people come for and what holds something for them, and puts nothing away that they are in", () => {
    const see = (ways: ReturnType<typeof waysIn>) => (Object.keys(GROUP_TITLE) as WayGroup[]).map((g) => sorted(ways.filter((w) => w.group === g)));
    const inSight = (ways: ReturnType<typeof waysIn>) => see(ways).flatMap((g) => g.main.map((w) => w.title));
    const nobody = { ...has, booths: 0, holes: 0, day: "" as WaysInput["has"]["day"] };
    const first = all({ has: nobody, hasTaste: false, asked: true, copies: null, selling: null, swaps: false, hunt: null, guest: true });
    expect(inSight(first)).toEqual(["My walk", "My money and prices", "Last call", "What do I say?", "Sell or trade my cards", "Across the table", "Trade night", "New on the tables", "Floor map", TOGETHER, "For a child", "Lost something, or a problem?", "Set up my case"]);
    // Folded, not gone. One line alone is not folded.
    expect(see(first).flatMap((g) => g.rest.map((w) => w.title))).toEqual([]);
    const busy = all({ has: { ...has, loops: 1 }, night: { note: "", mine: true } });
    expect(inSight(busy)).toEqual(expect.arrayContaining(["Three-way trades", "Trade night", TOGETHER]));
    // Somebody who has something in all of them has one line more.
    // Vendors to invite are promised only where there are some: on the page itself.
    for (const p of ["upcoming", "live", "past"] as const) expect(JSON.stringify(organizerWays("/shows/x", p).map((w) => w.note))).not.toMatch(/vendors? to invite/i);
    for (const { main } of see([...busy, ...organizerWays("/shows/x")])) expect(main.length).toBeLessThanOrEqual(7);
  });
});
