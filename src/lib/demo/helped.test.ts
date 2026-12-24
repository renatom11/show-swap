import { beforeEach, expect, it, vi } from "vitest";
import { getShowBySlug, helpDesk, helpingAt, myHelp } from "@/lib/data";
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
const who = (name: string) => demoUsers().get(`${name}@showswap.test`)!, live = () => getShowBySlug(LIVE_SHOW.slug)!.id;

it("has Sam help at Vintage Vault, for few rows, and says only what is true of the case", () => {
  seedDemo(() => PASSWORD, (key) => key !== "helped");
  const before = written();
  expect(topUpDemo(() => PASSWORD)).toContain("helped");
  expect(written() - before).toBeLessThan(15);
  const help = myHelp(who("vintage"), live())!;
  expect(help).toMatchObject({ helpers: [{ name: "Sam" }], asked: [], done: [{ who: "Sam", did: "floor" }] });
  const desk = helpDesk(who("sam"), live())!, moved = desk.cards.find((c) => c.name === help.done[0].title)!;
  expect(desk.vendor).toBe("Vintage Vault");
  expect(moved).toMatchObject({ behind: false, status: "available" });
});
it("is still there when the show has moved on, unless somebody stopped it", () => {
  seedDemo(() => PASSWORD);
  vi.useFakeTimers({ now: Date.now() + 6 * 86_400_000 });
  try {
    rollDemoShows();
    expect(helpingAt(who("sam"))).toMatchObject({ vendor: "Vintage Vault" });
    getDb().prepare("UPDATE table_helpers SET last_day = ''").run();
    vi.setSystemTime(Date.now() + 6 * 86_400_000);
    rollDemoShows();
    expect(helpingAt(who("sam"))).toBeNull();
  } finally { vi.useRealTimers(); }
});
