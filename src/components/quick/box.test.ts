import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Box } from "./box";
import { dropQuickOfOthers, readQuick } from "./kept";

type Sent = { key: string; text: string; gone?: boolean };
let sent: Sent[][], signal: "good" | "none" | "answer lost" | number, server: Map<string, string>;
const listeners = new Map<string, () => void>();

beforeEach(() => {
  vi.useFakeTimers();
  // As in a browser: the keys of what is kept are the object's own.
  const kept = Object.create({
    getItem(this: Record<string, string>, k: string) { return this[k] ?? null; },
    setItem(this: Record<string, string>, k: string, v: string) { this[k] = v; },
    removeItem(this: Record<string, string>, k: string) { delete this[k]; },
  });
  vi.stubGlobal("localStorage", kept);
  const on = { addEventListener: (n: string, f: () => void) => listeners.set(n, f), removeEventListener: (n: string) => listeners.delete(n) };
  vi.stubGlobal("window", on);
  vi.stubGlobal("document", { ...on, visibilityState: "visible" });
  sent = []; signal = "good"; server = new Map();
  vi.stubGlobal("fetch", async (_: string, init: { body: string }) => {
    if (signal === "none") throw new TypeError("Failed to fetch");
    const { lines } = JSON.parse(init.body) as { lines: Sent[] };
    sent.push(lines);
    if (typeof signal === "number") return Response.json({ error: "No" }, { status: signal });
    for (const l of lines) if (l.gone) server.delete(l.key); else server.set(l.key, l.text);
    if (signal === "answer lost") throw new TypeError("network changed");
    return Response.json({ lines: Object.fromEntries(lines.map((l) => [l.key, {}])), shown: server.size, looked: 0 });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
const later = (ms = 5000) => vi.advanceTimersByTimeAsync(ms);
const open = () => { const box = new Box(7, "show"); box.subscribe(() => {}); return box; };

describe("cards on their way", () => {
  it("wait a moment for the grade, and go together", async () => {
    const box = open();
    box.add({ text: "lugia" }); await later(1000);
    box.change(box.get().lines[0].key, { grader: "PSA", grade: "9" }); box.add({ text: "mew" });
    await later();
    expect(sent.map((s) => s.length)).toEqual([2]);
    expect(box.get()).toMatchObject({ shown: 2, offline: false });
    await later(60_000);
    expect(sent).toHaveLength(1);
  });
  it("stay on the phone without signal, through a reload, and go when it is back", async () => {
    signal = "none";
    const box = open();
    box.add({ text: "lugia" }); box.add({ text: "mew" }); await later();
    expect(box.get().offline).toBe(true);
    expect(readQuick(7, "show").map((l) => l.text)).toEqual(["lugia", "mew"]);
    vi.clearAllTimers();
    signal = "good";
    open(); await later(10);
    expect([...server.values()]).toEqual(["lugia", "mew"]);
  });
  it("go at once when the phone says that it is online", async () => {
    signal = "none";
    const box = open(); box.add({ text: "lugia" }); await later(20_000);
    signal = "good"; listeners.get("online")!(); await later(1);
    expect(server.size).toBe(1);
  });
  it("are the same card when only the answer was lost", async () => {
    signal = "answer lost";
    const box = open(); box.add({ text: "lugia" }); await later();
    expect(box.get().offline).toBe(true);
    signal = "good"; await later(10_000);
    expect(server.size).toBe(1);
    expect(new Set(sent.flat().map((l) => l.key)).size).toBe(1);
  });
  it("stay when the server refuses, which is not tried again by itself", async () => {
    signal = 401;
    const box = open(); box.add({ text: "lugia" }); await later(120_000);
    expect(sent).toHaveLength(1);
    expect(box.get().trouble).toMatch(/signed out/);
    expect(readQuick(7, "show")).toHaveLength(1);
  });
  it("of another account: what arrived goes, what did not stays for them", async () => {
    const box = open(); box.add({ text: "lugia" }); await later();
    signal = "none"; box.add({ text: "mew" });
    dropQuickOfOthers(8);
    expect(readQuick(7, "show").map((l) => l.text)).toEqual(["mew"]);
    expect(readQuick(8, "show")).toEqual([]);
  });
});
