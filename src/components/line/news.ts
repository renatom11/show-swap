"use client";
// What the server last said about somebody's holds and messages (src/lib/data/news.ts), for whatever page is open. It comes with the page, and
// then with the answers to questions that this phone asks anyway. Kept in memory only: a page that is opened anew brings its own.
import { useSyncExternalStore } from "react";
import type { HoldLine, News } from "@/lib/data";
import { aloudNews } from "../aloud";
import { ourAnswer } from "../answer";
import { wordAlong } from "../word/heard";

/** `came`: it arrived while the page with this address was open. */
export type Hold = HoldLine & { came?: string };
export interface Heard extends Omit<News, "holds"> { who: number; holds: Hold[] }
let now: Heard | null = null, at = 0;
const listeners = new Set<() => void>();
function set(next: Heard): void {
  now = next;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Null until this page has heard anything: then the page's own numbers stand. */
export function useNews(who?: number): Heard | null {
  const s = useSyncExternalStore(subscribe, () => now, () => null);
  return s && (who === undefined || s.who === who) ? s : null;
}

const older = (a: string, b: string) => { const [boot, n] = a.split("."), [other, m] = b.split("."); return boot === other && Number(n) <= Number(m); };
/** What the page that is open brought with it. */
export function pageNews(who: number, news: News): void {
  if (now?.who === who) return hearNews(news);
  at = Date.now();
  set({ ...news, who });
}
/** An answer to a question that said what this phone knows. Null: nothing has changed. */
export function hearNews(news: News | null | undefined): void {
  if (news === undefined || !now) return;
  at = Date.now();
  if (!news || older(news.v, now.v)) return;
  wordAlong(news.word ?? null);
  const had = new Map(now.holds.map((h) => [h.key, h])), came = news.holds.filter((h) => !had.has(h.key)), wrote = news.wrote && news.wrote.id > (now.wrote?.id ?? 0) ? news.wrote : null;
  const done = news.done && news.done.key !== now.done?.key && !location.pathname.startsWith(news.done.href.split("#")[0]) ? news.done : undefined;
  // What became of a trade is said in full, and not once more as "wrote to you".
  const told = wrote?.step && [...came, ...(done ? [done] : [])].some((h) => h.href.split("#")[0] === `/inbox/${wrote.thread}`);
  set({ ...news, wrote: news.wrote ?? now.wrote, who: now.who, holds: news.holds.map((h) => had.get(h.key) ?? { ...h, came: location.pathname }) });
  const say = [done?.text, ...came.map((h) => h.text).reverse(), wrote && !told && location.pathname !== `/inbox/${wrote.thread}` ? `${wrote.who} wrote to you.` : ""].filter(Boolean).join(" ");
  aloudNews(say);
}
/** The address of a question, with what this phone knows already. */
export const withNews = (href: string) => (now ? `${href}&n=${encodeURIComponent(now.v)}` : href);

/** For a phone that asks nothing else. Whatever brought the news a moment ago, a page or another question, will do. */
export async function askNews(again = 40_000): Promise<boolean> {
  if (!now || Date.now() - at < again) return true;
  const r = await ourAnswer<{ numbers: unknown; news?: News | null }>(await fetch(withNews("/shows/-/live?of=line"), { cache: "no-store", signal: AbortSignal.timeout(8000) }), "numbers");
  hearNews(r?.news);
  return r !== null;
}
/** Where an answer about a card leads, or one to a trade. The others lead to the list of holds. */
export const isCard = (path: string) => path.includes("/cards/") || path.startsWith("/inbox/");
/** Its page is open. A trade that somebody disagrees about stands somewhere on its page, between two and between three. */
export const isAt = (h: Hold, path: string) => (h.apart ? h.href.split("#")[0] === path : h.href === path && isCard(path));
/** The card was open, and they have gone on. */
export const leftPage = (path: string) => readHolds((now?.holds ?? []).filter((h) => isAt(h, path)).map((h) => h.id));
const read = new Set<number>();
/** Opened or put away while this page is open: Alerts may have been drawn before. */
export const isRead = (id: number) => read.has(id);
/** Opened, or put away. */
export function readHolds(ids: readonly number[]): void {
  if (!now || !ids.length) return;
  for (const id of ids) read.add(id);
  set({ ...now, alerts: Math.max(0, now.alerts - ids.length), holds: now.holds.filter((h) => !ids.includes(h.id)) });
  void fetch("/shows/-/live", { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify({ who: now.who, seen: ids }) }).catch(() => { /* then it is there again next time */ });
}
