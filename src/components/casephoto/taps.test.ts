import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dotKey, sortOut, type Kept } from "./taps";

const HOUR = 3_600_000;
const store = new Map<string, string>();
let calls: object[], net: boolean;
beforeEach(() => {
  vi.useFakeTimers(); vi.resetModules(); store.clear(); calls = []; net = false;
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => { if (!net) throw new TypeError("offline"); calls.push({ url, ...JSON.parse(init.body) }); return Response.json({ ok: true }); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("keeps marks without signal, in order, and an undone one goes only as undone", async () => {
  const { putDot } = await import("./taps");
  putDot(1, "/shows/x", { photo: 7, card: 1, x: 10, y: 10, on: true });
  putDot(1, "/shows/x", { photo: 7, card: 2, x: 20, y: 20, on: true });
  putDot(1, "/shows/x", { photo: 7, card: 1, x: 10, y: 10, on: false });
  putDot(1, "/shows/x", { photo: 7, card: 2, x: 30, y: 30, on: true, from: { x: 20, y: 20 } });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(JSON.parse(store.get("showswap:dots")!)).toHaveLength(3);
  net = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(calls).toEqual([
    { url: "/shows/x/live", who: 1, photo: 7, card: 2, x: 20, y: 20, on: true },
    { url: "/shows/x/live", who: 1, photo: 7, card: 1, x: 10, y: 10, on: false },
    { url: "/shows/x/live", who: 1, photo: 7, card: 2, x: 30, y: 30, on: true, from: [20, 20] },
  ]);
  expect(store.size).toBe(0);
});
it("sends every mark of a photo in one go, after the ones tapped before it, and only the last word on it", async () => {
  const { putDot, putDots } = await import("./taps");
  putDots(1, "/shows/x", 7, [[1, 10, 10]]);
  putDot(1, "/shows/x", { photo: 7, card: 3, x: 30, y: 30, on: true });
  putDots(1, "/shows/x", 7, [[1, 11, 11], [2, 20, 20]]);
  net = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(calls).toEqual([{ url: "/shows/x/live", who: 1, photo: 7, card: 3, x: 30, y: 30, on: true }, { url: "/shows/x/live", who: 1, photo: 7, all: [[1, 11, 11], [2, 20, 20]] }]);
});
it("gives up after a day, by name", () => {
  const kept = (x: number, at: number): Kept => ({ who: 1, base: "/shows/x", photo: 1, card: 2, x, y: 1, on: true, at });
  const { send, stale } = sortOut([kept(1, 0), kept(2, 20 * HOUR)], 25 * HOUR);
  expect([send.map(dotKey), stale.map(dotKey)]).toEqual([["1:2:2:1"], ["1:2:1:1"]]);
});
