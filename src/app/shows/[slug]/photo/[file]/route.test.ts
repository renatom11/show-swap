import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { addCardsToCase, casePhotos, createShow, deleteAccount, getCase, myCasePhotos, registerForShow, saveImport } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { fakeJpeg } from "@/lib/eyes/testkit";
import type { Show, User } from "@/lib/types";

const auth = vi.hoisted(() => ({ user: null as User | null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => auth.user, atDesk: async () => null }));
import { POST as live } from "../../live/route";
import { GET, POST } from "./route";

const NOON = new Date("2036-07-01T17:00:00Z");
let vendor: User, fan: User, show: Show, reg: number;
const post = (body: BodyInit, file = "new", site = "same-origin") => POST(new Request("http://x/", { method: "POST", headers: { "sec-fetch-site": site }, body }), { params: Promise.resolve({ slug: show.slug, file }) });
const get = (file: string) => GET(new Request("http://x/"), { params: Promise.resolve({ slug: show.slug, file }) });
const file = () => myCasePhotos(vendor.id, show).photos[0].src.split("/").pop()!;
const pic = () => fakeJpeg({ w: 1400, h: 1050 }) as Uint8Array<ArrayBuffer>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON });
  freshDb();
  vendor = makeUser("Vic"); fan = makeUser("Fay");
  show = createShow(makeUser("Org").id, { name: "Hall", starts_on: "2036-07-01", timezone: "America/Detroit" });
  reg = registerForShow(vendor.id, show.id, "A1").id;
  auth.user = vendor;
});
afterEach(() => { vi.useRealTimers(); });

it("takes a photo from its vendor and shows it, kept for good by a browser and by nothing in between", async () => {
  expect(await (await post(pic())).json()).toMatchObject({ ok: true, id: 1 });
  auth.user = null;
  const r = await get(file());
  expect(r.status).toBe(200);
  expect(Object.fromEntries(r.headers)).toMatchObject({ "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff", "cross-origin-resource-policy": "same-origin", "x-robots-tag": "noindex" });
  expect((await r.arrayBuffer()).byteLength).toBeGreaterThan(100);
});
it("is stored nowhere while only the vendor may see it, and not there for anybody else", async () => {
  await post(pic());
  vi.setSystemTime(new Date("2036-06-30T17:00:00Z"));
  expect((await get(file())).headers.get("cache-control")).toBe("private, no-store");
  for (const who of [fan, null]) {
    auth.user = who;
    const r = await get(file());
    expect([r.status, r.headers.get("cache-control")]).toEqual([404, "private, no-store"]);
  }
});
it("is behind an address that nobody guesses, and that a new photo changes", async () => {
  await post(pic());
  const old = file();
  expect(await (await post(pic(), "1")).json()).toEqual({ ok: true, id: 1 });
  for (const bad of [old, "1", "1-", "1-000000000000", `1-${"g".repeat(12)}`, "../1", "9-000000000000"]) expect((await get(bad)).status, bad).toBe(404);
  expect((await get(file())).status).toBe(200);
});
it("refuses other sites, nobody, somebody without a table, and what is no picture", async () => {
  expect((await post(pic(), "new", "cross-site")).status).toBe(403);
  expect((await post("<html>")).status).toBe(400);
  expect((await post(pic(), "77")).status).toBe(400);
  auth.user = fan;
  expect(await (await post(pic())).json()).toEqual({ error: "Join this show as a vendor first" });
  auth.user = null;
  expect((await post(pic())).status).toBe(401);
});
it("takes a dot from the vendor's phone and from no other", async () => {
  await post(pic());
  addCardsToCase(vendor.id, show.id, saveImport(vendor.id, "generic", [imported({ name: "Lugia" })]).cardIds);
  const card = getCase(reg)[0].show_card_id, tap = (who: User, over = {}) => { auth.user = who; return live(new Request("http://x/", { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: JSON.stringify({ who: who.id, photo: 1, card, x: 10, y: 20, on: true, ...over }) })); };
  expect((await tap(fan)).status).toBe(422);
  for (const bad of [{ x: "a" }, { y: 20_000 }, { card: 99 }, { photo: 9 }]) expect((await tap(vendor, bad)).status).toBe(422);
  expect((await tap(vendor)).status).toBe(200);
  expect((await tap(vendor, { x: 50, from: [10, 20] })).status).toBe(200);
  expect(casePhotos(show, { id: reg, user_id: vendor.id }, NOON)[0].dots).toMatchObject([{ show_card_id: card, x: 50, y: 20 }]);
});
it("is gone from its address with the account", async () => {
  await post(pic());
  const was = file();
  deleteAccount(vendor.id, "password1");
  auth.user = null;
  expect((await get(was)).status).toBe(404);
  expect(getDb().prepare("SELECT 1 FROM case_photo_bytes").get()).toBeUndefined();
});
