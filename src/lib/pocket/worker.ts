// The service worker, as text, served by src/app/sw.js/route.ts. What it may do is kept to four things:
//   1. When a page cannot be loaded, show the saved-copy page (src/app/pocket) instead of the browser's error.
//   2. Serve that page's own scripts and styles, which have a hash of their content in their name.
//      The same for the QR reader of the scanning screens, which those screens keep after its first use (src/components/scan/reader.ts).
//   3. Remove what older builds left behind.
//   4. "Ring my phone": show what the server sent, for whoever said yes on this phone and nobody after them, and open its page after a tap.
// It never stores a page somebody visited, an answer to a POST or a server action, an RSC payload, or anything from /api. The only page
// it stores is fetched without cookies, so there is nobody's name in it. Every page goes to the network first.
//
// A deploy changes BUILD, so browsers see a new script, install it at once and drop the old page. removalScript is the kill switch:
// with SHOWSWAP_OFFLINE=off the same address serves it, and a browser that checks for updates takes the worker and its data off.
import { SCAN_CACHE, SCAN_DIR } from "@/lib/scan/files";
import type { Ring } from "@/lib/ring/words";
import { CACHE_PREFIX, POCKET_PATH, RING_CACHE, RING_HELLO, RING_LIVE, RING_MARK, SHELL_CACHE, SHELL_HEADER, SHELL_PATH, SHOWS_CACHE, showUrl } from "./names";

/** With a copy on the phone, a page that has not begun to answer after this long is not waited for. */
export const SLOW_MS = 6000;

/** On unless switched off; `next dev` rebuilds scripts under the same names, so there it has to be asked for. */
export function offlineEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.SHOWSWAP_OFFLINE === "off") return false;
  return env.NODE_ENV === "production" || env.SHOWSWAP_OFFLINE === "on";
}

export function workerScript(build: string): string {
  return `"use strict";
const SHELL = ${JSON.stringify(SHELL_CACHE + build)};
const PAGE = ${JSON.stringify(SHELL_PATH)};
const POCKET = ${POCKET_PATH};
const STATIC = /\\/_next\\/static\\/[^"'\\\\\\s)<>]+/g;

async function saveShell() {
  const res = await fetch(PAGE, { credentials: "omit", cache: "no-store", headers: { ${JSON.stringify(SHELL_HEADER)}: "1" } });
  if (!res.ok || res.redirected) throw new Error("the offline page did not load");
  const html = await res.text();
  const cache = await caches.open(SHELL);
  const files = new Set(html.match(STATIC));
  for (const file of files) {
    const got = await fetch(file, { credentials: "omit" });
    if (!got.ok) throw new Error(file);
    // Style sheets name the fonts they need, relative to themselves.
    if (/\\.css(\\?|$)/.test(file)) {
      for (const [, ref] of (await got.clone().text()).matchAll(/url\\(["']?([^"')]+)/g)) {
        const url = new URL(ref, new URL(file, location.origin));
        if (url.origin === location.origin && url.pathname.startsWith("/_next/static/")) files.add(url.pathname + url.search);
      }
    }
    await cache.put(file, got);
  }
  await cache.put(PAGE, new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }));
}
const shell = async () => (await caches.open(SHELL)).match(PAGE);

async function hasCopy(pathname) {
  const cache = await caches.open(${JSON.stringify(SHOWS_CACHE)});
  if (pathname === "/today") return (await cache.keys()).length > 0;
  const slug = POCKET.exec(pathname)?.[1];
  return Boolean(slug && (await cache.match(${JSON.stringify(showUrl(""))} + slug)));
}

async function page(request, url) {
  const copy = await hasCopy(url.pathname).catch(() => false);
  if (copy && url.searchParams.has("saved")) {
    const saved = await shell();
    if (saved) return saved;
  }
  const live = fetch(request);
  try {
    if (!copy) return await live;
    let timer;
    const slow = new Promise((resolve) => { timer = setTimeout(resolve, ${SLOW_MS}); });
    const res = await Promise.race([live, slow]);
    clearTimeout(timer);
    if (res && res.status < 500) return res;
    return (await shell()) || res || (await live);
  } catch (err) {
    const saved = await shell();
    if (saved) return saved;
    throw err;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(saveShell().then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(${JSON.stringify(SHELL_CACHE)}) && name !== SHELL) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;
  if (request.mode === "navigate") event.respondWith(page(request, url));
  else if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(caches.open(SHELL).then((cache) => cache.match(request.url)).catch(() => undefined).then((hit) => hit || fetch(request)));
  } else if (url.pathname.startsWith(${JSON.stringify(`${SCAN_DIR}/`)})) {
    event.respondWith(caches.open(${JSON.stringify(SCAN_CACHE)}).then((cache) => cache.match(url.pathname)).catch(() => undefined).then((hit) => hit || fetch(request)));
  }
});

const windows = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });
async function ring(data) {
  let r;
  try { r = data.json(); } catch { return; }
  // For somebody who had this phone before: nothing is shown.
  const own = await caches.open(${JSON.stringify(RING_CACHE)}).then((cache) => cache.match(${JSON.stringify(RING_MARK)})).then((kept) => kept && kept.json()).catch(() => null);
  if (!own || !r || own.m !== r.${"m" satisfies keyof Ring}) return;
  const to = new URL(r.u, location.origin), turn = String(r.k).startsWith("line:"), late = Date.now() > r.e;
  // Somebody is looking at it: the page says it, and every page of ShowSwap says a turn. Safari wants to see something each time.
  const looking = (await windows()).filter((w) => w.visibilityState === "visible" && (turn || new URL(w.url).pathname === to.pathname) && r.k !== "try");
  for (const w of looking) w.postMessage({ ring: to.pathname });
  if (looking.length && !own.must) return;
  const quiet = late || looking.length > 0;
  await self.registration.showNotification(late ? "ShowSwap" : r.t, {
    body: late ? r.l : r.b, tag: r.k, renotify: !quiet, silent: quiet, icon: "/icons/192.png", badge: "/icons/badge.png", data: { u: r.u },
    ...(turn && !quiet && { vibrate: [300, 150, 300, 150, 300], requireInteraction: true }),
  });
}
self.addEventListener("push", (event) => { if (event.data) event.waitUntil(ring(event.data)); });
// The browser gave this phone a new address by itself. Nobody may open a page before the next turn, so it is told from here.
async function renew(event) {
  const cache = await caches.open(${JSON.stringify(RING_CACHE)}), kept = await cache.match(${JSON.stringify(RING_MARK)}), own = kept && await kept.json();
  if (!own || !own.w) return;
  let sub = event.newSubscription || await self.registration.pushManager.getSubscription();
  if (!sub) {
    const { key } = await (await fetch(${JSON.stringify(RING_LIVE)} + "?of=ring", { cache: "no-store" })).json();
    // Signed out since.
    if (!key) return;
    sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  }
  const { endpoint, keys } = sub.toJSON();
  const res = await fetch(${JSON.stringify(RING_LIVE)}, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who: own.w, ring: { endpoint, p256dh: keys.p256dh, auth: keys.auth } }) });
  const { mark } = await res.json();
  // Unless somebody turned it off meanwhile.
  if (mark && await cache.match(${JSON.stringify(RING_MARK)})) await cache.put(${JSON.stringify(RING_MARK)}, new Response(JSON.stringify({ ...own, m: mark })));
}
self.addEventListener("pushsubscriptionchange", (event) => { event.waitUntil(renew(event).catch(() => {})); });
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    let to = new URL("/", location.origin);
    try { const asked = new URL(event.notification.data.u || "/", location.origin); if (asked.origin === location.origin) to = asked; } catch {}
    // A page that is open already comes to the front. Any other is left alone: somebody may be typing in it.
    const open = (await windows()).find((w) => { const at = new URL(w.url); return at.pathname + at.search === to.pathname + to.search; });
    if (open) { open.postMessage({ ring: to.pathname }); await open.focus(); }
    else await self.clients.openWindow(to.href);
  })());
});
self.addEventListener("message", (event) => { if (event.data === ${JSON.stringify(RING_HELLO)} && event.ports[0]) event.ports[0].postMessage(1); });
`;
}

export function removalScript(): string {
  return `"use strict";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith(${JSON.stringify(CACHE_PREFIX)})) await caches.delete(name);
    await self.registration.unregister();
  })());
});
`;
}
