import { describe, expect, it } from "vitest";
import { cardTable, shopOf, stopAt, tableIn, tablesOf } from "./booths";

describe("which tables a booth field names", () => {
  it.each([
    ["E01, E02, E03", ["E01", "E02", "E03"]], ["B14 & 15", ["B14", "B15"]], ["B14-B16", ["B14", "B15", "B16"]], ["Tables 12 and 13", ["12", "13"]], ["12/13", ["12", "13"]], ["e01 / e02", ["E01", "E02"]],
  ])("%s", (booth, want) => expect(tablesOf(booth)).toEqual(want));
  it("one table, or anything that is not surely several, is none of this", () => {
    for (const b of ["", "TBA", "A3", "Booth 12", "3/14", "12A", "Hall B", "Hall B, by the door", "E01, E01", "14-16", "Row 3 table 5"]) expect(tablesOf(b), b).toEqual([]);
    for (const b of ["", "TBA", "A3", "Hall B, by the door", "3/14"]) expect(cardTable(b), b).toBe(b);
  });
  it("a card whose table was not said reads as a question", () => {
    expect(cardTable("E01, E02, E03")).toBe("E01, E02 or E03, ask there");
    expect(cardTable("E02")).toBe("E02");
    expect([tableIn("E01, E02", "e02"), tableIn("E01, E02", "E04"), tableIn("E01", "E01")]).toEqual(["E02", "", ""]);
  });
  it("a stop at a table leads back to its shop", () => {
    expect([stopAt(7, ""), shopOf(stopAt(7, "")), shopOf(stopAt(7, "E02"))]).toEqual([7, 7, 7]);
    expect(stopAt(7, "E02")).not.toBe(stopAt(7, "E03"));
    expect(Number.isSafeInteger(stopAt(2 ** 31, "E02"))).toBe(true);
  });
});
