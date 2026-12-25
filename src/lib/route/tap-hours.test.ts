import { describe, expect, it } from "vitest";
import { parseEta } from "./eta";
import { afterClosing, tapHours, tapWords } from "./tap-hours";

const show = { starts_on: "2027-01-09", ends_on: "2027-01-10" }, doors = [{ opens: 600, closes: 1020 }, { opens: 570, closes: 960 }];
describe("hours to tap", () => {
  it("are those of the show's days, and on the day only what is still to come", () => {
    const live = tapHours(show, doors, "2027-01-09", 13 * 60 + 20)!;
    expect(live.days.map((d) => [d.word, d.hours.map((h) => h / 60)])).toEqual([["Today", [14, 15, 16]], ["Sunday", [10, 11, 12, 13, 14, 15]]]);
    expect(tapWords(live.days[0], 900)).toBe("Today, 3:00 PM");
    expect(tapHours(show, doors, "2027-01-09", 1020)!.days.map((d) => d.word)).toEqual(["Sunday"]);
    expect(tapHours(show, doors, "2026-12-25", 0)!.days.map((d) => d.word)).toEqual(["Saturday", "Sunday"]);
  });
  it("are not made up without door times, and not offered when it is over", () => {
    expect(tapHours(show, [{ opens: null, closes: null }, { opens: 600, closes: null }], "2027-01-09", 0)).toBeNull();
    expect(tapHours(show, doors, "2027-01-10", 960)).toBeNull();
  });
  it("write words that the walk reads as that very time", () => {
    for (const today of ["2027-01-09", "2026-12-25"]) {
      const t = tapHours(show, doors, today, 600)!;
      for (const d of t.days) for (const h of d.hours) expect(parseEta(tapWords(d, h), t), `${d.word} ${h}`).toEqual({ day: d.day, window: { from: h - 15, to: h + 15 } });
    }
  });
  it("say when the doors have closed by then", () => {
    const t = tapHours(show, doors, "2027-01-09", 700)!;
    expect(["today 6pm", "Today at 5pm", "tomorrow 4:30pm", "Sunday after 5pm", "8pm"].map((x) => afterClosing(x, t)?.word)).toEqual(["Today", "Today", "Sunday", "Sunday", "Today"]);
    expect(["", "In 20 minutes", "today 4pm", "Sunday around 2", "by 5pm today", "when I can"].map((x) => afterClosing(x, t))).toEqual([null, null, null, null, null, null]);
  });
});
