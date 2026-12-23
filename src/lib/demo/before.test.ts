import { beforeEach, expect, it, vi } from "vitest";
import { beforePage, getShowBySlug } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { demoUsers, LIVE_SHOW, UPCOMING_SHOW } from "./kit";
import { continueDemo, prepareDemo } from "./live";
import { seedDemo, topUpDemo } from "./seed";

const PASSWORD = "a-demo-password";
beforeEach(() => { freshDb(); vi.spyOn(console, "log").mockImplementation(() => {}); });
const all = <T>(sql: string) => getDb().prepare(sql).all() as T[];
const n = (sql: string) => all<{ n: number }>(sql)[0].n;
/** Rows as Cloudflare counts them: one for the row, and one for each index of its table. */
const written = () => all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").reduce((sum, { name }) => sum + n(`SELECT COUNT(*) AS n FROM ${name}`) * (1 + n(`SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'index' AND tbl_name = '${name}'`)), 0);
const round = (who: string) => {
  const p = beforePage(demoUsers().get(`${who}@showswap.test`)!, getShowBySlug(UPCOMING_SHOW.slug)!.id)!;
  return { example: p.state.example, tables: p.view!.tables.map((t) => [t.name, t.reason]) };
};
const VINTAGE = [["The Slab Wall", "both"], ["Old Rod Vintage", "both"], ["Binder & Box", "customers"], ["Diamond & Gridiron", "they"], ["Hardwood Slabs", "they"]];

it("shows the coming show as on its first morning, for fewer than 40 rows", () => {
  seedDemo(() => PASSWORD, (key) => key !== "before-doors");
  const from = written(), alerts = n("SELECT COUNT(*) AS n FROM notifications");
  expect(topUpDemo(() => PASSWORD)).toContain("before-doors");
  // And one time, which is changed where it is.
  expect(written() - from).toBeLessThan(39);
  expect(n("SELECT COUNT(*) AS n FROM notifications")).toBe(alerts);
  expect(round("vintage")).toEqual({ example: true, tables: VINTAGE });
  for (const who of ["hoops", "gridiron", "rookies", "honolulu", "slabwall"]) expect(round(who).tables[0][1], who).toBe("both");
  expect(beforePage(demoUsers().get("vintage@showswap.test")!, getShowBySlug(LIVE_SHOW.slug)!.id)!.state.state).toBe("open");
  expect(topUpDemo(() => PASSWORD)).toEqual([]);
});
it("leaves times alone that somebody has changed, and comes after the tables it is about", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  prepareDemo(PASSWORD, true);
  for (let i = 0; i < 40 && continueDemo(PASSWORD); i++);
  expect(round("vintage").tables).toEqual(VINTAGE);
  getDb().exec("DELETE FROM demo_pieces WHERE key = 'before-doors'; UPDATE show_hours SET opens = 660, demo = 0 WHERE show_id = 2");
  topUpDemo(() => PASSWORD);
  expect(n("SELECT COUNT(*) AS n FROM show_hours WHERE demo = 2")).toBe(0);
});
