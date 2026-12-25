import { beforeEach, describe, expect, it, vi } from "vitest";
import { PARTS, joinUpdate, makeToken, packCards, packHall, packLive, packValues, type PocketMine } from "@/lib/pocket/format";
import { AGE_HEADER, MINE_CACHE, SHOWS_CACHE, mineUrl, showUrl } from "@/lib/pocket/names";
import { fakeCaches, type FakeCaches } from "@/lib/pocket/testkit";
import { changeMine, forgetMine, readAllMine, readMine, readShow, savedShows, syncMine, syncShow, syncedAt, tidy } from "./store";

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const show = (slug: string, ends = 1) => ({ slug, name: slug, venue: "", city: "", region: "", starts_on: day(ends - 1), ends_on: day(ends), timezone: "UTC" });
function wire(slug: string, ends = 1) {
  const json: Record<string, string> = Object.fromEntries(PARTS.map((p) => [p, JSON.stringify(p[0] === "c" ? packCards([]) : p[0] === "v" ? packValues([]) : "")]));
  json.hall = JSON.stringify(packHall(show(slug, ends), [], null));
  json.live = JSON.stringify(Array.from({ length: 16 }, () => packLive([])));
  const token = makeToken(Object.fromEntries(PARTS.map((p) => [p, "abcdef"])));
  return { token, body: joinUpdate(token, PARTS, json) };
}
const mine = (owner: number): PocketMine => ({ v: 1, owner, start: null, stops: [], more: 0, bring: [], holds: [] });

let caches: FakeCaches;
let answer: (url: string, init?: RequestInit) => Response | Promise<Response>;
beforeEach(() => {
  vi.stubGlobal("caches", (caches = fakeCaches("https://x.test")));
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => answer(url, init));
});

describe("when the copy was made", () => {
  it("is known to the next page, so that it need not ask again, unless this person's part is missing", async () => {
    expect(await syncedAt("big-show", null)).toBe(0);
    answer = (url) => (url === showUrl("big-show") ? new Response(wire("big-show").body) : new Response(JSON.stringify(mine(7))));
    await syncShow("big-show");
    expect(Date.now() - (await syncedAt("big-show", null))).toBeLessThan(5_000);
    expect(await syncedAt("big-show", 7)).toBe(0);
    await syncMine("big-show", 7);
    expect(await syncedAt("big-show", 7)).toBeGreaterThan(0);
    expect(await syncedAt("big-show", 8)).toBe(0);
  });
});

describe("what is theirs", () => {
  it("knows when it was saved, is there for every show, and goes with the session, ticks and all", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
    const own = { ...mine(7), holds: [{ show_card_id: 3, confirmed: true, eta: "at 3" }], wants: [{ query: "mew", detail: "" }] };
    for (const slug of ["one", "two"]) { answer = (url) => (url === showUrl(slug) ? new Response(wire(slug).body) : new Response(JSON.stringify(own))); await syncShow(slug); await syncMine(slug, 7); }
    const all = await readAllMine();
    expect(all.map(({ copy, mine: m }) => [copy.show.show.slug, m.holds.length, m.wants?.[0].query]).sort()).toEqual([["one", 1, "mew"], ["two", 1, "mew"]]);
    expect(Date.now() - all[0].mine.savedAt!).toBeLessThan(5_000);
    answer = () => { throw new TypeError("offline"); };
    const { tick } = await import("@/components/walk/ticks");
    tick(7, "/shows/one", 5, "done");
    expect([...kept.values()].join()).toContain('"stop":5');
    await forgetMine();
    expect([await readAllMine(), [...kept.keys()].filter((k) => k.includes("walk"))]).toEqual([[], []]);
  });
});

describe("what they saw live", () => {
  it("is written into their own copy, and into nobody else's or one that is not there", async () => {
    answer = () => new Response(JSON.stringify(mine(7)));
    await changeMine("one", 7, (m) => ({ ...m, more: 9 }));
    expect(await readMine("one")).toBeNull();
    await syncMine("one", 7);
    const holds = [{ show_card_id: 3, confirmed: false, eta: "" }];
    await changeMine("one", 7, (m) => ({ ...m, holds, at: { holds: 123 } }));
    await changeMine("one", 8, (m) => ({ ...m, holds: [] }));
    await changeMine("one", 7, () => null);
    expect(await readMine("one")).toMatchObject({ owner: 7, holds, at: { holds: 123 } });
  });
});

describe("the public copy", () => {
  it("is asked for without cookies, then only for what changed, and keeps the age the server gave", async () => {
    const { token, body } = wire("big-show");
    const asked: [string, RequestInit | undefined][] = [];
    answer = (url, init) => { asked.push([url, init]); return asked.length === 1 ? new Response(body, { headers: { [AGE_HEADER]: "50" } }) : new Response(null, { status: 204 }); };
    expect(await syncShow("big-show")).toBe(true);
    expect(Date.now() - (await readShow("big-show"))!.savedAt).toBeGreaterThanOrEqual(50_000);
    await syncShow("big-show");
    expect(Date.now() - (await readShow("big-show"))!.savedAt).toBeLessThan(5_000);
    expect(asked.map(([u]) => u)).toEqual([showUrl("big-show"), `${showUrl("big-show")}?have=${token}`]);
    expect(asked.every(([, i]) => i?.credentials === "omit")).toBe(true);
  });
  it("stays as it was without signal, and goes when the show is over", async () => {
    answer = () => new Response(wire("big-show").body);
    await syncShow("big-show");
    answer = () => { throw new TypeError("offline"); };
    expect(await syncShow("big-show")).toBe(false);
    expect(await readShow("big-show")).not.toBeNull();
    answer = () => new Response(null, { status: 404 });
    await syncShow("big-show");
    expect(await readShow("big-show")).toBeNull();
    answer = () => new Response(wire("old-show", -2).body);
    await syncShow("old-show");
    await tidy(null);
    expect(await savedShows()).toEqual([]);
  });
  it("throws a damaged copy away", async () => {
    await (await caches.open(SHOWS_CACHE)).put(showUrl("big-show"), Response.json({ token: "t", parts: { hall: {} }, savedAt: 1 }));
    expect(await readShow("big-show")).toBeNull();
    expect(caches.dump()[SHOWS_CACHE]).toEqual([]);
  });
});

describe("the personal part", () => {
  it("goes at sign-out, when somebody else signs in, and when the session has ended", async () => {
    answer = () => Response.json(mine(7));
    await syncMine("big-show", 7);
    await tidy(7);
    expect(await readMine("big-show")).toMatchObject({ owner: 7 });
    await tidy(8);
    expect(caches.dump()[MINE_CACHE]).toBeUndefined();
    await syncMine("big-show", 7);
    await tidy(null);
    expect(caches.dump()[MINE_CACHE]).toBeUndefined();
    await syncMine("big-show", 7);
    answer = () => new Response(null, { status: 401 });
    await syncMine("big-show", 7);
    expect(caches.dump()[MINE_CACHE]).toBeUndefined();
  });
  it("is never stored for a page that was made for somebody else", async () => {
    answer = () => Response.json(mine(8));
    await syncMine("big-show", 7);
    expect(caches.dump()[MINE_CACHE]).toBeUndefined();
  });
  it("is not stored when the person signed out while it was on its way", async () => {
    let arrive: (r: Response) => void = () => {};
    answer = () => new Promise<Response>((r) => { arrive = r; });
    const busy = syncMine("big-show", 7);
    await forgetMine();
    arrive(Response.json(mine(7)));
    await busy;
    expect(caches.dump()[MINE_CACHE]).toBeUndefined();
    expect(await (await caches.open(MINE_CACHE)).match(mineUrl("big-show"))).toBeUndefined();
  });
});
