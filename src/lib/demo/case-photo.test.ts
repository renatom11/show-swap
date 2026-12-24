import { beforeAll, expect, it } from "vitest";
import { pitch, sameSpot } from "@/lib/casephoto/spot";
import { answerSpot, casePhotoBytes, casePhotos, getCase, getRegistration, getShowBySlug, myCasePhotos, spotsWaiting } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { cleanPhoto } from "@/lib/eyes/photo";
import { jpeg } from "@/lib/post-art/jpeg";
import { demoUsers } from "./kit";
import { seedDemo, topUpDemo } from "./seed";
import { LIVE_SLUG } from "./site";

beforeAll(() => { freshDb(); seedDemo(() => "password"); }, 60_000);
const count = (sql: string) => (getDb().prepare(sql).get() as { n: number }).n;
const vendor = () => demoUsers().get("vintage@showswap.test")!, show = () => getShowBySlug(LIVE_SLUG)!;

it("draws one photo of Vintage Vault's own cards, and one card nobody listed, that two people ask about", () => {
  const reg = getRegistration(vendor(), show().id)!, [photo] = casePhotos(show(), reg);
  const names = new Map(getCase(reg.id).map((c) => [c.show_card_id, c]));
  expect(photo.dots.length).toBeGreaterThan(24);
  expect(new Set(photo.dots.map((d) => d.show_card_id)).size).toBe(photo.dots.length);
  // On hold and sold are in it, and nothing that is at home.
  expect(new Set(photo.dots.map((d) => names.get(d.show_card_id)!.status))).toEqual(new Set(["available", "reserved", "sold", "traded"]));
  expect(photo.dots.some((d) => names.get(d.show_card_id)!.location !== "on_floor")).toBe(false);
  const { asked } = myCasePhotos(vendor(), show());
  expect(asked).toMatchObject([{ people: 2 }]);
  expect(photo.dots.some((d) => sameSpot(d, asked[0], photo.dots, photo))).toBe(false);
  expect(pitch(photo.dots, photo)).toBeGreaterThan(0.05);
});
it("takes hardly any room, once, and rings nobody's bell", () => {
  expect(["case_photos", "case_photo_bytes", "case_spots", "case_spot_asks"].map((t) => count(`SELECT COUNT(*) AS n FROM ${t}`))).toEqual([1, 1, 1, 2]);
  expect(count("SELECT COUNT(*) AS n FROM notifications WHERE kind = 'photo'")).toBe(0);
  const { id, v } = getDb().prepare("SELECT id, v FROM case_photos").get() as { id: number; v: string }, { bytes } = casePhotoBytes(vendor(), id, v, () => false)!;
  expect(bytes.byteLength).toBeGreaterThan(150 * 1024);
  expect(bytes.byteLength).toBeLessThan(300 * 1024);
  answerSpot(vendor(), 1, "nfs");
  getDb().prepare("DELETE FROM demo_pieces WHERE key = 'case-photo'").run();
  topUpDemo(() => "password");
  expect(count("SELECT COUNT(*) AS n FROM case_photos")).toBe(1);
  expect(spotsWaiting(vendor(), show().id).n).toBe(0);
});
it("is a JPEG like a phone's: the same check lets it in", () => {
  const px = new Uint8ClampedArray(40 * 24 * 3).map((_, i) => (i * 37) % 256);
  expect(cleanPhoto(jpeg(px, 40, 24, 80))).toMatchObject({ type: "image/jpeg", width: 40, height: 24 });
});
