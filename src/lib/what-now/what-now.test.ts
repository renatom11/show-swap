import { describe, expect, it } from "vitest";
import { MAX_SUGGESTIONS, PASS_MINUTES, pressure, whatNow, type Fact, type Moment, type Place } from ".";

const at = (h: number, m = 0) => h * 60 + m;
const booth = (id: number, label: string, over: Partial<Place> = {}): Place => ({ id, name: `Vendor ${id}`, booth: label, walk: null, steps: null, ...over });
const live = (over: Partial<Moment> = {}): Moment => ({ phase: "live", now: at(13, 48), left: null, here: "", base: "/shows/x", slug: "x", ...over });

const hold = (over: Partial<Extract<Fact, { kind: "hold" }>> = {}): Fact => ({
  kind: "hold", card: 1, name: "Gengar", at: { ...booth(1, "A12"), name: "Vintage Vault" }, confirmed: true, eta: "around 2pm", window: { from: at(13, 45), to: at(14, 15) }, more: 0, ...over,
});
const loop: Fact = { kind: "loop", id: 7, size: 3, yes: 2, get: "Ho-Oh V", give: "Jolteon", left: 900 };
const called: Fact = { kind: "called", card: 9, name: "Lugia", at: booth(2, "B07"), tie: "want", want: "lugia", only: true, more: 0 };
const stop = (id: number, turn = 0): Fact => ({ kind: "stop", at: booth(id, `D${id}`), turn, names: ["Snorlax"], more: 0 });
const keys = (facts: Fact[], m = live(), passed: Parameters<typeof whatNow>[2] = []) => whatNow(facts, m, passed).suggestions.map((s) => s.key);

describe("what it says", () => {
  it("gives the reason with the answer", () => {
    const say = (f: Fact, m = live()) => whatNow([f], m).suggestions[0].text;
    expect(say(hold())).toBe("Vintage Vault is holding your Gengar at booth A12. You said “around 2pm” and it is 1:48 PM.");
    expect(say(hold({ at: { ...booth(1, "A12", { walk: 2, steps: 120 }), name: "Vintage Vault" } }), live({ here: "C03" }))).toContain("It is about 120 steps from C03.");
    expect(say(loop)).toBe("Only your yes is missing on a three-way trade that gets you Ho-Oh V for your Jolteon.");
    expect(say(called, live({ left: 45 }))).toBe("The only card here for “lugia” is on last call at Vendor 2, booth B07. The doors close in 45 minutes.");
    expect(say(stop(21))).toBe("Nothing is urgent. Your next booth is D21, Vendor 21: the Snorlax.");
  });
  it("claims a distance only from a booth they told us they are at", () => {
    const f = hold({ at: booth(1, "A12", { walk: 2, steps: 120 }) });
    expect(whatNow([f], live()).suggestions[0].text).not.toMatch(/steps/);
    expect(whatNow([f], live({ here: "A12" })).suggestions[0].text).toContain("You are standing there.");
  });
  it("copes with a vendor who gave no booth and a time that gave none", () => {
    const { text, action } = whatNow([hold({ at: booth(1, ""), eta: "", window: null })], live()).suggestions[0];
    expect(text).toBe("Vendor 1 is holding your Gengar.");
    expect(action).toBe("Go to Vendor 1");
  });
  it("does not read a time out hours before, and says so when it has long gone", () => {
    expect(whatNow([hold()], live({ now: at(8) })).suggestions[0].text).not.toMatch(/8:00/);
    expect(whatNow([hold()], live({ now: at(16) })).suggestions[0].text).toMatch(/4:00 PM. Go now, or tell them you are late/);
  });
  it("never says a number of people that would give away who", () => {
    const { text } = whatNow([{ ...loop, yes: 1 } as Fact], live()).suggestions[0];
    expect(text).toBe("A three-way trade would get you Ho-Oh V for your Jolteon. It needs your answer.");
  });
});

describe("what comes first", () => {
  it("rises as the time to spare runs out, and takes the walk off it", () => {
    expect(pressure(null, 0)).toBe(0.35);
    expect(pressure(500, 0)).toBeCloseTo(0.35);
    expect(pressure(60, 0)).toBeGreaterThan(pressure(90, 0));
    expect(pressure(20, 10)).toBe(1);
    expect(pressure(20, 0)).toBeLessThan(1);
    expect(pressure(-30, 0)).toBe(1);
  });
  it("puts what is lost by waiting before what is not", () => {
    expect(keys([stop(3), called, loop, hold()])).toEqual(["hold:1", "loop:7", "called:9", "stop:3"]);
  });
  it("changes with the clock: a hold hours away gives way to a last call when the doors are closing", () => {
    const later = hold({ window: { from: null, to: at(18) }, eta: "by 6pm" });
    expect(keys([later, called], live({ now: at(10), left: null }))[0]).toBe("hold:1");
    const [first] = whatNow([hold({ confirmed: false }), called], live({ left: 20 })).suggestions;
    expect(first).toMatchObject({ key: "called:9", level: 2 });
  });
  it("cares more for what they asked for than for what they once looked at", () => {
    const looked: Fact = { ...called, card: 8, tie: "looked", only: false, at: booth(5, "E1") } as Fact;
    const saved: Fact = { ...looked, card: 10, tie: "saved", at: booth(6, "E2") } as Fact;
    expect(keys([looked, saved])).toEqual(["called:10", "called:8"]);
  });
  it("prefers the nearer of two equals, and a table with somebody at it", () => {
    const near = { ...called, card: 20, at: booth(20, "A1", { walk: 1 }) } as Fact, far = { ...called, card: 10, at: booth(10, "F9", { walk: 9 }) } as Fact;
    expect(keys([far, near])).toEqual(["called:20", "called:10"]);
    const empty = { ...called, card: 30, at: booth(30, "A1", { walk: 1, back: "2:15" }) } as Fact;
    expect(keys([empty, far])).toEqual(["called:10", "called:30"]);
    expect(whatNow([empty], live()).suggestions[0].text).toContain("Nobody is at the table until about 2:15.");
  });
  it("explains itself: the score is its parts multiplied", () => {
    const [s] = whatNow([hold()], live({ left: 40 })).suggestions;
    const w = s.weight;
    expect(s.score).toBeCloseTo(w.loss * w.pressure * w.sure * w.near * w.care, 5);
    for (const part of Object.values(w)) { expect(part).toBeGreaterThan(0); expect(part).toBeLessThanOrEqual(1); }
  });
  it("gives the same answer whatever order the facts come in", () => {
    const facts = [stop(3), stop(4), called, loop, hold(), { ...called, card: 3, at: booth(9, "Z1") } as Fact];
    const want = keys(facts);
    for (let i = 0; i < facts.length; i++) expect(keys([...facts.slice(i), ...facts.slice(0, i)].reverse())).toEqual(want);
  });
});

it("a turn at a table: the way there, or their number for whoever stands there", () => {
  const turn = (there: boolean) => whatNow([{ kind: "turn", id: 3, called: true, there, table: 9, title: "It is your turn at C3", text: "Number 1.", href: "/shows/x/vendors/9" }], live()).suggestions[0];
  expect(turn(true)).toMatchObject({ key: "turn:3:now", text: "It is your turn at C3. Number 1.", action: "See my number", href: "/shows/x/vendors/9#number" });
  expect(turn(false).action).toBe("Show me the way");
});

describe("nobody shouts twice", () => {
  it("speaks once for a booth, a card and a trade", () => {
    const deal: Fact = { kind: "deal", trade: 5, cards: [40], give: "Umbreon", get: "Magikarp", at: booth(4, "B1"), eta: "", window: null, more: 0 };
    expect(keys([hold(), { ...called, at: booth(1, "A12") } as Fact, stop(1)])).toEqual(["hold:1"]);
    expect(keys([deal, { kind: "trade", id: 5, thread: 1, who: "X", get: "a", give: "b" }])).toHaveLength(1);
    expect(keys([{ kind: "seen", request: 3, name: "Gengar" }, { kind: "look", request: 3, name: "Gengar", at: booth(8, "C1"), left: 9 }])).toHaveLength(1);
  });
  it("keeps to a handful", () => {
    expect(keys(Array.from({ length: 30 }, (_, i) => stop(i + 1, i)))).toHaveLength(MAX_SUGGESTIONS);
  });
});

describe("not now", () => {
  it("moves on to the next, and does not come back with the same booth in other words", () => {
    const facts = [hold(), stop(1), stop(3)];
    const level = whatNow(facts, live()).suggestions[0].level;
    expect(keys(facts, live(), [{ key: "hold:1", level, ago: 5 }])).toEqual(["stop:3"]);
    expect(whatNow(facts, live(), [{ key: "hold:1", level, ago: 5 }]).passed).toBe(1);
  });
  it("comes back after an hour, or sooner when it becomes pressing", () => {
    const facts = [hold({ window: { from: null, to: at(18) }, eta: "by 6pm" })];
    const passed = [{ key: "hold:1", level: 1, ago: 5 }];
    expect(keys(facts, live({ now: at(14) }), passed)).toEqual([]);
    expect(keys(facts, live({ now: at(17, 55) }), passed)).toEqual(["hold:1"]);
    expect(keys(facts, live({ now: at(14) }), [{ ...passed[0], ago: PASS_MINUTES }])).toEqual(["hold:1"]);
    expect(keys(facts, live({ now: at(17, 55) }), [{ ...passed[0], level: 2 }])).toEqual([]);
  });
  it("leaves nothing when everything was put off", () => {
    expect(whatNow([stop(1)], live(), [{ key: "stop:1", level: 0, ago: 0 }])).toEqual({ suggestions: [], passed: 1 });
    expect(whatNow([], live())).toEqual({ suggestions: [], passed: 0 });
  });
});
