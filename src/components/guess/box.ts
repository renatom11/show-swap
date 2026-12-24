"use client";
// Guesses that wait for signal. A guess is final when it is tapped; the answer is on the server and nowhere on the phone, so it comes when there is
// a line again. A guess is kept through a reload.
import { useSyncExternalStore } from "react";
import { ourAnswer } from "@/components/answer";
import type { GuessTold } from "@/lib/guess/told";

export interface Waiting { slug: string; table: number; key: string; guess: number; /** Once for each guess, so that a second try is not counted twice. */ tap: string; at: number }
interface State { unsent: Waiting[]; told: Record<string, GuessTold>; trouble: Record<string, string>; /** The last try did not get through. */ lost: boolean }

const NAME = "showswap:guess", TIMEOUT_MS = 8_000, FIRST_WAIT = 2_000, TOO_OLD = 36 * 3600_000;
const NONE: State = { unsent: [], told: {}, trouble: {}, lost: false };
let state = NONE, busy = false, wait = FIRST_WAIT, loaded = false;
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
    const unsent = (k as Waiting[]).filter((x) => x && typeof x.key === "string" && typeof x.slug === "string" && typeof x.guess === "number" && Math.abs(Date.now() - x.at) < TOO_OLD).slice(-20);
    if (unsent.length) set({ unsent });
  } catch {}
}
async function send(): Promise<void> {
  clearTimeout(timer);
  const next = state.unsent[0];
  if (busy || !next) return;
  busy = true;
  let told: { ok?: boolean; told?: GuessTold; error?: string } | null = null, status = 0;
  try {
    const r = await fetch(`/api/guess/${encodeURIComponent(next.slug)}`, {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true,
      body: JSON.stringify({ t: next.table, k: next.key, g: next.guess, d: next.tap }),
    });
    told = await ourAnswer<{ ok?: boolean; told?: GuessTold; error?: string }>(r, "ok");
    status = r.status;
  } catch {}
  busy = false;
  if (told && status < 500 && status !== 429) {
    wait = FIRST_WAIT;
    set({
      unsent: state.unsent.filter((x) => x !== next), lost: false,
      told: told.told ? { ...state.told, [next.key]: told.told } : state.told,
      trouble: told.error ? { ...state.trouble, [next.key]: told.error } : state.trouble,
    });
    return send();
  }
  set({ lost: true });
  timer = setTimeout(() => void send(), wait);
  wait = Math.min(wait * 2, 30_000);
}
const now = () => { wait = FIRST_WAIT; void send(); };
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("online", now);
  if (!loaded) { load(); void send(); }
  return () => { listeners.delete(listener); if (!listeners.size) window.removeEventListener("online", now); };
}
/** The first one stands: a second tap, on the same or on another grade, does nothing. */
export function putGuess(g: Omit<Waiting, "tap" | "at">): void {
  if (!loaded) load();
  if (state.told[g.key] || state.unsent.some((x) => x.key === g.key)) return;
  const tap = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
  const trouble = Object.fromEntries(Object.entries(state.trouble).filter(([k]) => k !== g.key));
  set({ unsent: [...state.unsent, { ...g, tap, at: Date.now() }], trouble });
  now();
}
export const waitingGuesses = () => state.unsent.length;
export const useGuesses = (): State => useSyncExternalStore(subscribe, () => state, () => NONE);
