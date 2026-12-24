"use client";
// Guesses on their way. For HOLD_MS after a tap another grade can still be tapped (thumbs slip in a crowd); only then is the guess sent, and with
// that it is final. The answer is on the server and nowhere on the phone, so without signal it comes when there is a line again. A guess is kept
// through a reload, for the person who made it: phones are passed around.
import { useCallback, useSyncExternalStore } from "react";
import { ourAnswer } from "@/components/answer";
import type { GuessTold } from "@/lib/guess/told";

export interface Waiting { /** User id, 0 signed out. */ who: number; slug: string; table: number; key: string; guess: number; /** Once for each guess, so that a second try is not counted twice. */ tap: string; at: number; /** It was sent, or tried: final. */ sent?: boolean }
interface State { unsent: Waiting[]; /** By answerKey(), like `trouble`. */ told: Record<string, GuessTold>; trouble: Record<string, string>; /** The last try did not get through. */ lost: boolean }

export const HOLD_MS = 2_500;
export const answerKey = (who: number, key: string) => `${who}:${key}`;
const NAME = "showswap:guess", TIMEOUT_MS = 8_000, FIRST_WAIT = 2_000, TOO_OLD = 36 * 3600_000;
const NONE: State = { unsent: [], told: {}, trouble: {}, lost: false };
let state = NONE, busy = false, here = 0, wait = FIRST_WAIT, loaded = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  // Where nothing can be stored it still waits for as long as the page is open.
  try { if (state.unsent.length) localStorage.setItem(NAME, JSON.stringify(state.unsent)); else localStorage.removeItem(NAME); } catch {}
  for (const l of listeners) l();
}
function load(): void {
  loaded = true;
  try {
    const k: unknown = JSON.parse(localStorage.getItem(NAME) ?? "[]");
    if (!Array.isArray(k)) return;
    const unsent = (k as Waiting[]).filter((x) => x && typeof x.key === "string" && typeof x.slug === "string" && typeof x.guess === "number" && typeof x.tap === "string" && Math.abs(Date.now() - x.at) < TOO_OLD).slice(-20).map((x) => ({ ...x, who: x.who || 0 }));
    if (unsent.length) set({ unsent });
  } catch {}
}
async function send(): Promise<void> {
  clearTimeout(timer);
  if (busy) return;
  // What somebody made signed out goes along with them, like their cookie. What another account made waits for that account.
  const mine = state.unsent.filter((x) => x.who === here || !x.who), left = (x: Waiting) => (x.sent ? 0 : Math.min(HOLD_MS, x.at + HOLD_MS - Date.now()));
  const ready = mine.find((x) => left(x) <= 0);
  if (!ready) {
    if (mine.length) timer = setTimeout(() => void send(), Math.min(...mine.map(left)));
    return;
  }
  busy = true;
  const next = { ...ready, sent: true }, name = answerKey(here, next.key);
  if (!ready.sent) set({ unsent: state.unsent.map((x) => (x === ready ? next : x)) });
  const same = (x: Waiting) => x.tap === next.tap;
  let told: { ok?: boolean; told?: GuessTold; error?: string } | null = null, status = 0;
  try {
    const r = await fetch(`/api/guess/${encodeURIComponent(next.slug)}`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true,
      body: JSON.stringify({ t: next.table, k: next.key, g: next.guess, d: next.tap, w: next.who }),
    });
    told = await ourAnswer<{ ok?: boolean; told?: GuessTold; error?: string }>(r, "ok");
    status = r.status;
  } catch {}
  busy = false;
  if (told && status < 500 && status !== 429) {
    wait = FIRST_WAIT;
    set({
      unsent: state.unsent.filter((x) => !same(x)), lost: false,
      told: told.told ? { ...state.told, [name]: told.told } : state.told,
      trouble: told.error ? { ...state.trouble, [name]: told.error } : state.trouble,
    });
    return send();
  }
  set({ lost: true });
  timer = setTimeout(() => void send(), wait);
  wait = Math.min(wait * 2, 30_000);
}
const now = () => { wait = FIRST_WAIT; void send(); };
/** `who`: whose page this is. */
export function watchGuesses(who: number, listener: () => void = () => {}): () => void {
  here = who;
  const one = () => listener();
  listeners.add(one);
  if (listeners.size === 1) window.addEventListener("online", now);
  if (!loaded) load();
  void send();
  return () => { listeners.delete(one); if (!listeners.size) window.removeEventListener("online", now); };
}
/** Once it is sent the first one stands: a tap on another grade does nothing. */
export function putGuess(g: Omit<Waiting, "tap" | "at" | "sent">): void {
  if (!loaded) load();
  here = g.who;
  const name = answerKey(g.who, g.key), had = state.unsent.find((x) => x.key === g.key && (x.who === g.who || !x.who));
  if (state.told[name] || had?.sent || had?.guess === g.guess) return;
  const tap = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
  const trouble = Object.fromEntries(Object.entries(state.trouble).filter(([k]) => k !== name));
  set({ unsent: [...state.unsent.filter((x) => x !== had), { ...g, tap, at: Date.now() }], trouble });
  now();
}
export const guessesNow = () => state;
export const waitingGuesses = () => state.unsent.length;
export function useGuesses(who: number): State {
  const subscribe = useCallback((l: () => void) => watchGuesses(who, l), [who]);
  return useSyncExternalStore(subscribe, guessesNow, () => NONE);
}
