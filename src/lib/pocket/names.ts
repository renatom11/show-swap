// Names shared by the pages, the service worker and the server.

/** Every cache this feature makes starts with this; the removal script deletes them all. */
export const CACHE_PREFIX = "showswap-";
/** Copies of shows. Public data only. */
export const SHOWS_CACHE = `${CACHE_PREFIX}shows-v1`;
/** One signed-in person's walk and holds. Emptied when they sign out or somebody else signs in. */
export const MINE_CACHE = `${CACHE_PREFIX}mine-v1`;
/** The page that opens without signal, one cache per build. */
export const SHELL_CACHE = `${CACHE_PREFIX}shell-`;
/** "Ring my phone": what the service worker needs to know that a message is for whoever has the phone now. Gone when they sign out. */
export const RING_CACHE = `${CACHE_PREFIX}ring-v1`, RING_MARK = "/ring-mark";
/** Said to a service worker, which answers on the port it comes with if it knows how to ring. One from before says nothing. */
export const RING_HELLO = "ring?";
/** Where a phone says that it wants to ring. No show has this name. */
export const RING_LIVE = "/shows/-/live";
export const SHELL_PATH = "/pocket";
/** Sent by the service worker when it fetches that page: leave out the header, the footer and anybody's name. */
export const SHELL_HEADER = "x-pocket-shell";
/** Seconds since the server last checked the copy it sends. An age, because a phone's clock may be wrong. */
export const AGE_HEADER = "x-pocket-age";

/** Pages the saved copy has a version of. The service worker uses the same expression, so keep it plain. */
export const POCKET_PATH = /^\/shows\/([a-z0-9-]+)(?:\/(map|way|walk|told|kids|together|scan|sell|dig\/\d+|vendors\/\d+|cards\/\d+(?:\/copies)?))?\/?$/;

export const showUrl = (slug: string) => `/api/pocket/${slug}`;
export const mineUrl = (slug: string) => `/api/pocket/${slug}/mine`;

/** The live page of an address that asks for the saved copy. Without signal the worker answers it with the copy again. */
export function liveUrl(at: { pathname: string; search: string }): string {
  const asked = new URLSearchParams(at.search);
  asked.delete("saved");
  return `${at.pathname}${asked.size ? `?${asked}` : ""}`;
}

/** "Done here" and its like on a walk, tapped where there was no signal. `at`: when, or when the server heard of it. "next" is none of
 *  theirs: the live page has just sent them to this booth. */
export type TickSay = "done" | "skip" | "reopen" | "next" | BuySay;
/** "I bought it" (src/lib/data/bought.ts): then `stop` is the card. Never what was paid: that is written down with what they were told, and stays there. */
export type BuySay = "bought" | "unbought" | "another";
/** `maybe`: tapped on the live page, and no answer came: it may have arrived. `came`: that is known now, from the next signal on. */
export interface Tick { stop: number; say: TickSay; at: number; unsent?: boolean; maybe?: boolean; came?: boolean; /** Of a purchase: which one, and which want it was for. */ buy?: string; want?: number; /** How many, when more than one. */ n?: number }
/** A tick is about today's walk. */
export const TICK_FOR_MS = 12 * 3600_000;
/** What somebody bought is still true the week after. */
const BUY_FOR_MS = 14 * 24 * 3600_000;
export const isBuy = (say: TickSay): say is BuySay => say === "bought" || say === "unbought" || say === "another";
export const keptFor = (say: TickSay): number => (isBuy(say) ? BUY_FOR_MS : TICK_FOR_MS);

/**
 * Ticks that no answer has come for travel with every request in this cookie as well, so that whatever page opens next has them counted already
 * (src/lib/auth.ts). Each has the id it is sent with, and counts once.
 */
export const TICKS_COOKIE = "showswap_ticks";
export interface TickSent { who: number; slug: string; stop: number; say: string; tap: string; at: number }
const MAX_IN_COOKIE = 20;
export const packTicks = (ticks: readonly TickSent[]): string => ticks.slice(-MAX_IN_COOKIE).map((t) => [t.who, t.slug, t.stop, t.say, t.tap, t.at].join(".")).join("!");
export const readTicks = (cookie: string): TickSent[] =>
  cookie.split("!").slice(0, MAX_IN_COOKIE).flatMap((c) => {
    const [, who, slug, stop, say, tap, at] = /^(\d{1,15})\.([a-z0-9-]+)\.(\d{1,15})\.(done|skip|reopen)\.([a-z0-9]{12,40})\.(\d{1,15})$/.exec(c) ?? [];
    return at ? [{ who: Number(who), slug, stop: Number(stop), say, tap, at: Number(at) }] : [];
  });
