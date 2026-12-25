import { describe, expect, it } from "vitest";
import { aboutTime, forecast, withLine, type Due } from "./away";

const at = (h: number, m = 0) => h * 60 + m;
const line = (dues: Due[], now = at(13, 50)) => forecast(dues, now, 60).line;

describe("when to go", () => {
  it("says it is quiet, and for how long", () => {
    expect(line([])).toBe("Good time: nobody is due for the next hour.");
    expect(line([{ minute: at(14, 32) }])).toBe("Good time: nobody is due for 40 minutes.");
    expect(forecast([{ minute: at(14, 32) }], at(13, 50), 60).good).toBe(true);
  });
  it("names who has an agreement, counts who is walking, and says when it is clear", () => {
    const f = forecast([{ minute: at(14), name: "Casey", what: "the Gengar" }, { minute: at(14) }, { minute: at(14) }], at(13, 51), 60);
    expect(f.line).toBe("Casey is due at 2:00 for the Gengar, and two people’s routes reach you in about 10 minutes. 2:15 looks clear.");
    expect(f.good).toBe(false);
    expect(f.options).toEqual([
      { minutes: 5, clear: true, cost: "nobody due" },
      { minutes: 15, clear: false, cost: "Casey + 2" },
      { minutes: 30, clear: false, cost: "Casey + 2" },
      { minutes: 45, clear: false, cost: "Casey + 2" },
    ]);
  });
  it("does not say three are at the door when one is", () => {
    expect(line([{ minute: at(13, 52) }, { minute: at(14) }, { minute: at(14, 1) }])).toBe("One person’s route reaches you any minute, and two more in about 10 minutes. 2:20 looks clear.");
  });
  it("copes with one walker, somebody late, and no gap at all", () => {
    expect(line([{ minute: at(13, 52) }])).toBe("One person’s route reaches you any minute. 2:10 looks clear.");
    expect(line([{ minute: at(13, 45), name: "Casey", what: "the Gengar" }])).toBe("Casey is due any minute for the Gengar. 2:05 looks clear.");
    expect(line([{ minute: at(14, 5) }])).toBe("You have about 15 minutes. One person’s route reaches you in about 15 minutes.");
    expect(line(Array.from({ length: 7 }, (_, i) => ({ minute: at(13, 52) + i * 9 })))).toContain("The next hour is busy, so a short one is best.");
    // Long gone, and far away.
    expect(line([{ minute: at(13, 30) }, { minute: at(16) }])).toBe("Good time: nobody is due for the next hour.");
  });
  it("offers only what still fits", () => {
    expect(forecast([], at(13), 29).options.map((o) => o.minutes)).toEqual([5, 15]);
  });
  it("rounds the time people are told up", () => {
    expect([at(14, 11), at(14, 15), at(12, 58), at(0, 2)].map(aboutTime)).toEqual(["2:15", "2:15", "1:00", "12:05"]);
  });
});

describe("when to go, with people in the line", () => {
  const f = (dues: Due[], waiting: number, called = 0) => withLine(forecast(dues, at(13, 50), 60), { waiting, called });
  it("is never a good time, and says how many wait", () => {
    expect(f([], 2)).toMatchObject({ good: false, line: "Two people are waiting at your table.", options: [5, 15, 30, 45].map((minutes) => ({ minutes, clear: false, cost: "2 waiting" })) });
    expect(f([], 0, 1).line).toBe("One person was called and should be here soon.");
    const due = f([{ minute: at(14), name: "Casey" }], 1);
    expect(due.line).toBe("One person is waiting at your table. Casey is due at 2:00.");
    expect(due.options.map((o) => o.cost)).toEqual(["1 waiting", "1 waiting, Casey", "1 waiting, Casey", "1 waiting, Casey"]);
    for (const g of [f([], 2), f([{ minute: at(14, 32) }], 1), f([{ minute: at(14, 5) }], 3), due]) expect(JSON.stringify([g.line, g.options])).not.toMatch(/Good time|nobody|You have/);
  });
  it("changes nothing while nobody waits", () => { expect(f([], 0).line).toMatch(/^Good time/); });
});
