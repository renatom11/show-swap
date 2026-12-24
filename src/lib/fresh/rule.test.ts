import { describe, expect, it } from "vitest";
import { whyBack, newSince } from "./words";
import { cameLater } from "./rule";

const T = (time: string, day = 16) => (time ? `2027-01-${String(day).padStart(2, "0")}T${time}:00.000Z` : "");
/** [how many, when, minutes between them] */
const lot = (...loads: [number, string, number?, number?][]) => {
  let id = 0;
  return loads.flatMap(([n, time, step = 0, day = 16]) => Array.from({ length: n }, (_, i) => ({ id: ++id, added_at: time ? new Date(Date.parse(T(time, day)) + i * step * 60_000).toISOString() : "" })));
};
const ids = (cards: ReturnType<typeof lot>) => cameLater(cards).map((c) => c[0]);

describe("what is new in a case", () => {
  it("is what came after it had been set up, in one, a few or a stack", () => {
    expect(ids(lot([3, "08:00"], [1, "13:00"]))).toEqual([4]);
    expect(ids(lot([300, "08:00"], [40, "14:00"]))).toHaveLength(40);
    expect(ids(lot([3, "08:00"], [12, "14:00"]))).toHaveLength(12);
    expect(ids([])).toEqual([]);
  });
  it("is nothing of a case that is still being filled, however late", () => {
    // Everything at 10:30, and somebody who adds a card every few minutes until one.
    expect(ids(lot([200, "10:30"]))).toEqual([]);
    expect(ids(lot([100, "10:30", 2]))).toEqual([]);
    // Another box an hour later.
    expect(ids(lot([50, "10:30"], [5, "12:00"]))).toEqual([]);
    expect(ids(lot([50, "10:30"], [5, "12:31"]))).toHaveLength(5);
  });
  it("is not the real load after a few cards the day before, nor what follows it at once", () => {
    expect(ids(lot([5, "20:00", 0, 15], [200, "10:30"], [6, "11:30"], [2, "13:00"]))).toEqual([212, 213]);
    expect(ids(lot([5, ""], [13, "10:30"]))).toEqual([]);
  });
  it("gives when the load began, for the doors to decide", () => {
    const [a, b] = cameLater(lot([20, ""], [2, "08:55", 9]));
    expect([a[1] - a[2], b[1] - b[2]]).toEqual([0, 9 * 60_000]);
  });
  it("forgets what is older than a show", () => {
    expect(ids(lot([20, "08:00", 0, 1], [1, "14:00", 0, 1], [1, "14:00", 0, 16]))).toEqual([22]);
  });
});

it("says why the walk goes back, with the right number", () => {
  expect(whyBack({ when: "at 10:40 AM", cards: [1] }, ["Lugia"])).toBe("You were here at 10:40 AM. Lugia came in after that.");
  expect(whyBack({ when: "at 10:40 AM", cards: [1, 2, 3, 4, 5, 6] }, ["Lugia"])).toBe("You were here at 10:40 AM. Since then: 6 new cards, one of them for you (Lugia).");
  expect(whyBack({ when: "yesterday", cards: [1, 2] }, ["Lugia", "Mew"])).toBe("You were here yesterday. Since then: 2 new cards, all for you (Lugia and Mew).");
  expect(newSince({ when: "on Saturday", cards: [1] })).toBe("1 new card since you were here on Saturday");
});
