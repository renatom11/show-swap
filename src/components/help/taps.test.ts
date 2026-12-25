import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sortOut, tapKey, type Kept } from "./taps";

const kept = (over: Partial<Kept>): Kept => ({ who: 1, base: "/shows/x", help: 7, act: "sold", ref: 2, say: "", sure: false, tap: "t", at: 0, ...over });
describe("a helper's taps without signal", () => {
  it("know which cancels which, and for which table they are", () => {
    const key = (over: Partial<Kept>) => tapKey(kept(over));
    expect(key({ act: "back" })).toBe(key({ act: "sold" }));
    expect(key({ act: "traded" })).toBe(key({ act: "sold" }));
    expect(key({ act: "floor" })).toBe(key({ act: "behind" }));
    expect(key({ act: "away", ref: 0 })).toBe(key({ act: "here", ref: 0 }));
    expect(new Set([key({}), key({ help: 8 }), key({ ref: 3 }), key({ act: "floor" }), key({ act: "ask", say: "trade" }), key({ act: "ask", say: "out" }), key({ act: "hold" })]).size).toBe(7);
    // Of several copies every sale counts, and the next tap does not replace the one before.
    expect(new Set([key({ say: "5" }), key({ say: "4 held" }), key({ say: "3", act: "traded" }), key({})]).size).toBe(4);
  });
  it("wait for a show day, a question for ten minutes", () => {
    const now = 100 * 3_600_000, at = now - 11 * 60_000;
    const { send, stale } = sortOut([kept({ at }), kept({ act: "ask", say: "trade", at }), kept({ ref: 9, at: now - 13 * 3_600_000 })], now);
    expect([send.map((k) => k.act), stale.map((k) => k.ref)]).toEqual([["sold"], [2, 9]]);
  });
});
describe("the queue", () => {
  let calls: Record<string, unknown>[], net: boolean;
  const store = new Map<string, string>();
  beforeEach(() => {
    vi.useFakeTimers(); vi.resetModules(); calls = []; net = false; store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      if (!net) throw new TypeError("offline");
      calls.push({ url, ...JSON.parse(init.body) });
      return Response.json({ ok: true });
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it("sends every tap with its own table and account, in order, and says how old it is", async () => {
    const { helpTap } = await import("./taps");
    helpTap(1, "/shows/x", { help: 7, act: "sold", ref: 2, say: "", sure: false });
    helpTap(1, "/shows/y", { help: 8, act: "behind", ref: 5, say: "", sure: false });
    helpTap(1, "/shows/x", { help: 7, act: "sold", ref: 3, say: "", sure: true });
    helpTap(1, "/shows/x", { help: 7, act: "back", ref: 3, say: "", sure: false });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(store.get("showswap:help")).not.toMatch(/name|title/);
    net = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toMatchObject([{ url: "/shows/x/live", who: 1, help: 7, act: "sold", ref: 2 }, { url: "/shows/y/live", help: 8, act: "behind", ref: 5 }, { url: "/shows/x/live", help: 7, act: "back", ref: 3 }]);
    expect(calls.every((c) => (c.ageMs as number) >= 60_000)).toBe(true);
    expect(new Set(calls.map((c) => c.tap)).size).toBe(3);
    expect(store.size).toBe(0);
  });
  it("keeps a tap when it was not our server that answered: a page of the hall’s Wi-Fi, a busy sign, an address that has moved", async () => {
    const { helpTap } = await import("./taps");
    let reply = () => new Response("<html>Sign in to the Wi-Fi</html>");
    vi.stubGlobal("fetch", async () => { calls.push({}); return reply(); });
    helpTap(1, "/shows/x", { help: 7, act: "sold", ref: 2, say: "", sure: false });
    for (const status of [200, 404, 429]) { reply = () => new Response("<html>", { status }); await vi.advanceTimersByTimeAsync(40_000); expect(store.size, String(status)).toBe(1); }
    reply = () => Response.json({ error: "You are not helping at this table any more" }, { status: 422 });
    await vi.advanceTimersByTimeAsync(40_000);
    expect(store.size).toBe(0);
  });
});
