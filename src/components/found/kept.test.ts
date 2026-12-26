import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { beforeWord, keepRound, keptRound } from "./kept";

const store = new Map<string, string>(), noon = new Date(2030, 5, 1, 12).getTime();
beforeEach(() => {
  store.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: noon });
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it("has the last round for the rest of the day, at its own show", () => {
  keepRound("a-show", "#412/baseball/mid/no/box/sell", 4);
  keepRound("a-show", "#412/baseball+pokemon/mid/yes/lots/sell", 5);
  expect(keptRound("a-show")).toMatchObject({ hash: "#412/baseball+pokemon/mid/yes/lots/sell", tables: 5 });
  expect(keptRound("another")).toBeNull();
  vi.setSystemTime(noon + 11 * 3_600_000);
  expect(keptRound("a-show")).not.toBeNull();
  vi.setSystemTime(noon + 13 * 3_600_000);
  expect(keptRound("a-show")).toBeNull();
});
it("keeps no round without a table, and believes nothing that is not its own", () => {
  keepRound("a-show", "#412/magic/old/no/few/sell", 0);
  expect(store.size).toBe(0);
  for (const text of ["{", "7", "{}", '{"slug":"a-show"}']) { store.set("showswap:box", text); expect(keptRound("a-show"), text).toBeNull(); }
  vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
  keepRound("a-show", "#412/magic/old/no/few/sell", 2);
  expect(keptRound("a-show")).toBeNull();
});
it("says how many tables", () => {
  expect([beforeWord(5), beforeWord(1)]).toEqual(["Your five tables from before", "Your table from before"]);
});
