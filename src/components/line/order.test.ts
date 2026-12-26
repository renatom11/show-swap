// The number that still runs stands above everything that is over.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { MyNumber } from "@/lib/line/words";
import type { Kept } from "./kept";

// Read out by a page, and there is none here.
vi.mock("../aloud", () => ({ aloud: () => {}, aloudNews: () => {} }));

let path = "/shows/hall";
vi.mock("next/navigation", () => ({ usePathname: () => path, useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
const { EndedOnes, LineBar } = await import("./LineBar");

const n = (id: number, state: string, over = {}): MyNumber => ({ id, table: id, state, number: `A${id}`, vendor: `Table ${id}`, booth: `B${id}`, before: 2, href: `/shows/hall/vendors/${id}`, way: [], why: "Nobody was called at Table 9.", back: false, ...over }) as unknown as MyNumber;
const kept = (...numbers: MyNumber[]) => ({ who: 1, slug: "hall", at: Date.now(), numbers }) as unknown as Kept;
const bar = (k: Kept, news = false) => renderToStaticMarkup(createElement(LineBar, { kept: k, lost: false, shown: 0, news }));

it("shows the running number in the first strip and the ended ones in the last", () => {
  const k = kept(n(9, "over"), n(8, "passed"), n(20, "waiting"), n(21, "called"));
  expect([...bar(k).matchAll(/data-line-(\w+)/g)].map((m) => m[1])).toEqual(["called", "bar"]);
  expect([...renderToStaticMarkup(createElement(EndedOnes, { kept: k })).matchAll(/data-line-ended="(\w+)"/g)].map((m) => m[1])).toEqual(["passed", "over"]);
});
it("leaves it to the page of that table, unless something else would stand above it there", () => {
  path = "/shows/hall/vendors/20";
  expect(bar(kept(n(20, "waiting")))).toBe("");
  expect(bar(kept(n(20, "waiting")), true)).toContain("A20");
  expect(bar(kept(n(20, "waiting"), n(9, "over")))).toContain("A20");
});
it("has the strips in that order on the page", async () => {
  const { readFileSync } = await import("node:fs"), src = readFileSync(new URL("./LineStrip.tsx", import.meta.url), "utf8");
  const at = ["<Bar ", "<NewsStrip ", "<EndedOnes "].map((s) => src.indexOf(s));
  expect(at.every((x) => x > 0) && at[0] < at[1] && at[1] < at[2]).toBe(true);
});
