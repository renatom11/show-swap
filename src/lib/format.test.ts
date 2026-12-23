import { describe, expect, it } from "vitest";
import { cardTitle, formatDateRange, formatMoney, showPhase } from "@/lib/format";

describe("format", () => {
  it("formatMoney", () => {
    expect(formatMoney(null)).toBe("Ask");
    expect(formatMoney(125_000)).toBe("$1,250");
    expect(formatMoney(1_250)).toBe("$12.50");
    expect(formatMoney(0)).toBe("$0");
  });
  it("formatDateRange", () => {
    expect(formatDateRange("2026-12-23", "2026-12-23")).toBe("Dec 23, 2026");
    expect(formatDateRange("2026-12-23", "2026-12-24")).toBe("Dec 23–24, 2026");
    expect(formatDateRange("2026-11-30", "2026-12-01")).toBe("Nov 30 – Dec 1, 2026");
    expect(formatDateRange("2026-12-31", "2027-01-01")).toBe("Dec 31, 2026 – Jan 1, 2027");
  });
  it("showPhase", () => {
    const show = { starts_on: "2026-12-23", ends_on: "2026-12-24" };
    expect(showPhase(show, "2026-12-22")).toBe("upcoming");
    expect(showPhase(show, "2026-12-23")).toBe("live");
    expect(showPhase(show, "2026-12-24")).toBe("live");
    expect(showPhase(show, "2026-12-25")).toBe("past");
  });
  it("cardTitle", () => {
    expect(cardTitle({ name: "Luka Doncic", year: 2018, set_name: "Prizm", card_number: "280", variant: "Silver", grader: "PSA", grade: "10" }))
      .toBe("2018 Prizm Luka Doncic #280 Silver PSA 10");
    expect(cardTitle({ name: "Pikachu", year: null, set_name: "", card_number: "#58", variant: "", grader: "", grade: "" })).toBe("Pikachu #58");
    expect(cardTitle({ name: "Mew" })).toBe("Mew");
  });
});
