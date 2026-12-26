import { beforeEach, describe, expect, it } from "vitest";
import { MIN_CROWD, MIN_WALKERS, areasOf, levelOf } from "@/lib/crowd";
import { layoutLines, movedLine } from "@/lib/crowd/words";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, confirmReservation, createShow, crowdOn, finishStop, getCase, getRegistration, getShowMap, getWalk, registerForShow, requestReservation, saveImport,
  saveShowMap, setShowHours, tapAway, whereTheCrowdGoes,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";

const ZONE = "America/Detroit";
const MIN = 60_000;
let organizer: User, fan: User, show: Show;
const today = () => showToday(ZONE);
/** Noon at the show, on whatever day the test runs. */
let noon: number;
const at = (minutes = 0) => new Date(noon + minutes * MIN).toISOString();
const picture = (minutes = 0) => crowdOn(show, getShowMap(show.id), at(minutes));

function vendor(booth: string, card = `Card ${booth}`) {
  const user = makeUser(`At ${booth}`);
  registerForShow(user.id, show.id, booth);
  const { cardIds } = saveImport(user.id, "generic", [imported({ name: card })]);
  addCardsToCase(user.id, show.id, cardIds, "on_floor");
  const reg = getRegistration(user.id, show.id)!;
  return { user, id: reg.id, card: getCase(reg.id)[0].show_card_id };
}
/** People on a walk, straight into the rows a walk keeps: at a booth, or on their way to vendors. */
function walkers(n: number, here: string, next: { id: number; in: number }[] = [], since = 0): number[] {
  const db = getDb();
  return Array.from({ length: n }, () => {
    const u = makeUser("Walker").id;
    db.prepare("INSERT INTO walks (user_id, show_id, here, next_vendor, day, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(u, show.id, here, next[0]?.id ?? null, today(), at(since));
    for (const s of next) db.prepare("INSERT INTO walk_dues (user_id, show_vendor_id, left_at, due_at) VALUES (?, ?, ?, ?)").run(u, s.id, at(since), at(since + s.in));
    return u;
  });
}

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org"); fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Hall", starts_on: today(), timezone: ZONE });
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "H", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: true, direction: "across" });
  saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, rows: m.rows + 1, landmarks: [{ kind: "entrance", x: 0, y: 7, w: 1, h: 1 }] }));
  const guess = Date.parse(`${today()}T17:00:00Z`);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "2-digit", hourCycle: "h23" }).format(guess));
  noon = guess + (12 - hour) * 60 * MIN;
});

describe("stretches of aisle", () => {
  it("lie between the rows that face each other", () => {
    const { list, at: of } = areasOf(getShowMap(show.id)!);
    expect(list.map((a) => a.rows.join(""))).toEqual(["A", "BC", "DE", "FG", "H"]);
    expect(of.get("B03")).toEqual(of.get("C09"));
    expect(of.get("A03")).not.toEqual(of.get("B03"));
  });
  it("cuts long ones, and copes with islands, columns and labels without a row", () => {
    const m = (over: object) => areasOf(addRows({ ...EMPTY_MAP, cols: 6, rows: 4 }, { from: "A", to: "C", perRow: 24, aisleEvery: 1, gapEvery: 0, twoDigits: true, direction: "across", ...over }));
    expect(m({}).at.get("B01")).toHaveLength(2);
    expect(m({}).list.filter((a) => a.rows.join("") === "AB")).toHaveLength(2);
    expect(m({ direction: "down" }).list.map((a) => a.rows.join(""))).toEqual(m({}).list.map((a) => a.rows.join("")));
    const loose = areasOf(parseFloorMap({ cols: 10, rows: 8, landmarks: [], booths: [1, 2, 3].flatMap((n) => [{ label: `${n}`, x: n, y: 2 }, { label: `${n + 10}`, x: n, y: 5 }]) }));
    expect(loose.at.get("1")).toHaveLength(2);
    expect(loose.at.get("2")!.some((a) => loose.at.get("12")!.includes(a))).toBe(true);
  });
});

describe("the public picture", () => {
  it("says nothing in a small show, and nothing about fewer than five", () => {
    walkers(MIN_WALKERS - 1, "C05");
    expect(picture()).toBeNull();
    walkers(MIN_CROWD - 1, "F05");
    const p = picture(10)!;
    expect(p.lines).toEqual(["Packed: the aisle between rows B and C."]);
    expect(p.areas).toHaveLength(1);
    expect(levelOf(4.99, 12, 0)).toBeNull();
  });
  it("is one picture for ten minutes, however often somebody asks", () => {
    walkers(20, "C05");
    noon = Math.ceil(noon / (10 * MIN)) * 10 * MIN;
    const first = picture();
    walkers(20, "G05");
    for (let m = 0; m < 10; m++) expect(picture(m)).toEqual(first);
    expect(picture(10)!.areas).toHaveLength(2);
  });
  it("carries nothing but squares, levels and names of aisles", () => {
    walkers(20, "C05");
    const p = picture()!;
    expect(Object.keys(p)).toEqual(["areas", "lines"]);
    expect(Object.keys(p.areas[0]).sort()).toEqual(["cells", "level"]);
  });
  it("fades when nobody touches their walk, and is off when the doors are closed", () => {
    walkers(20, "C05");
    expect(picture(5)).not.toBeNull();
    expect(picture(70)).toBeNull();
    setShowHours(organizer.id, show.id, [{ opens: 600, closes: 720 }]);
    expect(picture(5)).toBeNull();
  });
});

describe("a walk", () => {
  /** From the door: G02, then E03, then C03. */
  function hall() {
    const [g, e, c] = [vendor("G02"), vendor("E03"), vendor("C03")];
    for (const v of [g, e, c]) addToWalk(fan.id, v.card);
    return { g, e, c };
  }
  const order = (m = 0) => getWalk(fan.id, show.id, at(m)).stops.map((s) => s.booth);

  it("puts a packed aisle off and says so", () => {
    const { g, e, c } = hall();
    const early = makeUser("Early");
    for (const v of [g, e, c]) addToWalk(early.id, v.card);
    const empty = getWalk(early.id, show.id, at());
    expect(empty.stops.map((s) => s.booth)).toEqual(["G02", "E03", "C03"]);
    expect(empty.crowd_note).toBeNull();
    walkers(20, "G05", [{ id: g.id, in: 2 }]);
    const w = getWalk(fan.id, show.id, at(2));
    expect(w.stops[0].booth).not.toBe("G02");
    expect(w.crowd_note).toMatch(/^Aisle G is packed right now, so you’ll do rows? [CE](?: and [CE])? first\.$/);
  });
  it("does not for a handful of people", () => {
    const { g } = hall();
    walkers(MIN_WALKERS - 2, "G05", [{ id: g.id, in: 2 }]);
    expect(order(2)).toEqual(["G02", "E03", "C03"]);
  });
  it("never moves the stop somebody was sent to, before or after their first tap", () => {
    const { g, e } = hall();
    walkers(16, "A05");
    expect(order()).toEqual(["G02", "E03", "C03"]);
    walkers(25, "G05", [{ id: g.id, in: 2 }]);
    expect(order(2)[0]).toBe("G02");
    expect(finishStop(fan.id, show.id, g.id, at(4)).stops[0].booth).toBe("E03");
    walkers(30, "E05", [{ id: e.id, in: 1 }], 4);
    expect(order(6)[0]).toBe("E03");
  });
  it("keeps a time somebody gave", () => {
    const { g } = hall();
    const r = requestReservation(fan.id, g.card, "", "by 12:05 pm");
    confirmReservation(g.user.id, r.id);
    walkers(20, "G05", [{ id: g.id, in: 2 }]);
    expect(order(2)[0]).toBe("G02");
  });
  it("puts nothing off to the last minutes before closing", () => {
    const { g } = hall();
    setShowHours(organizer.id, show.id, [{ opens: 600, closes: 745 }]);
    walkers(20, "G05", [{ id: g.id, in: 2 }]);
    expect(order(2)).toEqual(["G02", "E03", "C03"]);
  });
  it("still goes round a table nobody is at", () => {
    const { g, e } = hall();
    walkers(20, "G05", [{ id: g.id, in: 2 }]);
    tapAway(e.user.id, show.id, { op: "away", minutes: 20, tap: "t1", ageMs: 0 }, at(2));
    expect(order(3).at(-1)).toBe("E03");
  });
  it("does not send everybody to the same quiet aisle", () => {
    const { g, e, c } = hall();
    walkers(20, "G05", [{ id: g.id, in: 2 }]);
    const firsts = new Map<string, number>();
    for (let i = 0; i < 40; i++) {
      const u = makeUser("Next");
      for (const v of [g, e, c]) addToWalk(u.id, v.card);
      const b = getWalk(u.id, show.id, at(2)).stops[0].booth;
      firsts.set(b, (firsts.get(b) ?? 0) + 1);
    }
    expect(firsts.size).toBeGreaterThan(1);
    expect(Math.max(...firsts.values())).toBeLessThan(36);
  });
});

describe("where the crowd goes", () => {
  function seen(n: number, vendors: { id: number; card: number }[], minute: number) {
    for (const u of walkers(n, "", [], minute)) for (const v of vendors) getDb().prepare("INSERT INTO walk_cards (user_id, show_card_id, done_at) VALUES (?, ?, ?)").run(u, v.card, at(minute));
  }
  it("is for the organizer only", () => {
    const v = vendor("A01");
    expect(() => whereTheCrowdGoes(v.user.id, show.id, at())).toThrow("Only the organizer");
    expect(() => whereTheCrowdGoes(organizer.id, 999, at())).toThrow("not found");
  });
  it("needs enough routes, then names rows and aisles and no vendor", () => {
    const c = ["C01", "C04", "B07"].map((b) => vendor(b));
    const [h] = ["H01", "H05", "H09"].map((b) => vendor(b));
    seen(19, c, -90);
    expect(whereTheCrowdGoes(organizer.id, show.id, at())).toMatchObject({ enough: false, routes: 19, quiet: [], jams: [] });
    seen(21, c, -90);
    seen(2, [h], -90);
    const r = whereTheCrowdGoes(organizer.id, show.id, at())!;
    expect(r.quiet).toEqual([expect.stringMatching(/^Row H has been on fewer than 5 routes so far\. It holds 12 booths, 3 of them with a case on ShowSwap\./)]);
    expect(r.jams).toEqual([expect.stringMatching(/^The aisle between rows B and C jams from 10 AM to 11 AM: about 100% of all stops/)]);
    expect(r.thin).toContain("fewer than 3 vendors");
    expect(JSON.stringify({ ...r, map: null })).not.toContain("At ");
    // Once it is over nobody can watch a number change, and it is given.
    const over = whereTheCrowdGoes(organizer.id, show.id, new Date(noon + 48 * 60 * MIN).toISOString())!;
    expect(over.quiet[0]).toMatch(/^Row H was on 2 routes all day\. It holds 12 booths/);
  });
});

it("puts things plainly", () => {
  expect(movedLine({ booth: "C03", whole: true, level: 3, minute: null, sooner: ["F01", "F07", "G02"] })).toBe("Aisle C is packed right now, so you’ll do rows F and G first.");
  expect(movedLine({ booth: "C03", whole: false, level: 2, minute: null, sooner: ["C20"] })).toBe("Aisle C is busy around C03 right now, so you’ll see C20 first.");
  expect(movedLine({ booth: "214", whole: false, level: 2, minute: 752, sooner: ["301"] })).toBe("The 200s aisle fills up around 214 about 12:30 PM, so you’ll do the 300s first.");
  expect(movedLine({ booth: "14", whole: true, level: 3, minute: null, sooner: ["1", "2", "3", "4"] })).toBe("The aisle is packed around booth 14 right now, so you’ll go there later.");
  expect(layoutLines({ quiet: [{ row: "H", booths: 22, cases: 6, routes: 4, farthest: true }], jams: [], thin: [], over: true, days: 1 }).quiet).toEqual([
    "Row H was on 4 routes all day. It holds 22 booths, 6 of them with a case on ShowSwap. No row is farther from the doors.",
  ]);
});
