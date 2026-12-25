// The first real show on a site with nothing on it: no demo, nobody signed up. The pages as the server draws them, from the empty site to
// the day after, so that a page that needs a full hall is noticed here.
import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const asks = vi.hoisted(() => ({ who: null as unknown, path: "/", query: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ host: "cards.example", "x-forwarded-proto": "https" }),
}));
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

import Home from "@/app/page";
import RootLayout from "@/app/layout";
import SearchPage from "@/app/search/page";
import ShowsPage from "@/app/shows/page";
import QuickPage from "@/app/my-shows/[slug]/quick/page";
import MissingPage from "@/app/shows/[slug]/edit/missing/page";
import ShowPage from "@/app/shows/[slug]/page";
import PostHallPage from "@/app/shows/[slug]/post/page";
import SignSheetPage from "@/app/shows/[slug]/sign/page";
import SlipsPage from "@/app/shows/[slug]/slips/page";
import { startAction } from "@/app/my-shows/[slug]/quick/actions";
import { addCardsToCase, callOffShow, createShow, hallDesk, putShowOn, recordAsk, registerForShow, saveImport, usualPicture } from "@/lib/data";
import { getDb } from "@/lib/db";
import { freshDb, imported, makeUser } from "@/lib/data/testkit";
import type { Show, User } from "@/lib/types";

type Page = (props: never) => Promise<ReactNode>;
const PAGES: Record<string, Page> = {
  "/": Home, "/search": SearchPage, "/shows": ShowsPage, "/my-shows/*/quick": QuickPage, "/shows/*": ShowPage, "/shows/*/edit/missing": MissingPage, "/shows/*/post": PostHallPage, "/shows/*/sign": SignSheetPage, "/shows/*/slips": SlipsPage,
};
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
async function html(href: string, who: User | null = null): Promise<string> {
  const [path, query = ""] = href.split("?"), parts = /^(\/(?:my-)?shows)\/([^/]+)(.*)$/.exec(path), failed: unknown[] = [];
  Object.assign(asks, { path, query, who });
  const node = await PAGES[parts ? `${parts[1]}/*${parts[3]}` : path]({ params: Promise.resolve({ slug: parts?.[2] }), searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) } as never);
  const stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  expect(failed).toEqual([]);
  return new Response(stream).text();
}
const textOf = (page: string) => page.replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<!--[^]*?-->/g, "").replace(/<\/?(?:b|i|span|strong|a)\b[^>]*>/g, "").replace(/<[^>]+>/g, "\n").replace(/&(#x27|\w+);/g, (all, name: string) => ENTITIES[name] ?? all);
const read = async (href: string, who?: User | null) => textOf(await html(href, who));
/** No page of a real site speaks of the demo, counts to zero or shows a hole. */
const honest = (page: string) => expect(page).not.toMatch(/\b0 (?:vendors|cards|shows|tables|of about)\b|Demo data|undefined|NaN|\[object/);

const day = (n: number) => new Date(Date.now() + n * 86_400_000);
const iso = (n: number) => day(n).toISOString().slice(0, 10);
afterEach(() => { asks.who = null; vi.useRealTimers(); });

describe("a site with nothing on it", () => {
  let dana: User, show: Show;
  beforeAll(() => { delete process.env.SHOWSWAP_DEMO; freshDb(); });

  it("says so, and sends nobody to a page with nothing on it", async () => {
    const pages = await Promise.all(["/"].map((p) => read(p)));
    for (const p of ["/shows", "/shows?q=detroit", "/search", "/search?q=charizard"]) pages.push(await read(p));
    pages.forEach(honest);
    const [home, shows, city, search, card] = pages;
    expect(home).toContain("No show is coming up on ShowSwap right now");
    for (const p of [shows, city]) { expect(p).toContain("No shows are listed yet"); expect(p.match(/List your show/g)).toHaveLength(1); expect(p).not.toContain("See all shows"); }
    for (const p of [search, card]) { expect(p).toContain("No show is coming up on ShowSwap right now"); expect(p).not.toMatch(/Browse shows|Try a name|Try fewer words/); }
    expect(await html("/search")).toContain('href="/shows/new"');
  });
  it("shows no trace of the demo around the pages", async () => {
    const page = textOf(await new Response(await renderToReadableStream(await RootLayout({ children: createElement("p", null, "x") } as never))).text());
    honest(page);
  });

  it("gives the organizer of the first show the message for their vendors, and no empty pages", async () => {
    dana = makeUser("Dana");
    show = createShow(dana.id, { name: "VFW Show", starts_on: iso(14), timezone: "UTC", table_count: 30 });
    const mine = await read(`/shows/${show.slug}`, dana);
    honest(mine);
    expect(mine).toContain("None of about 30 tables has cards on ShowSwap yet");
    expect(mine).toContain(`List ten cards in three minutes, and people find your booth: https://cards.example/my-shows/${show.slug}/quick`);
    expect(mine).toMatch(/The message to your vendors is written/);
    for (const t of ["My walk", "Hunt together", "Trade up", "Three-way trades"]) expect(mine).not.toContain(t);
    // Before the first vendor there is a text with all that is known, and it says what is not.
    const post = await read(`/shows/${show.slug}/post`, dana);
    honest(post);
    expect(post).toContain("Post your show");
    expect(post).toContain("The text does not say the door times, the hall and the entry");
    const theirs = await read(`/shows/${show.slug}`);
    honest(theirs);
    expect(theirs).toContain("No vendors have signed up yet");
    expect(theirs).not.toContain("Copy the invitation");
    // The link in the message is a form, and not a page to sign in.
    expect(await read(`/my-shows/${show.slug}/quick`)).toContain("Your table in three minutes");
  });

  it("with three of thirty tables looks small, and tells the fourth vendor what people looked for", async () => {
    for (const [i, name] of ["Rick", "Al", "Sue"].entries()) {
      const v = makeUser(name);
      registerForShow(v.id, show.id, `${i + 1}`);
      if (i === 2) expect(await read(`/my-shows/${show.slug}/quick`, v)).toContain("Bring the file in");
      addCardsToCase(v.id, show.id, saveImport(v.id, "generic", [imported({ name: `${name} Charizard`, dedupe_key: name }), imported({ name: `${name} Mew`, dedupe_key: `${name}2` })]).cardIds);
    }
    const asked = (n: number) => recordAsk({ showId: show.id, visit: `visit ${n}`, q: "michael jordan fleer" });
    asked(1); asked(2);
    expect(await read(`/shows/${show.slug}`, dana)).not.toMatch(/Jordan|[Tt]wo people/);
    asked(3);
    const mine = await read(`/shows/${show.slug}`, dana), theirs = await read(`/shows/${show.slug}`);
    for (const p of [mine, theirs]) { honest(p); expect(p).toContain("3 of about 30 tables are on ShowSwap so far · 6 cards"); expect(p).not.toMatch(/Hunt together|Cards you may like|Trade up/); expect(p).toContain("My walk"); }
    expect(mine).toContain("Bring the next vendor");
    expect(mine).toMatch(/Three people looked for .+ at this show already, and no table on ShowSwap has listed what they want\./);
    // What people look for is not told to visitors.
    expect(theirs).not.toMatch(/looked for|Jordan/);
    expect(await read(`/shows/${show.slug}?q=mickey+mantle`)).toContain("3 of about 30 tables are on ShowSwap so far, so it may well turn up.");
    honest(await read(`/shows/${show.slug}/slips`, dana));
    honest(await read(`/shows/${show.slug}/edit/missing`, dana));
  });

  it("on the day and the day after offers only what is left to do", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${iso(14)}T15:00:00Z`) });
    const live = await read(`/shows/${show.slug}`);
    honest(live);
    expect(live).toContain("3 of about 30 tables are on ShowSwap · 6 cards");
    vi.setSystemTime(day(2));
    const after = await read(`/shows/${show.slug}`, dana);
    honest(after);
    expect(after).toContain("3 of about 30 tables were on ShowSwap · 6 cards");
    expect(after).toContain("What this hall was missing");
    expect(after).not.toMatch(/Print an entrance sign|Slips for tables|Copy the invitation|Picture to post/);
  });
});

describe("a show that is called off", () => {
  it("hands out no advertisement, says so before any field, and everything returns when it takes place after all", async () => {
    freshDb();
    const org = makeUser("Org"), show = createShow(org.id, { name: "VFW Show", starts_on: iso(14), timezone: "UTC", table_count: 30 });
    registerForShow(makeUser("Vault").id, show.id, "1");
    const base = `/shows/${show.slug}`, invited = `/my-shows/${show.slug}/quick`;
    const all = async () => ({ show: await read(base, org), post: await read(`${base}/post`, org), sign: await read(`${base}/sign`, org), slips: await read(`${base}/slips`, org), quick: await html(invited) });
    const on = await all();
    expect(on.show).toContain("Bring the next vendor");
    expect(on.show).toContain("Slips for tables");
    expect(on.sign).toContain("Is that card at the show?");
    expect(on.quick).toContain("<input");

    callOffShow(org.id, show.id);
    const off = await all();
    expect(off.show).not.toMatch(/Bring the next vendor|Invite vendors|Slips for tables|The big board|Set up my case/);
    expect(off.post).toContain("Called off: VFW Show");
    expect(off.post).not.toMatch(/Is your card coming|so far/);
    expect(off.sign).toContain("Called off");
    expect(off.sign).not.toMatch(/Is that card at the show|Search every booth/);
    expect(off.slips).toContain("This show is called off");
    expect(off.quick).toContain("This show is called off");
    expect(off.quick).not.toMatch(/<input|three minutes/);
    // Also from a page that was open before.
    const people = () => (getDb().prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number }).n, before = people();
    asks.who = null;
    expect(await startAction(show.slug, { booth: "2", name: "Late Cards", email: "late@example.com", password: "a long password" })).toEqual({ error: "The organizer has called this show off, so nobody can join it now." });
    expect(people()).toBe(before);

    putShowOn(org.id, show.id);
    const again = await all();
    for (const k of ["show", "sign", "slips"] as const) expect(again[k].replace(/\d+:\d+/g, ""), k).toBe(on[k].replace(/\d+:\d+/g, ""));
    expect(again.post).toContain("It takes place after all: VFW Show");
    expect(again.post).toContain("Is your card coming?");
    expect(hallDesk(org.id, show.id)).toMatchObject({ back: true, vendors: 0 });
    // Until the organizer takes the normal picture.
    expect(() => usualPicture(makeUser("Other").id, show.id)).toThrow("Only the organizer");
    usualPicture(org.id, show.id);
    expect((await all()).post.replace(/\d+:\d+/g, "")).toBe(on.post.replace(/\d+:\d+/g, ""));
    expect(hallDesk(org.id, show.id).back).toBeUndefined();
    expect(again.quick).toContain("<input");
  });
});
