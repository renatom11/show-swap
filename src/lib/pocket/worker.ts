// The service worker, as text, served by src/app/sw.js/route.ts. What it may do is kept to three things:
//   1. When a page cannot be loaded, show the saved-copy page (src/app/pocket) instead of the browser's error.
//   2. Serve that page's own scripts and styles, which have a hash of their content in their name.
//      The same for the QR reader of the scanning screens, which those screens keep after its first use (src/components/scan/reader.ts).
//   3. Remove what older builds left behind.
// It never stores a page somebody visited, an answer to a POST or a server action, an RSC payload, or anything from /api. The only page
// it stores is fetched without cookies, so there is nobody's name in it. Every page goes to the network first.
//
// A deploy changes BUILD, so browsers see a new script, install it at once and drop the old page. removalScript is the kill switch:
// with SHOWSWAP_OFFLINE=off the same address serves it, and a browser that checks for updates takes the worker and its data off.
import { SCAN_CACHE, SCAN_DIR } from "@/lib/scan/files";
import { CACHE_PREFIX, POCKET_PATH, SHELL_CACHE, SHELL_HEADER, SHELL_PATH, SHOWS_CACHE, showUrl } from "./names";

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
