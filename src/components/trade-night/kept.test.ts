import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { KeptTable } from "./KeptTable";
import { dropTableOfOthers, keepTable, keptTable } from "./kept";

afterEach(() => vi.unstubAllGlobals());
const T = { path: "/shows/x/trade-night", who: 7, table: 4, round: 2, start: "Start with Ana.", until: 1000 };

it("keeps the table of the round on the phone, for this person, until the round is over", () => {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  keepTable(T);
  expect(keptTable(T.path, 999)).toEqual(T);
  expect(keptTable(T.path, 1001)).toBeNull();
  expect(keptTable("/shows/y/trade-night", 999)).toBeNull();
  dropTableOfOthers(7);
  expect(store.size).toBe(1);
  dropTableOfOthers(8);
  expect(store.size).toBe(0);
  keepTable(T);
  dropTableOfOthers(null);
  expect(store.size).toBe(0);
});
it("does without where nothing can be kept", () => {
  keepTable(T);
  expect(keptTable(T.path, 0)).toBeNull();
});
it("says the table without signal", () => {
  const html = renderToStaticMarkup(createElement(KeptTable, { t: T }));
  expect(html).toContain("Table 4");
  expect(html).toContain("Start with Ana.");
});
