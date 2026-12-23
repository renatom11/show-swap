import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLEAN, blank } from "@/lib/best/look";
import { dropCopiesOfOthers, readKept, writeKept } from "./kept";

const look = (at: number, note = "") => ({ ...blank("k", "V", "A1"), at, front: CLEAN, note });
beforeEach(() => {
  const kept: Record<string, string> = {};
  // Object.keys(localStorage) lists what is kept, as in a browser.
  vi.stubGlobal("localStorage", new Proxy(kept, {
    get: (t, k) => k === "getItem" ? (key: string) => t[key] ?? null : k === "setItem" ? (key: string, v: string) => { t[key] = v; } : k === "removeItem" ? (key: string) => { delete t[key]; } : t[k as string],
  }));
});

describe("what a phone keeps of remarks", () => {
  it("goes at sign-out, and when somebody else signs in", async () => {
    writeKept(7, "show", { looks: { 1: look(5) }, unsent: [1, 99] });
    expect(readKept(7, "show").unsent).toEqual([1]);
    await dropCopiesOfOthers(7);
    expect(Object.keys(readKept(7, "show").looks)).toEqual(["1"]);
    await dropCopiesOfOthers(8);
    expect(readKept(7, "show").looks).toEqual({});
    writeKept(7, "show", { looks: { 1: look(5) }, unsent: [] });
    await dropCopiesOfOthers(null);
    expect(Object.keys(localStorage)).toEqual([]);
  });
  it("moves to the account that signs in, to be sent, and the newest stays", async () => {
    writeKept(0, "show", { looks: { 1: look(5, "before"), 2: look(5) }, unsent: [] });
    writeKept(7, "show", { looks: { 1: look(9, "after") }, unsent: [] });
    await dropCopiesOfOthers(null);
    expect(Object.keys(readKept(0, "show").looks)).toHaveLength(2);
    // Signing in as 7: what was kept for 7 went with the sign-out.
    await dropCopiesOfOthers(7);
    expect(readKept(0, "show").looks).toEqual({});
    expect(readKept(7, "show").looks[1].note).toBe("before");
    expect(readKept(7, "show").unsent).toEqual([1, 2]);
  });
  it("runs out, and does not trust what it reads", () => {
    vi.useFakeTimers();
    writeKept(7, "show", { looks: { 1: look(5) }, unsent: [] });
    vi.advanceTimersByTime(15 * 86_400_000);
    expect(readKept(7, "show").looks).toEqual({});
    vi.useRealTimers();
    localStorage.setItem("showswap:copies:7:show", "{broken");
    expect(readKept(7, "show").looks).toEqual({});
  });
});
