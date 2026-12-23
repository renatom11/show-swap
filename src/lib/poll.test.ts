import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextAsk, poll } from "./poll";

const MINUTE = 60_000;
let page: EventTarget & { visibilityState: string }, screen: EventTarget, asked: number, end: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  screen = new EventTarget();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", screen);
  asked = 0;
  end = () => {};
});
afterEach(() => { end(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const pass = async (ms: number) => { const before = asked; await vi.advanceTimersByTimeAsync(ms); return asked - before; };
const turn = (to: "visible" | "hidden") => { page.visibilityState = to; page.dispatchEvent(new Event("visibilitychange")); };
const touch = () => screen.dispatchEvent(new Event("pointerdown"));

describe("asking again and again", () => {
  it("goes on while somebody is there, and stops with the page", async () => {
    end = poll(() => { asked++; }, 4000);
    expect(await pass(MINUTE)).toBe(15);
    end();
    expect(await pass(MINUTE)).toBe(0);
  });
  it("stops in a hidden tab and asks at once when it is back", async () => {
    end = poll(() => { asked++; }, 4000);
    turn("hidden");
    expect(await pass(60 * MINUTE)).toBe(0);
    turn("visible");
    expect(asked).toBe(1);
    expect(await pass(8000)).toBe(2);
  });
  it("does not ask for what is fresh", async () => {
    end = poll(() => { asked++; }, 60_000, { fresh: 20_000 });
    await pass(5000); turn("hidden"); turn("visible");
    expect(await pass(0)).toBe(0);
    turn("hidden"); await pass(30_000); turn("visible");
    expect(asked).toBe(1);
  });
  it("asks less often when nobody touches the page, and at once when somebody does", async () => {
    end = poll(() => { asked++; }, 4000);
    await pass(5 * MINUTE);
    expect(await pass(4 * MINUTE)).toBe(15);
    await pass(20 * MINUTE);
    expect(await pass(10 * MINUTE)).toBe(10);
    await pass(30_000);
    touch();
    expect(await pass(1)).toBe(1);
    expect(await pass(20_000)).toBe(5);
  });
  it("keeps going on a page that is there to be looked at", async () => {
    end = poll(() => { asked++; }, 3000, { display: true });
    await pass(60 * MINUTE);
    expect(await pass(MINUTE)).toBe(20);
  });
  it("asks less often while no answer comes", async () => {
    let up = false;
    end = poll(() => { asked++; if (!up) throw new Error("no"); }, 3000, { display: true });
    await pass(5 * MINUTE);
    expect(await pass(5 * MINUTE)).toBe(5);
    up = true;
    await pass(MINUTE);
    expect(await pass(MINUTE)).toBe(20);
  });
  it("does not ask twice at a time", async () => {
    end = poll(() => { asked++; return new Promise(() => {}); }, 3000);
    await pass(10_000); turn("hidden"); turn("visible"); touch();
    expect(await pass(MINUTE)).toBe(0);
    expect(asked).toBe(1);
  });
  it("never asks sooner than it was told to", () => {
    for (const every of [3000, 15_000, 120_000, 300_000]) for (const idle of [0, 5 * MINUTE, 60 * MINUTE]) for (const misses of [0, 1, 50]) {
      expect(nextAsk(every, idle, misses)).toBeGreaterThanOrEqual(every);
      expect(nextAsk(every, idle, misses)).toBeLessThanOrEqual(5 * MINUTE);
    }
  });
});
