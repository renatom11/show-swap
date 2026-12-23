// The round before the doors, kept on the phone of the vendor whose it is: setup halls have no signal. It belongs to one account, goes at
// sign-out and when somebody else signs in, and is over when the doors open. The service worker never has it.
import type { BeforeView } from "@/lib/before/round";

const KEY = "showswap:before";
export interface KeptBefore {
  view: BeforeView;
  /** This phone's clock minus the server's, in ms. */
  skew: number;
  budget: number;
  /** When they set out, on the server's clock. Null: not yet. */
  started: number | null;
  /** Taps the server has not heard of. */
  ticks: { id: number; been: boolean }[];
}
function read(): KeptBefore | null {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? "null") as KeptBefore | null;
    return k?.view?.v === 1 && Array.isArray(k.ticks) ? k : null;
  } catch {
    return null;
  }
}
/** The round of this show, if this phone has it, for `who` (null: for whoever is signed in on it). */
export function readBefore(slug: string, who: number | null): KeptBefore | null {
  const k = read();
  return k && k.view.slug === slug && (who === null || k.view.who === who) ? k : null;
}
export function writeBefore(k: KeptBefore): void {
  try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* private mode: then it is gone with the page */ }
}
/** Leaves only what belongs to `who` (null: nobody is signed in), and nothing half a day after the doors opened. */
export function dropBeforeOfOthers(who: number | null): void {
  try {
    const k = read();
    if (!k || k.view.who !== who || (!k.view.example && Date.now() > k.view.until + 43_200_000)) localStorage.removeItem(KEY);
  } catch { /* storage is blocked: then nothing was kept either */ }
}
