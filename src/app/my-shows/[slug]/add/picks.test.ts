import { describe, expect, it } from "vitest";
import { picksIn, picksText, readPicks, without } from "./picks";

const here = (p: string, view: string, total: number, shown: number[]) => { const r = picksIn(readPicks(p), view, total, shown); return [r.all, [...r.picked]]; };

describe("ticks on the way into the case", () => {
  it("are there again, for the cards that still are", () => {
    const kept = picksText({ on: [3, 5, 9] });
    expect(here(kept, "||false", 4, [3, 4, 5, 6])).toEqual([false, [3, 5]]);
    // 5 was sold or is in the case: the page does not show it, and it is not ticked.
    expect(here(kept, "||false", 3, [3, 4, 6])).toEqual([false, [3]]);
  });
  it("are over once they were added, and what was ticked in another search stays", () => {
    expect(without({ on: [3, 5, 9] }, [3, 5])).toEqual({ on: [9] });
    expect(without({ on: [], all: { view: "||false", total: 4, except: [6] } }, "all")).toEqual({ on: [] });
    expect(picksText({ on: [] })).toBe("");
  });
  it("“Select all” is of one search, and only of the cards that were there then", () => {
    const kept = picksText({ on: [], all: { view: "mew||false", total: 40, except: [6] } });
    expect(here(kept, "mew||false", 40, [6, 7])).toEqual([true, [6]]);
    expect(here(kept, "mew||false", 41, [6, 7])).toEqual([false, []]);
    expect(here(kept, "||false", 40, [6, 7])).toEqual([false, []]);
  });
  it("reads nothing out of nonsense", () => {
    for (const t of ["", "null", "{", "[]", '{"on":"x","all":3}', '{"on":[-1,"2",1.5]}']) expect(readPicks(t), t).toEqual({ on: [] });
  });
});
