// "Change the order" of My walk: they choose the first table, the rest goes the shortest way, and nothing else moves it.
import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addRows, parseFloorMap } from "@/lib/floormap";
import { showToday } from "@/lib/format";
import { planRoute } from "@/lib/route";
import type { Show, User } from "@/lib/types";
import {
  addCardsToCase, addToWalk, confirmReservation, createShow, finishStop, getCase, getRegistration, getShowMap, getWalk, goFirst, goNext, registerForShow, rememberWalk, reopenStop, requestReservation,
  restartWalk, saveImport, saveShowMap, seenOnWalk, setWalkHere, skipStop, walkCopy,
} from ".";
import { freshDb, imported, makeUser } from "./testkit";
import { withTicks } from "@/lib/pocket/ticks";
import type { PocketMine } from "@/lib/pocket/format";

const ZONE = "America/Detroit", day = showToday(ZONE);
const plus = (n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** An hour of the first day. */
const at = (hour: number, n = 0) => new Date(Date.parse(`${plus(n)}T00:00:00Z`) + (hour + (new Intl.DateTimeFormat("en-US", { timeZone: ZONE, timeZoneName: "longOffset" }).format(new Date(`${plus(n)}T16:00:00Z`)).includes("-04") ? 4 : 5)) * 3600_000);
let organizer: User, fan: User, show: Show;
function table(name: string, booth: string, cards: string[]) {
  const user = makeUser(name);
  registerForShow(user.id, show.id, booth);
  addCardsToCase(user.id, show.id, saveImport(user.id, "generic", cards.map((c) => imported({ name: c }))).cardIds, "on_floor");
  const reg = getRegistration(user.id, show.id)!;
  return { user, at: reg.id, cards: getCase(reg.id).map((e) => e.show_card_id) };
}
let a: ReturnType<typeof table>, c: typeof a, e: typeof a, f: typeof a;
const walk = (t = at(11)) => getWalk(fan.id, show.id, t);
const booths = (t?: Date) => walk(t).stops.map((s) => s.booth);
const first = (v: typeof a | null, t = at(11)) => goFirst(fan.id, show.id, v && v.at, t);
/** What a visitor sees of a walk, without the two fields that say what they chose. */
const seen = (t = at(11)) => { const { chosen, moved, ...rest } = walk(t); void chosen; void moved; return JSON.stringify(rest); };

beforeEach(() => {
  freshDb();
  organizer = makeUser("Org"); fan = makeUser("Fan");
  show = createShow(organizer.id, { name: "Big Show", starts_on: day, ends_on: plus(1), timezone: ZONE });
  const m = addRows({ ...EMPTY_MAP, cols: 14, rows: 13 }, { from: "A", to: "F", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: false, direction: "across" });
  saveShowMap(organizer.id, show.id, parseFloorMap({ ...m, landmarks: [{ kind: "entrance", x: 0, y: 12, w: 1, h: 1 }] }));
  a = table("Vault", "A3", ["Lugia"]); c = table("Pulls", "C5", ["Magikarp", "Eevee"]); e = table("Hoops", "E1", ["Cade"]); f = table("Slabs", "F9", ["Snorlax"]);
  for (const v of [a, c, e]) addToWalk(fan.id, v.cards[0], at(9));
});

describe("“Go here first”", () => {
  /** The way through the other two from a table, as the route planner has it for somebody who stands there. */
  const from = (here: string, rest: Record<string, number>) => planRoute({ map: getShowMap(show.id)!, here, stops: Object.entries(rest).map(([booth, id]) => ({ id, booths: [booth] })) }).legs.map((l) => l.booth);
  it("puts that stop first and the rest after it by the shortest way from there; a second choice comes before the first", () => {
    expect(booths()).toEqual(["E1", "C5", "A3"]);
    first(a);
    expect(from("A3", { C5: c.at, E1: e.at })).toEqual(["E1", "C5"]);
    expect(booths()).toEqual(["A3", "E1", "C5"]);
    expect(walk()).toMatchObject({ chosen: [a.at], moved: [e.at, c.at], stops: [{ number: 1, on_map: true }, { number: 2 }, { number: 3 }] });
    first(c);
    expect(booths()).toEqual(["C5", "A3", "E1"]);
    first(a);
    expect(booths()).toEqual(["A3", "C5", "E1"]);
  });
  it("is undone by “Back to the shortest way”, and leaves the walk as it was, before a step and after one", () => {
    const before = seen();
    first(a); first(e); first(null);
    expect(seen()).toBe(before);
    expect(walk()).toMatchObject({ chosen: [], moved: [] });
    finishStop(fan.id, show.id, e.at, at(11));
    addToWalk(fan.id, f.cards[0], at(11));
    setWalkHere(fan.id, show.id, "E1", at(11));
    const under = booths();
    first(a);
    expect(booths()[0]).toBe("A3");
    first(null);
    expect(booths()).toEqual(under);
  });
  it("can be said the evening before, and still holds when the doors open", () => {
    first(a, at(20, -1));
    expect(booths(at(20, -1))).toEqual(["A3", "E1", "C5"]);
    expect(booths(at(10))).toEqual(["A3", "E1", "C5"]);
    // Nobody is on their way for it.
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM walk_dues").get()).toEqual({ n: 0 });
  });
  it("stays when a card is added, when the page is opened again, and in the copy for no signal", () => {
    first(a);
    addToWalk(fan.id, f.cards[0], at(11));
    addToWalk(fan.id, c.cards[1], at(11));
    rememberWalk(fan.id, show.id, at(11));
    expect(booths()).toEqual(["A3", ...booths().slice(1)]);
    const mine = { v: 1, owner: fan.id, holds: [], ...walkCopy(walk()) } as unknown as PocketMine;
    expect(mine.stops[0].booth).toBe("A3");
    // Done without signal: the others come in the order they had.
    const next = withTicks(mine, null, [{ stop: a.at, say: "done", at: Date.now(), unsent: true }]);
    expect(next.stops.map((s) => s.booth)).toEqual(mine.stops.slice(1).map((s) => s.booth));
  });
  it("is never left out of a walk that is full", () => {
    first(a);
    for (let i = 0; i < 41; i++) { const v = table(`T${i}`, `X${i}`, [`Card ${i}`]); addToWalk(fan.id, v.cards[0], at(11)); confirmReservation(v.user.id, requestReservation(fan.id, v.cards[0], "", "").id); }
    expect(walk()).toMatchObject({ more: 4, stops: [{ booth: "A3" }, ...Array(39).fill({})] });
  });
  it("also works without a map", () => {
    getDb().prepare("DELETE FROM show_maps").run();
    expect(booths()).toEqual(["A3", "C5", "E1"]);
    first(c); first(e);
    expect(booths()).toEqual(["E1", "C5", "A3"]);
  });
  it("is for a table at this show, and each person has their own", () => {
    const other = createShow(organizer.id, { name: "Other", starts_on: day }), v = registerForShow(makeUser("Away").id, other.id, "1").id;
    expect(() => goFirst(fan.id, show.id, v, at(11))).toThrow("no longer at this show");
    first(a);
    addToWalk(organizer.id, a.cards[0], at(11)); addToWalk(organizer.id, e.cards[0], at(11));
    expect(getWalk(organizer.id, show.id, at(11)).stops[0].booth).toBe("E1");
  });
});

describe("the other taps, with an order of their own", () => {
  it("“Done here” goes on to the next choice, and what is put back does not jump ahead", () => {
    first(c); first(a);
    expect(finishStop(fan.id, show.id, a.at, at(11))).toMatchObject({ here: "A3", stops: [{ booth: "C5" }, { booth: "E1" }], chosen: [c.at] });
    expect(finishStop(fan.id, show.id, c.at, at(11))).toMatchObject({ stops: [{ booth: "E1" }], chosen: [] });
    reopenStop(fan.id, show.id, a.at, at(11));
    expect(walk().chosen).toEqual([]);
  });
  it("“Skip for now” puts a chosen stop last like any other, until they choose it again", () => {
    first(a);
    expect(skipStop(fan.id, show.id, a.at, at(11)).stops.map((s) => [s.booth, s.skipped])).toEqual([["E1", false], ["C5", false], ["A3", true]]);
    first(a);
    expect(walk().stops[0]).toMatchObject({ booth: "A3", skipped: false });
  });
  it("“I'm here” at a stop of theirs is about that stop, and the choice comes next", () => {
    first(a);
    expect(setWalkHere(fan.id, show.id, "C5", at(11)).stops.map((s) => s.booth)).toEqual(["C5", "A3", "E1"]);
    expect(finishStop(fan.id, show.id, c.at, at(11)).stops.map((s) => s.booth)).toEqual(["A3", "E1"]);
    // Somewhere else in the hall it only changes the way.
    expect(setWalkHere(fan.id, show.id, "F9", at(11))).toMatchObject({ here: "F9", stops: [{ booth: "A3" }, { booth: "E1" }] });
    expect(setWalkHere(fan.id, show.id, "", at(11)).stops[0].booth).toBe("A3");
  });
  it("a card that is seen to leaves them at that table, and another first stop goes before a choice", () => {
    addToWalk(fan.id, c.cards[1], at(11));
    first(a);
    seenOnWalk(fan.id, c.cards[0], at(11));
    expect(booths()).toEqual(["C5", "A3", "E1"]);
    expect(goNext(fan.id, show.id, e.at, at(11)).stops.map((s) => s.booth)).toEqual(["E1", "A3", "C5"]);
  });
  it("“Start the walk again” starts with the shortest way", () => {
    first(a);
    restartWalk(fan.id, show.id);
    expect(booths()).toEqual(["E1", "C5", "A3"]);
  });
});

it("does not move for a time they gave: it says which stops come later", () => {
  confirmReservation(c.user.id, requestReservation(fan.id, c.cards[0], "", "today by 11:20 am").id);
  first(a);
  const w = walk(at(11));
  expect(w.stops[0].booth).toBe("A3");
  expect(w.moved).toContain(c.at);
  expect(w.stops.find((s) => s.booth === "C5")).toMatchObject({ timing: "You said “today by 11:20 am”. You have 20 minutes.", items: [{ reason: "held" }] });
  // Long past it, still nothing moves.
  expect(booths(at(14))[0]).toBe("A3");
});
it("keeps nothing for somebody who never chooses", () => {
  finishStop(fan.id, show.id, e.at, at(11));
  skipStop(fan.id, show.id, c.at, at(11));
  expect(getDb().prepare("SELECT chosen FROM walks").all()).toEqual([{ chosen: "" }]);
  expect(walk()).toMatchObject({ chosen: [], moved: [] });
});
