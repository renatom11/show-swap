"use client";
// "Ring my phone", on the phone: can this browser do it, did its owner say yes or no here, and turning it on and off. The browser only ever
// asks for permission from inside a tap on the button (./Ring.tsx, ./RingSwitch.tsx); nothing here runs by itself except letting go.
import { useSyncExternalStore } from "react";
import { mustShow } from "@/lib/ring/push";
import { RING_CACHE, RING_HELLO, RING_LIVE as LIVE, RING_MARK } from "@/lib/pocket/names";
import { ourAnswer } from "../answer";

const ON = "showswap:ring", NO = "showswap:ring-no";
/** What this browser remembers. Not a secret: the address is only compared, and the server believes none of it. */
interface Note { who: number; endpoint: string; /** The demo's accounts: over at this time. 0: never. */ until: number; /** They ticked "when the organizer writes to everybody". */ words?: boolean }
export type Way =
  /** Not known yet: the page is being built. */ | "wait"
  /** No such thing in this browser. */ | "none"
  /** An iPhone or iPad, in its browser: it works from the Home Screen. */ | "home"
  /** The same, from the Home Screen, with an iOS before 16.4. */ | "old"
  /** The browser was told no, or says no by itself, as in a private window. */ | "denied"
  | "ask" | "on";

/** What the page said about the whole feature (SHOWSWAP_OFFLINE). Null: it has not yet. */
let offered: boolean | null = null;
const listeners = new Set<() => void>();
const moved = () => { for (const l of listeners) l(); };
const read = <T,>(name: string): T | null => { try { return JSON.parse(localStorage.getItem(name) ?? "null") as T | null; } catch { return null; } };
const write = (name: string, value: unknown) => { try { if (value === null) localStorage.removeItem(name); else localStorage.setItem(name, JSON.stringify(value)); } catch { /* a private window: then until the page closes */ } moved(); };

const isApplePhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const fromHome = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export function wayNow(who: number): Way {
  if (offered === null) return "wait";
  if (!offered) return "none";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return !isApplePhone() ? "none" : fromHome() ? "old" : "home";
  if (Notification.permission === "denied") return "denied";
  const note = read<Note>(ON);
  return Notification.permission === "granted" && note?.who === who && (!note.until || note.until > Date.now()) ? "on" : "ask";
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  // Back from the settings of the phone, or changed in another tab.
  document.addEventListener("visibilitychange", l); window.addEventListener("storage", l);
  return () => { listeners.delete(l); document.removeEventListener("visibilitychange", l); window.removeEventListener("storage", l); };
};
export const useWay = (who: number): Way => useSyncExternalStore(subscribe, () => wayNow(who), () => "wait");
const wordsOn = (): boolean => { const note = read<Note>(ON); return note?.words === true && (!note.until || note.until > Date.now()); };
/** The organizer's words ring on this phone, and stay on the screen while they scroll (../word/WordStays.tsx). No question to the server: only this phone's note. */
export const useWordRings = (): boolean => useSyncExternalStore(subscribe, wordsOn, () => false);
/** "No thanks" on this device. */
export const useSaidNo = (): boolean => useSyncExternalStore(subscribe, () => read(NO) !== null, () => false);
export const sayNo = () => write(NO, 1);
const post = async (who: number, ring: unknown) => {
  const r = await fetch(LIVE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who, ring }), signal: AbortSignal.timeout(10_000) });
  return ourAnswer<{ ok?: true; mark?: string; until?: number; words?: boolean; error?: string }>(r, "ok");
};
const LOST = "No signal, so your phone does not ring yet. Try again in a moment.";

/** The service worker that is there may be from before this existed. It would show nothing, so it is asked first. */
async function worker(): Promise<ServiceWorkerRegistration | null> {
  const reg = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
  await reg.update().catch(() => {});
  for (let i = 0; i < 12; i++) {
    const knows = reg.active && await new Promise<boolean>((done) => {
      const line = new MessageChannel(), t = setTimeout(() => done(false), 800);
      line.port1.onmessage = () => { clearTimeout(t); done(true); };
      reg.active!.postMessage(RING_HELLO, [line.port2]);
    });
    if (knows) return reg;
    await new Promise((r) => setTimeout(r, 400));
  }
  return null;
}
async function keepMark(who: number, mark: string, endpoint: string): Promise<void> {
  await (await caches.open(RING_CACHE)).put(RING_MARK, new Response(JSON.stringify({ w: who, m: mark, must: mustShow(endpoint) })));
}
async function give(who: number, sub: PushSubscription): Promise<string> {
  const { endpoint, keys } = sub.toJSON(), got = await post(who, { endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
  if (!got?.mark) return got?.error ? `${got.error}.` : LOST;
  await keepMark(who, got.mark, endpoint!);
  write(ON, { who, endpoint: endpoint!, until: got.until ?? 0, words: got.words === true } satisfies Note);
  return "";
}

/** Call it from inside a tap, with nothing before it: a phone only asks its owner then. "" when it is on, or what to say. */
export async function turnOn(who: number): Promise<string> {
  let said: NotificationPermission;
  try { said = await Notification.requestPermission(); } catch { said = "denied"; }
  moved();
  // Closed without an answer. Asking again is up to them.
  if (said !== "granted") return said === "denied" ? "" : "Your browser did not get an answer, so nothing rings yet.";
  try {
    const key = await ourAnswer<{ key: string; error?: string }>(await fetch(`${LIVE}?of=ring`, { cache: "no-store", signal: AbortSignal.timeout(10_000) }), "key");
    if (!key?.key) return LOST;
    const reg = await worker();
    if (!reg) return "ShowSwap was just updated on this phone. Close it, open it again and try once more.";
    const had = await reg.pushManager.getSubscription();
    // Always a new address: the old one may be known for somebody else.
    if (had) await had.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key.key }), wrong = await give(who, sub);
    if (wrong) await sub.unsubscribe().catch(() => false);
    else write(NO, null);
    return wrong;
  } catch (e) {
    return e instanceof DOMException && e.name !== "TimeoutError" ? "This browser could not set it up, so it does not ring. Private windows can’t." : LOST;
  }
}
/** Everything on this phone, whoever it was for. */
async function letGo(): Promise<void> {
  write(ON, null);
  try { await caches.delete(RING_CACHE); } catch { /* none */ }
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    for (const n of (await reg?.getNotifications()) ?? []) n.close();
    await (await reg?.pushManager?.getSubscription())?.unsubscribe();
  } catch { /* the server has let go already, and without the mark nothing is shown */ }
}
export async function turnOff(who: number): Promise<void> {
  await letGo();
  await post(who, "off").catch(() => null);
}
export async function tryIt(who: number): Promise<string> {
  try { const got = await post(who, "try"); return got?.error ? `${got.error}.` : got ? "" : LOST; } catch { return LOST; }
}
/** Only a phone that rings can have it. "" when it is so, or what to say. */
export async function ringWordsToo(who: number, on: boolean): Promise<string> {
  try {
    const got = await post(who, on ? "words" : "no-words"), note = read<Note>(ON);
    if (!got || got.error) return got?.error ? `${got.error}.` : LOST;
    if (note?.who === who) write(ON, { ...note, words: on } satisfies Note);
    return "";
  } catch { return LOST; }
}
/** What the server knows: it may have let this phone go. Null: no answer. */
export async function isOn(who: number): Promise<boolean | null> {
  try {
    const got = await ourAnswer<{ on: boolean; words?: boolean; error?: string }>(await fetch(`${LIVE}?of=ring`, { cache: "no-store", signal: AbortSignal.timeout(10_000) }), "on");
    if (typeof got?.on !== "boolean") return null;
    const note = read<Note>(ON);
    if (note?.who === who && !got.on) write(ON, null);
    else if (note?.who === who && (note.words === true) !== (got.words === true)) write(ON, { ...note, words: got.words === true });
    return got.on;
  } catch { return null; }
}
/**
 * On every page (../pocket/PocketGuard.tsx). Whoever it was turned on for is not the one who is here: signed out, or somebody else. Their
 * alerts end on this phone, also those on the screen now. The server has let go with the session; this is the phone's side.
 */
export async function ringOnlyFor(who: number | null, on: boolean): Promise<void> {
  if (offered !== on) { offered = on; moved(); }
  const note = read<Note>(ON);
  if (!note) return;
  if (!on || note.who !== who) return letGo();
  try {
    // Browsers give out a new address from time to time, or drop it.
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
    if (!sub) write(ON, null);
    else if (sub.endpoint !== note.endpoint) await give(who, sub);
  } catch { /* next page */ }
}
