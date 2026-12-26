// The search box of a show answers a booth, a vendor and a place, and does not send anybody to a table nobody is at today: the pages as they are
// drawn with signal, and the ones a phone draws from its copy.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example" }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); },
  usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who }));
vi.mock("@/components/asks/AskBeacon", () => ({ AskBeacon: (p: { q: string }) => createElement("i", null, `[counted: ${p.q}]`) }));

import KidsPage from "@/app/shows/[slug]/kids/page";
import MapPage from "@/app/shows/[slug]/map/page";
import ShowPage from "@/app/shows/[slug]/page";
import WayPage from "@/app/shows/[slug]/way/page";
import { MapView, ShowView, WayView, type ViewProps } from "@/app/pocket/views";
import { KindPage } from "@/components/kids/KindList";
import {
  addCardsToCase, createShow, forgetPocket, getCase, getRegistration, getShowMap, markNotHere, pocketUpdate, registerForShow, saveImport, saveShowMap, sayHere, searchShow, searchShowBooths, searchShowPage, setKidsLine, setShowHours, tapAway,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { EMPTY_MAP, addRows } from "@/lib/floormap";
import { kindInPocket } from "@/lib/pocket/find";
import { unpack, type PocketUpdate } from "@/lib/pocket/format";
import { LEAVE } from "@/lib/search/place";
import type { Show, User } from "@/lib/types";

const NOW = Date.parse("2030-06-01T15:00:00Z");
let organizer: User, casey: User, show: Show;
const at = (u: User) => getRegistration(u.id, show.id)!.id;
let ortegas: User, corner: User;

async function draw(node: ReactNode): Promise<string> {
  const failed: unknown[] = [], stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const live = (page: unknown, query: Record<string, string>) => (page as (p: unknown) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug }), searchParams: Promise.resolve(query) }).then(draw);
const search = (q: string) => live(ShowPage, { q });
const copy = () => { forgetPocket(); return unpack((JSON.parse(pocketUpdate(show.slug, null, NOW)!.body!) as PocketUpdate).parts); };
const saved = (view: (p: ViewProps) => ReactNode, query: Record<string, string>) =>
  draw(createElement(view as never, { copy: copy(), mine: null, base: `/shows/${show.slug}`, query: new URLSearchParams(query), from: null, setFrom() {}, go() {} } as never));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  freshDb();
  asks.who = null;
  [organizer, casey, ortegas, corner] = ["Org", "Casey", "The Ortegas", "Corner Lot Wax"].map((n) => makeUser(n));
  show = createShow(organizer.id, { name: "Big Show", starts_on: "2030-06-01", timezone: "UTC" });
  setShowHours(organizer.id, show.id, [{ opens: 540, closes: 1320 }]);
  saveShowMap(organizer.id, show.id, {
    ...addRows({ ...EMPTY_MAP, cols: 14, rows: 14 }, { from: "A", to: "D", perRow: 12, aisleEvery: 2, gapEvery: 0, twoDigits: true, direction: "across" }),
    landmarks: [{ kind: "entrance", x: 0, y: 13, w: 2, h: 1 }, { kind: "restrooms", x: 8, y: 13, w: 3, h: 1 }],
  });
  const table = (u: User, booth: string, ...cards: string[]) => {
    registerForShow(u.id, show.id, booth);
    addCardsToCase(u.id, show.id, saveImport(u.id, "generic", cards.map((name) => imported({ name, dedupe_key: `${booth}${name}` }))).cardIds);
  };
  table(ortegas, "D09", "Al Kaline", "Cornerstone Mask Ogerpon");
  table(corner, "A05", "Mickey Mantle", "Lost Origin Pack");
});
afterEach(() => { vi.useRealTimers(); });

describe("a booth, a vendor or a place in the search box", () => {
  for (const [how, ask] of [["with signal", search], ["from the copy", (q: string) => saved(ShowView, { q })]] as const) {
    it(`${how}: the booth and the way there stand first`, async () => {
      for (const q of ["D09", "d9", "Ortegas"]) {
        const page = await ask(q);
        expect(text(page)).toMatch(/Booth D09 ?The Ortegas/);
        expect(page).toContain(`/shows/${show.slug}/way?to=D09`);
        expect(text(page)).not.toMatch(/Nobody has listed|turns up|Search other shows|is not in the saved copy/);
      }
    });
    it(`${how}: a vendor and the cards under the same word, the vendor first`, async () => {
      const page = text(await ask("corner"));
      expect(page.indexOf("Corner Lot Wax")).toBeGreaterThan(0);
      expect(page.indexOf("Cornerstone Mask Ogerpon")).toBeGreaterThan(page.indexOf("Corner Lot Wax"));
    });
    it(`${how}: any other search has nothing extra`, async () => {
      for (const q of ["lost origin", "mantle"]) expect(await ask(q)).not.toContain("data-place=");
    });
    it(`${how}: a place, or that the map has none`, async () => {
      expect(await ask("restroom")).toContain(`/shows/${show.slug}/way?to=restrooms`);
      const food = await ask("food");
      expect(text(food)).toContain("Not on this show’s map. Ask at the entrance.");
      expect(food).not.toContain("way?to=food");
    });
  }
  for (const [how, ask] of [["with signal", (q: Record<string, string>) => live(WayPage, q)], ["from the copy", (q: Record<string, string>) => saved(WayView, q)]] as const) {
    it(`${how}: the way to a table that nobody is at says so before the directions`, async () => {
      expect(await ask({ to: "D09" })).not.toContain("data-away-first");
      tapAway(ortegas.id, show.id, { op: "done", line: "", tap: "w1", ageMs: 0 });
      const page = await ask({ to: "D09" }), first = page.indexOf("data-away-first");
      expect(text(page)).toMatch(/To booth D09 +Gone home/);
      expect(first).toBeGreaterThan(0);
      expect(first).toBeLessThan(page.indexOf("The Ortegas"));
      expect(await ask({ to: "A05" })).not.toContain("data-away-first");
      tapAway(corner.id, show.id, { op: "away", minutes: 15, tap: "w2", ageMs: 0 });
      expect(text(await ask({ to: "A05" }))).toMatch(/To booth A05 +Back about 3:15 PM/);
    });
  }
  for (const [how, ask] of [["with signal", search], ["from the copy", (q: string) => saved(ShowView, { q })]] as const) {
    it(`${how}: what to do when the hall must be left, in words, without a way`, async () => {
      for (const q of ["fire alarm", "fire exit", "emergency exit", "evacuation", "evacuate", "alarm"]) {
        const page = await ask(q), said = text(page);
        for (const t of [LEAVE.title, ...LEAVE.lines, LEAVE.last]) expect(said, q).toContain(t);
        expect(page, q).not.toContain("/way?to=");
        expect(page.includes("/help#leave-hall"), q).toBe(how === "with signal");
      }
    });
    it(`${how}: the way out never without the line above it`, async () => {
      for (const q of ["exit", "way out", "where is the exit"]) {
        const page = await ask(q), line = page.indexOf("Hall being emptied? Not this way: follow the nearest EXIT sign."), way = page.indexOf("/way?to=entrance");
        expect([line > 0, way > line], q).toEqual([true, true]);
      }
      expect(text(await ask("entrance"))).not.toContain("Hall being emptied?");
    });
    it(`${how}: a card with such a word in its name is still found`, async () => {
      addCardsToCase(corner.id, show.id, saveImport(corner.id, "generic", ["Exit Light", "Alarm Clock", "Fire Energy"].map((name) => imported({ name, dedupe_key: name }))).cardIds);
      for (const [q, name] of [["exit", "Exit Light"], ["exit light", "Exit Light"], ["alarm", "Alarm Clock"], ["alarm clock", "Alarm Clock"], ["fire", "Fire Energy"], ["fire energy", "Fire Energy"]]) expect(text(await ask(q)), q).toContain(name);
      for (const q of ["fire", "fire energy"]) expect(await ask(q)).not.toContain("data-leave");
    });
  }
  it("does not count as something people ask for, unless it found cards", async () => {
    for (const q of ["D09", "Ortegas", "restroom", "kids", "refund", "lost"]) expect(text(await search(q)), q).toContain("[counted: ]");
    for (const q of ["corner", "mantle", "blastoise"]) expect(text(await search(q)), q).toContain(`[counted: ${q}]`);
  });
  it("leads to the help page for what is lost and for trouble", async () => {
    for (const q of ["lost slab", "complaint"]) expect(await search(q)).toContain(`href="/shows/${show.slug}/help"`);
  });
});

describe("the map's places", () => {
  it("are links to the way in words, with signal and without", async () => {
    for (const page of [await live(MapPage, {}), await saved(MapView, {})]) for (const to of ["restrooms", "entrance"]) expect(page).toContain(`/shows/${show.slug}/way?to=${to}`);
  });
  it("say on the way to the entrance that it is not the one for an emergency", async () => {
    expect(text(await saved(WayView, { to: "exit" }))).toContain("Hall being emptied? Not this way");
    expect(text(await saved(WayView, { to: "restrooms" }))).not.toContain("Hall being emptied?");
  });
  it("are led to and from by the copy too", async () => {
    expect(text(await saved(WayView, { to: "restrooms" }))).toMatch(/To the restrooms.* From the entrance, .*About \d+ steps.*The restrooms are/);
    expect(text(await saved(WayView, { to: "D09", from: "restrooms" }))).toMatch(/To booth D09 The Ortegas .*You, at the restrooms To D09 You are at the restrooms\. .*D09 is/);
    expect(text(await saved(WayView, { to: "food" }))).toContain("That booth is not on the map");
  });
});

describe("tables glad to see kids", () => {
  it("open as a list that says who trades, the same from the copy", async () => {
    setKidsLine(ortegas.id, at(ortegas), "A free card for every kid");
    const page = text(await live(KidsPage, { tables: "1" })), again = text(await draw(createElement(KindPage, { slug: show.slug, tables: kindInPocket(copy()) })));
    expect(page).toMatch(/Tables glad to see kids.*D09.*The Ortegas.*A free card for every kid.*(cards? for trade|No cards for trade listed)/);
    expect(page).toContain(again.trim());
    expect(text(await search("beginners"))).toContain("One table is glad to see kids : D09");
  });
});

describe("a table nobody is at today", () => {
  const map = () => getShowMap(show.id)!;
  beforeEach(() => { addCardsToCase(corner.id, show.id, saveImport(corner.id, "generic", [imported({ name: "Zed Kaline", dedupe_key: "z" })]).cardIds); });
  it("is none to walk to, and its cards come last, in every order", async () => {
    markNotHere(organizer.id, at(ortegas));
    asks.who = casey;
    const page = text(await search("kaline"));
    expect(page).toContain("2 cards for “kaline”");
    expect(page).toContain("1 booth to walk to");
    expect(page.lastIndexOf("Al Kaline")).toBeGreaterThan(page.lastIndexOf("Zed Kaline"));
    const absent = new Set([at(ortegas)]), names = (sort?: "high" | "low") => searchShowPage(show.id, { q: "kaline", absent }, sort).entries.map((e) => e.name);
    for (const sort of [undefined, "high", "low"] as const) expect(names(sort)).toEqual(["Zed Kaline", "Al Kaline"]);
    expect(searchShow(show.id, { q: "kaline" })).toHaveLength(2);
    expect(searchShowBooths(show.id, map(), { q: "kaline", absent })).toEqual({ booths: { A05: 1 }, elsewhere: 0 });
  });
  it("is said in the heading when it is the only one, without a way to walk there", async () => {
    markNotHere(organizer.id, at(ortegas));
    asks.who = casey;
    const page = text(await search("al kaline"));
    expect(page).toMatch(/1 card for “al kaline”, but its table is not here today/);
    expect(page).toContain("Not at the table today");
    expect(page).not.toMatch(/to walk to|At the table|Add to my walk/);
    const place = await search("D09");
    expect(text(place)).toMatch(/The Ortegas ?Not at the table today/);
    expect(place).not.toContain("way?to=D09");
    const phone = text(await saved(ShowView, { q: "al kaline" }));
    expect(phone).toContain("1 card, but its table is not here today");
    expect(phone).not.toMatch(/At the table|See them on the map/);
  });
  it("is as before once the vendor says they are here", async () => {
    asks.who = casey;
    const before = await search("al kaline");
    markNotHere(organizer.id, at(ortegas));
    sayHere(ortegas.id, at(ortegas));
    const page = text(await search("al kaline"));
    expect(page).toBe(text(before));
    expect(page).toMatch(/1 booth to walk to.*At the table.*Add to my walk/);
    expect(text(await saved(ShowView, { q: "al kaline" }))).toMatch(/Yes: 1 card at booth D09.*At the table/);
    expect(getCase(at(ortegas))).toHaveLength(2);
  });
});

describe("a table that the map does not have", () => {
  const more = (name: string, booth: string, card: string) => { const u = makeUser(name); registerForShow(u.id, show.id, booth); addCardsToCase(u.id, show.id, saveImport(u.id, "generic", [imported({ name: card, category: "", dedupe_key: `${name}${card}` })]).cardIds); return u; };
  it("is among those to walk to, with where to ask, also when it is the only one", async () => {
    more("Dot", "F33", "Kaline");
    expect(text(await search("kaline"))).toMatch(/2 booths to walk to.*D09.*F33.*Dot.*1 card.*F33 is not on the map\. Ask at the entrance\./);
    more("Sal", "", "Dave Bing");
    expect(text(await search("dave bing"))).toMatch(/1 table to walk to.*Sal.*Sal has not given a booth number\. Ask at the entrance\./);
    expect(text(await search("mantle"))).not.toContain("not on the map");
  });
  it("and what is only packs or bags is not called cards", async () => {
    more("Dot", "F33", "Misc. Tigers team bag");
    more("Sal", "A01", "Old Wax Packs");
    for (const ask of [search, (q: string) => saved(ShowView, { q })]) {
      expect(text(await ask("team bag"))).toMatch(/1 bag\b/);
      expect(text(await ask("wax pack"))).toMatch(/1 pack\b/);
      expect(text(await ask("kaline"))).toMatch(/1 card\b/);
    }
  });
});
