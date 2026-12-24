"use client";
// What somebody at a table taps for a friend at home, kept on the phone until it is sent: a hall has corners without signal. Only numbers are
// kept, no names and no cards. "Got it" and "not this one" wait as long as it takes; a question goes stale, because whoever asks has walked on.
import { useSyncExternalStore } from "react";
import type { AlongSays, Tell } from "@/lib/along/words";

interface Kept extends Tell { who: number; base: string; at: number }
interface State { unsent: Kept[]; trouble: Record<string, string>; /** The last try did not get through. */ lost: boolean }
const KEY = "showswap:along", TIMEOUT_MS = 8_000, FIRST_WAIT = 2_000;
/** A question older than this is not asked any more. */
export const ASK_FOR_MS = 10 * 60_000;
const KEEP_MS = 2 * 86_400_000;
const NONE: State = { unsent: [], trouble: {}, lost: false };
export const tellKey = (t: Pick<Tell, "list" | "card" | "row">) => `${t.list}:${t.card || `r${t.row}`}`;

/** What is still worth sending, and the questions that are not. */
export function sortOut(kept: readonly Kept[], now: number): { send: Kept[]; stale: Kept[] } {
  const stale = kept.filter((k) => k.says === "ask" && now - k.at > ASK_FOR_MS);
  return { stale, send: kept.filter((k) => !stale.includes(k) && now - k.at < KEEP_MS) };
}

let state: State = NONE, busy = false, wait = FIRST_WAIT, loaded = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>(), sent = new Set<() => void>();
function set(patch: Partial<State>, keep = true): void {
  state = { ...state, ...patch };
  if (keep) {
    // Where nothing can be stored it still waits for as long as the page is open.
    try { if (state.unsent.length) localStorage.setItem(KEY, JSON.stringify(state.unsent)); else localStorage.removeItem(KEY); } catch {}
  }
  for (const l of listeners) l();
}
function load(): void {
  loaded = true;
  try {
    const k: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(k) && k.length) set({ unsent: (k as Kept[]).filter((x) => x && typeof x.at === "number" && typeof x.base === "string" && x.base.startsWith("/shows/")) }, false);
  } catch {}
}
async function send(): Promise<void> {
  clearTimeout(timer);
  if (busy) return;
  const { send: rest, stale } = sortOut(state.unsent, Date.now());
  if (rest.length !== state.unsent.length) {
    set({ unsent: rest, trouble: { ...state.trouble, ...Object.fromEntries(stale.map((k) => [tellKey(k), "There was no signal for ten minutes, so your question was not sent. Still there? Ask again."])) } });
  }
  const next = rest[0];
  if (!next) return;
  busy = true;
  let status = 0, error = "";
  try {
    const { who, base, list, row, card, says } = next;
    const r = await fetch(`${base}/live`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who, list, row, card, says }), signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true });
    status = r.status;
    if (!r.ok) error = ((await r.json()) as { error?: string }).error ?? "";
  } catch {}
  busy = false;
  if (status && status < 500) {
    wait = FIRST_WAIT;
    set({ unsent: state.unsent.filter((k) => k !== next), lost: false, trouble: error ? { ...state.trouble, [tellKey(next)]: error } : state.trouble });
    for (const done of sent) done();
    return send();
  }
  set({ lost: true }, false);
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
export function tell(who: number, base: string, t: Tell): void {
  const key = tellKey(t), trouble = Object.fromEntries(Object.entries(state.trouble).filter(([k]) => k !== key));
  // Changed before it was sent: only the last word goes.
  set({ unsent: [...state.unsent.filter((k) => tellKey(k) !== key), { ...t, who, base, at: Date.now() }], trouble });
  now();
}
/** Called whenever something got through. */
export function onSent(done: () => void): () => void {
  sent.add(done);
  return () => { sent.delete(done); };
}
export function useTells(who: number): { says: (key: string) => AlongSays | undefined; trouble: (key: string) => string | undefined; lost: boolean } {
  const s = useSyncExternalStore(subscribe, () => state, () => NONE);
  return { says: (key) => s.unsent.find((k) => k.who === who && tellKey(k) === key)?.says, trouble: (key) => s.trouble[key], lost: s.lost };
}
