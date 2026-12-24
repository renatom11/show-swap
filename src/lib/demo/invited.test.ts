import { expect, it } from "vitest";
import { getShowBySlug, hallGaps, inviteFor, inviteVendor, whoToInvite } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb } from "@/lib/data/testkit";
import { seedDemo, topUpDemo } from "./seed";

it("the organizer of the demo has a gap to fill, vendors to ask and one who was asked, for a few rows", () => {
  freshDb();
  seedDemo(() => "a-demo-password", (key) => key !== "invited");
  const id = (who: string) => getDb().prepare("SELECT id FROM users WHERE email = ?").pluck().get(`${who}@showswap.test`) as number;
  const rows = () => getDb().prepare("SELECT total_changes()").pluck().get() as number;
  const before = rows();
  expect(topUpDemo(() => "a-demo-password")).toEqual(["invited"]);
  expect(rows() - before).toBeLessThan(40);
  const show = getShowBySlug("great-lakes-collectors-expo")!, organizer = id("organizer");
  expect(hallGaps(organizer, show.id).gaps[0]).toMatchObject({ kind: "pokemon:new", asked: 20 });
  const ask = whoToInvite(organizer, show.id);
  expect(ask.invited).toEqual([{ vendor: "Paldea Pulls", kind: "pokemon:new", form: "", state: "waiting" }]);
  expect(inviteFor(id("modern"), show)?.lines[1]).toMatch(/^You showed \d+ cards of that kind at Motor City Card Show\.$/);
  // Somebody else is left to ask.
  inviteVendor(organizer, show.id, "pokemon:new", ask.gaps.get("pokemon:new")![0].show_vendor_id);
  expect(topUpDemo(() => "a-demo-password")).toEqual([]);
});
