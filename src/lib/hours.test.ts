import { describe, expect, it } from "vitest";
import { hoursField, hoursText, readHoursField, shortTime, spanText } from "./hours";

describe("door times as text", () => {
  it("reads what the form sends", () => {
    const days = [{ opens: 600, closes: 1020 }, { opens: null, closes: 960 }];
    expect(hoursField(days)).toBe("10:00-17:00,-16:00");
    expect(readHoursField("10:00-17:00,-16:00")).toEqual({ days });
    expect(readHoursField("")).toEqual({ days: [] });
    expect(readHoursField("10:00-09:00").error).toContain("close after they open");
    expect(readHoursField("25:00-").error).toContain("real times");
  });
  it("writes them the way people say them", () => {
    expect(hoursText({ opens: 600, closes: 990 })).toBe("10 AM to 4:30 PM");
    expect(hoursText({ opens: null, closes: null })).toBe("");
    expect(shortTime(0)).toBe("12 AM");
    expect([spanText(0), spanText(1), spanText(35), spanText(60), spanText(81)]).toEqual(["1 minute", "1 minute", "35 minutes", "1 hour", "1 hour 21 minutes"]);
  });
});
