import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ASK_FOR_MS, sortOut, tellKey } from "./tells";

const kept = (says: "ask" | "got" | "no", at: number) => ({ who: 1, base: "/shows/x", list: 1, card: 2, row: 0, says, at });
describe("taps without signal", () => {
  it("asks for as long as somebody may still stand there, and tells the rest later", () => {
    const now = 10 * ASK_FOR_MS, old = now - ASK_FOR_MS - 1;
    expect(sortOut([kept("ask", now - 1000), kept("got", old), kept("no", old)], now).stale).toEqual([]);
    const { send, stale } = sortOut([kept("ask", old), kept("got", old)], now);
    expect([send.map((k) => k.says), stale.map((k) => k.says)]).toEqual([["got"], ["ask"]]);
  });
  it("knows a card by its place in the case, and by the row once it has left", () => {
    expect([tellKey({ list: 1, card: 2, row: 3 }), tellKey({ list: 1, card: 0, row: 3 })]).toEqual(["1:2", "1:r3"]);
  });
});
describe("the queue", () => {
  let calls: { says: string; card: number }[], net: boolean;
  const store = new Map<string, string>();
  beforeEach(() => {
    vi.useFakeTimers(); vi.resetModules(); calls = []; net = false; store.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => {
      if (!net) throw new TypeError("offline");
      calls.push(JSON.parse(init.body));
      return Response.json({ ok: true });
    });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it("keeps the last word on a card, sends it once there is signal, and then keeps nothing", async () => {
    const { tell } = await import("./tells"), t = { list: 1, row: 0, card: 2 };
    tell(1, "/shows/x", { ...t, says: "ask" });
    await vi.advanceTimersByTimeAsync(5_000);
    tell(1, "/shows/x", { ...t, says: "got" });
    expect(JSON.parse(store.get("showswap:along")!)).toMatchObject([{ says: "got", card: 2 }]);
    expect(store.get("showswap:along")).not.toMatch(/name|title/);
    net = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toMatchObject([{ says: "got", card: 2, who: 1 }]);
    expect(store.size).toBe(0);
  });
});
