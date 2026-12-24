import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ourAnswer } from "./answer";

describe("an answer", () => {
  it("is ours when it has a word of ours in it, and nothing else is", async () => {
    const is = (body: unknown, status = 200) => ourAnswer<{ ok?: true; error?: string }>(typeof body === "string" ? new Response(body, { status }) : Response.json(body, { status }), "ok");
    expect(await is({ ok: true })).toEqual({ ok: true });
    expect(await is({ error: "No" }, 422)).toEqual({ error: "No" });
    for (const other of ["", "<html>Sign in to the Wi-Fi</html>", "null", "[]", "7", { login: "/portal" }, { error: { code: 511 } }, { error: "" }]) expect(await is(other), JSON.stringify(other)).toBeNull();
  });
});

// Everything that keeps taps on the phone until they are sent, tried in the same way.
const now = () => Date.now(), MY = "/my-shows/hall";
const plan = { v: 1, slug: "hall", cards: { c1: {} }, tables: [], done: [], loose: [], bag: [], sold: [], map: null, start: null, crowd: [] };
const listen = <T extends { subscribe: (f: () => void) => unknown }>(k: T): T => { k.subscribe(() => {}); return k; };
/** Taps once. What it gives back says how many taps still wait. */
const KEEPERS: [name: string, answer: object | ((sent: never) => object), tap: () => Promise<() => number>][] = [
  ["remarks about copies", { ok: true }, async () => { const { Keeper } = await import("./best/useLooks"), k = listen(new Keeper(1, "hall")); k.put(5, { at: now(), front: null, back: null, eye: 1, note: "", key: "", vendor: "", booth: "" }); return () => k.get().unsent.length; }],
  ["the round of somebody who sells", { plan }, async () => { const { Keeper } = await import("./sell/useSell"), k = listen(new Keeper(1, "hall")); k.learn(plan as never); k.tap({ op: "been", table: 3, at: now() } as never); return () => k.get().ops.length; }],
  ["quick add", (sent: { lines: { key: string }[] }) => ({ lines: Object.fromEntries(sent.lines.map((l) => [l.key, {}])) }), async () => { const { Box } = await import("./quick/box"), { isSent } = await import("./quick/kept"), k = listen(new Box(1, "hall")); k.add({ text: "Mew", grader: "", grade: "", condition: "", cert: "" }); return () => k.get().lines.filter((l) => !isSent(l)).length; }],
  ["boxes", { at: "x" }, async () => { const { Outbox } = await import("@/app/my-shows/[slug]/boxes/outbox"), k = listen(new Outbox(1, MY)); k.say({ op: "drop", key: "b" }); return () => k.get().queue.length; }],
  ["who has it", { ok: true }, async () => { const { Outbox } = await import("@/app/my-shows/[slug]/who/outbox"), k = listen(new Outbox("k", MY)); k.say({ op: "asked", q: "mew" }); return () => k.get().queue.length; }],
  ["the packing list", { results: [], saved_at: "x" }, async () => { const { Outbox } = await import("@/app/my-shows/[slug]/pack/outbox"), k = listen(new Outbox("k", MY)); k.tick([4], "floor"); return () => k.get().queue.length; }],
  ["stepping away", { now: 1, view: null }, async () => { const { Outbox } = await import("@/app/my-shows/[slug]/away/outbox"), k = listen(new Outbox("k", MY)); k.tap({ op: "back" }); return () => k.get().queue.length; }],
  ["marks in the photo of a case", { ok: true }, async () => { const { putDot } = await import("./casephoto/taps"); putDot(1, "/shows/hall", { photo: 1, card: 2, x: 3, y: 4, on: true }); return () => (JSON.parse(localStorage.getItem("showswap:dots") ?? "[]") as unknown[]).length; }],
  ["guesses at a covered slab", { ok: true, told: {} }, async () => { const { putGuess, waitingGuesses } = await import("./guess/box"); putGuess({ who: 0, slug: "hall", table: 1, key: "abcd1234", guess: 9 }); return waitingGuesses; }],
];
describe("taps that wait on the phone", () => {
  const store = new Map<string, string>();
  let reply: (sent: never) => Response;
  beforeEach(() => {
    vi.useFakeTimers(); vi.resetModules(); store.clear();
    const events = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible", hidden: false };
    vi.stubGlobal("window", events); vi.stubGlobal("document", events);
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    vi.stubGlobal("fetch", async (_url: string, init: { body: string }) => reply(JSON.parse(init.body) as never));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it.each(KEEPERS)("%s: a page of the hall's Wi-Fi is not an answer", async (_name, answer, tap) => {
    reply = () => new Response("<html>Sign in to the Wi-Fi</html>");
    const left = await tap();
    for (const status of [200, 401, 403, 404, 429, 511]) {
      reply = () => new Response("<html>", { status });
      await vi.advanceTimersByTimeAsync(130_000);
      expect(left(), String(status)).toBe(1);
    }
    reply = () => Response.json({ redirect: "/portal" });
    await vi.advanceTimersByTimeAsync(130_000);
    expect(left()).toBe(1);
    reply = (sent) => Response.json(typeof answer === "function" ? answer(sent) : answer);
    await vi.advanceTimersByTimeAsync(130_000);
    expect(left()).toBe(0);
  });
});
