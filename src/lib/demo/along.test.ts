import { beforeEach, expect, it, vi } from "vitest";
import { getAlong, getShowBySlug, getWalk } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { demoUsers, LIVE_SHOW } from "./kit";
import { rollDemoShows, seedDemo, topUpDemo } from "./seed";

const PASSWORD = "a-demo-password";
beforeEach(() => { freshDb(); vi.spyOn(console, "log").mockImplementation(() => {}); });
/** Rows as Cloudflare counts them: one for the row, and one for each index of its table. */
function written(): number {
  const all = <T>(sql: string, ...p: string[]) => getDb().prepare(sql).all(...p) as T[];
  return all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .reduce((sum, { name }) => sum + all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${name}`)[0].n * (1 + all<{ n: number }>("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'index' AND tbl_name = ?", name)[0].n), 0);
}

it("has Casey look for a card of Priya’s at a table they go to anyway, for few rows and no stop more", () => {
  seedDemo(() => PASSWORD, (key) => key !== "sent-along");
  const show = getShowBySlug(LIVE_SHOW.slug)!, fan = demoUsers().get("fan@showswap.test")!, booths = () => getWalk(fan, show.id).stops.map((s) => s.booth);
  const alone = booths(), before = written();
  expect(topUpDemo(() => PASSWORD)).toContain("sent-along");
  expect(written() - before).toBeLessThan(15);
  expect(booths().sort()).toEqual(alone.sort());
  const walk = getWalk(fan, show.id);
  expect(walk.along).toMatchObject({ names: ["Priya"], stops: 0, more: 0 });
  // Which stop it is depends on the minute: the walk goes round breaks and packed aisles.
  expect(walk.stops.flatMap((s) => s.items).find((i) => i.carried)).toMatchObject({ title: expect.stringMatching(/^For Priya: .*Enlightened Strike/) });
  expect(getAlong(fan, show.id).carrying).toMatchObject([{ name: "Priya", entries: [{ listed: true }] }]);
});
it("is still there when the show has moved on", () => {
  seedDemo(() => PASSWORD);
  vi.useFakeTimers({ now: Date.now() + 6 * 86_400_000 });
  try {
    rollDemoShows();
    expect(getWalk(demoUsers().get("fan@showswap.test")!, getShowBySlug(LIVE_SHOW.slug)!.id).along).toMatchObject({ names: ["Priya"] });
  } finally { vi.useRealTimers(); }
});
