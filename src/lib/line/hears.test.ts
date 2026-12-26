import { expect, it } from "vitest";
import { afterFree, cameSays, lineAtOpen, lineNews } from "./hears";
import type { TableLine } from "./words";

const line = (o: Partial<TableLine> = {}): TableLine => ({ waiting: 0, next: 0, card: "", called: [], missed: null, quiet: 0, off: "", feet: [], undo: false, ...o });
const c = (n: number, unheard = false) => ({ n, until: "1:07", coming: false, card: "", ...(unheard && { unheard: true as const }) });

it("says who is to be called out once the server has answered, and in the right way for each", () => {
  const tap = { n: 2, had: [1] };
  expect(afterFree(line({ waiting: 1, next: 2, called: [c(1)] }), tap, {})).toBeNull();
  expect(afterFree(line({ called: [c(1), c(2)] }), tap, {})).toEqual({ n: 2, text: "Say: Number two?" });
  expect(afterFree(line({ called: [c(2)], feet: [2] }), tap, {})!.text).toBe("Say: Number two? They have no phone, so they only hear you.");
  expect(afterFree(line({ called: [c(2, true)] }), tap, {})!.text).toBe("Number 2 can’t hear you call. Look for a phone that shows 2. Wave, do not call.");
  // 2 gave the number up a moment before.
  expect(afterFree(line({ called: [c(1), c(3)] }), tap, { answered: true })).toEqual({ n: 3, text: "Say: Number three?" });
});
it("does not say it twice when the answer took long, but takes a wrong call back", () => {
  const tap = { n: 2, had: [], said: true };
  expect(afterFree(line({ called: [c(2)] }), tap, {})).toEqual({ n: 2, text: "" });
  expect(afterFree(line({ called: [c(2, true)] }), tap, {})!.text).toContain("Wave, do not call.");
  expect(afterFree(line({ called: [c(3)] }), tap, {})!.text).toBe("Say: Number three?");
});
it("says that nobody was called, and leaves what went wrong to its alert", () => {
  expect(afterFree(line({ waiting: 1, next: 4 }), { n: 2, had: [] }, { answered: true })!.text).toBe("Nobody was called. Number 4 is waiting.");
  expect(afterFree(null, { n: 2, had: [] }, { answered: true })!.text).toBe("Nobody was called. Nobody waits any more.");
  expect(afterFree(line({ waiting: 1, next: 2 }), { n: 2, had: [] }, { refused: true })).toEqual({ n: 0, text: "" });
});
it("says what comes by itself: new numbers, a place that has run out, a call from the other phone", () => {
  const was = line({ waiting: 1, next: 4, last: 4 });
  expect(lineNews(null, line({ waiting: 1, next: 5, last: 5 }))).toBe("Number 5 is waiting at your table.");
  expect(lineNews(was, line({ waiting: 2, next: 4, last: 5 }))).toBe("Number 5 is waiting at your table.");
  expect(lineNews(was, line({ waiting: 3, next: 4, last: 6 }))).toBe("Numbers 5 and 6 are waiting at your table.");
  expect(lineNews(was, line({ waiting: 4, next: 4, last: 7 }))).toBe("Numbers 5 to 7 are waiting at your table.");
  // Given at the table, given up, nothing new.
  expect([lineNews(was, line({ waiting: 2, next: 4, last: 5, feet: [5] })), lineNews(was, line({ last: 4 })), lineNews(was, was), lineNews(was, null)]).toEqual(["", "", "", ""]);
  expect(lineNews(line({ called: [c(3)], waiting: 1, next: 4, last: 4 }), line({ called: [c(4)], missed: { n: 3, left: false }, last: 4 }))).toBe("Number 3 did not come. Say: Number four?");
  expect(lineNews(was, line({ called: [c(4)], last: 4 }))).toBe("Number 4 was called.");
  expect(lineNews(was, line({ called: [c(4)], last: 4 }), 4)).toBe("");
});
it("says what comes after “Number 2 is here”", () => {
  expect([cameSays(2, 1, 3, [4]), cameSays(2, 2, 3, []), cameSays(2, 0, 0, [1]), cameSays(2, 0, 0, [])]).toEqual([
    "Number 2 is here. Number 3 is waiting.", "Number 2 is here. 2 people are waiting. Next: number 3.", "Number 2 is here. Number 1 was called and is not here yet.", "Number 2 is here. Nobody else is waiting."]);
});
it("says who still waits after “Give numbers again”", () => {
  const was = line({ off: "vendor", last: 11 });
  expect(lineNews(was, line({ waiting: 1, next: 11, last: 11 }))).toBe("Number 11 is still waiting.");
  expect(lineNews(was, line({ waiting: 2, next: 11, last: 12, called: [c(10)] }))).toBe("Number 10 was called and is not here yet. 2 people are still waiting. Next: number 11.");
  expect(lineNews(was, line({ last: 11 }))).toBe("");
});
it("a page that is opened says what came since something was last said", () => {
  const was = { last: 11, off: "" as const, missed: null, called: [] };
  expect(lineAtOpen(was, line({ waiting: 1, next: 11, last: 11 }))).toBe("");
  expect(lineAtOpen(was, line({ waiting: 2, next: 11, last: 12 }))).toBe("Number 12 is waiting at your table.");
  expect(lineAtOpen(was, line({ waiting: 3, next: 12, last: 14 }))).toBe("3 people are waiting at your table.");
  // 13 came and went, and 12 is the one who stands there.
  expect(lineAtOpen(was, line({ waiting: 1, next: 12, last: 13 }))).toBe("Number 12 is waiting at your table.");
  expect(lineAtOpen(was, line({ waiting: 1, next: 12, last: 12, feet: [12] }))).toBe("");
  expect(lineAtOpen({ ...was, off: "vendor" }, line({ waiting: 1, next: 11, last: 11 }))).toBe("Number 11 is still waiting.");
  // This tab has said nothing today.
  expect([lineAtOpen(null, line({ waiting: 3, next: 4, last: 6 })), lineAtOpen(null, line({ last: 6 })), lineAtOpen(null, null)]).toEqual(["3 people are waiting at your table.", "", ""]);
});
