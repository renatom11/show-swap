import { beforeEach, expect, it, vi } from "vitest";
import { getHunt, getShowBySlug, getWalk, huntNote } from "@/lib/data";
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

it("has Casey hunt with two friends, one answer waiting, for few rows, and leaves Casey's own stops as they were", () => {
  seedDemo(() => PASSWORD, (key) => key !== "together");
  const show = getShowBySlug(LIVE_SHOW.slug)!, as = (n: string) => demoUsers().get(`${n}@showswap.test`)!, fan = as("fan");
  const stops = () => getWalk(fan, show.id).stops.map((s) => s.booth).sort(), alone = stops(), before = written();
  const changes = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n, from = changes();
  expect(topUpDemo(() => PASSWORD)).toContain("together");
  expect(written() - before).toBeLessThan(40);
  // Every change, the ones that are written over again too.
  expect(changes() - from).toBeLessThan(40);
  expect(stops()).toEqual(alone);
  expect(huntNote(fan, show.id)).toEqual({ others: ["Malik", "Dee"], waiting: 1 });
  const hunt = getHunt(fan, show.id)!;
  expect(hunt.waiting).toMatchObject([{ by: "Malik", says: "good", title: expect.stringContaining("Ho-Oh V") }]);
  expect(hunt.others.every((o) => o.next)).toBe(true);
  for (const n of ["malik", "dee"]) expect(getHunt(as(n), show.id)!.count.mine).toBeLessThan(getHunt(as(n), show.id)!.count.alone);
});
it("is still there when the show has moved on", () => {
  seedDemo(() => PASSWORD);
  vi.useFakeTimers({ now: Date.now() + 6 * 86_400_000 });
  try {
    rollDemoShows();
    const show = getShowBySlug(LIVE_SHOW.slug)!, fan = demoUsers().get("fan@showswap.test")!;
    expect(getHunt(fan, show.id)!.others.every((o) => o.next)).toBe(true);
    expect(huntNote(fan, show.id)!.waiting).toBe(1);
  } finally { vi.useRealTimers(); }
});
