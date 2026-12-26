import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readOk, type Word } from "@/lib/word";

const at = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => at.path, useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }));
let H: typeof import("./heard"), L: typeof import("./WordLine");
const NOW = Date.parse("2030-06-01T18:10:00Z"), jar = new Map<string, string>();
const word = (id = 5, more: Partial<Word> = {}): Word => ({ id, slug: "motor", show: "Motor City", time: "2:10 PM", text: "The raffle starts at 2:30 by the stage.", until: NOW + 3_600_000, ...more });
beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  jar.clear();
  vi.stubGlobal("document", { get cookie() { return [...jar].map(([k, v]) => `${k}=${v}`).join("; "); }, set cookie(c: string) { const [k, v] = c.split(";")[0].split("="); jar.set(k, v); } });
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
  H = await import("./heard"); L = await import("./WordLine");
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const line = (props: Parameters<typeof L.WordLine>[0]) => renderToStaticMarkup(createElement(L.WordLine, props));

it("says who, when and what in one line, with OK and Report, and is no live region and not red", () => {
  at.path = "/shows/motor/walk";
  const page = line({ of: "motor", first: word() });
  expect(page).toContain("<b>From the organizer, 2:10 PM:</b> The raffle starts at 2:30 by the stage.");
  expect(page).toMatch(/OK<span class="sr-only">/);
  expect(page).toContain('href="/shows/motor/help#written"');
  expect(page).not.toMatch(/role=|aria-live|danger|alert/);
  expect(line({ of: "motor", first: null })).toBe("");
});
it("on other pages it names the show, and it never stands twice on the show’s own", () => {
  at.path = "/search";
  expect(line({ of: null, first: word() })).toContain("From the organizer of Motor City, 2:10 PM:");
  for (at.path of ["/shows/motor", "/shows/motor/cards/3"]) expect(line({ of: null, first: word() })).toBe("");
  at.path = "/shows/motor-two";
  expect(line({ of: null, first: word() })).toContain("of Motor City");
});
it("in the saved copy it carries its time, and has no link that needs signal", () => {
  const page = line({ of: "motor", first: word(), saved: true });
  expect(page).toContain("2:10 PM");
  expect(page).not.toContain("href");
});
it("OK puts it away on every page, also on the ones that are drawn later; a newer one stands again", () => {
  H.wordAlong(word()); H.wordOfPage("motor", word());
  expect([H.wordNow(null)?.id, H.wordNow("motor")?.id]).toEqual([5, 5]);
  H.putAway(5);
  expect([H.wordNow(null), H.wordNow("motor")]).toEqual([null, null]);
  expect(readOk(jar.get("showswap-ok"))).toEqual([5]);
  H.wordOfPage("motor", word(6));
  expect(H.wordNow("motor")?.id).toBe(6);
});
it("a correction stands again for whoever put the wrong one away, and says that it is one", () => {
  at.path = "/my-shows/motor";
  H.wordAlong(word()); H.putAway(5);
  H.wordAlong(word(6, { time: "2:20 PM", text: "The raffle starts at 3.", corrected: true }));
  expect(H.wordNow(null)?.id).toBe(6);
  expect(line({ of: null, first: word(6, { time: "2:20 PM", corrected: true }) })).toContain("From the organizer of Motor City, 2:20 PM, corrected:");
});
it("is over at its end, whatever the phone last heard", () => {
  H.wordOfPage("motor", word());
  vi.setSystemTime(NOW + 3_600_000);
  expect(H.wordNow("motor")).toBeNull();
});
it("a page or the news take it back; a copy that is some minutes old does not bring it back, and brings only a newer one", () => {
  H.wordOfPage("motor", null);
  expect(H.wordNow("motor")).toBeNull();
  H.wordOfCopy("motor", word(5));
  expect(H.wordNow("motor")?.id).toBe(5);
  H.wordOfPage("motor", null);
  H.wordOfCopy("motor", word(5));
  H.wordOfCopy("motor", undefined);
  expect(H.wordNow("motor")).toBeNull();
  H.wordOfCopy("motor", word(7));
  H.wordOfPage("motor", word(6));
  expect(H.wordNow("motor")?.id).toBe(7);
});
it("the word of one show is on no page of another", () => {
  H.wordOfPage("motor", word());
  expect([H.wordNow("lakeside"), H.wordNow(null)]).toEqual([undefined, undefined]);
  H.wordAlong(null);
  expect(H.wordNow(null)).toBeNull();
});
it("is read out once, not on each page", () => {
  expect([H.firstTime(5), H.firstTime(5), H.firstTime(6), H.firstTime(5)]).toEqual([true, false, true, false]);
});
it("comes with the news that the phone asks for anyway", async () => {
  vi.stubGlobal("location", { pathname: "/search" });
  const N = await import("../line/news"), news = { v: "b.1", alerts: 0, unread: 0, holds: [], waits: true, wrote: null, word: null };
  N.pageNews(7, news);
  H.wordAlong(null);
  N.hearNews({ ...news, v: "b.2", word: word() });
  expect(H.wordNow(null)?.id).toBe(5);
  N.hearNews(null);
  expect(H.wordNow(null)?.id).toBe(5);
});

// ---- two that stand together (PRIYA-29)
const two = () => word(6, { time: "2:20 PM", text: "The side door is closed.", also: word(5) });
it("two are two lines, the newest first, with one OK for both", () => {
  at.path = "/shows/motor";
  const page = line({ of: "motor", first: two() });
  expect(page).toMatch(/From the organizer, 2:20 PM:<\/b> The side door is closed\..*<b>2:10 PM:<\/b> The raffle starts/);
  expect(page.match(/>OK</g)).toHaveLength(1);
  H.wordOfPage("motor", two());
  H.putAway(6, 5);
  expect(H.wordNow("motor")).toBeNull();
});
it("whoever put the older one away reads the new one alone, and the same answer is one and the same thing", () => {
  H.wordOfPage("motor", word(5)); H.putAway(5);
  H.wordOfPage("motor", two());
  const now = H.wordNow("motor")!;
  expect([now.id, now.also]).toEqual([6, undefined]);
  expect(H.wordNow("motor")).toBe(now);
});
it("the older one stands alone when the newer one is over or taken back, and a page from before the newer one brings nothing back", () => {
  H.wordOfPage("motor", { ...two(), until: NOW + 1000 });
  vi.setSystemTime(NOW + 1000);
  expect(H.wordNow("motor")?.id).toBe(5);
  H.wordOfPage("motor", { ...word(5), last: 6 });
  expect(H.wordNow("motor")?.id).toBe(5);
  H.wordOfPage("motor", word(8)); H.wordOfPage("motor", word(5));
  expect(H.wordNow("motor")?.id).toBe(8);
});
