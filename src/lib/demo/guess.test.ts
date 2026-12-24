import { expect, it } from "vitest";
import { answerTo, getCase, getRegistration, getShowBySlug, giveGuess, guessTables, tableToGuess, uncoverSlab } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { FROM } from "@/lib/guess/eye";
import { demoUsers } from "./kit";
import { seedDemo, topUpDemo } from "./seed";
import { LIVE_SLUG } from "./site";

it("has enough covered slabs at enough tables for a visitor to hear about their eye, in few rows, once", () => {
  freshDb();
  seedDemo(() => "password");
  const show = getShowBySlug(LIVE_SLUG)!, tables = guessTables(show, new Date(), true);
  expect(tables.length).toBeGreaterThanOrEqual(4);
  expect(tables.flatMap((t) => t.keys).length).toBeGreaterThanOrEqual(FROM);
  for (const t of tables) for (const s of tableToGuess(show, t.id, null)!.slabs) {
    const g = giveGuess({ id: null, guest: true }, show, { table: t.id, key: s.key, guess: 8, tap: `demo-${s.key}` }, []);
    expect([s.name, answerTo(g).others!.bars.length > 2]).toEqual([s.name, true]);
  }
  // What a visitor did as the vendor stays when the pieces are looked through again.
  const vendor = demoUsers().get("vintage@showswap.test")!, reg = () => getRegistration(vendor, show.id)!;
  for (const c of getCase(reg().id).filter((e) => reg().covers!.includes(`[${e.show_card_id},`))) uncoverSlab(vendor, c.show_card_id);
  const now = reg().covers;
  getDb().prepare("DELETE FROM demo_pieces WHERE key = 'guess'").run();
  const n = () => (getDb().prepare("SELECT total_changes() AS n").get() as { n: number }).n, before = n();
  topUpDemo(() => "password");
  expect(n() - before).toBeLessThan(5);
  expect(reg().covers).toBe(now);
  // From nothing.
  getDb().exec("UPDATE show_vendors SET covers = ''; DELETE FROM guess_tables; DELETE FROM demo_pieces WHERE key = 'guess'");
  const again = n();
  topUpDemo(() => "password");
  expect(n() - again).toBeLessThan(40);
});
