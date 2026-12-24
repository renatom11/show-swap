// How far a guest is in the demo's story, on this device and nowhere else.
import { useSyncExternalStore } from "react";

const KEY = "showswap:story";
export interface Kept {
  story: string;
  /** The last page of it they were on. */
  at: number;
  /** Closed, or read to the end. Stays so until they pick a story again. */
  shut: boolean;
}

let last: { text: string; kept: Kept | null } = { text: "", kept: null };
/** For when the browser keeps nothing: then it lasts as long as the tab. */
let unsaved: Kept | null = null;
const listeners = new Set<() => void>();

export function readStory(): Kept | null {
  if (unsaved) return unsaved;
  let text = "";
  try { text = localStorage.getItem(KEY) ?? ""; } catch { /* blocked */ }
  if (text !== last.text) {
    let kept: Kept | null = null;
    try {
      const k = JSON.parse(text || "null") as Kept | null;
      if (k && typeof k.story === "string" && Number.isInteger(k.at) && k.at >= 0) kept = { story: k.story, at: k.at, shut: k.shut === true };
    } catch { /* not ours */ }
    last = { text, kept };
  }
  return last.kept;
}

export function keepStory(k: Kept): void {
  unsaved = null;
  try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { unsaved = k; }
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  window.addEventListener("storage", l);
  return () => { listeners.delete(l); window.removeEventListener("storage", l); };
};
export const useKept = (): Kept | null => useSyncExternalStore(subscribe, readStory, () => null);
