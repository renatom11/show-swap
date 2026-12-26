// Somebody four hours away, who decides from the pages whether to go: how much of the hall is listed, where to park, and what is gone again.
import { type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown, path: "/", query: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ host: "cards.example", "x-forwarded-proto": "https" }),
}));
vi.mock("next/cache", async (whole) => ({ ...(await whole<object>()), revalidatePath: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); },
  notFound: () => { throw new Error("not found"); },
  usePathname: () => asks.path,
  useSearchParams: () => new URLSearchParams(asks.query),
  useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("next/font/google", () => ({ Archivo: () => ({ variable: "font" }) }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import SetsPage from "@/app/sets/page";
import { ShowList } from "@/app/_home/ShowList";
import ShowsPage from "@/app/shows/page";
import ShowPage, { generateMetadata as showMetadata } from "@/app/shows/[slug]/page";
import MapPage from "@/app/shows/[slug]/map/page";
import PostPage from "@/app/shows/[slug]/post/page";
import SlipsPage from "@/app/shows/[slug]/slips/page";
import WantsPage from "@/app/wants/page";
import { createShowAction } from "@/app/shows/actions";
import { addCardsToCase, addMissingList, createCard, createShow, createWants, getShow, getShowBySlug, listShows, registerForShow, saveShowMap, setShowHours, sweepWorth, updateShow } from "@/lib/data";
import { boardOf } from "@/lib/data/board";
import { freshDb, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { EMPTY_MAP } from "@/lib/floormap";
import type { Show, User } from "@/lib/types";

const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
let boss: User, walt: User, vendor: User, show: Show;
async function read(page: unknown, who: User | null, query: Record<string, string> = {}): Promise<string> {
  Object.assign(asks, { who, query: new URLSearchParams(query).toString() });
  const failed: unknown[] = [], node = await (page as (p: never) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve(query) } as never);
  const stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/<\/?(?:b|i|span|strong|a)\b[^>]*>/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
}
const put = (u: User, ...names: string[]) => { registerForShow(u.id, show.id, `A${u.id}`); addCardsToCase(u.id, show.id, names.map((name, i) => createCard(u.id, { name, category: "Pokemon", set_name: "Skyridge", card_number: String(i + 1), intent: "for_sale" }).id)); };

beforeEach(() => {
  freshDb();
  [boss, walt, vendor] = ["Boss", "Walt", "Vault"].map(makeUser);
  show = createShow(boss.id, { name: "Great Lakes Expo", starts_on: day(14), timezone: "UTC", table_count: 200 });
  // A floor map that draws fewer tables than the organizer says there are.
  const map = EMPTY_MAP;
  saveShowMap(boss.id, show.id, { ...map, booths: [1, 2, 3].map((n) => ({ label: `A${n}`, x: n, y: 1 })) as typeof map.booths });
  show = getShow(show.id)!;
});

describe("how much of the hall is listed", () => {
  it("is the same number at the top, in the search, over the map, at the want list and at a set: the organizer's", async () => {
    put(vendor, "Gengar", "Lugia");
    createWants(walt.id, ["gengar", ...Array.from({ length: 13 }, (_, i) => `nothing ${i}`)].map((query) => ({ query })));
    addMissingList(walt.id, { name: "Skyridge", numbers: "1-9" });
    const top = await read(ShowPage, walt), search = await read(ShowPage, walt, { q: "mickey mantle" }), list = await read(WantsPage, walt), sets = await read(SetsPage, walt, { show: show.slug }), map = await read(MapPage, walt);
    expect(top).toContain("About 200 tables · 1 on ShowSwap so far · 2 cards");
    for (const page of [search, list, sets]) expect(page).toContain("1 of about 200 tables is on ShowSwap so far, so it may well turn up.");
    expect(map).toContain("About 200 tables · 1 on ShowSwap so far · 2 cards.");
    expect(list).toContain("Not listed so far: 13");
    for (const page of [top, search, list, sets]) expect(page).not.toMatch(/Not here|of about 3 /);
  });
  it("is said on the cards of the front page and of the list of shows as on the page of the show", async () => {
    for (const i of [1, 2]) put(makeUser(`Table ${i}`), "Gengar");
    const said = "About 200 tables · 2 on ShowSwap so far · 2 cards";
    expect(await read(ShowPage, walt)).toContain(said);
    expect(await read(ShowsPage, null)).toContain(said);
    expect(await read(async () => ShowList({ title: "Shows", shows: listShows({ upcoming: true }) }), null)).toContain(said);
  });
  it("is counted the same way by the page, the map, the board, the slips and what goes out, a table without cards too", async () => {
    updateShow(boss.id, show.id, { table_count: 35, parking: "Free behind the hall." });
    put(vendor, "Gengar", "Lugia", "Mew");
    registerForShow(makeUser("Dot").id, show.id, "17");
    const said = "About 35 tables · 2 on ShowSwap so far · 3 cards", at = { params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve({}) };
    for (const page of [ShowPage, ShowsPage, MapPage]) expect(await read(page, walt)).toContain(said);
    expect(boardOf(getShowBySlug(show.slug)!).count).toBe(said);
    expect((await showMetadata(at)).description).toContain("About 35 tables. 2 are on ShowSwap so far, with 3 cards.");
    expect(await read(SlipsPage, boss)).toContain("About 35 tables. 2 are on ShowSwap so far, with 3 cards.");
    const post = await read(PostPage, boss);
    expect(post).toContain("About 35 tables. 2 are on ShowSwap so far, with 3 cards you can look up.");
    expect(post).toContain("Parking: Free behind the hall.");
    expect(post).not.toMatch(/2 vendors|\.\.|where to park/);
    expect(await read(ShowPage, walt, { q: "mickey mantle" })).toContain("2 of about 35 tables are on ShowSwap so far");
  });
  it("is not said where all have joined, and then what is not there is not here", async () => {
    updateShow(boss.id, show.id, { table_count: 1 });
    put(vendor, "Gengar");
    createWants(walt.id, ["gengar", ...Array.from({ length: 13 }, (_, i) => `nothing ${i}`)].map((query) => ({ query })));
    expect(await read(ShowPage, walt)).toContain("1 vendor · 1 card");
    expect(await read(WantsPage, walt)).toContain("Not here: 13");
  });
});

describe("parking", () => {
  it("stands beside the entry, or says that it is not given, while the show is to come", async () => {
    updateShow(boss.id, show.id, { entry: "$8", address: "1 Main St" });
    expect(await read(ShowPage, walt)).toMatch(/Not given yet: door times and parking\. Ask the organizer/);
    setShowHours(boss.id, show.id, [{ opens: 600, closes: 1020 }]);
    expect(await read(ShowPage, walt)).toContain("Parking: not given. Ask the organizer");
    updateShow(boss.id, show.id, { parking: "Free, enter by the north gate" });
    const page = await read(ShowPage, walt);
    expect(page).toMatch(/Entry: \$8 · Parking: Free, enter by the north gate/);
    expect(page).not.toMatch(/not given/i);
  });
  it("is asked of nobody: a show is listed with a name and a day, as before", async () => {
    asks.who = boss;
    const form = new FormData();
    form.set("name", "VFW Show"); form.set("starts_on", day(20)); form.set("timezone", "UTC");
    await expect(createShowAction({} as never, form)).rejects.toThrow(/sent to/);
    expect(getDb().prepare("SELECT parking, table_count FROM shows WHERE name = 'VFW Show'").get()).toEqual({ parking: "", table_count: 0 });
  });
});

describe("what is gone again", () => {
  it("stands on top of the want list that the alert leads to", async () => {
    put(vendor, "Gengar", "Lugia", "Mewtwo");
    createWants(walt.id, ["gengar", "lugia", "mewtwo"].map((query) => ({ query })));
    sweepWorth(show.id);
    expect(await read(WantsPage, walt, { at: show.slug })).not.toContain("Gone since");
    getDb().prepare("UPDATE show_looks SET looked = '2020-01-01'").run();
    getDb().prepare("DELETE FROM show_cards WHERE card_id IN (SELECT id FROM cards WHERE name IN ('Gengar', 'Lugia'))").run();
    const page = await read(WantsPage, walt, { at: show.slug });
    expect(page).toContain("Gone since you last looked Great Lakes Expo: 1 card for you is still there. Gengar, Skyridge · No longer listed Lugia, Skyridge · No longer listed");
    expect(page.indexOf("Gone since")).toBeLessThan(page.indexOf("Add a want"));
  });
});
