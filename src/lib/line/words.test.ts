import { describe, expect, it } from "vitest";
import { SAID } from "@/lib/ring/words";
import { inLine, lastWords, numberSays, turnSays, type MyNumber, type TableLine } from "./words";

const mine = (over: Partial<MyNumber>): MyNumber => ({
  id: 1, table: 1, number: 7, state: "waiting", before: 0, vendor: "Vault", booth: "C12", href: "/", until: "2:15", until_ms: 0, coming: false, back: false, about: 0, quiet: 0, untried: false, away: "", card: 0,
  way: [], map: "", why: "", ...over,
});
describe("what a number says", () => {
  it("says plainly whether to wait or to go, once for each state", () => {
    const now = (over: Partial<MyNumber>) => numberSays(mine(over)).now;
    expect(now({ before: 2 })).toMatch(/^Wait, /);
    expect(now({ away: "2:30" })).toMatch(/^Wait: nobody is at the table/);
    expect(now({})).toMatch(/^Go to the table and wait there/);
    // Not everybody hears a number that is called.
    expect(now({})).toContain("this phone shows it");
    // Whoever said that they can't hear them call reads nothing about a call.
    expect(now({ unheard: true })).toBe("Go to the table and wait there. When they are free, this phone shows it, and they look for your phone.");
    for (const there of [true, false]) expect(turnSays(mine({ unheard: true }), there).text).toMatch(/this phone shows it, and they look for it\.$/);
    for (const there of [true, false]) expect(turnSays(mine({}), there).text).toContain("this phone shows it");
    // Nobody was called there yet: one thing to do, and no second one next to it.
    expect(numberSays(mine({ untried: true }))).toEqual({ how: "You are next", now: "Go to the table and show them your number.", more: "" });
    expect(numberSays(mine({ untried: true, before: 2 })).more).toBe("");
    expect(now({ state: "called" })).toBe("Go up now: booth C12. Your place is kept until 2:15.");
    expect(now({ quiet: 25 })).toMatch(/walk over and look/);
  });
  it("is the same on the locked screen as on the page", () => {
    for (const untried of [false, true]) {
      const n = mine({ untried });
      expect((untried ? SAID.nextFirst : SAID.next)(7, "C12")).toMatchObject({ t: expect.stringContaining(numberSays(n).how), b: expect.stringContaining(numberSays(n).now) });
    }
  });
});

describe("how many are in the line", () => {
  const call = (n: number) => ({ n, until: "2:15", coming: false, card: "" });
  const line = (over: Partial<TableLine>): TableLine => ({ waiting: 0, next: 0, card: "", called: [], missed: null, quiet: 0, off: "", feet: [], undo: false, ...over });
  it("is nobody as soon as the last one is marked as here, before the server has answered", () => {
    expect(inLine(line({ called: [call(3)] }))).toEqual({ waiting: 0, called: 1 });
    expect(inLine(line({ called: [call(3)] }), 0, [3])).toEqual({ waiting: 0, called: 0 });
    expect(inLine(null)).toEqual({ waiting: 0, called: 0 });
  });
  it("counts a call that is on its way once", () => {
    expect(inLine(line({ waiting: 2, next: 2 }), 2)).toEqual({ waiting: 1, called: 1 });
    expect(inLine(line({ waiting: 1, next: 3, called: [call(2)] }), 2)).toEqual({ waiting: 1, called: 1 });
  });
});
it("sends nobody to the table while the last numbers are called", () => {
  expect(lastWords("Saturday, 10 AM")).toBe("They call the last numbers now and take nobody new today. Back Saturday, 10 AM.");
  expect(lastWords("Saturday, 10 AM", true)).toBe("They take nobody new today. Back Saturday, 10 AM.");
  expect(lastWords("", true)).toBe("They take nobody new today.");
  expect(lastWords("")).toBe("They call the last numbers now and take nobody new today.");
});
