"use client";
// What was last said out loud in this tab, or stood on the page as what it is about: news of a page is what came after that, not after the page
// was opened. So what arrives just before somebody goes on to another page is said there (./news.ts, ./TableLine.tsx). In sessionStorage: each
// tab says a thing once, and it is gone with the tab. Only numbers and times, no name and no word.
import type { HoldLine } from "@/lib/data";

const NAME = "showswap:said", MOST = 30;
/** A tab that heard nothing for so long says one sentence about everything that came, instead of each thing. */
export const PAUSE_MS = 10 * 60_000;

/** `last`: the newest number that was said. Numbers begin again every day. */
export interface SaidLine { day: string; last: number; missed: number; called: number[]; off: string }
/** `at`: when this tab last heard how things are. `upTo`: when the newest answer that was said was written. `asks`, `wrote`: the newest id. */
export interface SaidNews { at: number; upTo: string; keys: string[]; wrote: number; asks: number }
interface Said { who: number; news?: SaidNews; /** When requests for holds were last said. */ asksAt: number; lines: Record<string, SaidLine> }

/** Where nothing can be stored: for as long as the page is open. */
let here: Said | null = null;
/** Read each time: a page that comes back with "back" would otherwise say again what the one after it has said. */
export function said(who: number): Said {
  try { const s = JSON.parse(sessionStorage.getItem(NAME) ?? "null") as Said | null; if (s?.lines) here = s; } catch { /* see `here` */ }
  return here?.who === who ? here : { who, asksAt: 0, lines: {} };
}
function keep(s: Said): void {
  here = s;
  try { sessionStorage.setItem(NAME, JSON.stringify(s)); } catch { /* see `here` */ }
}
export function keepNews(who: number, news: Partial<SaidNews>, asksAt?: number): void {
  const s = said(who), had = s.news ?? { at: 0, upTo: "", keys: [], wrote: 0, asks: 0 };
  keep({ ...s, asksAt: asksAt ?? s.asksAt, news: { ...had, ...news, keys: [...new Set([...had.keys, ...(news.keys ?? [])])].slice(-MOST), wrote: Math.max(had.wrote, news.wrote ?? 0), asks: Math.max(had.asks, news.asks ?? 0), upTo: [had.upTo, news.upTo ?? ""].sort()[1] } });
}
/** HoldLine.key is the id and when it was written: an alert that is written anew is news again. */
export const writtenAt = (h: Pick<HoldLine, "key">) => h.key.slice(h.key.indexOf("@") + 1);

const today = () => new Date().toDateString();
/** One line for a table: the vendor's own, or the one where they help at this show. */
export const lineKey = (base: string, help: boolean) => `${base}${help ? ":help" : ""}`;
/** From where the news leads to: "/my-shows/x#line", "/shows/x/help?table=1#line". */
export const lineOf = (href: string) => lineKey(`/shows/${href.split(/[/?#]/)[2]}`, href.includes("/help"));
export function saidLine(who: number, key: string): SaidLine | undefined {
  const l = said(who).lines[key];
  return l?.day === today() ? l : undefined;
}
export function keepLine(who: number, key: string, line: Partial<Omit<SaidLine, "day">>): void {
  const s = said(who), had = saidLine(who, key);
  keep({ ...s, lines: { ...s.lines, [key]: { missed: 0, called: [], off: "", ...had, ...line, day: today(), last: Math.max(had?.last ?? 0, line.last ?? 0) } } });
}
