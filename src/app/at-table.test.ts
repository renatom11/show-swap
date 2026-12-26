// What visitors read about where a card is and what the number on it is not, with signal and from the copy on a phone; the cards of a post first;
// the search of one case; "Home" and "Hide it instead".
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
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));
vi.mock("@/components/asks/AskBeacon", () => ({ AskBeacon: (p: { q: string }) => createElement("i", null, `[counted: ${p.q}]`) }));

import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import CasePage from "@/app/my-shows/[slug]/page";
import HoldsPage from "@/app/reservations/page";
import SearchPage from "@/app/search/page";
import ShowPage from "@/app/shows/[slug]/page";
import VendorPage from "@/app/shows/[slug]/vendors/[showVendorId]/page";
import { CardView, ShowView, VendorView, type ViewProps } from "@/app/pocket/views";
import {
  addCardsToCase, saveBuying, confirmReservation, createShow, forgetPocket, requestReservation, getCase, getRegistration, keepPost, listNotifications, notify, pocketUpdate, registerForShow, removeManyFromCase, saveImport, saveShowMap, searchShow, setLocation, setNumbers, setShowHours, setStatus, tapAway,
} from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { EMPTY_MAP, addRows } from "@/lib/floormap";
import { unpack, type PocketUpdate } from "@/lib/pocket/format";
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
const live = (page: unknown, query: Record<string, string>, params = {}) => (page as (p: unknown) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve(query) }).then(draw);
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
    addCardsToCase(u.id, show.id, saveImport(u.id, "collectr", cards.map((name) => imported({ market_cents: 1200, name, dedupe_key: `${booth}${name}` }))).cardIds);
  };
  table(ortegas, "D09", "Umbreon", "Lugia", "Mew");
  table(corner, "A05", ...Array.from({ length: 38 }, (_, i) => `Filler ${i + 10}`), "Umbreon Gold", "Monkey D. Luffy");
});
afterEach(() => { vi.useRealTimers(); });

const entry = (u: User, name: string) => getCase(at(u)).find((c) => c.name === name)!.show_card_id;
const vendorPage = (u: User, query: Record<string, string> = {}) => live(VendorPage, query, { showVendorId: String(at(u)) });
const vendorCopy = (u: User) => draw(createElement(VendorView as never, { copy: copy(), mine: null, base: `/shows/${show.slug}`, query: new URLSearchParams(), from: null, setFrom() {}, go() {}, id: at(u) } as never));

describe("at the table", () => {
  it("is what every visitor's page and the saved copy say, and the number is not the price", async () => {
    const id = entry(ortegas, "Umbreon");
    const card = await live(CardPage, {}, { showCardId: String(id) });
    const kept = await draw(createElement(CardView as never, { copy: copy(), mine: null, base: `/shows/${show.slug}`, query: new URLSearchParams(), from: null, setFrom() {}, go() {}, id } as never));
    for (const page of [card, kept]) {
      expect(text(page)).toMatch(/\$12(\.00)? US dollars Not the price\. Ask at booth D09\./);
      expect(text(page)).toMatch(/At the table\b.*booth D09/i);
    }
    const lists = [await search("umbreon"), await saved(ShowView, { q: "umbreon" }), await vendorCopy(ortegas)];
    for (const page of lists) {
      expect(text(page)).toContain("At the table");
      expect(text(page).match(/The dollar number is not the price/g)).toHaveLength(1);
    }
    for (const page of [card, kept, ...lists, await vendorPage(ortegas)]) expect(text(page)).not.toMatch(/on the floor(?! map)/i);
  });
  it("is said in the same easy words when they ask for an amount, with signal and from the copy", async () => {
    for (const page of [await live(ShowPage, { q: "umbreon", max: "30" }), await search("umbreon under $30"), await saved(ShowView, { q: "umbreon under $30" })]) {
      expect(text(page).match(/The dollar number is not the price/g)).toHaveLength(1);
      expect(text(page)).not.toMatch(/The figure comes|names the price/);
    }
  });
  it("is found under both words, with signal and from the copy", async () => {
    setLocation(ortegas.id, entry(ortegas, "Lugia"), "behind_case");
    for (const ask of [search, (q: string) => saved(ShowView, { q })]) {
      for (const q of ["on the floor", "at the table"]) {
        const page = text(await ask(q));
        expect(page).toContain("42 cards");
        expect(page).not.toContain("Lugia");
      }
      expect(text(await ask("behind the case"))).toMatch(/1 card\b.*Lugia/);
    }
  });
  it("is what an alert from before the change says", () => {
    notify(casey.id, { kind: "want", text: "D09 has Umbreon. On the floor.", href: "/wants" });
    expect(listNotifications(casey.id)[0].text).toBe("D09 has Umbreon. At the table.");
  });
});

describe("the link in a post", () => {
  it("has the cards of the picture first and names what is gone", async () => {
    const code = keepPost(corner.id, show.id, [entry(corner, "Umbreon Gold"), entry(corner, "Filler 20")], true);
    setStatus(corner.id, entry(corner, "Filler 20"), "sold");
    const page = await vendorPage(corner, { post: code }), part = page.slice(page.indexOf("data-in-the-picture")), id = entry(corner, "Umbreon Gold");
    expect(part.indexOf(`/cards/${id}"`)).toBeGreaterThan(0);
    expect(part.indexOf(`/cards/${id}"`)).toBeLessThan(part.indexOf("</ul>"));
    expect(text(page)).toMatch(/Filler 20.{0,40}is gone/);
    expect(await vendorPage(corner)).not.toContain("data-in-the-picture");
  });
});

describe("Search this case", () => {
  it("shows this table's cards only, and stands on a large case only", async () => {
    const page = text(await vendorPage(corner, { q: "luffy" }));
    expect(page).toContain("1 card for “luffy” in this case");
    expect(page).toContain("Monkey D. Luffy");
    expect(page).not.toContain("Filler");
    expect(text(await vendorPage(corner, { q: "lugia" }))).toContain("No card for “lugia” in this case");
    expect(await vendorPage(corner)).toContain("data-search-case");
    expect(await vendorPage(ortegas)).not.toContain("data-search-case");
    // An address with a word in it changes nothing on a small case.
    expect(text(await vendorPage(ortegas, { q: "luffy" }))).toContain("Umbreon");
    expect([text(await vendorCopy(corner)).includes("Search this case"), text(await vendorCopy(ortegas)).includes("Search this case")]).toEqual([true, false]);
  });
});

describe("Home", () => {
  it("is still found, without an address; Hide it instead takes it out of search, case and count", async () => {
    const id = entry(ortegas, "Umbreon");
    setLocation(ortegas.id, id, "off_site");
    expect(searchShow(show.id, { q: "umbreon" }).map((c) => c.show_card_id)).toContain(id);
    expect(text(await vendorPage(ortegas))).toContain("1 card not at the show");
    expect(text(await vendorPage(ortegas))).toContain("Umbreon");
    expect(text(await vendorPage(ortegas))).not.toMatch(/\bhome\b/i);
    removeManyFromCase(ortegas.id, [id]);
    expect(searchShow(show.id, { q: "umbreon" }).map((c) => c.show_card_id)).not.toContain(id);
    expect(text(await vendorPage(ortegas))).not.toContain("Umbreon");
    expect(text(await vendorPage(ortegas))).toContain("2 cards");
  });
});

describe("My case and the vendor's holds", () => {
  it("counts a hold on one copy of several, and says of the cards at home that visitors find them", async () => {
    const many = saveImport(ortegas.id, "generic", ["Bulbasaur", "Charmander"].map((name) => imported({ name, quantity: 3, condition: "LP", sku: `SKU-${name}` }))).cardIds;
    addCardsToCase(ortegas.id, show.id, many);
    asks.who = ortegas;
    const mine = async () => text(await live(CasePage, {}));
    expect(await mine()).toMatch(/On hold 0 /);
    expect(await mine()).not.toContain("Visitors find these");
    for (const name of ["Bulbasaur", "Charmander"]) confirmReservation(ortegas.id, requestReservation(casey.id, entry(ortegas, name)).id);
    setLocation(ortegas.id, entry(ortegas, "Mew"), "off_site");
    const page = await mine();
    expect(page).toMatch(/On hold 2 /);
    expect(page).toContain("Visitors find these and can ask you to bring them. To hide a card, take it out.");
    const holds = async (tab: string) => text(await draw(await (HoldsPage as (p: unknown) => Promise<ReactNode>)({ searchParams: Promise.resolve({ tab }) })));
    expect(await holds("requests")).toMatch(/LP .*SKU-Charmander/);
    asks.who = casey;
    expect(await holds("mine")).not.toContain("SKU-");
  });
});

describe("a kind of Pokemon that is a word on many cards too", () => {
  it("stands with its number above the first card, however many say the word, and an “a” before it changes nothing", async () => {
    const pokemon = (name: string) => imported({ name, category: "Pokemon", dedupe_key: name });
    addCardsToCase(ortegas.id, show.id, saveImport(ortegas.id, "generic", [...Array.from({ length: 9 }, (_, i) => imported({ name: `Dragon Shield ${i + 10}`, category: "Yu-Gi-Oh!", dedupe_key: `s${i}` })), pokemon("Dragonite"), pokemon("Salamence"), pokemon("Rayquaza")]).cardIds);
    for (const see of [search, (q: string) => live(SearchPage, { q }), (q: string) => saved(ShowView, { q })]) {
      const page = await see("dragon");
      expect(text(page)).toContain("3 dragon-type Pokemon here");
      expect(page.indexOf("data-type-first")).toBeLessThan(page.indexOf("Dragon Shield 1"));
      const [plain, child] = [text(await see("dragon pokemon")), text(await see("a dragon pokemon"))];
      expect(child).toBe(plain);
      expect(child).toContain("3 dragon-type Pokemon here");
    }
  });
});

describe("a table that lists no cards", () => {
  it("steps away, reads that it is away and comes back, and a visitor sees both", async () => {
    const petra = makeUser("Harborlight");
    registerForShow(petra.id, show.id, "B03");
    // They only buy. A case that is simply empty has none of this yet: ./empty-case.test.ts.
    saveBuying(petra.id, { says: { kinds: ["pokemon:old"] } });
    const mine = async () => { asks.who = petra; return text(await live(CasePage, {})); }, seen = async () => { asks.who = casey; return text(await vendorPage(petra)); };
    expect(await mine()).toContain("Stepping away");
    expect(await mine()).toContain("No numbers today");
    tapAway(petra.id, show.id, { op: "away", minutes: 30, tap: "a", ageMs: 0 });
    expect(await mine()).toMatch(/You’re away\. Back about .*I’m back/);
    expect(await seen()).toMatch(/Back (in )?about/);
    tapAway(petra.id, show.id, { op: "back", tap: "b", ageMs: 0 });
    expect(await mine()).not.toContain("You’re away");
    expect(await seen()).not.toMatch(/Back (in )?about/);
    setNumbers(petra.id, show.id, false);
    expect(await mine()).toMatch(/No more numbers today.*Give numbers again/);
    setNumbers(petra.id, show.id, true);
    expect(await mine()).toMatch(/No numbers today/); expect(await mine()).not.toContain("Give numbers again");
  });
});
