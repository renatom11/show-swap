"use client";
// The digging lists on this phone, because a box is dug through with the phone in one hand and often without signal. They belong to one
// account and go when somebody else signs in. What was tapped is sent by the outbox and stays noted here, so that a list saved before the
// tap does not ask for a number again that is in their hand.
import type { DigTable } from "@/lib/dig/boxes";
import { outbox, type Unsent } from "../outbox";

const KEY = "showswap:dig", TABLES = 4, KEEP_MS = 3 * 86_400_000;
export interface KeptDig { who: number; slug: string; at: number; tables: DigTable[]; /** "<set>:<number>" -> found or put back. */ marks: Record<string, boolean> }

export function readDig(slug: string, who: number | null): KeptDig | null {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? "null") as KeptDig | null;
    return k && k.slug === slug && (who === null || k.who === who) && Array.isArray(k.tables) && Date.now() - k.at < KEEP_MS ? { ...k, marks: k.marks ?? {} } : null;
  } catch { return null; }
}
function write(k: KeptDig): void {
  try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* private mode: it lasts as long as the page */ }
}
const mine = (slug: string, who: number): KeptDig => readDig(slug, who) ?? { who, slug, at: 0, tables: [], marks: {} };
export function keepTable(slug: string, who: number, t: DigTable): void {
  const k = mine(slug, who);
  write({ ...k, at: Date.now(), tables: [t, ...k.tables.filter((x) => x.show_vendor_id !== t.show_vendor_id)].slice(0, TABLES) });
}
export function keepMark(slug: string, who: number, key: string, on: boolean): void {
  const k = mine(slug, who);
  write({ ...k, at: Date.now(), marks: { ...k.marks, [key]: on } });
}
export function dropDigOfOthers(who: number | null): void {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? "null") as KeptDig | null;
    if (k && (k.who !== who || Date.now() - k.at > KEEP_MS)) localStorage.removeItem(KEY);
  } catch { /* storage is blocked: then nothing was kept either */ }
}

export const markKey = (set: number, slot: string) => `${set}:${slot}`;
interface Mark extends Unsent { dig: number; slot: string; on: boolean }
const UNSENT = "showswap:dug";
/** What still waits to be sent, as marks: the page came from a server that has not heard of it. */
export function unsentMarks(who: number): Record<string, boolean> {
  try {
    const k: unknown = JSON.parse(localStorage.getItem(UNSENT) ?? "[]");
    return Object.fromEntries((Array.isArray(k) ? (k as Mark[]) : []).filter((m) => m.who === who).map((m) => [markKey(m.dig, m.slot), m.on]));
  } catch { return {}; }
}
export const digBox = outbox<Mark>({
  name: UNSENT, keyOf: (m) => markKey(m.dig, m.slot), body: ({ dig, slot, on }) => ({ dig, slot, on }),
  sortOut: (kept, now) => ({ send: kept.filter((m) => now - m.at < 14 * 86_400_000), stale: [] }), tooLate: "",
});
