import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSession } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { phone } from "@/lib/ring/testkit";
import type { User } from "@/lib/types";

const auth = vi.hoisted(() => ({ user: null as User | null, token: "" }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => auth.user, sessionToken: async () => auth.token }));
import { GET, POST } from "./route";

// No show is named: a phone rings for all of them.
const get = async () => (await GET(new Request("http://x/shows/-/live?of=ring"), { params: Promise.resolve({ slug: "-" }) })).text();
const post = (body: unknown, site = "same-origin") => POST(new Request("https://showswap.example/shows/-/live", { method: "POST", headers: { "sec-fetch-site": site, host: "showswap.example" }, body: JSON.stringify(body) }));
const here = (u: User) => { auth.user = u; auth.token = createSession(u.id).token; };
const devices = () => getDb().prepare("SELECT user_id, session, site FROM push_devices").all();
let casey: User, dee: User;
beforeEach(() => { vi.stubEnv("SHOWSWAP_OFFLINE", "on"); freshDb(); casey = makeUser("Casey"); dee = makeUser("Dee"); auth.user = null; auth.token = ""; });
afterEach(() => { vi.unstubAllEnvs(); });

it("turns it on for the browser that asks, tells it so, and off again", async () => {
  here(casey);
  const p = phone("https://fcm.googleapis.com/fcm/send/a"), r = await post({ who: casey.id, ring: p }), told = await r.json() as { mark: string };
  expect([r.status, told]).toEqual([200, { ok: true, mark: expect.stringMatching(/^[\w-]{12}$/), until: 0, words: false }]);
  expect(devices()).toEqual([{ user_id: casey.id, session: auth.token, site: "https://showswap.example" }]);
  expect(JSON.parse(await get()).on).toBe(true);
  expect((await post({ who: casey.id, ring: "try" })).status).toBe(200);
  await post({ who: casey.id, ring: "off" });
  expect([devices(), JSON.parse(await get()).on, JSON.parse(await get()).words]).toEqual([[], false, false]);
  // The organizer's words: off until they tick it, on this phone, and not without a phone that rings.
  expect((await post({ who: casey.id, ring: "words" })).status).toBe(422);
  await post({ who: casey.id, ring: p });
  expect((await post({ who: casey.id, ring: "words" })).status).toBe(200);
  expect(JSON.parse(await get()).words).toBe(true);
  await post({ who: casey.id, ring: "no-words" });
  expect(JSON.parse(await get())).toMatchObject({ on: true, words: false });
  await post({ who: casey.id, ring: "off" });
  expect((await post({ who: casey.id, ring: "try" })).status).toBe(422);
});
it("hands out the public key and nothing else", async () => {
  here(casey);
  const p = phone("https://fcm.googleapis.com/fcm/send/a");
  await post({ who: casey.id, ring: p });
  const said = await get(), kept = JSON.parse((getDb().prepare("SELECT value FROM app_secrets WHERE name = 'push'").get() as { value: string }).value) as { pub: string; d: string };
  expect(JSON.parse(said)).toEqual({ key: kept.pub, on: true, words: false });
  for (const secret of [kept.d, p.endpoint, p.auth, p.p256dh, auth.token]) expect(said).not.toContain(secret);
});
it("is only for whoever is signed in there, from this site, and to a push service", async () => {
  const p = phone("https://fcm.googleapis.com/fcm/send/a");
  expect((await post({ who: casey.id, ring: p })).status).toBe(401);
  expect(await get()).not.toContain("key");
  here(dee);
  expect((await post({ who: casey.id, ring: p })).status).toBe(409);
  expect((await post({ who: dee.id, ring: p }, "cross-site")).status).toBe(403);
  const calls = vi.fn(); vi.stubGlobal("fetch", calls);
  for (const endpoint of ["http://127.0.0.1/", "https://169.254.169.254/latest", "https://showswap.example/shows/-/live", "https://evil.example/fcm.googleapis.com"]) {
    const r = await post({ who: dee.id, ring: { ...p, endpoint } });
    expect([r.status, await r.json()]).toEqual([422, { error: "This browser’s way to be rung is not one ShowSwap knows" }]);
  }
  vi.unstubAllGlobals();
  expect([calls.mock.calls, devices()]).toEqual([[], []]);
});
