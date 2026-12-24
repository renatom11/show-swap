import vm from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SCAN_CACHE, SCAN_WORKER } from "@/lib/scan/files";
import { MINE_CACHE, SHELL_HEADER, SHOWS_CACHE, liveUrl, showUrl } from "./names";
import { fakeCaches, type FakeCaches } from "./testkit";
import { SLOW_MS, offlineEnabled, removalScript, workerScript } from "./worker";

const HOST = "https://showswap.test";
const HTML = `<link rel="stylesheet" href="/_next/static/a.css"><script src="/_next/static/a.js"></script><script>self.x=["/_next/static/b.js"]</script>`;
type Net = (url: URL, init?: RequestInit) => Response | Promise<Response>;

/** A browser's worth of service worker: its events, its caches and a network that the test decides about. */
function start(script: string, caches: FakeCaches, net: { answer: Net }) {
  const on: Record<string, (e: unknown) => void> = {};
  const asked: { path: string; init?: RequestInit }[] = [];
  const unregister = vi.fn(async () => true);
  const self = { addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} }, registration: { unregister } };
  const fetch = async (what: string | { url: string }, init?: RequestInit) => {
    const url = new URL(typeof what === "string" ? what : what.url, HOST);
    asked.push({ path: url.pathname + url.search, init });
    return net.answer(url, init);
  };
  vm.runInNewContext(script, { self, caches, fetch, location: { origin: HOST }, URL, Response, Set, Promise, Error,
    // Looked up when called, so fake timers reach it.
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: number) => clearTimeout(t) });
  const wait = async (name: string) => {
    let done: Promise<unknown> = Promise.resolve();
    on[name]({ waitUntil: (p: Promise<unknown>) => { done = p; } });
    await done;
  };
  /** Null: the worker keeps out of it. */
  const request = (path: string, over: { method?: string; mode?: string } = {}): Promise<Response> | null => {
    let answer: Promise<Response> | null = null;
    on.fetch?.({ request: { url: new URL(path, HOST).href, method: "GET", mode: "navigate", ...over }, respondWith: (p: Promise<Response>) => { answer = p; } });
    return answer;
  };
  return { wait, request, asked, unregister };
}

const online: Net = (url) =>
  url.pathname === "/pocket" ? new Response(HTML)
  : url.pathname.endsWith(".css") ? new Response("@font-face{src:url(../media/f.woff2)}".replace("..", "."))
  : new Response(`live ${url.pathname}`);
const offline: Net = () => { throw new TypeError("Failed to fetch"); };

let caches: FakeCaches;
let net: { answer: Net };
beforeEach(() => {
  caches = fakeCaches(HOST);
  net = { answer: online };
});
afterEach(() => { vi.useRealTimers(); });
async function installed(build = "one") {
  const w = start(workerScript(build), caches, net);
  await w.wait("install");
  await w.wait("activate");
  return w;
}
const keepShow = async () => (await caches.open(SHOWS_CACHE)).put(showUrl("big-show"), new Response("{}"));

describe("the service worker", () => {
  it("stores one page, asked for without cookies, with everything it needs to draw itself", async () => {
    const w = await installed();
    expect(w.asked[0]).toMatchObject({ path: "/pocket", init: { credentials: "omit", headers: { [SHELL_HEADER]: "1" } } });
    expect(w.asked.every((a) => a.init?.credentials === "omit")).toBe(true);
    expect(caches.dump()).toEqual({ "showswap-shell-one": ["/_next/static/a.css", "/_next/static/a.js", "/_next/static/b.js", "/_next/static/media/f.woff2", "/pocket"] });
  });

  it("does not install half: a script that fails to load keeps the old worker in place", async () => {
    net.answer = (url) => (url.pathname.endsWith("b.js") ? new Response("", { status: 404 }) : online(url));
    await expect(start(workerScript("one"), caches, net).wait("install")).rejects.toThrow("b.js");
  });

  it("goes to the network for every page, and stores none of them", async () => {
    const w = await installed();
    await keepShow();
    const before = caches.dump();
    for (const path of ["/shows/big-show", "/inbox", "/shows/big-show/walk", "/pocket", "/signin"]) expect(await (await w.request(path))!.text()).toContain(path === "/pocket" ? "static" : `live ${path}`);
    expect(caches.dump()).toEqual(before);
  });

  it("keeps out of everything that is not a page or its own scripts", async () => {
    const w = await installed();
    expect(w.request("/shows/big-show", { method: "POST" })).toBeNull();
    expect(w.request("/signin", { method: "POST", mode: "cors" })).toBeNull();
    expect(w.request("/inbox?_rsc=abc", { mode: "cors" })).toBeNull();
    expect(w.request("/api/pocket/big-show/mine", { mode: "cors" })).toBeNull();
    expect(w.request("https://images.example/a.png", { mode: "no-cors" })).toBeNull();
    net.answer = offline;
    expect(await (await w.request("/_next/static/a.js", { mode: "no-cors" }))!.text()).toBe("live /_next/static/a.js");
    await expect(w.request("/_next/static/other.js", { mode: "no-cors" })).rejects.toThrow();
  });

  it("opens the saved copy when a page cannot be loaded, or the server is down", async () => {
    const w = await installed();
    await keepShow();
    net.answer = offline;
    for (const path of ["/shows/big-show?q=mew", "/today", "/inbox"]) expect(await (await w.request(path))!.text()).toBe(HTML);
    net.answer = () => new Response("down", { status: 503 });
    expect(await (await w.request("/shows/big-show/map"))!.text()).toBe(HTML);
    expect((await w.request("/inbox")!).status).toBe(503);
  });

  it("stops waiting for a slow network only for pages the phone has a copy of", async () => {
    const w = await installed();
    await keepShow();
    vi.useFakeTimers();
    net.answer = () => new Promise<Response>((r) => setTimeout(() => r(new Response("late")), SLOW_MS * 3));
    const saved = w.request("/shows/big-show/cards/12")!;
    const others = [w.request("/shows/other-show")!, w.request("/inbox")!, w.request("/shows/big-show/edit")!];
    await vi.advanceTimersByTimeAsync(SLOW_MS);
    expect(await (await saved).text()).toBe(HTML);
    await vi.advanceTimersByTimeAsync(SLOW_MS * 2);
    for (const o of others) expect(await (await o).text()).toBe("late");
  });

  it("opens the copy at once when that is what was asked for", async () => {
    const w = await installed();
    await keepShow();
    const n = w.asked.length;
    expect(await (await w.request("/shows/big-show?q=mew&saved=1"))!.text()).toBe(HTML);
    expect(w.asked.length).toBe(n);
    expect(await (await w.request("/shows/other?saved=1"))!.text()).toBe("live /shows/other");
  });

  it("leaves the copy for the live page when what was opened from it is closed, and stays on it without signal", async () => {
    const w = await installed();
    await keepShow();
    const live = liveUrl({ pathname: "/shows/big-show", search: "?q=mew&saved=1" });
    expect(live).toBe("/shows/big-show?q=mew");
    expect(liveUrl({ pathname: "/shows/big-show", search: "?saved=1" })).toBe("/shows/big-show");
    expect(await (await w.request(live))!.text()).toBe("live /shows/big-show");
    net.answer = () => Promise.reject(new TypeError("no signal"));
    expect(await (await w.request(live))!.text()).toBe(HTML);
  });

  it("drops the page of the build before, and keeps the saved shows", async () => {
    await installed("one");
    await keepShow();
    await installed("two");
    expect(Object.keys(caches.dump()).sort()).toEqual(["showswap-shell-two", SHOWS_CACHE].sort());
  });

  it("can be switched off by the server: everything goes, and it unregisters", async () => {
    await installed();
    await keepShow();
    await (await caches.open(MINE_CACHE)).put("/x", new Response(""));
    await (await caches.open("somebody-else")).put("/x", new Response(""));
    const w = start(removalScript(), caches, net);
    await w.wait("activate");
    expect(Object.keys(caches.dump())).toEqual(["somebody-else"]);
    expect(w.unregister).toHaveBeenCalled();
    expect(w.request("/shows/big-show")).toBeNull();
  });

  it("is on in production unless SHOWSWAP_OFFLINE says off", () => {
    expect(offlineEnabled({ NODE_ENV: "production" })).toBe(true);
    expect(offlineEnabled({ NODE_ENV: "production", SHOWSWAP_OFFLINE: "off" })).toBe(false);
    expect(offlineEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(offlineEnabled({ NODE_ENV: "development", SHOWSWAP_OFFLINE: "on" })).toBe(true);
  });
});

it("the scanner's files come from its own cache without signal, and from the network until they are there", async () => {
  const w = start(workerScript("one"), caches, net);
  expect(await (await w.request(SCAN_WORKER, { mode: "same-origin" })!).text()).toBe(`live ${SCAN_WORKER}`);
  await (await caches.open(SCAN_CACHE)).put(SCAN_WORKER, new Response("kept"));
  net.answer = offline;
  expect(await (await w.request(SCAN_WORKER, { mode: "same-origin" })!).text()).toBe("kept");
});
