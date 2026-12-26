// "Somebody bothers me": from the conversation, a request for a hold, My case and the search it is one tap to who can help in the hall. And what a
// vendor reads who has no figure for a card, or a list in their notes.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream, renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }), headers: async () => new Headers({ host: "cards.example", "x-forwarded-proto": "https" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, refresh: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => { throw new Error(`sent to ${to}`); }, notFound: () => { throw new Error("not found"); }, usePathname: () => "/", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push() {}, replace() {}, refresh() {}, prefetch() {} }),
}));
vi.mock("next/server", async (whole) => ({ ...(await whole<object>()), after: () => {}, connection: async () => {} }));
vi.mock("@/lib/auth", async (whole) => ({ ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async () => asks.who }));

import CardPage from "@/app/cards/[id]/page";
import ImportPage from "@/app/cards/import/page";
import ThreadPage from "@/app/inbox/[threadId]/page";
import CasePage from "@/app/my-shows/[slug]/page";
import QuickPage from "@/app/my-shows/[slug]/quick/page";
import HoldsPage from "@/app/reservations/page";
import SearchPage from "@/app/search/page";
import HelpPage from "@/app/shows/[slug]/help/page";
import { hallHelp } from "@/app/shows/[slug]/help/words";
import { LEAVE } from "@/lib/search/place";
import ShowPage from "@/app/shows/[slug]/page";
import { MarketQuotes } from "@/components/MarketQuotes";
import { BlockPerson } from "@/components/Report";
import { addCardsToCase, blockPerson, createShow, getCase, getOrCreateThread, getRegistration, registerForShow, report, requestReservation, saveImport, saveShowMap, sendMessage, updateShow } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import type { Show, User } from "@/lib/types";

type Page = (props: never) => Promise<ReactNode>;
let organizer: User, zoe: User, rick: User, show: Show, cards: number[], ids: number[];
async function html(page: unknown, who: User | null, query: Record<string, string> = {}, params: Record<string, string> = {}): Promise<string> {
  asks.who = who;
  const failed: unknown[] = [], node = await (page as Page)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve(query) } as never);
  const stream = await renderToReadableStream(createElement("div", null, node), { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/&amp;/g, "&");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[\s\u00a0]+/g, " ");
const HERE = "They bother you here, in the hall?", straight = () => `href="/shows/${show.slug}/help#bothered"`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-01-19T17:00:00Z") });
  freshDb();
  [organizer, zoe, rick] = ["Org", "Zoe", "Rick"].map((x) => makeUser(x));
  show = createShow(organizer.id, { name: "Plano Card Show", starts_on: "2031-01-19", timezone: "America/Chicago" });
  registerForShow(zoe.id, show.id, "F07");
  cards = saveImport(zoe.id, "generic", [imported({ name: "Gengar" }), imported({ name: "Mew" }), imported({ name: "Creepy Crawlies" }), imported({ name: "Following" })]).cardIds;
  addCardsToCase(zoe.id, show.id, cards);
  ids = getCase(getRegistration(zoe.id, show.id)!.id).map((c) => c.show_card_id);
});
afterEach(() => { vi.useRealTimers(); });

describe("the section on the help page", () => {
  it("comes second, after a missing child, and says who, where and what to say", async () => {
    updateShow(organizer.id, show.id, { help_desk: "Beside the entrance" });
    const page = await html(HelpPage, null), said = text(page), at = ["Missing a child?", "Somebody bothers you?", "Somebody sick or hurt?"].map((t) => said.indexOf(t));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[0]).toBeGreaterThan(0);
    expect(page).toContain('id="bothered"');
    expect(said).toContain("Go to the help desk: Beside the entrance . Or to the nearest staff, or the table next to you.");
    for (const t of ["“This person is bothering me. Please stay with me.”", "You never have to say your age, your phone number, where you live, or whether you are alone.", "Under 18? Tell an adult you trust, too. In danger, call the emergency number.", "Blocking stops messages. It does not stop somebody in the hall.", "Nothing is sent to anybody when you open this page."]) expect(said).toContain(t);
  });
  it("names the staff and the entrance at a show without a help desk, and the desk on a map", async () => {
    expect(text(await html(HelpPage, null))).toContain("Go to the nearest staff, or the entrance. Or to the table next to you.");
    saveShowMap(organizer.id, show.id, { cols: 12, rows: 8, booths: [{ label: "47", x: 2, y: 2 }], landmarks: [{ kind: "help", x: 1, y: 4, w: 4, h: 1 }] });
    expect(text(await html(HelpPage, null))).toMatch(/Go to the help desk , near booth 47 ?\. Or to the nearest staff/);
  });
  it("says what to do when the hall must be left, right after a missing child, and names no way", async () => {
    const page = await html(HelpPage, null), said = text(page), from = said.indexOf(LEAVE.title);
    expect(page).toContain('id="leave-hall"');
    expect([said.indexOf("Missing a child?") < from, from < said.indexOf("Somebody bothers you?")]).toEqual([true, true]);
    expect(said.slice(from)).toContain([LEAVE.title, ...LEAVE.lines, LEAVE.last].join(" "));
  });
  it("has a way without a voice beside each “say” and “call”, no surer than its source", async () => {
    const page = await html(HelpPage, null), said = text(page);
    expect(page.match(/href="#no-voice"/g)).toHaveLength(2);
    expect(page).toContain('id="no-voice"');
    for (const t of ["Or show them this sentence.", "you can text 911 in some places, but not everywhere.", "“Please call 911 for me. I cannot call.”"]) expect(said).toContain(t);
    // First of all the large text for the staff. Where to go with a missing child still stands before any button.
    expect(said).toMatch(/You do not hear or speak\? Show this to the staff Emergency in the United States:/);
    expect(page).toMatch(/<a href="#show-staff"/);
    expect(said.indexOf("Go to the nearest staff at once, or to")).toBeLessThan(said.indexOf("Show this to the staff"));
    expect(said).toContain("Say or show the child’s name, age and clothes.");
    expect(said).not.toMatch(/Show this page|Point to the part/);
  });
  it("tells nobody that it was opened", async () => {
    const all = () => (getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(({ name }) => [name, (getDb().prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get() as { n: number }).n]), before = all();
    await html(HelpPage, zoe);
    expect(all()).toEqual(before);
  });
  it("is gone with the show", async () => {
    vi.setSystemTime(new Date("2031-02-01T17:00:00Z"));
    expect(hallHelp(show)).toBeNull();
    expect(await html(HelpPage, null)).not.toContain('id="bothered"');
    expect(await html(CasePage, zoe)).not.toContain("#bothered");
  });
});

describe("the ways to it", () => {
  const talk = () => { const t = getOrCreateThread(rick.id, zoe.id, { showCardId: ids[0] }); sendMessage(rick.id, t.id, "How old are you?"); return t.id; };
  const open = (id: number, more = true) => html(ThreadPage, zoe, more ? { more: "" } : {}, { threadId: String(id) });
  it("from a conversation: once Report or block is open, after a report and after a block, and not before", async () => {
    const id = talk();
    expect(await open(id, false)).not.toContain(HERE);
    expect(await open(id)).toContain(straight());
    const [{ id: message }] = getDb().prepare("SELECT id FROM messages").all() as { id: number }[];
    report(zoe.id, "message", message, "");
    expect(await open(id)).toMatch(/You reported this\.[^]*?They bother you here[^]*?To report something/);
    blockPerson(zoe.id, rick.id);
    expect(await open(id)).toMatch(/Unblock[^]*They bother you here/);
  });
  it("not from a conversation that is about no show", async () => {
    const t = getOrCreateThread(rick.id, zoe.id, {});
    sendMessage(rick.id, t.id, "Hi");
    expect(await open(t.id)).not.toContain(HERE);
  });
  it("from requests for a hold, at the show they are for", async () => {
    for (const id of ids.slice(0, 2)) requestReservation(rick.id, id, "Are you there alone?", "");
    expect(await html(HoldsPage, zoe, { tab: "requests" })).toMatch(new RegExp(`Neither of you[^]*${straight()}[^]*?${HERE.replace("?", "\\?")}`));
  });
  it("wherever somebody is blocked, and nowhere without a hall", () => {
    const block = (blocked: boolean, hall: string | null) => renderToStaticMarkup(createElement(BlockPerson, { id: 3, name: "Rick", blocked, hall }));
    for (const b of [true, false]) { expect(block(b, hallHelp(show))).toContain(HERE); expect(block(b, null)).not.toContain(HERE); }
  });
  it("from My case, among the tools of the table and at its foot, also while the case is empty", async () => {
    const page = await html(CasePage, zoe);
    expect(page.split(straight()).length - 1).toBe(2);
    expect(text(page)).toMatch(/At my table .*Lost something, or a problem\?/);
    expect(page).toContain('href="/who-sees-what"');
    registerForShow(rick.id, show.id, "F08");
    expect(await html(CasePage, rick)).toContain(straight());
  });
  it("from the search, before anything about cards", async () => {
    for (const q of ["somebody is bothering me", "harassing", "following me", "creepy guy", "I feel unsafe"]) {
      const page = await html(ShowPage, null, { q });
      expect(page, q).toContain(straight());
      expect(text(page), q).toContain("Go to the nearest staff, or to the entrance. Or to the table next to you. Say: “This person is bothering me. Please stay with me.” You never have to say your age");
      expect(text(page), q).not.toMatch(/Nobody has listed|Tell me if/);
      expect(text(await html(SearchPage, null, { q })), q).toContain("Somebody bothers you? Go to the nearest staff, or to the entrance.");
    }
  });
  it("and still finds the cards that are called so", async () => {
    for (const q of ["Creepy Crawlies", "Following"]) {
      const page = await html(ShowPage, null, { q });
      expect(page, q).not.toContain("#bothered");
      expect(text(page), q).toContain("1 card");
    }
    const both = await html(ShowPage, null, { q: "creepy" });
    expect(both).toContain(straight());
    expect(text(both)).toContain("Creepy Crawlies");
  });
});

describe("a fair number", () => {
  const quote = { source: "tcgplayer", cents: 4100, basis: "Market price", url: "", fetched_at: "2031-01-19T16:00:00Z" } as never;
  const draw = (p: object) => renderToStaticMarkup(createElement(MarketQuotes, { quotes: [], links: [], now: "2031-01-19T17:00:00Z", fold: true, ...p }));
  it("is explained in the fold of a card without a figure, open for its owner and closed for whoever is asked to buy it", async () => {
    expect(draw({ audience: "buying" })).toMatch(/<details(?! open)[^>]*>[^]*data-fair[^]*<\/details>/);
    for (const own of [{ audience: "vendor" }, { fair: true }]) expect(draw(own)).toMatch(/<details open[^>]*>[^]*data-fair[^]*<\/details>/);
    for (const audience of ["vendor", "attendee"]) expect(draw({ audience, quotes: [quote] })).not.toMatch(/<details open/);
    expect(draw({})).not.toContain("data-fair");
    expect(await html(CardPage, zoe, {}, { id: String(cards[0]) })).toContain("data-fair");
  });
  it("changes nothing on a card that has one", () => {
    for (const audience of ["vendor", "buying", "attendee"]) expect(draw({ audience, quotes: [quote] })).not.toContain("data-fair");
  });
  it("answers the search, and has no number or percentage in it", async () => {
    for (const q of ["what is my card worth", "fair offer"]) {
      const page = await html(ShowPage, null, { q }), fair = text(/data-fair[^>]*>([^]*?)<\/div>/.exec(page)![1]);
      expect(fair).toContain("sold");
      expect(fair).toContain("Offer too low? Say:");
      expect(fair).not.toMatch(/\d|%|percent/);
      expect(text(page)).not.toMatch(/Nothing here for|Nobody has listed/);
      expect(text(await html(SearchPage, null, { q }))).toContain("What is a card worth?");
    }
  });
});

describe("a list from the notes", () => {
  it("is one tap from an empty case and from the page to type on, and the box is open there", async () => {
    registerForShow(rick.id, show.id, "F08");
    const to = `href="/cards/import?show=${show.slug}&list=1"`;
    for (const page of [CasePage, QuickPage]) expect(await html(page, rick)).toMatch(new RegExp(`${to.replace(/[?]/g, "\\?")}[^>]*>Paste a list from your notes`));
    const typing = await html(QuickPage, rick);
    expect(typing.indexOf("First card")).toBeLessThan(typing.indexOf("Paste a list from your notes"));
    const page = await html(ImportPage, rick, { show: show.slug, list: "1" });
    expect(page.indexOf("<textarea")).toBeGreaterThan(0);
    expect(page.slice(0, page.indexOf("<textarea"))).not.toContain("<details");
    expect(text(page)).toContain("Paste a list from your notes, or type");
  });
});
