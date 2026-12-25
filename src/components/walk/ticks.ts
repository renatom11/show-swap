"use client";
// "Done here" and its like without signal: kept on the phone until they are sent (../outbox), and laid over the saved walk until that knows
// of them (src/lib/pocket/ticks.ts). They come from the saved copy, and from the live walk when no answer came (../signal/wire).
import { useEffect, useSyncExternalStore } from "react";
import { keepTaps } from "@/components/signal/wire";
import { SHOWS_CACHE, TICKS_COOKIE, TICK_FOR_MS, keptFor, packTicks, showUrl, type BuySay, type Tick, type TickSay } from "@/lib/pocket/names";
import { outbox, type Unsent } from "../outbox";

interface Kept extends Tick, Unsent { /** It waits in the outbox. */ open?: true; maybe?: true; came?: true; /** The id of the tap: sent twice, it counts once. */ tap: string }
export const tickKey = (base: string, stop: number) => `${base}:${stop}`;
export function sortOut(kept: readonly Kept[], now: number): { send: Kept[]; stale: Kept[] } {
  const stale = kept.filter((k) => now - k.at > keptFor(k.say));
  return { stale, send: kept.filter((k) => !stale.includes(k)) };
}
function toCookie(unsent: readonly Kept[]): void {
  try {
    const now = packTicks(unsent.filter((k) => !k.buy).map((k) => ({ ...k, slug: k.base.slice(7) })));
    if (now || document.cookie.includes(TICKS_COOKIE)) document.cookie = `${TICKS_COOKIE}=${now}; path=/; max-age=${now ? TICK_FOR_MS / 1000 : 0}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  } catch {}
}
const box = outbox<Kept>({
  name: "showswap:walk", // Every purchase counts, and what is said about one goes after it.
  keyOf: (k) => (k.buy ? `${k.base}:${k.buy}:${k.say}` : tickKey(k.base, k.stop)), sortOut, body: ({ stop, say, tap, at, buy, want, n }) => (buy ? { bought: stop, say, tap: buy, want, n, ageMs: Date.now() - at } : { walk: stop, say, tap, ageMs: Date.now() - at }),
  tooLate: "There was no signal for too long, so this was not sent.", onChange: toCookie,
});
export const onTicksSent = box.onSent, flushTicks = box.flush;

// The server has these, and the copy on the phone may not.
const NEWS = "showswap:walk-sent";
let sent: Kept[] | null = null;
const listeners = new Set<() => void>();
const listen = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function readSent(): Kept[] {
  if (sent) return sent;
  try { const k: unknown = JSON.parse(localStorage.getItem(NEWS) ?? "[]"); sent = Array.isArray(k) ? (k as Kept[]) : []; } catch { sent = []; }
  return sent;
}
function putSent(next: Kept[]): void {
  sent = next.filter((k) => Date.now() - k.at < keptFor(k.say)).slice(-200);
  try { if (sent.length) localStorage.setItem(NEWS, JSON.stringify(sent)); else localStorage.removeItem(NEWS); } catch {}
  for (const l of listeners) l();
}
// Before anybody else hears that something was sent: a copy that is older than this does not know of it.
box.onSent(() => putSent(readSent().map((k) => (k.open && !box.waiting().some((u) => u.tap === k.tap) ? { ...k, open: undefined, came: true, at: Date.now() } : k))));

/** "It arrived" is said once, soon after. */
export const CAME_MS = 2 * 60_000;
export function toldCame(): void {
  if (readSent().some((k) => k.came)) putSent(readSent().map((k) => (k.came ? { ...k, came: undefined } : k)));
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
export function tick(who: number, base: string, stop: number, say: TickSay, tap?: string): void {
  const at = Date.now(), id = tap ?? newId();
  // Both: as unsent it is said to wait, and it stays laid over the walk once it has gone.
  putSent([...readSent(), { who, base, stop, say, tap: id, at, open: true, ...(tap && { maybe: true as const }) }]);
  box.put({ who, base, stop, say, tap: id, at });
}
/** They bought this card, or not after all (`buy`: the purchase). Somebody who is not signed in has no list and no walk: then it is on their phone alone. */
export function tickBought(who: number, base: string, card: number, say: BuySay, buy: string, want?: number, n = 1): void {
  if (!who) return;
  const at = Date.now(), k = { who, base, stop: card, say, tap: `${buy}${say}`, at, buy, ...(want && { want }), ...(n > 1 && { n }) };
  putSent([...readSent(), { ...k, open: true }]);
  box.put(k);
}
export function dropTicksOfOthers(who: number | null): void {
  box.dropOthers(who);
  if (readSent().some((k) => k.who !== who)) putSent(readSent().filter((k) => k.who === who));
}

const NONE: Kept[] = [];
/** What to lay over the saved walk of `who`, in the order it was tapped, and which of it nobody has heard of yet. */
export function useTicks(who: number, base: string): { ticks: Tick[]; trouble: string } {
  const { trouble } = box.use(), all = useSyncExternalStore(listen, readSent, () => NONE);
  const ticks = all.filter((k) => k.who === who && k.base === base).map((k) => ({ stop: k.stop, say: k.say, at: k.at, unsent: Boolean(k.open), maybe: k.maybe, came: k.came, buy: k.buy, want: k.want, n: k.n }));
  return { ticks, trouble: Object.entries(trouble).find(([k]) => k.startsWith(`${base}:`))?.[1] ?? "" };
}

/** On the live walk. A field "tick" of its forms names the booth; with the saved copy on the phone, the walk goes on in there.
 *  `next`: the stop on the page. The live page may have found a better order than the copy has, and the signal goes before that is renewed. */
export function WalkOn({ who, base, next }: { who: number; base: string; next: number }) {
  // This page shows what is done: no need to say later that it arrived.
  useEffect(toldCame, []);
  useEffect(() => {
    if (next) putSent([...readSent().filter((k) => k.say !== "next"), { who, base, stop: next, say: "next", tap: "", at: Date.now() }]);
  }, [who, base, next]);
  // Back to a page that the browser had put aside: it is from before what was ticked since.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => { if (e.persisted) location.reload(); };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  useEffect(() => {
    const read = (value: string, op: string) => ({ stop: Number(value), say: (["done", "skip", "reopen"] as const).find((o) => o === op) });
    return keepTaps("tick", async (value, op, id) => {
      const { stop, say } = read(value, op);
      const saved = navigator.serviceWorker?.controller && await caches.open(SHOWS_CACHE).then((c) => c.match(showUrl(base.slice(7)))).catch(() => undefined);
      if (!stop || !say || !saved) return false;
      tick(who, base, stop, say, id);
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the service worker answers this one, not the router
      location.assign(`${base}/walk?saved=1`);
      return true;
    }, (value, op) => {
      const { stop, say } = read(value, op);
      if (stop && say) putSent([...readSent(), { who, base, stop, say, tap: "", at: Date.now() }]);
    });
  }, [who, base]);
  return null;
}
