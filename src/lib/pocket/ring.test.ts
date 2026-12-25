import vm from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Ring } from "@/lib/ring/words";
import { RING_CACHE, RING_HELLO, RING_MARK } from "./names";
import { fakeCaches, type FakeCaches } from "./testkit";
import { removalScript, workerScript } from "./worker";

const HOST = "https://showswap.test";
interface Page { url: string; visibilityState: string; postMessage: (m: unknown) => void; focus: () => Promise<void>; heard: unknown[]; focused: number }
const page = (path: string, visibilityState = "visible"): Page => { const p: Page = { url: HOST + path, visibilityState, heard: [], focused: 0, postMessage: (m) => { p.heard.push(m); }, focus: async () => { p.focused++; } }; return p; };
const TURN: Ring = { m: "mine", k: "line:7", t: "Your turn: number 7", b: "Booth A12. Your place is kept until 1:08.", u: "/shows/big/vendors/3#number", e: Date.now() + 60_000, l: "Number 7 was called at booth A12." };

let caches: FakeCaches, pages: Page[], shown: { title: string; o: Record<string, unknown> }[], opened: string[];
function start() {
  const on: Record<string, (e: unknown) => void> = {};
  const self = {
    addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f; },
    clients: { matchAll: async () => pages, openWindow: async (u: string) => { opened.push(u); } },
    registration: { showNotification: async (title: string, o: Record<string, unknown>) => { shown.push({ title, o }); } },
  };
  vm.runInNewContext(workerScript("one"), { self, caches, location: { origin: HOST }, URL, Response, Date, Promise, Set });
  const fire = async (name: string, e: object) => { let done: Promise<unknown> = Promise.resolve(); on[name]({ ...e, waitUntil: (p: Promise<unknown>) => { done = p; } }); await done; };
  return {
    push: (what: unknown) => fire("push", { data: what === undefined ? null : { json: () => { if (typeof what === "string") throw new SyntaxError("no"); return what; } } }),
    click: async (u: unknown) => { const close = vi.fn(); await fire("notificationclick", { notification: { close, data: u } }); expect(close).toHaveBeenCalled(); },
    say: (data: unknown, ports: object[]) => on.message({ data, ports }),
  };
}
const mark = async (m: string, must = false) => (await caches.open(RING_CACHE)).put(RING_MARK, new Response(JSON.stringify({ m, must })));
beforeEach(async () => { caches = fakeCaches(HOST); pages = []; shown = []; opened = []; await mark("mine"); });

describe("a push", () => {
  it("shows what it says, rings again for the same thing, and replaces what was there", async () => {
    await start().push(TURN);
    expect(shown).toEqual([{ title: "Your turn: number 7", o: expect.objectContaining({ body: TURN.b, tag: "line:7", renotify: true, silent: false, requireInteraction: true, data: { u: TURN.u }, badge: "/icons/badge.png" }) }]);
  });
  it("shows nothing for somebody who had this phone before, or when nobody has it", async () => {
    await mark("somebody else"); await start().push(TURN);
    caches = fakeCaches(HOST); await start().push(TURN);
    expect(shown).toEqual([]);
  });
  it("does nothing with what it can't read", async () => {
    const w = start();
    await w.push(undefined); await w.push("not json"); await w.push(null); await w.push({});
    expect(shown).toEqual([]);
  });
  it("tells the page instead when somebody is looking at it: a turn is on every page, a message on its own", async () => {
    pages = [page("/cards")]; await start().push(TURN);
    expect([shown, pages[0].heard]).toEqual([[], [{ ring: "/shows/big/vendors/3" }]]);
    const msg = { ...TURN, k: "msg:4", u: "/inbox/9", t: "New message" };
    await start().push(msg);
    expect(shown.map((s) => s.title)).toEqual(["New message"]);
    pages = [page("/inbox/9")]; await start().push(msg);
    expect(shown).toHaveLength(1);
    pages = [page("/inbox/9", "hidden")]; await start().push(msg);
    expect(shown).toHaveLength(2);
  });
  it("always shows it in Safari, which takes the permission away otherwise, but without a sound for somebody who sees it", async () => {
    await mark("mine", true); pages = [page("/cards")]; await start().push(TURN);
    expect(shown).toMatchObject([{ title: TURN.t, o: { silent: true, renotify: false } }]);
  });
  it("never says that it is their turn when that is over", async () => {
    await start().push({ ...TURN, e: Date.now() - 1 });
    expect(shown).toMatchObject([{ title: "ShowSwap", o: { body: TURN.l, silent: true } }]);
  });
});

describe("a tap on it", () => {
  it("brings the page to the front that is open already, and opens a new one otherwise", async () => {
    pages = [page("/cards"), page("/shows/big/vendors/3")]; await start().click({ u: TURN.u });
    expect([pages.map((p) => p.focused), opened]).toEqual([[0, 1], []]);
    pages = [page("/cards")]; await start().click({ u: TURN.u });
    expect([pages[0].focused, opened]).toEqual([0, [HOST + TURN.u]]);
  });
  it("never leaves the site", async () => {
    for (const u of ["https://evil.example/", "//evil.example", "javascript:alert(1)", undefined]) await start().click({ u });
    await start().click(null);
    expect(opened).toEqual(Array(5).fill(`${HOST}/`));
  });
});

it("says that it knows how to ring, which one from before does not", () => {
  const port = { postMessage: vi.fn() };
  start().say(RING_HELLO, [port]); start().say("something", [port]); start().say(RING_HELLO, []);
  expect(port.postMessage).toHaveBeenCalledTimes(1);
});
describe("a new address, which the browser gives by itself", () => {
  type Asked = { path: string; body?: unknown };
  function phone({ next, answers }: { next?: boolean; answers: unknown[] }) {
    const on: Record<string, (e: unknown) => void> = {}, asked: Asked[] = [], subscribe = vi.fn(async () => sub("made"));
    const sub = (id: string) => ({ toJSON: () => ({ endpoint: `https://fcm.googleapis.com/${id}`, keys: { p256dh: "P", auth: "A" } }) });
    const self = { addEventListener: (n: string, f: (e: unknown) => void) => { on[n] = f; }, clients: {}, registration: { pushManager: { getSubscription: async () => null, subscribe } } };
    const fetch = async (path: string, init: { body?: string }) => { asked.push({ path, body: init.body && JSON.parse(init.body) }); const a = answers.shift(); if (!a) throw new TypeError("no signal"); return { json: async () => a }; };
    vm.runInNewContext(workerScript("one"), { self, caches, fetch, location: { origin: HOST }, URL, Response, Date, Promise, Set });
    const change = async () => { let done: Promise<unknown> = Promise.resolve(); on.pushsubscriptionchange({ newSubscription: next ? sub("given") : null, waitUntil: (p: Promise<unknown>) => { done = p; } }); await done; };
    return { change, asked, subscribe };
  }
  const own = async (o: object) => (await caches.open(RING_CACHE)).put(RING_MARK, new Response(JSON.stringify(o)));
  const kept = async () => (await (await caches.open(RING_CACHE)).match(RING_MARK))!.json();

  it("is told to the server without anybody opening a page, and what comes there is shown", async () => {
    await own({ w: 7, m: "old", must: true });
    const p = phone({ next: true, answers: [{ ok: true, mark: "new", until: 0 }] });
    await p.change();
    expect(p.asked).toEqual([{ path: "/shows/-/live", body: { who: 7, ring: { endpoint: "https://fcm.googleapis.com/given", p256dh: "P", auth: "A" } } }]);
    expect(await kept()).toEqual({ w: 7, m: "new", must: true });
  });
  it("is asked for when the browser only took the old one away", async () => {
    await own({ w: 7, m: "old" });
    const p = phone({ answers: [{ key: "K", on: true }, { ok: true, mark: "new" }] });
    await p.change();
    expect(p.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: "K" });
    expect(await kept()).toEqual({ w: 7, m: "new" });
  });
  it("changes nothing for somebody who signed out, or without a signal", async () => {
    await own({ w: 7, m: "old" });
    for (const answers of [[{ error: "Sign in" }], [], [{ v: "" }]]) await phone({ next: true, answers }).change();
    expect(await kept()).toEqual({ w: 7, m: "old" });
    await caches.delete(RING_CACHE);
    const p = phone({ next: true, answers: [{ mark: "x" }] }); await p.change();
    expect(p.asked).toEqual([]);
  });
});
it("is taken off with everything else by the kill switch", () => {
  expect(RING_CACHE.startsWith("showswap-")).toBe(true);
  expect(removalScript()).not.toContain('"push"');
});
