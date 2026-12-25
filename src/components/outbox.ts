"use client";
// Taps that wait on the phone until they are sent, because a hall has corners without signal: for a friend's list (./along/tells) and for a
// helper at a table (./help/taps). One after the other, in the order they were tapped. Everything goes to `${base}/live` of a show.
import { useSyncExternalStore } from "react";
import { ourAnswer } from "./answer";

export interface Unsent { /** The account it was tapped in. */ who: number; /** "/shows/<slug>" */ base: string; at: number }
export interface BoxState<T> { unsent: T[]; trouble: Record<string, string>; /** The last try did not get through. */ lost: boolean }
interface Kind<T> {
  /** Where the phone keeps them. */
  name: string;
  /** Of two with the same key only the last one goes. */
  keyOf: (item: T) => string;
  body: (item: T) => object;
  sortOut: (kept: readonly T[], now: number) => { send: T[]; stale: T[] };
  /** Instead of one that waited too long. */
  tooLate: string;
  /** Whenever what waits has changed, and when it is read at first. */
  onChange?: (unsent: readonly T[]) => void;
}
const TIMEOUT_MS = 8_000, FIRST_WAIT = 2_000;

export function outbox<T extends Unsent>({ name, keyOf, body, sortOut, tooLate, onChange }: Kind<T>) {
  const NONE: BoxState<T> = { unsent: [], trouble: {}, lost: false };
  let state = NONE, busy = false, wait = FIRST_WAIT, loaded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>(), sent = new Set<() => void>();
  function set(patch: Partial<BoxState<T>>, keep = true): void {
    state = { ...state, ...patch };
    if (keep) {
      // Where nothing can be stored it still waits for as long as the page is open.
      try { if (state.unsent.length) localStorage.setItem(name, JSON.stringify(state.unsent)); else localStorage.removeItem(name); } catch {}
      onChange?.(state.unsent);
    }
    for (const l of listeners) l();
  }
  function load(): void {
    loaded = true;
    try {
      const k: unknown = JSON.parse(localStorage.getItem(name) ?? "[]");
      if (Array.isArray(k) && k.length) set({ unsent: (k as T[]).filter((x) => x && typeof x.at === "number" && typeof x.base === "string" && x.base.startsWith("/shows/")) }, false);
    } catch {}
    onChange?.(state.unsent);
  }
  async function send(): Promise<void> {
    clearTimeout(timer);
    if (busy) return;
    const { send: rest, stale } = sortOut(state.unsent, Date.now());
    if (rest.length !== state.unsent.length) set({ unsent: rest, trouble: { ...state.trouble, ...Object.fromEntries(stale.map((k) => [keyOf(k), tooLate])) } });
    const next = rest[0];
    if (!next) return;
    busy = true;
    let status = 0, error = "";
    try {
      const r = await fetch(`${next.base}/live`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who: next.who, ...body(next) }), signal: AbortSignal.timeout(TIMEOUT_MS), keepalive: true });
      const told = await ourAnswer<{ ok?: boolean; error?: string }>(r, "ok");
      if (told) { status = r.status; error = told.error ?? ""; }
    } catch {}
    busy = false;
    if (status && status < 500) {
      wait = FIRST_WAIT;
      set({ unsent: state.unsent.filter((k) => k !== next), lost: false, trouble: error ? { ...state.trouble, [keyOf(next)]: error } : state.trouble });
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
    if (!loaded) load();
    // Not only when it is read here: whoever looked first whose they are (dropOthers) has read it, and sent nothing.
    if (listeners.size === 1) { window.addEventListener("online", now); void send(); }
    return () => { listeners.delete(listener); if (!listeners.size) window.removeEventListener("online", now); };
  }
  return {
    put(item: T): void {
      const key = keyOf(item), trouble = Object.fromEntries(Object.entries(state.trouble).filter(([k]) => k !== key));
      // Changed before it was sent: only the last word goes.
      set({ unsent: [...state.unsent.filter((k) => keyOf(k) !== key), item], trouble });
      now();
    },
    waiting: (): readonly T[] => state.unsent,
    /** For a page that shows none of them: sends what is left over. */
    flush(): () => void { return subscribe(() => {}); },
    /** Somebody else has this phone now, or nobody. */
    dropOthers(who: number | null): void {
      if (!loaded) load();
      if (state.unsent.some((k) => k.who !== who)) set({ unsent: state.unsent.filter((k) => k.who === who) });
    },
    /** They have read what went wrong. */
    forget(key: string): void {
      set({ trouble: Object.fromEntries(Object.entries(state.trouble).filter(([k]) => k !== key)) });
    },
    /** Called whenever something got through. */
    onSent(done: () => void): () => void {
      sent.add(done);
      return () => { sent.delete(done); };
    },
    use: () => useSyncExternalStore(subscribe, () => state, () => NONE),
  };
}
