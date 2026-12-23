import { beforeEach, describe, expect, it, vi } from "vitest";
import { addToSell, createCard, createShow, getShow, todayIso } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { User } from "@/lib/types";

const auth = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => auth.user }));
import { POST } from "./route";

let fan: User, other: User, show: number, slug: string;
const send = (body: unknown, headers: Record<string, string> = {}, at = slug) => POST(new Request(`http://localhost/api/sell/${at}`, { method: "POST", headers: { host: "localhost", origin: "http://localhost", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }), { params: Promise.resolve({ slug: at }) });
beforeEach(() => {
  freshDb();
  fan = makeUser("Casey"); other = makeUser("Other");
  show = createShow(other.id, { name: "Hall", starts_on: todayIso() }).id; slug = getShow(show)!.slug;
  addToSell(fan.id, show, [createCard(fan.id, { name: "Vaporeon", category: "Pokemon", set_name: "Jungle" }).id]);
  auth.user = fan;
});
describe("taps on the round", () => {
  it("answers with the round of whoever is signed in, and nobody may keep the answer", async () => {
    const res = await send({ who: fan.id, ops: [] });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(JSON.stringify(await res.json())).toContain("Vaporeon");
    auth.user = other;
    expect(JSON.stringify(await (await send({ who: other.id, ops: [] })).json())).not.toContain("Vaporeon");
  });
  it("refuses taps of somebody else, of nobody and from another site", async () => {
    expect((await send({ who: other.id, ops: [] })).status).toBe(409);
    expect((await send({ who: fan.id, ops: [] }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await send({ who: fan.id, ops: [] }, {}, "nope")).status).toBe(404);
    expect((await send("not json")).status).toBe(409);
    auth.user = null;
    expect((await send({ who: fan.id, ops: [] })).status).toBe(401);
  });
});
