// Somebody who found or inherited cards, through the pages: from the front page to the first question, what a card like theirs has sold for, what the
// number on a card's page is for, and a message to a table before they go. ShowSwap never says what their cards are worth.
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
vi.mock("@/lib/auth", async (whole) => ({
  ...(await whole<object>()), getCurrentUser: async () => asks.who, requireUser: async (next: string) => { if (!asks.who) throw new Error(`sign in, then ${next}`); return asks.who; },
}));

import CasePage from "@/app/my-shows/[slug]/page";
import HomePage from "@/app/page";
import NewThreadPage from "@/app/inbox/new/page";
import ThreadPage from "@/app/inbox/[threadId]/page";
import SearchPage from "@/app/search/page";
import CardPage from "@/app/shows/[slug]/cards/[showCardId]/page";
import ShowPage from "@/app/shows/[slug]/page";
import BoxPage from "@/app/shows/[slug]/sell/box/page";
import { MarketValue } from "@/components/MarketValue";
import { saveDigBox, addCardsToCase, createShow, getOrCreateThread, registerForShow, saveImport, setShowHours, setStatus } from "@/lib/data";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { SUM } from "@/lib/say/sum";
import { figureIsFor, gradeIn, isOneCard, otherGrades } from "@/lib/search/worth";
import type { Show, User } from "@/lib/types";

let org: User, zoe: User, fan: User, show: Show, jordan: number, raw: number;
async function html(page: unknown, who: User | null, query: Record<string, string> = {}, params: Record<string, string> = {}): Promise<string> {
  asks.who = who;
  const failed: unknown[] = [], node = await (page as (p: never) => Promise<ReactNode>)({ params: Promise.resolve({ slug: show.slug, ...params }), searchParams: Promise.resolve(query) } as never);
  const stream = await renderToReadableStream(createElement("div", null, node), { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return (await new Response(stream).text()).replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/&amp;/g, "&");
}
const text = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/[\s\u00a0]+/g, " ").replace(/ ([.,])/g, "$1");
/** What nobody has to open first. */
const inSight = (page: string) => text(page.replace(/<details(?! open)[^>]*>[^]*?<\/details>/g, " "));
const entryOf = (card: number) => getDb().prepare("SELECT id FROM show_cards WHERE card_id = ?").pluck().get(card) as number;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2031-01-19T17:00:00Z") });
  freshDb();
  [org, zoe, fan] = ["Org", "Zoe", "Fan"].map((x) => makeUser(x));
  show = createShow(org.id, { name: "Plano Card Show", starts_on: "2031-01-19", timezone: "America/Chicago" });
  registerForShow(zoe.id, show.id, "F07");
  [jordan, raw] = saveImport(zoe.id, "collectr", [
    imported({ name: "Michael Jordan", category: "Basketball", set_name: "Fleer", year: 1986, card_number: "57", grader: "PSA", grade: "6", market_cents: 18_000, dedupe_key: "a" }),
    imported({ name: "Larry Bird", category: "Basketball", set_name: "Topps", year: 1981, condition: "VG", market_cents: 4_000, dedupe_key: "b" }),
  ]).cardIds;
  addCardsToCase(zoe.id, show.id, [jordan, raw]);
});
afterEach(() => { vi.useRealTimers(); });

describe("the front page", () => {
  const LINE = "Found or inherited cards? See which tables to ask.";
  const to = (page: string) => /<a [^>]*href="([^"]+)"[^>]*>Found or inherited cards/.exec(page)?.[1];
  it("has one line under the search, straight to the first question while one show is open", async () => {
    const page = await html(HomePage, null);
    expect(page.split(LINE)).toHaveLength(2);
    expect(inSight(page)).toContain(LINE);
    expect(to(page)).toBe(`/shows/${show.slug}/sell/box`);
    expect(page.indexOf(LINE)).toBeGreaterThan(page.indexOf('id="home-card"'));
    expect(page.indexOf(LINE)).toBeLessThan(page.indexOf('id="home-shows"'));
    expect(text(page)).not.toContain("Put in the cards that are not for sale, too.");
  });
  it("leads to the choice of show otherwise, and from there straight to the question: two taps", async () => {
    const other = createShow(org.id, { name: "Waco Card Show", starts_on: "2031-01-19", timezone: "America/Chicago" });
    const first = to(await html(HomePage, null))!;
    expect(first).toBe("/search?q=inherited");
    const page = await html(SearchPage, null, { q: "inherited" });
    for (const s of [show, other]) expect(page).toContain(`href="/shows/${s.slug}/sell/box"`);
    // Whoever sells what they know is not sent to the questions about it.
    expect(await html(SearchPage, null, { q: "sell my cards" })).toContain(`href="/shows/${show.slug}/sell"`);
  });
  it("does not lead into a show whose doors have closed for good, and says nothing with no show at all", async () => {
    setShowHours(org.id, show.id, [{ opens: 540, closes: 600 }]);
    expect(to(await html(HomePage, null))).toBe("/search?q=inherited");
    getDb().prepare("UPDATE shows SET starts_on = '2030-01-01', ends_on = '2030-01-01'").run();
    vi.setSystemTime(new Date("2031-01-25T17:00:00Z"));
    expect(await html(HomePage, null)).not.toContain(LINE);
  });
  it("stands there once for somebody signed in without a table and without cards, and not for the others", async () => {
    for (const query of [{}, { about: "1" }] as Record<string, string>[]) {
      const page = await html(HomePage, fan, query);
      expect(page.split(LINE)).toHaveLength(2);
      expect(to(page)).toBe(`/shows/${show.slug}/sell/box`);
      expect(await html(HomePage, zoe, query)).not.toContain(LINE);
    }
    saveImport(fan.id, "collectr", [imported({ name: "Mew", category: "Pokemon", dedupe_key: "m" })]);
    expect(await html(HomePage, fan)).not.toContain(LINE);
  });
});

it("the first question has one line for whoever has a list, straight to its field, by way of an account for somebody new (GRACE-15)", async () => {
  const list = (page: string) => /<a [^>]*href="([^"]+)"[^>]*>Put your list in/.exec(page)?.[1], field = `/cards/import?sell=${show.slug}`;
  const page = await html(BoxPage, null);
  expect(text(page)).toContain("Did you write your cards down, on paper or on your phone? With a free account you can put the whole list in. Put your list in");
  expect(list(page)).toBe(`/signup?next=${encodeURIComponent(field)}`);
  expect(list(await html(BoxPage, fan))).toBe(field);
});

describe("the way to say what is in a box", () => {
  const link = (page: string) => { const shut = page.replace(/<details(?! open)[^>]*>[^]*?<\/details>/g, " "), a = /<a [^>]*data-boxes[^>]*>[^]*?<\/a>/.exec(shut)?.[0] ?? ""; return [/href="([^"]+)"/.exec(a)?.[1], text(a).trim()]; };
  it("is on the table’s own page without a fold, before and after, with cards and without", async () => {
    const boxes = `/my-shows/${show.slug}/boxes#nobody-lists`;
    registerForShow(fan.id, show.id, "F08");
    for (const who of [zoe, fan]) {
      expect(link(await html(CasePage, who))).toEqual([boxes, "Say what is in your boxes"]);
      saveDigBox(who.id, { key: "a", says: "4 long white boxes", sort: "" });
      expect(link(await html(CasePage, who))).toEqual([boxes, "Your box: 4 long white boxes"]);
      saveDigBox(who.id, { key: "b", says: "Jungle", sort: "" });
      expect(link(await html(CasePage, who))).toEqual([boxes, "Your boxes: 2 on your page"]);
    }
    vi.setSystemTime(new Date("2031-02-19T17:00:00Z"));
    expect(link(await html(CasePage, zoe))).toEqual([undefined, ""]);
  });
  it("starts at the sentence on the front page", async () => {
    const to = (page: string) => /<a [^>]*href="([^"]+)"[^>]*>say what is in your boxes/.exec(page)?.[1];
    expect(to(await html(HomePage, null))).toBe("/signup?next=%2Fmy-shows");
    expect(to(await html(HomePage, fan, { about: "1" }))).toBe("/my-shows");
    expect(to(await html(HomePage, zoe, { about: "1" }))).toBe(`/my-shows/${show.slug}/boxes#nobody-lists`);
  });
});

describe("a card nobody here has", () => {
  const griffey = "1989 Upper Deck Ken Griffey Jr", sold = (page: string) => /<a [^>]*href="(https:\/\/www\.ebay\.com[^"]+)"[^>]*>See what it sold for lately/.exec(page)?.[1];
  it("shows where recent sales stand, signed out and with nothing to open", async () => {
    for (const page of [await html(ShowPage, null, { q: griffey }), await html(SearchPage, null, { q: griffey })]) {
      expect(inSight(page)).toContain("Is it your card? See what it sold for lately");
      expect(inSight(page)).toContain("Compare the same number on the label.");
      const url = new URL(sold(page)!);
      expect([url.searchParams.get("_nkw"), url.searchParams.get("LH_Sold")]).toEqual([griffey, "1"]);
      expect(text(page)).not.toMatch(/your card is worth/i);
    }
  });
  it("shows it too when the only one is gone, and not while it is there", async () => {
    const q = "1986 Fleer Michael Jordan psa 6";
    for (const list of [ShowPage, SearchPage]) expect(sold(await html(list, null, { q }))).toBeUndefined();
    setStatus(zoe.id, entryOf(jordan), "sold");
    for (const list of [ShowPage, SearchPage]) expect(sold(await html(list, null, { q }))).toBeDefined();
  });
  it("is one card, and not a name, a place, a question or a list", async () => {
    for (const q of ["Griffey", "Ken Griffey", "where is the parking", "what is my card worth", "Michael Jordan", "1986 fleer"]) expect(sold(await html(ShowPage, null, { q })), q).toBeUndefined();
    expect([griffey, "charizard 4/102", "Upper Deck Ken Griffey"].map(isOneCard)).toEqual([true, true, true]);
    expect(["Ken Griffey Jr", "Charizard", "1989", ""].map(isOneCard)).toEqual([false, false, false, false]);
  });
});

describe("the same card in another grade", () => {
  it("is shown for what it is, with its year and its set", async () => {
    const q = "1986 Fleer Michael Jordan psa 8";
    for (const page of [await html(ShowPage, null, { q }), await html(SearchPage, null, { q })]) {
      expect(text(page)).toContain("No PSA 8 here. This one is a PSA 6.");
      expect(page).toContain(`/cards/${entryOf(jordan)}"`);
      expect(text(page)).not.toMatch(/No one has listed|Nobody has listed|This one is a PSA 8/);
      expect(page).toContain("exact=1");
    }
  });
  it("is not said when the grade is here, nor of another card", async () => {
    expect(text(await html(ShowPage, null, { q: "Michael Jordan psa 6" }))).not.toMatch(/another grade|No PSA/);
    expect(text(await html(ShowPage, null, { q: "1989 Hoops Michael Jordan psa 8" }))).not.toMatch(/No PSA 8 here/);
  });
  it("in words", () => {
    expect([gradeIn("mew bgs9.5"), gradeIn("psa 10"), gradeIn("mew 9"), gradeIn("Vintage tag team")]).toEqual([{ grade: "BGS 9.5", rest: "mew" }, null, null, null]);
    expect(otherGrades("PSA 8", [{ grader: "", grade: "" }], 1)).toBe("No PSA 8 here. This one is loose, without a grade.");
    expect(otherGrades("PSA 8", [{ grader: "SGC", grade: "7" }], 1)).toBe("No PSA 8 here. This one is an SGC 7.");
    expect(otherGrades("PSA 8", [{ grader: "PSA", grade: "9" }, { grader: "", grade: "" }], 2)).toBe("No PSA 8 here. These have another grade, or none.");
  });
});

describe("what the number on a card's page is for", () => {
  const nine = "This is for a PSA 6 in its case. The same card loose, or with another number, can be worth much less or much more.";
  it("stands with it, on that page and in no list", async () => {
    const page = await html(CardPage, null, {}, { showCardId: String(entryOf(jordan)) });
    expect(page).toMatch(/Value in the vendor’s own file(?:(?!<\/p>)[^])*data-scope/);
    expect(inSight(page)).toContain(nine);
    expect(inSight(await html(CardPage, null, {}, { showCardId: String(entryOf(raw)) }))).toContain("Worth much less if damaged.");
    for (const q of ["Michael Jordan", "Larry Bird"]) for (const list of [ShowPage, SearchPage]) expect(await html(list, fan, { q })).not.toMatch(/data-scope|data-sold-lately|in its case/);
  });
  it("is not said without a number, of a sealed box, or where the number is not for this condition", () => {
    expect(renderToStaticMarkup(createElement(MarketValue, { value: null, layout: "block", scope: nine }))).not.toContain("data-scope");
    expect(renderToStaticMarkup(createElement(MarketValue, { value: { cents: 1, source: "tcgplayer", not_for: "HP" }, layout: "block", scope: nine }))).not.toContain("data-scope");
    expect(figureIsFor({ name: "Evolving Skies Booster Box", variant: "", grader: "", grade: "" })).toBe("");
  });
});

describe("when a sum is named", () => {
  it("the search opens the six sentences, signed out", async () => {
    for (const q of ["somebody offered me money", "is this a fair offer", "what to say", "two different offers"]) for (const page of [await html(ShowPage, null, { q }), await html(SearchPage, null, { q })]) for (const line of SUM) expect(inSight(page), q).toContain(line);
    const worth = await html(ShowPage, null, { q: "what is it worth" });
    expect(inSight(worth)).toContain("What is a card worth?");
    expect(text(worth)).toContain("If somebody names a sum");
    expect(inSight(worth)).not.toContain(SUM[0]);
  });
  it("“What is a card worth?” leads to what cards sold for, on the page of a show and over all shows", async () => {
    for (const list of [ShowPage, SearchPage]) {
      const page = await html(list, null, { q: "what is a card worth" }), url = new URL(/<a [^>]*href="(https:[^"]+)"[^>]*>See what cards sold for lately/.exec(page)![1]);
      expect([url.host, url.searchParams.get("LH_Sold")]).toEqual(["www.ebay.com", "1"]);
      expect(inSight(page)).toContain("There, type what is on the card");
    }
  });
});

describe("a message before they go", () => {
  const ask = () => ({ vendor: String(zoe.id), show: String(show.id), ask: "box" });
  it("comes back to the same message after making an account", async () => {
    await expect(html(NewThreadPage, null, ask())).rejects.toThrow(`sign in, then /inbox/new?vendor=${zoe.id}&show=${show.id}&ask=box`);
    await expect(html(NewThreadPage, fan, ask())).rejects.toThrow(/sent to \/inbox\/\d+\?ask=box$/);
    await expect(html(NewThreadPage, fan, { ...ask(), ask: "anything" })).rejects.toThrow(/sent to \/inbox\/\d+$/);
  });
  it("has the field to write in, and sends nothing by itself", async () => {
    const t = getOrCreateThread(fan.id, zoe.id, { showId: show.id });
    const page = await html(ThreadPage, fan, { ask: "box" }, { threadId: String(t.id) });
    expect(page).toMatch(/<textarea[^>]*rows="7"/);
    expect(getDb().prepare("SELECT COUNT(*) FROM messages").pluck().get()).toBe(0);
  });
});
