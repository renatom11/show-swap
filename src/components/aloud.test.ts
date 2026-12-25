import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aloud, aloudNews } from "./aloud";

/** Everything that stood in the live region, in order. */
let said: string[] = [], day = Date.now();
beforeEach(() => {
  vi.useFakeTimers({ now: (day += 86_400_000) });
  said = [];
  const region = { set textContent(t: string) { if (t) said.push(t); } };
  vi.stubGlobal("document", { querySelector: () => null, getElementById: () => region, addEventListener() {}, removeEventListener() {}, body: {}, activeElement: { id: "x" } });
  vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} });
});
afterEach(() => { vi.advanceTimersByTime(60_000); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("news that comes by itself", () => {
  it("says a message and a turn of the same moment in one go, the turn first", () => {
    aloudNews("Vintage Vault wrote to you.");
    aloudNews("Number 21, booth A12: You are next.", true);
    vi.advanceTimersByTime(300);
    expect(said).toEqual(["Number 21, booth A12: You are next. Vintage Vault wrote to you."]);
  });
  it("waits until the last thing has been said, and never takes its place", () => {
    aloudNews("Number 21: You are next.");
    vi.advanceTimersByTime(1000);
    aloudNews("Vintage Vault wrote to you.");
    vi.advanceTimersByTime(1000);
    expect(said).toEqual(["Number 21: You are next."]);
    vi.advanceTimersByTime(4000);
    expect(said).toEqual(["Number 21: You are next.", "Vintage Vault wrote to you."]);
  });
  it("lets the answer to a press go first, and is still heard", () => {
    aloudNews("Vintage Vault wrote to you.");
    aloud("Put away.");
    vi.advanceTimersByTime(1000);
    expect(said).toEqual(["Put away."]);
    vi.advanceTimersByTime(5000);
    expect(said).toEqual(["Put away.", "Vintage Vault wrote to you."]);
  });
});
