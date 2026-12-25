// The floor map says where the walk goes next, to whoever has one.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import MapPage from "@/app/shows/[slug]/map/page";
import { addCardsToCase, addToWalk, createCard, createShow, finishStop, getCase, getWalk, registerForShow, saveShowMap, todayIso } from "@/lib/data";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { EMPTY_MAP, addNumbers } from "@/lib/floormap";
import type { Show, User } from "@/lib/types";

let fan: User, show: Show, card: number;
beforeEach(() => {
  freshDb();
  const org = makeUser("Org"), vault = makeUser("Vintage Vault");
  fan = makeUser("Omar");
  show = createShow(org.id, { name: "Hall", starts_on: todayIso(), timezone: "UTC" });
  saveShowMap(org.id, show.id, addNumbers(EMPTY_MAP, { first: 1, last: 12, rows: 2, aisleEvery: 2, gapEvery: 0, direction: "across" }));
  const reg = registerForShow(vault.id, show.id, "7").id;
  addCardsToCase(vault.id, show.id, [createCard(vault.id, { name: "Mew" }).id]);
  card = getCase(reg)[0].show_card_id;
  asks.who = fan;
});
const page = async () => renderToStaticMarkup(await MapPage({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) })).replace(/<!-- -->/g, "");
const signs = (html: string) => [html.includes("data-next-stop"), html.includes("next on your walk"), html.includes("fill-[#ffe23d]"), html.includes("Next on your walk</li>")];

it("has a line and a yellow box for the next stop, and a way to the walk", async () => {
  addToWalk(fan.id, card);
  const html = await page();
  expect(signs(html)).toEqual([true, true, true, true]);
  expect(html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ")).toContain("Next on your walk: 7, Vintage Vault. Show me the way");
  expect(html).toMatch(new RegExp(`href="/shows/${show.slug}/walk"[^>]*>Show me the way`));
  finishStop(fan.id, show.id, getWalk(fan.id, show.id).stops[0].id);
  expect(signs(await page())).toEqual([false, false, false, false]);
});
it("has neither without a walk, signed out, or before the day", async () => {
  expect(signs(await page())).toEqual([false, false, false, false]);
  addToWalk(fan.id, card);
  asks.who = null;
  expect(signs(await page())).toEqual([false, false, false, false]);
  asks.who = fan;
  getDb().prepare("UPDATE shows SET starts_on = '2999-01-01', ends_on = '2999-01-02'").run();
  expect(signs(await page())).toEqual([false, false, false, false]);
});
