// The floor map says where the walk goes next, to whoever has one.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams(), notFound: () => { throw new Error("not found"); } }));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));

import MapPage from "@/app/shows/[slug]/map/page";
import { addCardsToCase, addToWalk, createCard, createShow, finishStop, getCase, getWalk, callNumber, registerForShow, saveShowMap, setWalkHere, takeNumber, todayIso } from "@/lib/data";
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
describe("while their turn is close or called at another table", () => {
  const words = (html: string) => html.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
  const box = (html: string, label: string) => new RegExp(`<g[^>]*data-booth="${label}"[^>]*>.*?</g>`).exec(html)![0];
  let slabs: User, line: number;
  beforeEach(() => {
    slabs = makeUser("Slabs");
    line = registerForShow(slabs.id, show.id, "3").id;
    addCardsToCase(slabs.id, show.id, [createCard(slabs.id, { name: "Lugia" }).id]);
    addToWalk(fan.id, card);
    takeNumber(fan.id, line);
  });
  it("names and marks that booth first, and the walk's next stop after it", async () => {
    const html = await page(), text = words(html);
    expect(text).toContain("Your turn is close at 3. Go there first. Number 1. When they are free, this phone shows it, and they call it.After that, on your walk: 7, Vintage Vault. Show me the way");
    expect(text).not.toContain("Next on your walk");
    expect(box(html, "3")).toContain("fill-[#ffe23d] stroke-[#171500]");
    expect(box(html, "3")).toMatch(/aria-label="Booth 3, Slabs, 1 card\. Your turn is close at 3\. Go there first"/);
    expect(box(html, "7")).toContain("fill-[#171500] stroke-[#ffe23d]");
    expect(box(html, "7")).toMatch(/aria-label="Booth 7, Vintage Vault, 1 card, after that on your walk"/);
    expect(html).toMatch(/Your turn, first<\/li>.*After that on your walk<\/li>/);
    callNumber(slabs.id, show.id, { n: 1, tap: "t1", ageMs: 0 });
    expect(words(await page())).toContain("It is your turn at 3. Go there first. Number 1.");
  });
  it("says nothing twice when that table is the next stop, does not send them where they are, and needs no walk", async () => {
    setWalkHere(fan.id, show.id, "3");
    expect(words(await page())).toContain("Your turn is close, and you are at 3.");
    // "Done here" at 7 is where they are then.
    finishStop(fan.id, show.id, getWalk(fan.id, show.id).stops[0].id);
    setWalkHere(fan.id, show.id, "3");
    const alone = await page();
    expect(alone).not.toContain("data-next-stop");
    expect(box(alone, "3")).toContain("Your turn is close, and you are at 3");
    expect(words(alone)).not.toContain("Show me the way");
    addToWalk(fan.id, getCase(line)[0].show_card_id);
    expect(await page()).not.toContain("data-next-stop");
  });
});
