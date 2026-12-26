"use client";
// The lines of "Your table in three minutes", on the phone of the vendor who typed them, until the server has them: halls have bad signal,
// and nobody types a card twice with somebody waiting. They belong to one account. A line that was not sent stays, whoever signs in after:
// only the account it belongs to ever sees it again. The service worker never has any of it.
import type { SameAsk } from "@/lib/same-day";
import type { QuickLine } from "@/lib/data";
import { isBought } from "@/lib/tables/line";

/** `sent`: the line as the server last took it (sign), "" = never. `error`: why it cannot be a card as it is. `out`: so there is none, and it is on no page of the show. */
/** `who`: people it can be, when the line has one word of a name. Empty: they said to leave it. `kinds`: the same for what kind of card it is. */
export type KeptLine = QuickLine & { sent: string; error?: string; out?: boolean; who?: string[]; kinds?: string[]; /** Bought: this many of the same card are in the case, with `one` this one among them. */ copies?: number; /** In another case on the same day (src/components/SameDay.tsx). */ asks?: SameAsk };
interface Kept { v: 1; who: number; slug: string; lines: KeptLine[] }

const KEY = "showswap:quick:";
const keyOf = (who: number, slug: string) => `${KEY}${who}:${slug}`;
export const sign = (l: QuickLine): string => JSON.stringify([l.text, l.grader ?? "", l.grade ?? "", l.condition ?? "", l.cert ?? "", l.gone === true, ...(isBought(l) ? [l.behind ?? null, ...(l.one ? [1] : [])] : []), ...(l.back ? [true] : []), ...(l.where ? [l.where] : []), ...(l.kind ? [l.kind] : [])]);
/** The words that the server last took. */
export const textOf = (sent: string): string | null => { try { return (JSON.parse(sent || "[]") as string[])[0] ?? null; } catch { return null; } };
/** The kind that the server last took, "" for none. What was put right by hand since is not undone by saying it again. */
export const kindOf = (sent: string): string => { try { const k = (JSON.parse(sent || "[]") as unknown[]).slice(6).at(-1); return typeof k === "string" ? k : ""; } catch { return ""; } };
export const isSent = (l: KeptLine) => l.sent === sign(l);

export function readQuick(who: number, slug: string): KeptLine[] {
  try {
    const k = JSON.parse(localStorage.getItem(keyOf(who, slug)) ?? "null") as Kept | null;
    return k?.v === 1 && k.who === who && Array.isArray(k.lines) ? k.lines.filter((l) => l && typeof l.key === "string" && typeof l.text === "string") : [];
  } catch {
    return [];
  }
}
export function writeQuick(who: number, slug: string, lines: KeptLine[]): void {
  try {
    if (lines.length) localStorage.setItem(keyOf(who, slug), JSON.stringify({ v: 1, who, slug, lines } satisfies Kept));
    else localStorage.removeItem(keyOf(who, slug));
  } catch { /* private mode: it still goes out, it just would not survive a reload */ }
}
/** Lists of other accounts (null: nobody is signed in) go, but for lines that never arrived. */
export function dropQuickOfOthers(who: number | null): void {
  try {
    for (const key of Object.keys(localStorage).filter((k) => k.startsWith(KEY))) {
      const [owner, ...slug] = key.slice(KEY.length).split(":");
      if (Number(owner) !== who) writeQuick(Number(owner), slug.join(":"), readQuick(Number(owner), slug.join(":")).filter((l) => !isSent(l)));
    }
  } catch { /* storage is blocked: then nothing was kept either */ }
}
