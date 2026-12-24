import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type * as Box from "./box";

let box: typeof Box, sent: { k: string; g: number; w?: number }[] = [], store: Map<string, string>, stop = () => {};
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const told = (key: string, said: number) => ({ ok: true, told: { answer: { key, label: "PSA 8", said, off: "", others: null }, eye: "", next: null, join: "" } });
// A new page: the timers of the one before are gone with it.
const load = async () => { stop(); vi.clearAllTimers(); vi.resetModules(); box = await import("./box"); };
const slab = { slug: "hall", table: 1, key: "abcd1234" };
beforeEach(async () => {
  vi.useFakeTimers({ now: Date.parse("2026-12-20T20:00:00Z") });
  store = new Map(); sent = [];
  vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("fetch", async (_: string, o: { body: string }) => { const b = JSON.parse(o.body); sent.push(b); return reply(told(b.k, b.g)); });
  await load();
});
afterEach(() => { stop(); stop = () => {}; vi.useRealTimers(); vi.unstubAllGlobals(); });

it("a thumb that slipped can tap another grade for a moment, and nothing is sent before that is over", async () => {
  stop = box.watchGuesses(5);
  box.putGuess({ ...slab, who: 5, guess: 9.5 });
  await vi.advanceTimersByTimeAsync(box.HOLD_MS - 200);
  box.putGuess({ ...slab, who: 5, guess: 8 });
  await vi.advanceTimersByTimeAsync(box.HOLD_MS - 200);
  expect(sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(400);
  expect(sent).toMatchObject([{ g: 8, w: 5 }]);
  expect(box.guessesNow().told["5:abcd1234"].answer.said).toBe(8);
  // Final now.
  box.putGuess({ ...slab, who: 5, guess: 7 });
  await vi.advanceTimersByTimeAsync(10_000);
  expect(sent).toHaveLength(1);
});
it("without signal it is final once it was tried", async () => {
  vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
  stop = box.watchGuesses(5);
  box.putGuess({ ...slab, who: 5, guess: 9 });
  await vi.advanceTimersByTimeAsync(box.HOLD_MS + 100);
  box.putGuess({ ...slab, who: 5, guess: 8 });
  expect(box.guessesNow()).toMatchObject({ lost: true, unsent: [{ guess: 9 }] });
});
it("a guess that waits is never sent into somebody else's account, and an answer is not shown to them", async () => {
  vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
  stop = box.watchGuesses(5);
  box.putGuess({ ...slab, who: 5, guess: 9 });
  await vi.advanceTimersByTimeAsync(box.HOLD_MS + 100);
  await load();
  vi.stubGlobal("fetch", async (_: string, o: { body: string }) => { const b = JSON.parse(o.body); sent.push(b); return reply(told(b.k, b.g)); });
  stop = box.watchGuesses(6);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sent).toEqual([]);
  stop();
  // Back in their own account it goes.
  stop = box.watchGuesses(5);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sent).toMatchObject([{ g: 9, w: 5 }]);
  expect(Object.keys(box.guessesNow().told)).toEqual(["5:abcd1234"]);
});
it("damaged entries do not stop it", async () => {
  store.set("showswap:guess", JSON.stringify([null, 5, { key: "x" }, { ...slab, guess: 9, at: "now" }, { ...slab, key: "abcd0001", guess: 9, tap: "tap-00000001", at: Date.now() - 60_000 }]));
  stop = box.watchGuesses(5);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(sent).toMatchObject([{ k: "abcd0001" }]);
  stop();
});
