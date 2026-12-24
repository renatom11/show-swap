import { afterEach, expect, it, vi } from "vitest";
import { closeCalls, getRegistration, getShowBySlug, gotAway } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb } from "@/lib/data/testkit";
import { rollDemoShows, seedDemo } from "./seed";

afterEach(() => vi.useRealTimers());

it("the demo has cards that got away, late in the evening too, and they move along with it", () => {
  // The 24th in UTC, the 23rd in Michigan.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T03:30:00Z") });
  freshDb();
  seedDemo(() => "a-demo-password");
  const id = (who: string) => getDb().prepare("SELECT id FROM users WHERE email = ?").pluck().get(`${who}@showswap.test`) as number;
  const told = () => {
    const show = getShowBySlug("flint-card-show")!;
    return [gotAway(id("fan"), show).map((a) => [a.card.name, a.step.do]), closeCalls(id("vintage"), show, getRegistration(id("vintage"), show.id)!.id)];
  };
  const before = told();
  expect(before).toEqual([[["Gardevoir ex", "open"], ["Ledian", "ask"], ["Wigglytuff", "tell"]], [{ name: "Ledian", people: 4 }]]);
  vi.setSystemTime(new Date("2027-01-10T04:30:00Z"));
  rollDemoShows();
  expect(told()).toEqual(before);
});
