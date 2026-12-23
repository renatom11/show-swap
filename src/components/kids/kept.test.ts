import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Hunt } from "@/lib/kids/types";
import { POCKET_PATH } from "@/lib/pocket/names";
import { begin, find, keepHunt, keptHunt, next } from "./kept";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const hunt = { v: 1, slug: "a-show", tasks: [{}, {}] } as unknown as Hunt;

it("counts one find for two taps, and ends after the last", () => {
  let k = begin(hunt);
  k = find(find(k));
  expect(k).toMatchObject({ found: [0], told: true, at: 0 });
  k = next(k);
  expect(k).toMatchObject({ found: [0], told: false, at: 1 });
  k = next(next(k));
  expect(k).toMatchObject({ found: [0], at: 2 });
  expect(find(k)).toBe(k);
});
it("goes on after a reload, at its own show and for half a day", () => {
  vi.useFakeTimers({ toFake: ["Date"], now: 1_900_000_000_000 });
  keepHunt(next(find(begin(hunt))));
  expect(keptHunt("a-show")).toMatchObject({ at: 1, found: [0] });
  expect(keptHunt("another")).toBeNull();
  vi.setSystemTime(1_900_000_000_000 + 13 * 3600_000);
  expect(keptHunt("a-show")).toBeNull();
  keepHunt(null);
  expect(store.size).toBe(0);
});
it("lasts as long as the page where nothing can be kept", () => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => { throw new Error("full"); }, removeItem: () => {} });
  keepHunt(begin(hunt));
  expect(keptHunt("a-show")).toMatchObject({ at: 0 });
  keepHunt(null);
  expect(keptHunt("a-show")).toBeNull();
});
it("opens without signal", () => { expect(POCKET_PATH.exec("/shows/a-show/kids")?.[2]).toBe("kids"); });
