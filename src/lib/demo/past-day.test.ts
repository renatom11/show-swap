import { afterEach, expect, it, vi } from "vitest";
import { getDay, getShowBySlug } from "@/lib/data";
import { dayWords } from "@/lib/day/words";
import { getDb } from "@/lib/db";
import { freshDb } from "@/lib/data/testkit";
import { rollDemoShows, seedDemo } from "./seed";

afterEach(() => vi.useRealTimers());

it("the demo's past show has a day to look back on, and it moves along with the demo", () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T17:00:00Z") });
  freshDb();
  seedDemo(() => "a-demo-password");
  const id = (who: string) => getDb().prepare("SELECT id FROM users WHERE email = ?").pluck().get(`${who}@showswap.test`) as number;
  const told = () => {
    const show = getShowBySlug("flint-card-show")!;
    return [["fan", "walk"], ["sam", "walk"], ["vintage", "table"]].map(([who, side]) => dayWords(getDay(id(who), show.id, { side: side as "walk" | "table", day: "" }, new Date().toISOString())!.facts));
  };
  const before = told();
  expect(before.map((w) => w.headline)).toEqual(["It took three people to bring the Suicune home.", "Came for one card and stood in front of it.", "9 people came to see the Espeon."]);
  expect(before[0].lines[0]).toBe("Base Set: 59 before the doors opened, 61 after.");
  vi.setSystemTime(new Date("2027-01-10T17:00:00Z"));
  rollDemoShows();
  expect(getShowBySlug("flint-card-show")!.starts_on).toBe("2026-12-28");
  expect(told()).toEqual(before);
});
