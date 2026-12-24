import { afterEach, beforeEach, expect, it, vi } from "vitest";

const store = new Map<string, string>();
let calls: object[], net: boolean;
beforeEach(() => {
  vi.useFakeTimers(); vi.resetModules(); store.clear(); calls = []; net = false;
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => { if (!net) throw new TypeError("offline"); calls.push(JSON.parse(init.body)); return Response.json({ ok: true }); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("keeps the last plan without signal, and that the cards are in the glass is not lost under a later one", async () => {
  const { putGlass } = await import("./taps"), plan = (at: number[], pins: number[] = []) => ({ cases: [[2]], at, pins, not: [9], laid: null });
  putGlass(1, "/shows/x", 5, plan([1, 2]));
  putGlass(1, "/shows/x", 5, plan([1, 3], [3]));
  putGlass(1, "/shows/x", 5, plan([1, 3]), true);
  putGlass(1, "/shows/x", 5, plan([4, 3]));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(JSON.parse(store.get("showswap:glass")!)).toHaveLength(2);
  net = true;
  await vi.advanceTimersByTimeAsync(60_000);
  expect(calls).toEqual([{ who: 1, glass: 5, cases: [[2]], at: [1, 3], not: [9], laid: true }, { who: 1, glass: 5, cases: [[2]], at: [4, 3], not: [9] }]);
});
it("says which phone it is and which plan it went on from, so that another phone's plan is not thrown away", async () => {
  net = true;
  const { putGlass } = await import("./taps"), plan = { cases: [[1]], at: [1], pins: [], not: [], laid: null };
  putGlass(1, "/shows/x", 5, plan, false, { after: "tablet@1", of: [11] });
  await vi.advanceTimersByTimeAsync(100);
  putGlass(1, "/shows/x", 5, plan, true, { after: "tablet@1", of: [11] });
  await vi.advanceTimersByTimeAsync(100);
  const [a, b] = calls as { me: string }[];
  expect(a).toMatchObject({ after: "tablet@1", of: [11] });
  expect(a.me).toMatch(/^[a-z0-9]{6,12}$/);
  expect(b.me).toBe(a.me);
});
it("a full glass fits in one tap", async () => {
  const { bodyOf } = await import("./taps"), ids = Array.from({ length: 200 }, (_, i) => 1_000_000 + i);
  const body = bodyOf({ show: 123456, laid: true, plan: { cases: new Array(4).fill([10, 10, 10, 10, 10]), at: ids, pins: ids, not: ids.slice(0, 100) } });
  expect(JSON.stringify({ who: 1234567, ...body }).length).toBeLessThan(8_000);
  expect(JSON.stringify({ who: 1234567, photo: 123456, all: ids.map((id) => [id, 10_000, 10_000]) }).length).toBeLessThan(8_000);
  // With what the phone knew, as it is sent now. The server stops at 12,000 (shows/[slug]/live).
  expect(JSON.stringify({ who: 1234567, ...body, of: ids, me: "a".repeat(10), after: "a".repeat(40) }).length).toBeLessThan(12_000);
  expect(JSON.stringify({ who: 1234567, photo: 123456, v: "a".repeat(12), all: ids.map((id) => [id, 10_000, 10_000, id]), off: ids }).length).toBeLessThan(12_000);
});
