"use client";
// What the server last said about somebody's holds and messages (src/lib/data/news.ts), for whatever page is open. It comes with the page, and
// then with the answers to questions that this phone asks anyway. Kept in memory only: a page that is opened anew brings its own.
import { useSyncExternalStore } from "react";
import { waitsNow } from "@/lib/line/words";
import type { FirstNumber, HoldAsk, HoldLine, News } from "@/lib/data";
import { aloudNews } from "../aloud";
import { ourAnswer } from "../answer";
import { wordAlong } from "../word/heard";

/** `came`: it arrived while the page with this address was open. */
export type Hold = HoldLine & { came?: string };
export interface Heard extends Omit<News, "holds"> { who: number; holds: Hold[]; /** Behind a table: what came while a page was open, until OK. */ wanted?: HoldAsk[]; first?: FirstNumber }
let now: Heard | null = null, at = 0, knew = 0;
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
/** "Nina asks you to hold Al Kaline.", and many in one sentence. */
export function askWords(asks: readonly HoldAsk[]): string {
  const people = new Set(asks.map((a) => a.who)).size, [a] = asks;
  return !a ? "" : people > 1 ? `${people} people ask you to hold cards.` : `${a.who} asks you to hold ${asks.length > 1 ? `${asks.length} cards` : a.card}.`;
}
export const askHref = (a: HoldAsk) => (a.help ? `/shows/${a.help}/help?table=1` : "/reservations?tab=requests");
/** The page that is open is where this is answered. A helper's table is a part of the show's help page. */
export const isOpen = (href: string) => location.pathname === href.split(/[?#]/)[0] && (!href.includes("table=1") || location.search.includes("table=1"));
export const numberWords = (f: FirstNumber) => waitsNow(f.n, 1, f.whose);
/** A busy table is not told of every hold by itself: what comes within a minute is said together. */
const HOLDS_MS = 60_000;
let saidAsks = 0, unsaid: number[] = [], later: ReturnType<typeof setTimeout> | undefined;
function sayAsks(came: readonly HoldAsk[]): void {
  unsaid.push(...came.map((a) => a.id));
  if (!unsaid.length || later) return;
  const say = () => {
    later = undefined;
    // Answered or taken back in the meantime: nothing to say.
    const still = (now?.asks ?? []).filter((a) => unsaid.includes(a.id));
    unsaid = [];
    if (!still.length) return;
    saidAsks = Date.now();
    aloudNews(askWords(still));
  };
  const left = saidAsks + HOLDS_MS - Date.now();
  if (left > 0) later = setTimeout(say, left); else say();
}
/** They have read it, or gone there. */
export function putAsked(): void {
  if (now?.wanted?.length || now?.first) set({ ...now, wanted: [], first: undefined });
}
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
  // The newest one that this phone knew of: none that is older is news, also when it was answered and is back.
  const top = Math.max(knew, ...(now.asks ?? []).map((a) => a.id)), asked = (news.asks ?? []).filter((a) => a.id > top), open = (id: number) => news.asks?.some((a) => a.id === id);
  knew = Math.max(top, ...asked.map((a) => a.id));
  const first = news.number && news.number.id !== now.number?.id && !isOpen(news.number.href) ? news.number : undefined;
  set({ ...news, wanted: [...asked, ...(now.wanted ?? []).filter((a) => open(a.id))], first: first ?? (news.number?.id === now.first?.id ? now.first : undefined), wrote: news.wrote ?? now.wrote, who: now.who, holds: news.holds.map((h) => had.get(h.key) ?? { ...h, came: location.pathname }) });
  const say = [done?.text, ...came.map((h) => h.text).reverse(), wrote && !told && location.pathname !== `/inbox/${wrote.thread}` ? `${wrote.who} wrote to you.` : ""].filter(Boolean).join(" ");
  aloudNews(say);
  // On My case and on the helper's page the line itself says every number (./TableLine.tsx).
  if (first) aloudNews(numberWords(first));
  sayAsks(asked);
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
