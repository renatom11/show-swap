// "Guess the grade" through the page and the route, as a browser gets them: what the label says is in nothing that is sent before a guess.
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addCardsToCase, coverSlab, createCard, createShow, eyeOf, getCase, getRegistration, getShow, registerForShow, todayIso, updateCard } from "@/lib/data";
import { readCovers } from "@/lib/data/covers";
import { freshDb, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

const on = vi.hoisted(() => ({ user: null as User | null, jar: new Map<string, string>() }));
vi.mock("@/lib/auth", async (real) => ({ ...(await real<object>()), getCurrentUser: async () => on.user }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: (n: string) => (on.jar.has(n) ? { value: on.jar.get(n) } : undefined), set: (n: string, v: string) => void on.jar.set(n, v), delete: (n: string) => void on.jar.delete(n) }) }));

let vendor: User, show: Show, table = 0, key = "", cardId = 0;
beforeEach(() => {
  freshDb();
  on.user = null; on.jar.clear();
  vendor = makeUser("Vendor");
  show = getShow(createShow(vendor.id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" }).id)!;
  registerForShow(vendor.id, show.id, "A1");
  const card = createCard(vendor.id, { name: "Charizard PSA 8", set_name: "Base Set", grader: "PSA", grade: "8", cert_number: "87654321", image_url: "https://images.pokemontcg.io/base1/4.png", notes: "strong for an 8" });
  cardId = card.id;
  addCardsToCase(vendor.id, show.id, [card.id]);
  const reg = getRegistration(vendor.id, show.id)!;
  table = reg.id;
  coverSlab(vendor.id, getCase(reg.id)[0].show_card_id);
  key = readCovers(getRegistration(vendor.id, show.id)!.covers)[0].key;
});
const page = async (k?: string) => {
  const { default: Page } = await import("./shows/[slug]/guess/[showVendorId]/page");
  const made = await Page({ params: Promise.resolve({ slug: show.slug, showVendorId: String(table) }), searchParams: Promise.resolve(k ? { k } : {}) });
  // The HTML, and the props that go to the browser with it.
  return renderToString(made) + JSON.stringify(made);
};
const post = async (body: object) => {
  const { POST } = await import("./api/guess/[slug]/route");
  const r = await POST(new Request("http://x/", { method: "POST", headers: { "sec-fetch-site": "same-origin" }, body: JSON.stringify(body) }), { params: Promise.resolve({ slug: show.slug }) });
  return { status: r.status, text: await r.text() };
};
/** Everything somebody can get without a guess that counts as one. */
const before = async () => [
  await page(), await page(key), await page("other000"),
  ...(await Promise.all([{}, { t: table, k: key }, { t: table, k: key, g: 9.5, d: "tap-00001" }, { t: table, k: key, g: 0, d: "tap-00001" }, { t: table, k: "zzzzzzzz", g: 8, d: "tap-00001" }, { t: 99, k: key, g: 8, d: "tap-00001" }].map(async (b) => JSON.stringify(await post(b))))),
].join("\n");

describe("before a guess", () => {
  it("everything that is sent is the same, whatever the label says", async () => {
    const eight = await before(), card = { name: "Charizard PSA 3", set_name: "Base Set", grader: "PSA", grade: "3", cert_number: "11112222", notes: "weak", image_url: "" };
    expect(eight).toContain("Charizard");
    expect(eight).not.toMatch(/87654321|pokemontcg|strong for|PSA 8|show_card_id/);
    updateCard(vendor.id, cardId, card);
    expect(await before()).toBe(eight);
  });
  it("points nowhere where the same slab stands with its grade", async () => {
    expect(await page()).not.toMatch(/\/vendors\/|\/cards\//);
  });
});
describe("a guess", () => {
  it("is answered, and stands on the page from then on", async () => {
    const r = await post({ t: table, k: key, g: 9, d: "tap-00001" });
    expect(JSON.parse(r.text)).toMatchObject({ ok: true, told: { answer: { label: "PSA 8", said: 9, off: "A grade too high." }, next: null } });
    expect(await page()).toMatch(/PSA 8\b[^]*You said 9\./);
    // Another grade changes nothing.
    expect(JSON.parse((await post({ t: table, k: key, g: 8, d: "tap-00002" })).text).told.answer.said).toBe(9);
  });
  it("moves from the phone into the account at sign-up, and out of the cookie", async () => {
    const { carryEye } = await import("./_lib/eye"), person = makeUser("Person");
    await post({ t: table, k: key, g: 9, d: "tap-00001" });
    expect(on.jar.size).toBe(1);
    await carryEye(person);
    expect(on.jar.size).toBe(0);
    expect(eyeOf(person.id)).toMatchObject([{ key, guess: 9, grade: 8 }]);
    on.user = person;
    expect(await page()).toMatch(/PSA 8\b[^]*You said 9\./);
  });
  it("that waited on the phone is refused for anybody but the one who made it", async () => {
    const a = makeUser("A"), b = makeUser("B");
    on.user = b;
    expect((await post({ t: table, k: key, g: 9, d: "tap-00001", w: a.id })).status).toBe(409);
    on.user = null;
    const r = await post({ t: table, k: key, g: 9, d: "tap-00001", w: a.id });
    expect([r.status, r.text.includes("PSA 8"), on.jar.size, eyeOf(b.id)]).toEqual([409, false, 0, []]);
    on.user = a;
    expect((await post({ t: table, k: key, g: 9, d: "tap-00001", w: a.id })).status).toBe(200);
  });
  it("in a cookie that somebody wrote themselves tells them nothing and touches no counts", async () => {
    const person = makeUser("Person"), { carryEye } = await import("./_lib/eye"), { getDb } = await import("@/lib/db");
    for (const value of [`${key}-18-20-0-${table.toString(36)}-1`, `${key}-18-20-0-zzzzzzzzzz-1`, `${"x".repeat(9000)}`, "%", `${key}-99-99-9-1-1`, Array.from({ length: 900 }, (_, i) => `${String(i).padStart(8, "a")}-18-16-0-1-1`).join(".")]) {
      on.jar.set("showswap_eye", value);
      expect(await page(key)).not.toContain("PSA 8");
      await carryEye(person);
    }
    expect(eyeOf(person.id).length).toBeLessThanOrEqual(200);
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM guess_tables").get()).toEqual({ n: 0 });
  });
  it("stays on the phone for whoever is in one of the demo's shared accounts", async () => {
    on.user = { ...makeUser("Fan"), email: "fan@showswap.test" };
    await post({ t: table, k: key, g: 9, d: "tap-00001" });
    expect(eyeOf(on.user.id)).toEqual([]);
    on.jar.clear();
    expect(await page()).not.toContain("You said");
  });
});
it("shows the vendor no buttons for their own slab", async () => {
  on.user = vendor;
  expect(await page()).toContain("This is your own table");
});
