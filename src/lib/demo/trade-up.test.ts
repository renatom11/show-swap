import { beforeEach, expect, it, vi } from "vitest";
import { getShowBySlug, getTradeUp, getWalk } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { demoUsers, LIVE_SHOW } from "./kit";
import { continueDemo, prepareDemo } from "./live";
import { rollDemoShows, seedDemo, topUpDemo } from "./seed";

const PASSWORD = "a-demo-password";
beforeEach(() => { freshDb(); vi.spyOn(console, "log").mockImplementation(() => {}); });
const changes = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n;
const ladder = (fan: number, show: number) => getTradeUp(fan, show)!.steps.map((s) => [s.give.map((g) => g.card.name).sort(), s.vendor, s.get.name, s.compare]);
const EVEN = "About even by the numbers here";
const PATH = [
  [["Ampharos", "Feraligatr", "Jolteon"], "Vintage Vault", "Umbreon", EVEN],
  [["Umbreon"], "Paldea Pulls", "Charizard ex", EVEN],
];

it("gives Casey two trades to a Charizard, made of what the demo has already, for one row", () => {
  seedDemo(() => PASSWORD, (key) => key !== "trade-up");
  const show = getShowBySlug(LIVE_SHOW.slug)!, fan = demoUsers().get("fan@showswap.test")!;
  const stops = getWalk(fan, show.id).stops.map((s) => s.booth), from = changes();
  expect(topUpDemo(() => PASSWORD)).toContain("trade-up");
  expect(changes() - from).toBeLessThan(10);
  expect(ladder(fan, show.id)).toEqual(PATH);
  expect(getWalk(fan, show.id).stops.map((s) => s.booth)).toEqual(stops);
  // Again: there is one already.
  expect(topUpDemo(() => PASSWORD)).toEqual([]);
});
it("is still there when the show has moved on", () => {
  seedDemo(() => PASSWORD);
  vi.useFakeTimers({ now: Date.now() + 6 * 86_400_000 });
  try {
    rollDemoShows();
    expect(ladder(demoUsers().get("fan@showswap.test")!, getShowBySlug(LIVE_SHOW.slug)!.id)).toEqual(PATH);
  } finally { vi.useRealTimers(); }
});
it("comes after the tables it is about when the demo is filled in portions", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  prepareDemo(PASSWORD, true);
  for (let i = 0; i < 40 && continueDemo(PASSWORD); i++);
  expect(ladder(demoUsers().get("fan@showswap.test")!, getShowBySlug(LIVE_SHOW.slug)!.id)).toEqual(PATH);
});
