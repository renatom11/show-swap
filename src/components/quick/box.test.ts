import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Box } from "./box";
import { dropQuickOfOthers, readQuick } from "./kept";

type Sent = { key: string; text: string; gone?: boolean };
let sent: Sent[][], signal: "good" | "none" | "answer lost" | number, server: Map<string, string>;
const listeners = new Map<string, () => void>();

/** "What kind?", as the server asks when it does not know. */
let asks: string[] | null = null;
/** A card there is no room for. */
let refuse = "";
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
  sent = []; signal = "good"; asks = null; refuse = ""; server = new Map();
  vi.stubGlobal("fetch", async (_: string, init: { body: string }) => {
    if (signal === "none") throw new TypeError("Failed to fetch");
    const { lines } = JSON.parse(init.body) as { lines: Sent[] };
    sent.push(lines);
    if (typeof signal === "number") return Response.json({ error: "No" }, { status: signal });
    for (const l of lines) if (l.gone) server.delete(l.key); else if (l.text !== refuse) server.set(l.key, l.text);
    if (signal === "answer lost") throw new TypeError("network changed");
    return Response.json({ lines: Object.fromEntries(lines.map((l) => [l.key, refuse && l.text === refuse ? { error: "Full", out: true } : asks && !(l as { same?: boolean }).same ? { kinds: asks } : l.gone ? { card: 7 } : {}])), shown: server.size, looked: 0, ...(refuse && { room: 0 }) });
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
  it("that were not taken say so, also after a reload, and there is room again once something was sold", async () => {
    const box = open(); box.meet({ lines: [], shown: 0, looked: 0, room: 1 });
    expect(box.get().room).toBe(1);
    refuse = "mew"; box.add({ text: "lugia" }); box.add({ text: "mew" }); await later();
    expect(box.get().lines.map((l) => [l.text, l.error, l.out])).toEqual([["lugia", undefined, undefined], ["mew", "Full", true]]);
    expect(box.get()).toMatchObject({ shown: 1, room: 0 });
    const again = open(), known = { lines: [{ key: box.get().lines[0].key, text: "lugia" }], shown: 1, looked: 0, room: 0 };
    again.meet(known);
    expect(again.get().lines.map((l) => [l.text, l.out])).toEqual([["lugia", undefined], ["mew", true]]);
    again.meet({ ...known, room: 3 });
    expect(again.get().room).toBe(3);
    // Taken off the list: it was never a card, so nothing is left of it.
    refuse = ""; again.change(again.get().lines[1].key, { gone: true }); await later();
    expect(again.get().lines.map((l) => l.text)).toEqual(["lugia"]);
  });
  it("of another account: what arrived goes, what did not stays for them", async () => {
    const box = open(); box.add({ text: "lugia" }); await later();
    signal = "none"; box.add({ text: "mew" });
    dropQuickOfOthers(8);
    expect(readQuick(7, "show").map((l) => l.text)).toEqual(["mew"]);
    expect(readQuick(8, "show")).toEqual([]);
  });
});

describe("Take out", () => {
  it("says at once that it is out, and puts the same line back without writing on the card", async () => {
    const box = open(); box.add({ text: "lugia" }); await later();
    const [line] = box.get().lines;
    box.change(line.key, { gone: true }); await later(200);
    expect(box.get()).toMatchObject({ lines: [], shown: 0, out: { key: line.key, card: 7 } });
    box.back(line); await later(200);
    expect(sent.at(-1)).toEqual([{ key: line.key, text: "", back: true }]);
    expect(box.get().lines.map((l) => [l.key, l.text, l.back])).toEqual([[line.key, "lugia", undefined]]);
    await later(60_000);
    expect(sent).toHaveLength(3);
  });
  it("is put back in time without signal, also through a reload", async () => {
    const box = open(); box.add({ text: "lugia" }); await later();
    const [line] = box.get().lines;
    signal = "none"; box.change(line.key, { gone: true }); await later(200);
    box.back(line); vi.clearAllTimers(); signal = "good";
    const again = open(); await later(200);
    expect(sent.at(-1)).toMatchObject([{ key: line.key, back: true }]);
    expect(again.get().lines.map((l) => l.text)).toEqual(["lugia"]);
  });
});

describe("I bought it", () => {
  it("goes at once, one request for two quick ones, and is taken back the same way", async () => {
    const box = open();
    const a = box.buy({ text: "lugia" }), b = box.buy({ text: "mew" });
    await later(200);
    expect(sent.map((s) => s.map((l) => l.key))).toEqual([[a, b]]);
    expect(a).toMatch(/^b-[a-z0-9-]{8,}$/);
    box.change(a, { gone: true }); await later(200);
    expect([...server.values()]).toEqual(["mew"]);
    expect(box.get().lines.map((l) => l.key)).toEqual([b]);
  });
  it("waits on the phone without signal, and is one card when the answer got lost", async () => {
    signal = "answer lost";
    const box = open(); const a = box.buy({ text: "lugia" }); await later(200);
    expect(box.get()).toMatchObject({ offline: true });
    signal = "good"; await later(3000);
    expect(sent.flat().map((l) => l.key)).toEqual([a, a]);
    expect(server.size).toBe(1);
  });
  it("sends no more in one request than the server reads, and the rest right after", async () => {
    const box = open();
    for (let i = 0; i < 100; i++) box.buy({ text: `card ${i}` });
    await later(1000);
    expect(sent.map((s) => s.length)).toEqual([80, 20]);
  });
  it("is on the phone's list for the day, and then only in the case", async () => {
    const box = open(); box.buy({ text: "lugia" }); await later(200);
    vi.setSystemTime(Date.now() + 13 * 3600_000);
    expect(open().get().lines).toEqual([]);
  });
  it("a tap says that the words are the ones it sent before, and other words do not", async () => {
    const box = open();
    box.add({ text: "clemente" }); await later();
    const { key } = box.get().lines[0];
    box.change(key, { condition: "VG" }); await later();
    box.change(key, { text: "Roberto Clemente" }); await later();
    expect(sent.map(([l]) => (l as { same?: boolean }).same ?? false)).toEqual([false, true, false]);
  });
  it("asks what kind it is until that is answered, and says the answer once", async () => {
    asks = ["Baseball", "Pokemon"];
    const box = open();
    box.add({ text: "clemente" }); await later();
    const { key } = box.get().lines[0], kinds = () => box.get().lines[0].kinds;
    box.change(key, { condition: "VG" }); await later();
    expect(kinds()).toEqual(asks);
    box.change(key, { kind: "Baseball" }); await later();
    expect(kinds()).toBeUndefined();
    box.change(key, { condition: "EX" }); await later();
    expect(sent.map(([l]) => (l as { kind?: string }).kind ?? "")).toEqual(["", "", "Baseball", ""]);
  });
});
