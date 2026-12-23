"use client";
// The hunt that is on, on this phone and nowhere else, so that it goes on without signal and after a reload. What is kept: the hunt the
// server made and which things were found. Not the age that was picked, and not the name on the certificate.
import { useSyncExternalStore } from "react";
import type { Hunt } from "@/lib/kids/types";

const KEY = "showswap:kids", HOURS_12 = 43_200_000;
export interface KeptHunt {
  hunt: Hunt;
  /** On this phone's clock. */
  since: number;
  /** The thing to look for now. As many as there are: the hunt is over. */
  at: number;
  /** The last tap was a find, and its line is on the screen. */
  told: boolean;
  /** Places in `hunt.tasks`. */
  found: number[];
}

let last: { text: string; kept: KeptHunt | null } = { text: "", kept: null };
/** For when the browser keeps nothing: then it lasts as long as the page. */
let unsaved: KeptHunt | null = null;
const listeners = new Set<() => void>();

function read(): KeptHunt | null {
  if (unsaved) return unsaved;
  let text = "";
  try { text = localStorage.getItem(KEY) ?? ""; } catch { /* blocked */ }
  if (text !== last.text) {
    let kept: KeptHunt | null = null;
    try {
      const k = JSON.parse(text || "null") as KeptHunt | null;
      if (k?.hunt?.v === 1 && Array.isArray(k.found) && k.hunt.tasks.length) kept = k;
    } catch { /* not ours */ }
    last = { text, kept };
  }
  return last.kept;
}
const fresh = (k: KeptHunt | null, slug: string) => (k && k.hunt.slug === slug && Math.abs(Date.now() - k.since) < HOURS_12 ? k : null);
export const keptHunt = (slug: string): KeptHunt | null => fresh(read(), slug);

export function keepHunt(k: KeptHunt | null): void {
  unsaved = null;
  try {
    if (k) localStorage.setItem(KEY, JSON.stringify(k)); else localStorage.removeItem(KEY);
  } catch { unsaved = k; }
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => { listeners.delete(l); window.removeEventListener("storage", l); };
};
/** Undefined while the page is still the server's. */
export const useHunt = (slug: string): KeptHunt | null | undefined => useSyncExternalStore(subscribe, () => keptHunt(slug), () => undefined);

export const begin = (hunt: Hunt): KeptHunt => ({ hunt, since: Date.now(), at: 0, told: false, found: [] });
/** Found: its line comes next. The same tap twice is one find. */
export const find = (k: KeptHunt): KeptHunt => (k.told || k.at >= k.hunt.tasks.length ? k : { ...k, told: true, found: [...k.found, k.at] });
/** On to the next, after a find or without one. */
export const next = (k: KeptHunt): KeptHunt => (k.at >= k.hunt.tasks.length ? k : { ...k, told: false, at: k.at + 1 });
