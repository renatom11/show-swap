import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SellPlan } from "@/lib/sell/plan";
import { dropSellOfOthers, readSell, writeSell } from "./kept";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.useRealTimers();
  // Object.keys(localStorage) has the keys in a browser.
  vi.stubGlobal("localStorage", new Proxy({ getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }, { ownKeys: () => [...store.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }));
});
const plan = { v: 1, slug: "hall", cards: { c1: { key: "c1", name: "Mew", count: 1, value: null, face: null } }, tables: [], done: [], loose: [], bag: [], sold: [], map: null, start: null, crowd: [] } as unknown as SellPlan;
describe("the round on the phone", () => {
  it("belongs to one account, and goes with it", () => {
    writeSell(1, "hall", plan, []);
    writeSell(2, "hall", plan, []);
    store.set("other", "x");
    expect(readSell(1, "hall")?.plan.cards.c1.name).toBe("Mew");
    expect(readSell(3, "hall")).toBeNull();
    dropSellOfOthers(2);
    expect([readSell(1, "hall"), readSell(2, "hall")?.plan.slug]).toEqual([null, "hall"]);
    dropSellOfOthers(null);
    expect([...store.keys()]).toEqual(["other"]);
  });
  it("is gone after three days, and when the list is empty", () => {
    writeSell(1, "hall", plan, []);
    vi.useFakeTimers({ now: Date.now() + 4 * 86_400_000 });
    expect(readSell(1, "hall")).toBeNull();
    writeSell(1, "hall", plan, []);
    writeSell(1, "hall", { ...plan, cards: {} }, []);
    expect(store.size).toBe(0);
  });
});
