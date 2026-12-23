import { describe, expect, it } from "vitest";
import { cardTitle, formatDateRange, formatMoney, isValidTimeZone, showPhase, showToday, todayIso } from "@/lib/format";
import { showPhase as componentShowPhase } from "@/components/format";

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
  it("showPhase judges today in the show's own time zone", () => {
    const la = { starts_on: "2026-12-23", ends_on: "2026-12-24", timezone: "America/Los_Angeles" };
    const ny = { ...la, timezone: "America/New_York" };
    const lastAfternoon = new Date("2026-12-25T00:30:00Z"); // 4:30 pm Pacific on Dec 24, already Dec 25 in UTC
    expect(todayIso(lastAfternoon, "UTC")).toBe("2026-12-25");
    expect(showToday("America/Los_Angeles", lastAfternoon)).toBe("2026-12-24");
    expect(showPhase(la, lastAfternoon)).toBe("live");
    expect(showPhase(la, lastAfternoon.toISOString())).toBe("live");
    expect(showPhase(la, new Date("2026-12-25T07:59:00Z"))).toBe("live"); // 11:59 pm Pacific
    expect(showPhase(la, new Date("2026-12-25T08:00:00Z"))).toBe("past"); // midnight Pacific
    expect(showPhase(ny, new Date("2026-12-25T04:59:00Z"))).toBe("live");
    expect(showPhase(ny, new Date("2026-12-25T05:30:00Z"))).toBe("past"); // 12:30 am Eastern, still live out west
    expect(showPhase(la, new Date("2026-12-25T05:30:00Z"))).toBe("live");
    expect(showPhase(la, new Date("2026-12-23T07:30:00Z"))).toBe("upcoming"); // 11:30 pm Pacific the night before
    // No zone on the object: Eastern. A bad zone falls back instead of throwing.
    expect(showPhase({ starts_on: "2026-12-23", ends_on: "2026-12-24" }, new Date("2026-12-25T04:59:00Z"))).toBe("live");
    expect(showPhase({ ...la, timezone: "Mars/Olympus" }, new Date("2026-12-25T05:30:00Z"))).toBe("past");
    // The component helper is the same rule.
    expect(componentShowPhase(la.starts_on, la.ends_on, lastAfternoon.toISOString(), la.timezone)).toBe("live");
    expect(componentShowPhase(la.starts_on, la.ends_on, "2026-12-25")).toBe("past");
  });
  it("isValidTimeZone", () => {
    expect(isValidTimeZone("America/Los_Angeles")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone("+05:00")).toBe(false);
    expect(isValidTimeZone(null)).toBe(false);
  });
  it("cardTitle", () => {
    expect(cardTitle({ name: "Luka Doncic", year: 2018, set_name: "Prizm", card_number: "280", variant: "Silver", grader: "PSA", grade: "10" }))
      .toBe("2018 Prizm Luka Doncic #280 Silver PSA 10");
    expect(cardTitle({ name: "Pikachu", year: null, set_name: "", card_number: "#58", variant: "", grader: "", grade: "" })).toBe("Pikachu #58");
    expect(cardTitle({ name: "Mew" })).toBe("Mew");
  });
});
