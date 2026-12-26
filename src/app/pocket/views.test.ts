// The saved copy says what the page of the show says: a card with only the surname before "nobody", and one number for what is still there.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { showToday } from "@/lib/format";
import { addCardsToCase, createCard, createShow, forgetPocket, getCase, getShow, pocketUpdate, registerForShow, setStatus } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { unpack, type PocketShow, type PocketUpdate } from "@/lib/pocket/format";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }));
const { ShowView, VendorView, WalkView } = await import("./views");

it("leads to the surname and never says nobody, and counts only what is still there", () => {
  freshDb(); forgetPocket();
  const me = makeUser("Dwayne"), show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id, reg = registerForShow(me.id, show, "A1").id;
  for (const [name, category] of [["Yastrzemski", ""], ["Steve Largent", "Non-sport"], ["Largent", ""]]) addCardsToCase(me.id, show, [createCard(me.id, { name, category, set_name: "Topps", condition: name === "Yastrzemski" ? "EX-MT" : "" }).id]);
  setStatus(me.id, getCase(reg).find((e) => e.name === "Steve Largent")!.show_card_id, "sold");
  const copy: PocketShow = unpack((JSON.parse(pocketUpdate(getShow(show)!.slug, "", Date.now())!.body!) as PocketUpdate).parts);
  const props = (q: string) => ({ copy, mine: null, base: "/shows/hall", query: new URLSearchParams(q && { q }), from: "", go: () => {} }) as unknown as Parameters<typeof ShowView>[0];
  const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "), look = (q: string) => words(renderToStaticMarkup(createElement(ShowView, props(q))));
  const yaz = look("carl yastrzemski");
  expect(yaz).toContain("1 card listed only as “Yastrzemski”");
  expect(yaz).toContain("Yastrzemski · Topps · EX-MT");
  expect(yaz).not.toMatch(/nobody|not in the saved copy/i);
  const steve = look("steve largent");
  expect(steve.indexOf("Listed only as “Largent”")).toBeGreaterThan(0);
  expect(steve.indexOf("Listed only as “Largent”")).toBeLessThan(steve.indexOf("Steve Largent"));
  expect([look(""), words(renderToStaticMarkup(createElement(VendorView, { ...props(""), id: reg })))].map((t) => /Dwayne.*?(\d+) cards?\b/.exec(t)?.[1])).toEqual(["2", "2"]);
});

it("says once, and soon, that a tick arrived", () => {
  freshDb(); forgetPocket();
  const me = makeUser("Luc"), show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id, reg = registerForShow(me.id, show, "A12").id;
  const copy: PocketShow = unpack((JSON.parse(pocketUpdate(getShow(show)!.slug, "", Date.now())!.body!) as PocketUpdate).parts), now = Date.now();
  const stop = { number: 1, show_vendor_id: reg, vendor_name: "Luc", booth: "A12", items: [], directions: [], path: [] };
  const said = (ago: number, came = true) => renderToStaticMarkup(createElement(WalkView, { copy, mine: { owner: 1, holds: [], bring: [], start: null, more: 0, stops: [stop] }, base: "/shows/hall", query: new URLSearchParams(), from: "", go: () => {}, now, last: { stop: reg, say: "done", at: now - ago, came } } as unknown as Parameters<typeof WalkView>[0])).includes("It arrived:");
  expect([said(5_000), said(5_000, false), said(10 * 60_000)]).toEqual([true, false, false]);
});

it("keeps the filters of the address without signal, and says how to choose others", () => {
  freshDb(); forgetPocket();
  const me = makeUser("Gil"), show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id;
  registerForShow(me.id, show, "A3");
  for (const [name, category, grader, grade] of [["Jordan", "Basketball", "PSA", "10"], ["Elway", "Football", "BGS", "9.5"], ["Bird", "Basketball", "PSA", "8"], ["Mew", "Pokemon", "PSA", "10"]]) addCardsToCase(me.id, show, [createCard(me.id, { name, category, grader, grade }).id]);
  const copy: PocketShow = unpack((JSON.parse(pocketUpdate(getShow(show)!.slug, "", Date.now())!.body!) as PocketUpdate).parts);
  const look = (address: string) => renderToStaticMarkup(createElement(ShowView, { copy, mine: null, base: "/shows/hall", query: new URLSearchParams(address), from: "", go: () => {} } as unknown as Parameters<typeof ShowView>[0])).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const filtered = look("category=Basketball,Football&min=&graded=9-up");
  expect(filtered).toContain("Only Basketball, Football, graded 9 and up.");
  expect(filtered).toContain("Without signal you can’t change filters here.");
  expect(["Jordan", "Elway", "Bird", "Mew"].map((n) => filtered.includes(n))).toEqual([true, true, false, false]);
  expect(look("q=basketball football psa 9 or 10")).toContain("Showing Basketball or Football, PSA 9 or 10 .");
});
