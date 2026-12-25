import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); });
it("a page that only looks whose taps wait here sends them too, and says what waits", async () => {
  const kept = new Map([["box", JSON.stringify([{ who: 1, base: "/shows/a", at: 5, k: "x" }, { who: 2, base: "/shows/a", at: 6, k: "y" }])]]), sent: string[] = [], waits: number[] = [];
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => { sent.push(String(init.body)); return Response.json({ ok: true }); });
  const { outbox } = await import("./outbox");
  const box = outbox<{ who: number; base: string; at: number; k: string }>({ name: "box", keyOf: (t) => t.k, body: (t) => ({ k: t.k }), sortOut: (all) => ({ send: [...all], stale: [] }), tooLate: "", onChange: (u) => { waits.push(u.length); } });
  box.dropOthers(1); expect(sent).toEqual([]);
  box.flush(); box.flush();
  await vi.waitFor(() => expect(kept.has("box")).toBe(false));
  expect([sent, waits]).toEqual([['{"who":1,"k":"x"}'], [2, 1, 0]]);
});
