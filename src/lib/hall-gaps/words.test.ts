import { describe, expect, it } from "vitest";
import { gapLines, gapTitle, hallShare, step, tablesLine, whyLines, type GapCount } from "./words";

const gap = (over: Partial<GapCount> = {}): GapCount => ({ kind: "pokemon:old", form: "", coming: 0, asked: 0, before: 0, tables: 0, ...over });

describe("what the organizer reads", () => {
  it("counts people in steps, from three up", () => {
    expect([0, 2, 3, 4, 5, 9, 14, 15, 5000].map(step)).toEqual([0, 0, 3, 3, 5, 5, 10, 15, 1000]);
  });
  it("names a kind of card, graded or not", () => {
    expect([gapTitle(gap()), gapTitle(gap({ form: "slab" })), gapTitle(gap({ kind: "sport:old", form: "raw" })), gapTitle(gap({ kind: "hockey" }))])
      .toEqual(["Pokémon cards from 1999 to 2003", "Graded Pokémon cards from 1999 to 2003", "Ungraded sports cards from before 1980", "Hockey cards"]);
  });
  it("tells the larger of two crowds that may be the same people, and never adds them up", () => {
    expect(gapLines(gap({ coming: 5, asked: 3 }), "upcoming", "")).toEqual(["At least five people who are coming want cards like these, and no table has listed the ones they want."]);
    expect(gapLines(gap({ coming: 3, asked: 15, before: 3 }), "upcoming", "Flint Card Show")).toEqual([
      "At least 15 people searched this show for cards like these and did not find what they were after.", "At Flint Card Show, at least three people searched for some and did not find them.",
    ]);
  });
  it("says that a gap may be a table that is not on ShowSwap, and never that nobody has it", () => {
    expect(hallShare({ joined: 12, tables: 200 }, "upcoming")).toBe("12 of about 200 tables have cards on ShowSwap, so a gap below may be on one of the others.");
    expect(hallShare({ joined: 1, tables: 0 }, "upcoming")).toBe("1 table has cards on ShowSwap. If your hall has more tables than that, a gap below may be on one of the others.");
    expect(hallShare({ joined: 0, tables: 0 }, "past")).toMatch(/^No table had cards on ShowSwap\./);
    expect(hallShare({ joined: 9, tables: 9 }, "live")).toBe("Every table has cards on ShowSwap, though maybe not all of their cards.");
    expect([0, 1, 4].map((tables) => tablesLine({ tables }, "upcoming"))).toEqual(["No table has listed any of this kind yet.", "One table lists others of this kind.", "Four tables list others of this kind."]);
  });
});

it("tells a vendor who wants what, and where they showed it", () => {
  const why = { kind: "hockey", form: "", people: 10, from: "coming", before: "", cards: 1200, seen: "Flint Card Show" } as const;
  expect(whyLines(why, "Big Show")).toEqual(["At least ten people coming to Big Show want hockey cards, and no table there has listed the ones they want.", "You showed 1,200 cards of that kind at Flint Card Show."]);
  expect(whyLines({ ...why, from: "before", before: "Small Show" }, "Big Show")[0]).toBe("At least ten people searched for hockey cards at Small Show, the show before it, and did not find what they were after.");
});
