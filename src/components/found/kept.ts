"use client";
// The last round of "Found a box of cards?", on this phone and nowhere else, so that somebody who comes in by the front page again has their
// tables in one tap. Kept: the part of the address behind the # and how many tables it was. It is good for the same day at the same show.
import { useSyncExternalStore } from "react";
import { cardinal } from "@/lib/what-now/numbers";

const KEY = "showswap:box";
export interface KeptRound { slug: string; /** src/lib/found/box.ts, `writePlace`. */ hash: string; tables: number; at: number }

const read = (): string => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
const day = (ms: number) => new Date(ms).toDateString();
function parse(text: string, slug: string): KeptRound | null {
  try {
    const k = JSON.parse(text || "null") as KeptRound | null;
    return k && k.slug === slug && typeof k.hash === "string" && k.tables > 0 && day(k.at) === day(Date.now()) ? k : null;
  } catch { return null; }
}
export const keptRound = (slug: string): KeptRound | null => parse(read(), slug);
/** Without a table there is nothing to come back to. */
export function keepRound(slug: string, hash: string, tables: number): void {
  try { if (tables) localStorage.setItem(KEY, JSON.stringify({ slug, hash, tables, at: Date.now() } satisfies KeptRound)); } catch { /* private mode: "Back" still finds it */ }
}
const subscribe = (l: () => void) => { window.addEventListener("storage", l); return () => window.removeEventListener("storage", l); };
/** Null while the page is still the server's. */
export const useKeptRound = (slug: string): KeptRound | null => parse(useSyncExternalStore(subscribe, read, () => ""), slug);

export const beforeWord = (tables: number) => (tables === 1 ? "Your table from before" : `Your ${cardinal(tables)} tables from before`);
