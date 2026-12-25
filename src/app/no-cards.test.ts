// A table that sells no cards: one tick, its own line, and no page that calls it empty. The search finds it by what it does, and before the first
// message to any table stands what that table says of itself.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example", "x-forwarded-proto": "https" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import FrontPage from "@/app/page";
import ThreadPage from "@/app/inbox/[threadId]/page";
import MyShowsPage from "@/app/my-shows/page";
import { joinShowAction, updateBoothAction } from "@/app/my-shows/actions";
import AddPage from "@/app/my-shows/[slug]/add/page";
import CasePage from "@/app/my-shows/[slug]/page";
import SignPage from "@/app/my-shows/[slug]/sign/page";
import SearchPage from "@/app/search/page";
import TablesPage from "@/app/shows/[slug]/edit/tables/page";
import MapPage from "@/app/shows/[slug]/map/page";
import ShowPage from "@/app/shows/[slug]/page";
import VendorPage, { generateMetadata } from "@/app/shows/[slug]/vendors/[showVendorId]/page";
import { addCardsToCase, askingAt, canProposeIn, createShow, getOrCreateThread, getRegistration, getShowBySlug, listNotifications, registerForShow, saveImport, saveQuick, saveShowMap, sendMessage, setPartial, setStatus, getCase, updateProfile, updateRegistration, whatNow } from "@/lib/data";
import { hallFacts } from "@/lib/data/preview";
import { understand } from "@/lib/search/ask";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { EMPTY_MAP } from "@/lib/floormap";
import { askPocket } from "@/lib/pocket/find";
import { packHall, unpack, type Parts } from "@/lib/pocket/format";
import type { Show, User } from "@/lib/types";

type Page = (props: never) => Promise<ReactNode>;
let organizer: User, petra: User, vic: User, casey: User, show: Show, light: number, cases: number;
const LINE = "Card grading. Hand in raw cards here", BIO = "An order takes 40 business days.";
async function html(page: unknown, who: User | null, query: Record<string, string> = {}, params: Record<string, string> = {}): Promise<string> {
  asks.who = who;
  const failed: unknown[] = [], node = await (page as Page)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve(query) } as never);
  const stream = await renderToReadableStream(createElement("div", null, node), { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/&amp;/g, "&");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/[\s\u00a0]+/g, " ");
const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
/** No page may say any of it of a table that has said it sells none. */
const UNFINISHED = /\bempty\b|\b0 cards|no cards yet|cards to come|yet to|hasn.t posted|haven.t filled|fill your case|import your collection|paste a list|say yes or no|nothing in this case|no cards listed|bringing/i;
const ask = (q: string) => { const at = askingAt(show.id); return understand(q, at.finds(q), at).spot; };
const found = async (q: string, who: User | null = null) => text(await html(ShowPage, who, { q }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-01-19T17:00:00Z") });
  freshDb();
  [organizer, petra, vic, casey] = ["Org", "Harborlight", "Vic’s Vintage", "Casey"].map((x) => makeUser(x));
  updateProfile(petra.id, { bio: BIO });
  show = createShow(organizer.id, { name: "Novi Card Show", starts_on: "2031-01-19", timezone: "America/Detroit" });
  saveShowMap(organizer.id, show.id, { ...EMPTY_MAP, booths: [{ label: "A01", x: 1, y: 4 }, { label: "A02", x: 2, y: 4 }, { label: "A03", x: 3, y: 4 }], landmarks: [{ kind: "grading", x: 0, y: 0, w: 3, h: 2 }] } as never);
  cases = registerForShow(vic.id, show.id, "A01", "Graded cards and sleeves, grading advice").id;
  const cards = saveImport(vic.id, "generic", [imported({ name: "Zapdos", category: "Pokemon", set_name: "Fossil" }), imported({ name: "Charizard", category: "Pokemon", set_name: "Base Set", grader: "PSA", grade: "10" })]).cardIds;
  addCardsToCase(vic.id, show.id, cards);
  light = registerForShow(petra.id, show.id, "A02", LINE).id;
  setPartial(petra.id, light, 2);
});
afterEach(() => { vi.useRealTimers(); });

describe("the tick", () => {
  it("is one line on the page to join, and asks for the line in other words", async () => {
    const page = await html(CasePage, casey), t = text(page);
    expect(page.match(/type="checkbox"/g)).toHaveLength(1);
    expect(t).toContain("What you are bringing");
    expect(t).toContain("What do you do here?");
    expect(t.indexOf("We have no cards here")).toBeGreaterThan(t.indexOf("What you are bringing"));
    asks.who = casey;
    await expect(joinShowAction(show.id, {}, form({ booth: "A03", blurb: "Sleeves and top loaders", none: "1" }))).rejects.toThrow("joined=1");
    expect(getRegistration(casey.id, show.id)).toMatchObject({ partial: 2, blurb: "Sleeves and top loaders" });
    expect(text(await html(CasePage, casey, { joined: "1" }))).toContain("You are in. People find you by your name, your booth and your line.");
  });
  it("stands under Booth details of a case without cards, and nowhere for one with cards", async () => {
    expect(text(await html(CasePage, vic))).not.toMatch(/We have no cards here|cards after all/);
    registerForShow(casey.id, show.id, "A03");
    const t = text(await html(CasePage, casey));
    expect(t).toContain("Your case is empty");
    expect(t).toContain("We have no cards here");
    asks.who = casey;
    await updateBoothAction(getRegistration(casey.id, show.id)!.id, {}, form({ booth: "A03", blurb: "Sleeves", none: "1" }));
    expect(getRegistration(casey.id, show.id)!.partial).toBe(2);
    // Saved again, it stays, until they say otherwise.
    await updateBoothAction(getRegistration(casey.id, show.id)!.id, {}, form({ booth: "A03", blurb: "Sleeves, two for one", none: "1" }));
    expect(getRegistration(casey.id, show.id)!.partial).toBe(2);
    await updateBoothAction(getRegistration(casey.id, show.id)!.id, {}, form({ booth: "A03", blurb: "Sleeves", none: "1", cards: "1" }));
    expect(getRegistration(casey.id, show.id)!.partial).toBe(0);
    expect(() => setPartial(vic.id, cases, 2)).toThrow("There are cards in your case here");
  });
  it("goes with the first card, and that is said", async () => {
    const card = saveImport(petra.id, "generic", [imported({ name: "Mew" })]).cardIds;
    expect(text(await html(AddPage, petra))).toContain("With the first card you put in, the tick goes.");
    expect(addCardsToCase(petra.id, show.id, card)).toMatchObject({ added: 1, tickOff: true });
    expect(getRegistration(petra.id, show.id)!.partial).toBe(0);
    expect(text(await html(CasePage, petra, { added: "1", tick: "off" }))).toContain("Your table no longer says that it has no cards.");
    // A second one says nothing.
    expect(addCardsToCase(petra.id, show.id, saveImport(petra.id, "generic", [imported({ name: "Mewtwo" })]).cardIds)).not.toHaveProperty("tickOff");
    // Ten typed ones say, as for everybody, that there is more at the table.
    const reg = registerForShow(casey.id, show.id, "A03");
    setPartial(casey.id, reg.id, 2);
    saveQuick(casey.id, show.id, [{ key: "line-0001-abcd", text: "Charizard Base PSA 6" }]);
    expect(getRegistration(casey.id, show.id)!.partial).toBe(1);
  });
});

describe("no page calls it empty", () => {
  it("not to the table itself", async () => {
    const mine = text(await html(CasePage, petra));
    expect(text(await html(AddPage, petra))).not.toMatch(/\bempty\b|\b0 cards/i);
    expect(mine).toContain("Your table");
    expect(mine).toContain("We have cards after all");
    expect(mine).toContain("What do you do here?");
    expect(mine.indexOf("visitors can take a number")).toBeLessThan(mine.indexOf("Booth details"));
    expect(mine.split("No numbers today")).toHaveLength(2);
    for (const [name, page] of [["my table", mine], ["my shows", text(await html(MyShowsPage, petra))], ["front page", text(await html(FrontPage, petra))], ["show page", text(await html(ShowPage, petra))], ["what visitors see", text(await html(VendorPage, petra, {}, { showVendorId: String(light) }))], ["sign", text(await html(SignPage, petra))], ["map", text(await html(MapPage, petra))]]) {
      expect(page.replace("Empty shows as “TBA”", ""), name).not.toMatch(UNFINISHED);
    }
    expect(text(await html(MyShowsPage, petra))).toContain("No cards for sale here");
    expect(JSON.stringify(whatNow(getShowBySlug(show.slug)!, petra.id))).toContain("People find you by your name, your booth and your line.");
  });
  it.each([["signed out", () => null], ["signed in", () => casey]])("not to visitors, %s", async (_who, who) => {
    const page = text(await html(VendorPage, who(), {}, { showVendorId: String(light) }));
    expect(page).toContain("No cards for sale at this table.");
    expect(page.indexOf(LINE)).toBeLessThan(page.indexOf("No cards for sale at this table."));
    expect(page.indexOf("No cards for sale at this table.")).toBeLessThan(page.indexOf("Message vendor"));
    expect(page).not.toMatch(/official|checked/i);
    for (const [name, p] of [["table", page], ["map", text(await html(MapPage, who()))], ["show", text(await html(ShowPage, who()))]]) {
      expect(p, name).not.toMatch(UNFINISHED);
      expect(p, name).toContain("No cards for sale");
    }
    expect((await generateMetadata({ params: Promise.resolve({ slug: show.slug, showVendorId: String(light) }) } as never)).description).toBe(`Harborlight at Novi Card Show, Jan 19, 2031. ${LINE}`);
  });
  it("not where it is the only table, and not in the picture of the hall", async () => {
    for (const c of getCase(cases)) setStatus(vic.id, c.show_card_id, "sold");
    const facts = hallFacts(getShowBySlug(show.slug)!);
    expect(facts.map!.booths.map((b) => b.kind)).toEqual([-1, -2, null]);
    const alone = createShow(organizer.id, { name: "Small Show", starts_on: "2031-01-19", timezone: "America/Detroit" });
    setPartial(petra.id, registerForShow(petra.id, alone.id, "1", LINE).id, 2);
    expect(text(await html(ShowPage, null, {}, { slug: alone.slug })).replace("1 vendor, no cards listed", "")).not.toMatch(UNFINISHED);
  });
  it("tells the organizer what the table writes, and asks once whether they know it", async () => {
    const asked = () => listNotifications(organizer.id).filter((n) => /grading/.test(n.text));
    expect(asked().map((n) => n.text)).toEqual(["Harborlight says it takes cards in for grading. Do you know them?"]);
    expect(asked()[0].href).toBe(`/shows/${show.slug}/edit/tables?table=${light}#table-${light}`);
    updateRegistration(petra.id, light, { blurb: "PSA submission drop-off" });
    setPartial(petra.id, light, 2);
    expect(asked()).toHaveLength(1);
    const desk = text(await html(TablesPage, organizer));
    expect(desk).toContain("No cards for sale here. They write: “PSA submission drop-off”");
    expect(desk).not.toContain("grading advice");
    // Sleeves are nobody's worry, and neither is a line that says no.
    const reg = registerForShow(casey.id, show.id, "A03", "Sleeves. No grading here");
    setPartial(casey.id, reg.id, 2);
    expect(asked()).toHaveLength(1);
  });
});

describe("being found by its line", () => {
  it.each(["grading", "get my card graded", "grade my card", "psa submission", "who grades cards here", "raw cards", "where can I hand in raw cards"])("%s", async (q) => {
    for (const who of [null, petra]) {
      const page = await found(q, who), at = page.indexOf("Harborlight");
      expect(at).toBeGreaterThan(0);
      expect(page).toContain(`“${LINE}”`);
      for (const card of ["Zapdos", "Charizard"]) expect(page.indexOf(card) < 0 || page.indexOf(card) > at).toBe(true);
      expect(page).not.toMatch(/Nobody has listed|grading advice/);
    }
    // Over all shows, and in the copy on a phone.
    expect(text(await html(SearchPage, null, { q }))).toContain("Harborlight");
  });
  it("leaves the cards where they were", async () => {
    const top = (q: string) => ask(q);
    for (const q of ["zapdos", "raw zapdos", "psa 10 charizard", "graded charizard"]) expect(top(q), q).toBeNull();
    // Whatever the table writes.
    updateRegistration(petra.id, light, { blurb: "Grading for raw zapdos, psa 10 charizard, I lost my child, somebody is bothering me, help, food" });
    expect(top("zapdos")).toBeNull();
    expect(await found("psa 10 charizard")).not.toContain("Harborlight");
    expect(top("I lost my child")).toMatchObject({ help: true, child: true, vendors: [] });
    expect(top("somebody is bothering me")).toMatchObject({ help: true, bothered: true, vendors: [] });
  });
  it("reads no line of a table with cards, or without a number to walk to", () => {
    const names = (q: string) => ask(q)?.vendors.map((v) => v.name) ?? [];
    expect(names("grading")).toEqual(["Harborlight"]);
    expect(names("sleeves")).toEqual([]);
    updateRegistration(petra.id, light, { booth: "" });
    expect(names("grading")).toEqual([]);
    expect(names("raw cards")).toEqual([]);
  });
});

describe("the copy on a phone", () => {
  it("knows the table and its line, and asks both the same way", () => {
    const hall = packHall(show, [{ id: 1, name: "Harborlight", booth: "A02", partial: 2, blurb: LINE }, { id: 2, name: "Vic", booth: "A01", partial: 1, blurb: "grading advice" }, { id: 3, name: "Zoe", booth: "A03", blurb: "grading too" }], null);
    expect(hall).toMatchObject({ part: [2], none: [[1, LINE]] });
    expect(JSON.stringify(hall)).not.toMatch(/advice|too/);
    const empty = { who: [], id: [] }, parts: Parts = { hall: JSON.parse(JSON.stringify(hall)), live: Array(64).fill("") };
    const copy = unpack(new Proxy(parts, { get: (o, k: string) => o[k] ?? (k[0] === "c" ? empty : [[], [], [], [], []]) }));
    expect(copy.vendors[0]).toMatchObject({ partial: 2, blurb: LINE });
    for (const q of ["grading", "raw cards", "get my card graded"]) expect(askPocket(copy, { q }).asked.spot?.vendors.map((v) => v.name), q).toEqual(["Harborlight"]);
  });
});

describe("before the first message", () => {
  const says = "Harborlight says: Card grading. Hand in raw cards here. An order takes 40 business days.";
  const talk = async (thread: number, who: User) => text(await html(ThreadPage, who, {}, { threadId: String(thread) }));
  it("stands what the table says of itself, and it goes with the first message", async () => {
    const t = getOrCreateThread(casey.id, petra.id, { showId: show.id });
    const before = await talk(t.id, casey);
    expect(before).toContain(says);
    expect(before).toContain("Ask Harborlight a question.");
    expect(before).not.toMatch(/Propose a trade|Ask about the card/);
    expect(canProposeIn(casey.id, t)).toBe(false);
    // Not to the table about itself.
    expect(await talk(t.id, petra)).not.toContain("says:");
    sendMessage(casey.id, t.id, "Do you take vintage?");
    expect(await talk(t.id, casey)).not.toContain("says:");
  });
  it("for every table, with its card on top, and no box without a line", async () => {
    const card = getCase(cases)[0].show_card_id, t = getOrCreateThread(casey.id, vic.id, { showCardId: card });
    const page = await talk(t.id, casey);
    expect(page).toContain("Vic’s Vintage says: Graded cards and sleeves, grading advice");
    expect(page.indexOf(getCase(cases)[0].name)).toBeLessThan(page.indexOf("says:"));
    expect(page).toContain("Propose a trade");
    updateRegistration(vic.id, cases, { blurb: "" });
    expect(await talk(t.id, casey)).not.toContain("says:");
  });
  it("is folded when it is long", async () => {
    updateProfile(petra.id, { bio: "We send the cards back to your home. ".repeat(12) });
    expect(await html(ThreadPage, casey, {}, { threadId: String(getOrCreateThread(casey.id, petra.id, { showId: show.id }).id) })).toMatch(/<details[^>]*data-they-say/);
  });
});
