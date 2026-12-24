import { beforeEach, expect, it, vi } from "vitest";
import { answerBinders, getBinders, getShowBySlug, joinBinders, openBinders, sweepBinders, weSwapped } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { demoUsers, LIVE_SHOW } from "./kit";
import { seedDemo, topUpDemo } from "./seed";

const PASSWORD = "a-demo-password";
beforeEach(() => { freshDb(); vi.spyOn(console, "log").mockImplementation(() => {}); });

function compare(a: string, b: string) {
  const show = getShowBySlug(LIVE_SHOW.slug)!.id, [x, y] = [a, b].map((n) => demoUsers().get(`${n}@showswap.test`)!);
  openBinders(x, show);
  const code = getBinders(x, show);
  joinBinders(y, show, code.state === "code" ? code.code : "");
  const asked = getBinders(x, show);
  answerBinders(x, asked.state === "asked" ? asked.id : 0);
  const see = (who: number) => { const v = getBinders(who, show); if (v.state !== "open") throw new Error(v.state); return v; };
  return { x, y, show, see };
}
const names = (cards: { card: { name: string }; in: boolean }[]) => cards.map((c) => `${c.in ? "+" : "-"}${c.card.name}`).sort();

it("gives two browsers a fair swap to try, for a few rows, and once", () => {
  seedDemo(() => PASSWORD, (key) => key !== "two-binders");
  const changes = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n, from = changes();
  expect(topUpDemo(() => PASSWORD)).toEqual(["two-binders"]);
  expect(changes() - from).toBeLessThan(12);
  expect(topUpDemo(() => PASSWORD)).toEqual([]);
  const { x, see } = compare("fan", "dee");
  expect([names(see(x).mine), names(see(x).theirs)]).toEqual([["+Lapras", "-Ampharos"], ["+Gyarados"]]);
});
it("has the cards back for the next two visitors a quarter of an hour later", () => {
  seedDemo(() => PASSWORD);
  const { x, y, see, show } = compare("fan", "dee"), { id, rev } = see(x);
  const mine = () => (getDb().prepare("SELECT id FROM cards WHERE owner_id IN (?, ?) AND quantity > 0 ORDER BY id").all(x, y) as { id: number }[]).map((c) => c.id);
  const before = mine(), bell = () => (getDb().prepare("SELECT COUNT(*) AS n FROM notifications").get() as { n: number }).n, rang = bell();
  weSwapped(x, id, rev, true); weSwapped(y, id, rev, true);
  expect(getBinders(y, show).state).toBe("done");
  expect(mine()).not.toEqual(before);
  sweepBinders(new Date(Date.now() + 10 * 60_000));
  expect(mine()).not.toEqual(before);
  sweepBinders(new Date(Date.now() + 16 * 60_000));
  expect(mine()).toEqual(before);
  expect(bell()).toBe(rang);
  // And again, as often as anybody likes.
  for (let i = 0; i < 4; i++) expect(names(compare("fan", "dee").see(x).theirs)).toEqual(["+Gyarados"]);
});
it("works between a visitor and a vendor of the demo", () => {
  seedDemo(() => PASSWORD);
  const { x, y, see } = compare("fan", "vintage");
  expect(see(x).theirs.length).toBeGreaterThan(2);
  expect(see(y).theirs.map((c) => c.card.name)).toContain("Jolteon");
});
