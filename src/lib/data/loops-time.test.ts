import { beforeEach, describe, expect, it } from "vitest";
import { createShow, setShowHours } from "./index";
import { meetingTime } from "./loops";
import { freshDb, makeUser } from "./testkit";

beforeEach(freshDb);

const [FRI, SAT] = ["2027-03-05", "2027-03-06"];
const at = (day: string, time: string) => new Date(`${day}T${time}:00Z`);
function make(...days: [number, number][]) {
  const org = makeUser("Org");
  const show = createShow(org.id, { name: "S", starts_on: FRI, ends_on: SAT, timezone: "UTC" });
  if (days.length) setShowHours(org.id, show.id, days.map(([o, c]) => ({ opens: o * 60, closes: c * 60 })));
  return show;
}
const when = (show: Parameters<typeof meetingTime>[0], day: string, time: string) => {
  const m = meetingTime(show, at(day, time));
  return `${m.day === FRI ? "Fri" : "Sat"} ${Math.floor(m.minute / 60)}:${String(m.minute % 60).padStart(2, "0")}`;
};

describe("when a trade loop meets", () => {
  it("follows an evening show's doors", () => {
    const show = make([15, 21], [9, 14]);
    expect(when(show, "2027-03-01", "12:00")).toBe("Fri 16:00");
    expect(when(show, FRI, "11:00")).toBe("Fri 15:15");
    expect(when(show, FRI, "17:02")).toBe("Fri 17:45");
    expect(when(show, FRI, "20:10")).toBe("Fri 20:30");
    expect(when(show, FRI, "20:40")).toBe("Sat 10:00");
    expect(when(show, SAT, "13:50")).toBe("Sat 13:55");
  });
  it("without door times keeps to the usual hours", () => {
    const show = make();
    expect(when(show, "2027-03-01", "12:00")).toBe("Fri 11:00");
    expect(when(show, FRI, "08:00")).toBe("Fri 10:00");
    expect(when(show, FRI, "12:01")).toBe("Fri 12:45");
    expect(when(show, FRI, "16:45")).toBe("Sat 11:00");
    expect(when(show, SAT, "16:45")).toBe("Sat 17:00");
  });
  it("never meets before the doors open or after they close", () => {
    const show = make([9, 10], [9, 10]);
    for (let m = 0; m < 24 * 60; m += 7) {
      const got = meetingTime(show, new Date(at(FRI, "00:00").getTime() + m * 60_000));
      expect(got.minute).toBeGreaterThanOrEqual(540);
      expect(got.minute).toBeLessThan(600);
    }
  });
});
