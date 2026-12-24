import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { DigTable } from "@/lib/dig/boxes";
import { POCKET_PATH } from "@/lib/pocket/names";
import { dropDigOfOthers, keepMark, keepTable, readDig } from "./kept";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());
const table = (id: number) => ({ show_vendor_id: id, vendor: "V", booth: "C04", boxes: [] }) as DigTable;

it("keeps the last tables and what was tapped, for one account at one show", () => {
  for (const id of [1, 2, 3, 4, 5, 5]) keepTable("a-show", 7, table(id));
  keepMark("a-show", 7, "3:17", true);
  expect(readDig("a-show", 7)).toMatchObject({ marks: { "3:17": true } });
  expect(readDig("a-show", 7)!.tables.map((t) => t.show_vendor_id)).toEqual([5, 4, 3, 2]);
  expect(readDig("another", 7)).toBeNull();
  expect(readDig("a-show", 8)).toBeNull();
  dropDigOfOthers(7);
  expect(readDig("a-show", null)).not.toBeNull();
  dropDigOfOthers(null);
  expect(readDig("a-show", null)).toBeNull();
});
it("does not mind a phone that keeps nothing", () => {
  vi.stubGlobal("localStorage", { getItem() { throw new Error("no"); }, setItem() { throw new Error("no"); }, removeItem() { throw new Error("no"); } });
  keepTable("a-show", 7, table(1)); dropDigOfOthers(null);
  expect(readDig("a-show", 7)).toBeNull();
});
it("opens without signal", () => { expect(POCKET_PATH.exec("/shows/a-show/dig/12")?.[2]).toBe("dig/12"); expect(POCKET_PATH.test("/shows/a-show/dig")).toBe(false); });
