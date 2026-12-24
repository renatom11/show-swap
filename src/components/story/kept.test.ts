import { afterEach, expect, it, vi } from "vitest";
import { keepStory, readStory } from "./kept";

const store = new Map<string, string>();
afterEach(() => { store.clear(); vi.unstubAllGlobals(); });

it("remembers the page and that it was closed, and shrugs at what is not its own", () => {
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  expect(readStory()).toBeNull();
  keepStory({ story: "vendor", at: 2, shut: true });
  expect(readStory()).toEqual({ story: "vendor", at: 2, shut: true });
  for (const bad of ["{broken", "7", '{"story":"vendor","at":-1}', '{"at":1}']) { store.set("showswap:story", bad); expect(readStory()).toBeNull(); }
});
it("lasts as long as the tab when the browser keeps nothing", () => {
  vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
  keepStory({ story: "collector", at: 1, shut: false });
  expect(readStory()?.at).toBe(1);
});
