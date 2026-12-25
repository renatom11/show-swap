// The saved copy says what the page of the show says: a card with only the surname before "nobody", and one number for what is still there.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { showToday } from "@/lib/format";
import { addCardsToCase, createCard, createShow, forgetPocket, getCase, getShow, pocketUpdate, registerForShow, setStatus } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { unpack, type PocketShow, type PocketUpdate } from "@/lib/pocket/format";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }) }));
const { ShowView, VendorView } = await import("./views");

it("leads to the surname and never says nobody, and counts only what is still there", () => {
  freshDb(); forgetPocket();
  const me = makeUser("Dwayne"), show = createShow(makeUser("Org").id, { name: "Hall", starts_on: showToday(null) }).id, reg = registerForShow(me.id, show, "A1").id;
  for (const [name, category] of [["Yastrzemski", ""], ["Steve Largent", "Non-sport"], ["Largent", ""]]) addCardsToCase(me.id, show, [createCard(me.id, { name, category, set_name: "Topps" }).id]);
  setStatus(me.id, getCase(reg).find((e) => e.name === "Steve Largent")!.show_card_id, "sold");
  const copy: PocketShow = unpack((JSON.parse(pocketUpdate(getShow(show)!.slug, "", Date.now())!.body!) as PocketUpdate).parts);
  const props = (q: string) => ({ copy, mine: null, base: "/shows/hall", query: new URLSearchParams(q && { q }), from: "", go: () => {} }) as unknown as Parameters<typeof ShowView>[0];
  const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "), look = (q: string) => words(renderToStaticMarkup(createElement(ShowView, props(q))));
  const yaz = look("carl yastrzemski");
  expect(yaz).toContain("1 card listed only as “Yastrzemski”");
  expect(yaz).not.toMatch(/nobody|not in the saved copy/i);
  const steve = look("steve largent");
  expect(steve.indexOf("Listed only as “Largent”")).toBeGreaterThan(0);
  expect(steve.indexOf("Listed only as “Largent”")).toBeLessThan(steve.indexOf("Steve Largent"));
  expect([look(""), words(renderToStaticMarkup(createElement(VendorView, { ...props(""), id: reg })))].map((t) => /Dwayne.*?(\d+) cards?\b/.exec(t)?.[1])).toEqual(["2", "2"]);
});
