"use client";
// The saved copies on this phone. They live in Cache Storage, where the service worker can see them too: one cache with public
// copies of shows, and one with the signed-in person's own walks and holds, which is thrown away with their session.
import { dropTableOfOthers } from "@/components/trade-night/kept";
import { dropCopiesOfOthers } from "@/components/best/kept";
import { dropBeforeOfOthers } from "@/components/before/kept";
import { dropDigOfOthers } from "@/components/dig/kept";
import { dropQuickOfOthers } from "@/components/quick/kept";
import { dropSellOfOthers } from "@/components/sell/kept";
import { dropToldOfOthers } from "@/components/told/kept";
import { dropTicksOfOthers } from "@/components/walk/ticks";
import { wordOfCopy } from "@/components/word/heard";
import { showPhase } from "@/lib/format";
import { MINE_VERSION, applyUpdate, unpack, type Parts, type PocketMine, type PocketShow, type PocketUpdate } from "@/lib/pocket/format";
import { AGE_HEADER, CACHE_PREFIX, MINE_CACHE, SHOWS_CACHE, mineUrl, showUrl } from "@/lib/pocket/names";
import type { Word } from "@/lib/word";

interface SavedShow {
  token: string;
  parts: Parts;
  /** When the server last said this was right, on this phone's clock. */
  savedAt: number;
}
export interface Copy { show: PocketShow; savedAt: number }

const TIMEOUT_MS = 20_000;
const available = () => typeof caches !== "undefined";
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });

async function readRaw(slug: string): Promise<SavedShow | null> {
  if (!available()) return null;
  try {
    const hit = await (await caches.open(SHOWS_CACHE)).match(showUrl(slug));
    return hit ? ((await hit.json()) as SavedShow) : null;
  } catch {
    return null;
  }
}

/** Reading a whole show takes a moment, so it is read again only when something in it changed. */
const read = new Map<string, { token: string; show: PocketShow }>();
export async function readShow(slug: string): Promise<Copy | null> {
  const raw = await readRaw(slug);
  if (!raw) return null;
  let have = read.get(slug);
  if (have?.token !== raw.token) {
    try {
      read.set(slug, (have = { token: raw.token, show: unpack(raw.parts) }));
    } catch {
      await forgetShow(slug); // damaged, or written by another version: the next sync fetches it whole
      return null;
    }
  }
  return { show: have.show, savedAt: raw.savedAt };
}

const news = new EventTarget();
/** Calls back when a copy on this page was brought up to date. */
export function onSaved(listener: () => void): () => void {
  news.addEventListener("saved", listener);
  return () => news.removeEventListener("saved", listener);
}

async function forgetShow(slug: string): Promise<void> {
  read.delete(slug);
  await (await caches.open(SHOWS_CACHE)).delete(showUrl(slug));
  await (await caches.open(MINE_CACHE)).delete(mineUrl(slug));
}

/** Bring the copy of a show up to date, or make one. True when the server answered. */
export async function syncShow(slug: string): Promise<boolean> {
  if (!available()) return false;
  const old = await readRaw(slug);
  try {
    const ask = (have: string) =>
      // Without cookies: this is the public copy, whoever is signed in.
      fetch(`${showUrl(slug)}${have && `?have=${have}`}`, { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    let res = await ask(old?.token ?? "");
    if (res.status === 404) { // over, or taken down
      await forgetShow(slug);
      return true;
    }
    let next = old && { token: old.token, parts: old.parts };
    if (res.status === 200) {
      let update = (await res.json()) as PocketUpdate;
      let parts = applyUpdate(old?.parts ?? null, update);
      if (!parts) {
        res = await ask("");
        update = (await res.json()) as PocketUpdate;
        parts = applyUpdate(null, update);
      }
      next = parts && { token: update.token, parts };
    } else if (res.status !== 204) return false;
    if (!next) return false;
    const age = Number(res.headers.get(AGE_HEADER)) || 0;
    wordOfCopy(slug, (next.parts.hall as { word?: Word }).word);
    await (await caches.open(SHOWS_CACHE)).put(showUrl(slug), json({ ...next, savedAt: Date.now() - age * 1000 } satisfies SavedShow));
    news.dispatchEvent(new Event("saved"));
    return true;
  } catch {
    return false; // no signal, or no room on the phone: whatever was saved before is still there
  }
}

/** When this phone last brought its copy up to date, with what belongs to `who`. 0: never, or some of it is not there. */
export async function syncedAt(slug: string, who: number | null): Promise<number> {
  const show = await readRaw(slug);
  return show && (who === null || (await readMine(slug))?.owner === who) ? show.savedAt : 0;
}

/** Goes up whenever personal data is thrown away, so an answer that was on its way then is not stored after all. */
let session = 0;

export async function readMine(slug: string): Promise<PocketMine | null> {
  if (!available()) return null;
  try {
    const mine = (await (await (await caches.open(MINE_CACHE)).match(mineUrl(slug)))?.json()) as PocketMine | undefined;
    return mine?.v === MINE_VERSION ? mine : null;
  } catch {
    return null;
  }
}

/** Save the walk and holds of `who`, the person this page was made for. */
export async function syncMine(slug: string, who: number): Promise<void> {
  if (!available()) return;
  const mine = session, asked = Date.now();
  try {
    const res = await fetch(mineUrl(slug), { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 401) return await forgetMine();
    if (res.status !== 200) return;
    const body = (await res.json()) as PocketMine;
    // Somebody else has signed in from another tab: this page is out of date, and so is what it knows.
    if (body.owner !== who) return await forgetMine();
    if (session !== mine) return;
    await (await caches.open(MINE_CACHE)).put(mineUrl(slug), json({ ...body, savedAt: asked } satisfies PocketMine));
    if (session !== mine) await caches.delete(MINE_CACHE);
    else news.dispatchEvent(new Event("saved"));
  } catch {
    // Kept as it was.
  }
}

/** Something of it was seen live. Without a copy of `who` there is nothing to change: the first one comes whole. `change` gives null to leave it. */
export async function changeMine(slug: string, who: number, change: (mine: PocketMine) => PocketMine | null): Promise<void> {
  const own = session, mine = await readMine(slug), next = mine?.owner === who ? change(mine) : null;
  if (!next || session !== own) return;
  try {
    await (await caches.open(MINE_CACHE)).put(mineUrl(slug), json(next));
    if (session !== own) await caches.delete(MINE_CACHE);
    else news.dispatchEvent(new Event("saved"));
  } catch {}
}

/** What this phone keeps of its owner at every show, for the pages that belong to no show. */
export async function readAllMine(): Promise<{ copy: Copy; mine: PocketMine }[]> {
  const out: { copy: Copy; mine: PocketMine }[] = [];
  for (const { show } of await savedShows()) {
    const [copy, mine] = await Promise.all([readShow(show.slug), readMine(show.slug)]);
    if (copy && mine) out.push({ copy, mine });
  }
  return out;
}

/** Sign-out. */
export async function forgetMine(): Promise<void> {
  session++;
  dropTicksOfOthers(null);
  dropTableOfOthers(null);
  dropSellOfOthers(null);
  dropQuickOfOthers(null);
  dropBeforeOfOthers(null);
  dropDigOfOthers(null);
  await dropCopiesOfOthers(null);
  if (available()) await caches.delete(MINE_CACHE).catch(() => false);
}

/** Leave only what belongs to `who` (null: nobody is signed in), and drop shows that are over. */
export async function tidy(who: number | null): Promise<void> {
  dropToldOfOthers(who);
  dropTicksOfOthers(who);
  dropTableOfOthers(who);
  dropSellOfOthers(who);
  dropQuickOfOthers(who);
  dropBeforeOfOthers(who);
  dropDigOfOthers(who);
  await dropCopiesOfOthers(who);
  if (!available()) return;
  try {
    if (who === null) await forgetMine();
    else if (await caches.has(MINE_CACHE)) {
      const cache = await caches.open(MINE_CACHE);
      for (const key of await cache.keys()) {
        const mine = (await (await cache.match(key))?.json().catch(() => null)) as PocketMine | null;
        if (mine?.owner !== who) return await forgetMine();
      }
    }
    for (const saved of await savedShows()) if (showPhase(saved.show) === "past") await forgetShow(saved.show.slug);
  } catch {
    // Storage is blocked: then nothing was saved either.
  }
}

/** Every show on this phone, the one that is on first. */
export async function savedShows(): Promise<{ show: PocketShow["show"]; savedAt: number; cards: number }[]> {
  if (!available()) return [];
  const cache = await caches.open(SHOWS_CACHE);
  const out: { show: PocketShow["show"]; savedAt: number; cards: number }[] = [];
  for (const key of await cache.keys()) {
    const raw = (await (await cache.match(key))?.json().catch(() => null)) as SavedShow | null;
    const show = (raw?.parts?.hall as { show?: PocketShow["show"] } | undefined)?.show;
    if (raw && show) out.push({ show, savedAt: raw.savedAt, cards: (raw.parts.live as string[]).reduce((n, s) => n + s.length, 0) });
  }
  const rank = (s: PocketShow["show"]) => ({ live: 0, upcoming: 1, past: 2 })[showPhase(s)];
  return out.sort((a, b) => rank(a.show) - rank(b.show) || b.savedAt - a.savedAt);
}

/** Take the copies off this phone. They come back the next time a show is opened. */
export async function forgetShows(): Promise<void> {
  read.clear();
  await forgetMine();
  if (available()) await caches.delete(SHOWS_CACHE);
}

/** The feature was switched off: leave nothing. The removal script does the same for phones that do not open a page. */
export async function removeEverything(): Promise<void> {
  try {
    if (available()) for (const name of await caches.keys()) if (name.startsWith(CACHE_PREFIX)) await caches.delete(name);
    for (const r of (await navigator.serviceWorker?.getRegistrations()) ?? []) await r.unregister();
  } catch {}
}
