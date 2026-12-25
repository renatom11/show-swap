import { createElement, type ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// The pages themselves, drawn as the server draws them, for whoever is signed in.
const asks = vi.hoisted(() => ({ who: null as unknown, path: "/", query: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers({ host: "demo.example", "x-forwarded-proto": "https" }),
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

const strip = vi.hoisted(() => vi.fn());
vi.mock("@/components/story/StoryStrip", () => ({ StoryStrip: (props: unknown) => { strip(props); return null; } }));

import Home from "@/app/page";
import RootLayout from "@/app/layout";
import ImportPage from "@/app/cards/import/page";
import AsksPage from "@/app/my-shows/[slug]/asks/page";
import BeforePage from "@/app/my-shows/[slug]/before/page";
import CasePhotoPage from "@/app/my-shows/[slug]/photo/page";
import QuickPage from "@/app/my-shows/[slug]/quick/page";
import DayPage from "@/app/shows/[slug]/day/page";
import MissingPage from "@/app/shows/[slug]/edit/missing/page";
import MapPage from "@/app/shows/[slug]/map/page";
import NewPage from "@/app/shows/[slug]/new/page";
import ShowPage from "@/app/shows/[slug]/page";
import PostHallPage from "@/app/shows/[slug]/post/page";
import SlipsPage from "@/app/shows/[slug]/slips/page";
import TradeNightPage from "@/app/shows/[slug]/trade-night/page";
import TradeUpPage from "@/app/shows/[slug]/trade-up/page";
import WalkPage from "@/app/shows/[slug]/walk/page";
import { CHANGED, sayOn, stepAt, type Step } from "@/components/story/say";
import { getShowBySlug, getTradeUp, getUser, stopTradeUp } from "@/lib/data";
import { freshDb } from "@/lib/data/testkit";
import { getDb } from "@/lib/db";
import { importCsv } from "@/lib/importers";
import { demoUsers } from "./kit";
import { rollDemoShows, seedDemo } from "./seed";
import { DEMO_DOORS, isDemoDoor, LIVE_SLUG } from "./site";
import { sampleFile, startOf, STORIES, storyFor, type Story } from "./story";

type Page = (props: never) => Promise<ReactNode>;
const PAGES: Record<string, Page> = {
  "/cards/import": ImportPage, "/my-shows/*/asks": AsksPage, "/my-shows/*/before": BeforePage, "/my-shows/*/photo": CasePhotoPage, "/my-shows/*/quick": QuickPage,
  "/shows/*": ShowPage, "/shows/*/day": DayPage, "/shows/*/edit/missing": MissingPage, "/shows/*/map": MapPage, "/shows/*/new": NewPage, "/shows/*/post": PostHallPage,
  "/shows/*/slips": SlipsPage, "/shows/*/trade-night": TradeNightPage, "/shows/*/trade-up": TradeUpPage, "/shows/*/walk": WalkPage,
};
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'" };
/** About what innerText gives in a browser: what is folded away is not there. */
const textOf = (html: string) => html.replace(/<(script|style|svg|template)\b[^]*?<\/\1>/g, "").replace(/<details(?![^>]* open)[^]*?<\/details>/g, "")
  .replace(/<!--[^]*?-->/g, "").replace(/<\/?(?:b|i|span|strong|a)\b[^>]*>/g, "").replace(/<[^>]+>/g, "\n").replace(/&(#x27|\w+);/g, (all, name: string) => ENTITIES[name] ?? all);

async function draw(node: ReactNode): Promise<string> {
  const failed: unknown[] = [];
  const stream = await renderToReadableStream(node, { onError: (e) => { failed.push(e); } });
  await stream.allReady;
  const html = await new Response(stream).text();
  expect(failed).toEqual([]);
  return html;
}
/** The page of a step, the way its address asks for it. */
async function open(href: string): Promise<string> {
  const [path, query = ""] = href.split("?"), parts = /^(\/(?:my-)?shows)\/([^/]+)(.*)$/.exec(path);
  Object.assign(asks, { path, query });
  const Page = PAGES[parts ? `${parts[1]}/*${parts[3]}` : path];
  expect(Page, path).toBeDefined();
  return textOf(await draw(await Page({ params: Promise.resolve({ slug: parts?.[2] }), searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(query))) } as never)));
}
const be = (story: Story) => { asks.who = getUser(demoUsers().get(DEMO_DOORS[story.key].email)!); };
/** Which of a step's sentences the page has earned. */
const nth = (step: Step, page: string) => step.say.findIndex(([pattern]) => new RegExp(pattern).test(page));

beforeEach(() => { process.env.SHOWSWAP_DEMO = "1"; vi.spyOn(console, "log").mockImplementation(() => {}); });
afterEach(() => { delete process.env.SHOWSWAP_DEMO; delete process.env.DEMO_PASSWORD; asks.who = null; vi.useRealTimers(); });

describe("the stories of the demo", () => {
  beforeAll(() => { freshDb(); vi.spyOn(console, "log").mockImplementation(() => {}); vi.useFakeTimers({ toFake: ["Date"], now: new Date("2036-05-05T13:20:00Z") }); seedDemo(() => "a-demo-password"); vi.useRealTimers(); });

  /** What is not the first sentence: no file has been read yet, and "since you were at" has no visit left an hour after midnight. */
  const LATER = (hour: string, href: string) => (href === "/cards/import" || (hour === "night" && href.endsWith("/new")) ? 1 : 0);
  // Detroit: twenty past nine in the morning, a quarter to three, and five past one in the night two days on.
  for (const [hour, at] of [["morning", "2036-05-05T13:20:00Z"], ["afternoon", "2036-05-05T18:45:00Z"], ["night", "2036-05-07T05:05:00Z"]]) {
    for (const story of STORIES) {
      it(`${story.label}: every page is there in the ${hour} and shows what the strip says`, async () => {
        vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) });
        rollDemoShows();
        be(story);
        for (const step of story.steps) {
          const page = await open(step.href), n = nth(step, page), wanted = LATER(hour, step.href);
          // The walk has two things to tell, and the clock decides which. In the afternoon neither is on Casey's third of the hall.
          if (step.title === "My walk") expect(hour === "afternoon" ? [0, 1, 2] : [0, 1]).toContain(n);
          else expect([step.href, n]).toEqual([step.href, wanted]);
          expect(sayOn(step, page)).not.toMatch(/[{}]|undefined/);
        }
      });
    }
  }
  it("claims nothing that another guest took away", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2036-05-07T18:00:00Z") });
    const [casey, vault] = STORIES, step = casey.steps[3], show = getShowBySlug(LIVE_SLUG)!;
    be(casey);
    const user = (asks.who as { id: number }).id;
    expect(getTradeUp(user, show.id)).not.toBeNull();
    stopTradeUp(user, show.id);
    expect(nth(step, await open(step.href))).toBe(1);
    // A vendor's table taken down: the page sends them away, and the strip goes on with the next one.
    be(vault);
    getDb().prepare("DELETE FROM show_vendors WHERE show_id = ? AND user_id = ?").run(show.id, (asks.who as { id: number }).id);
    await expect(open(vault.steps[1].href)).rejects.toThrow("sent to");
    expect(sayOn(step, "something else")).toBe(CHANGED);
  });
  it("is written in one or two short sentences, four to six pages a story, and never twice the same page", () => {
    for (const { steps } of STORIES) {
      expect(steps.length).toBeGreaterThanOrEqual(4);
      expect(steps.length).toBeLessThanOrEqual(6);
      expect(new Set(steps.map((s) => s.href)).size).toBe(steps.length);
      for (const [, sentence] of steps.flatMap((s) => s.say)) expect(sentence.length).toBeLessThan(115);
    }
  });
  it("starts at an address that the first page is found by", () => {
    for (const s of STORIES) {
      const [path, query] = startOf(s).split("?");
      expect(new URLSearchParams(query).get("story")).toBe(s.key);
      expect(stepAt(s.steps, path, new URLSearchParams(query))).toBe(0);
    }
    // The show's own page is where people wander to, not a step.
    expect(stepAt(STORIES[0].steps, `/shows/${LIVE_SLUG}`, new URLSearchParams())).toBe(-1);
  });
  it("reads the sample file as an export of Collectr, without what was paid", () => {
    const { source, cards, warnings } = importCsv(sampleFile()!);
    expect([source, cards.length, warnings]).toEqual(["collectr", 8, []]);
    expect(cards.every((c) => c.market_cents)).toBe(true);
    expect(cards.map((c) => c.market_cents)).not.toContain(41000);
    expect(cards.find((c) => c.name === "Umbreon VMAX")?.intent).toBe("pc");
  });

  const layout = async () => draw(await RootLayout({ children: createElement("p", null, "page"), params: Promise.resolve({}) } as never));
  const home = async (about = "1") => draw(await Home({ searchParams: Promise.resolve(about ? { about } : {}) }));
  /** The strip itself begins in the browser. What the server sends for it is its place in the page. */
  const strips = async () => { strip.mockClear(); await layout(); return strip.mock.calls.length; };
  it("is on the demo only, and only for the three accounts it is about", async () => {
    process.env.DEMO_PASSWORD = "a-demo-password";
    for (const s of STORIES) { be(s); expect(await strips()).toBe(2); }
    asks.who = null;
    expect(await strips()).toBe(0);
    asks.who = getUser(demoUsers().get("dee@showswap.test")!);
    expect(await strips()).toBe(0);
    asks.who = null;
    let html = await home();
    for (const s of STORIES) expect(html).toContain(s.label);
    expect(html).not.toContain("a-demo-password");
    // Somebody with an account of their own is told before anything happens to it.
    asks.who = { ...getUser(demoUsers().get("dee@showswap.test")!)!, email: "me@example.com", name: "Myself" };
    expect(textOf(await home())).toContain("signed out of yours");
    be(STORIES[0]);
    expect(textOf(await home(""))).toContain("I run a show");

    delete process.env.SHOWSWAP_DEMO;
    expect(await strips()).toBe(0);
    for (const who of [null, asks.who]) {
      asks.who = who;
      for (const about of ["1", ""]) {
        html = await home(about);
        for (const s of STORIES) expect(html).not.toContain(s.label);
        expect(html).not.toMatch(/demo-doors|two minutes/);
      }
    }
    expect([storyFor("fan@showswap.test"), sampleFile(), isDemoDoor("fan@showswap.test")]).toEqual([null, undefined, false]);
    asks.who = getUser(demoUsers().get("vintage@showswap.test")!);
    expect(await open("/cards/import")).not.toContain("sample");
  });
  it("offers no story while nobody can sign in", async () => {
    expect(textOf(await home())).toContain("Look through the show");
    expect(textOf(await home())).not.toContain("I collect");
  });
});
