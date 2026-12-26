"use client";
// What the server last said about somebody's holds and messages (src/lib/data/news.ts), for whatever page is open. It comes with the page, and
// then with the answers to questions that this phone asks anyway. Kept in memory only: a page that is opened anew brings its own. What was said
// is kept for the tab (./said.ts), so that nothing is lost between two pages, and nothing said twice.
import { useSyncExternalStore } from "react";
import { allWait, waitsNow } from "@/lib/line/words";
import type { FirstNumber, HoldAsk, HoldLine, News } from "@/lib/data";
import { aloudNews } from "../aloud";
import { ourAnswer } from "../answer";
import { wordAlong } from "../word/heard";
import { PAUSE_MS, keepLine, keepNews, lineOf, said, saidLine, writtenAt } from "./said";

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
let saidAsks = 0, asksOwed = 0, unsaid: number[] = [], later: ReturnType<typeof setTimeout> | undefined;
function sayAsks(came: readonly HoldAsk[]): void {
  unsaid.push(...came.map((a) => a.id));
  if (!unsaid.length || later) return;
  const say = () => {
    later = undefined;
    // Answered or taken back in the meantime: nothing to say.
    const still = (now?.asks ?? []).filter((a) => unsaid.includes(a.id)), who = now!.who, asks = Math.max(...unsaid);
    unsaid = [];
    if (!still.length) return keepNews(who, { asks });
    saidAsks = Date.now();
    asksOwed++;
    aloudNews(askWords(still), false, () => { asksOwed--; keepNews(who, { asks }, Date.now()); });
  };
  const left = Math.max(saidAsks, said(now!.who).asksAt) + HOLDS_MS - Date.now();
  if (left > 0) later = setTimeout(say, left); else say();
}
/** They have read it, or gone there. */
export function putAsked(): void {
  if (now?.wanted?.length || now?.first) set({ ...now, wanted: [], first: undefined });
}
/** Answers and messages that wait to be said: until then nothing of the kind counts as said. */
let owed = 0;
const newestOf = (asks: readonly HoldAsk[] = []) => Math.max(0, ...asks.map((a) => a.id));
function keepAnswers(who: number, news: News): void {
  const all = [...news.holds, ...(news.done ? [news.done] : [])];
  keepNews(who, { keys: all.map((h) => h.key), upTo: all.map(writtenAt).sort().at(-1), wrote: news.wrote?.id });
}
/** `last`: the newest number that was said. */
const keepNumber = (who: number, href: string, last: number) => keepLine(who, lineOf(href), { last });
const isNumberSaid = (who: number, href: string, n: number) => (saidLine(who, lineOf(href))?.last ?? 0) >= n;

/** What the page that is open brought with it. */
export function pageNews(who: number, news: News): void {
  if (now?.who === who) return hearNews(news);
  const s = said(who).news;
  at = Date.now();
  if (s) return take({ v: "", alerts: 0, unread: 0, waits: false, word: null, who, holds: [], wrote: null }, news, s.at);
  // The first page of this tab, or after signing in: what is there is not news, but whoever stands at the table waits now.
  set({ ...news, who });
  keepAnswers(who, news);
  keepNews(who, { at, asks: newestOf(news.asks) });
  sayWho(who, news);
}
/** An answer to a question that said what this phone knows. Null: nothing has changed. */
export function hearNews(news: News | null | undefined): void {
  if (news === undefined || !now) return;
  const before = at;
  at = Date.now();
  if (news && !older(news.v, now.v)) { wordAlong(news.word ?? null); take(now, news, before, now); }
  else keepNews(now.who, { at });
}
/** Who waits at the table, in one sentence, unless the page that is open says it by itself (./TableLine.tsx). "" when nobody is new. */
function whoWaits(who: number, { line, number }: News): { text: string; keep: () => void } | null {
  if (line) return isOpen(line.href) || isNumberSaid(who, line.href, line.last) ? null : { text: allWait(line.waiting, line.next), keep: () => keepNumber(who, line.href, line.last) };
  return !number || isOpen(number.href) || isNumberSaid(who, number.href, number.n) ? null : { text: numberWords(number), keep: () => keepNumber(who, number.href, number.n) };
}
function sayWho(who: number, news: News): void {
  const w = whoWaits(who, news);
  if (w) aloudNews(w.text, false, w.keep);
}
/** More answers than this at once are only counted. */
const MOST_SAID = 3;
/**
 * What is new, said and shown. `had`: what this page knew. `since`: when this tab last heard anything. `open`: the page was open already; without it, what
 * came is measured by what the page before has said, and what this page is about is not said.
 */
function take(had: Heard, news: News, since: number, open?: Heard): void {
  const { who } = had, path = location.pathname, s = said(who).news ?? { at, upTo: "", keys: [], wrote: 0, asks: 0 }, keys = new Map(had.holds.map((h) => [h.key, h]));
  const isNew = (h: HoldLine) => !keys.has(h.key) && !s.keys.includes(h.key) && (open !== undefined || writtenAt(h) > s.upTo);
  const isHere = (h: HoldLine) => !open && (path === "/alerts" || h.href.split(/[?#]/)[0] === path);
  const came = news.holds.filter((h) => isNew(h) && !isHere(h)), wrote = news.wrote && news.wrote.id > Math.max(had.wrote?.id ?? 0, s.wrote) ? news.wrote : null;
  const done = news.done && news.done.key !== had.done?.key && isNew(news.done) && !isHere(news.done) && !path.startsWith(news.done.href.split("#")[0]) ? news.done : undefined;
  // What became of a trade is said in full, and not once more as "wrote to you".
  const told = wrote?.step && [...came, ...(done ? [done] : [])].some((h) => h.href.split("#")[0] === `/inbox/${wrote.thread}`);
  const letter = wrote && !told && path !== `/inbox/${wrote.thread}` && (open || path !== "/inbox") ? `${wrote.who} wrote to you` : "";
  // The newest one that this phone knew of: none that is older is news, also when it was answered and is back.
  const top = Math.max(knew, s.asks, newestOf(had.asks)), isAsked = (id: number) => news.asks?.some((a) => a.id === id);
  const asked = (news.asks ?? []).filter((a) => a.id > top && (open || !isOpen(askHref(a)) || !a.help && !location.search.includes("tab=requests")));
  knew = Math.max(top, newestOf(news.asks));
  const { number } = news, first = number && number.id !== had.number?.id && !isOpen(number.href) && !isNumberSaid(who, number.href, number.n) ? number : undefined;
  const waits = first ?? (number && number.id === had.first?.id ? had.first : undefined);
  set({ ...news, wanted: [...asked, ...(had.wanted ?? []).filter((a) => isAsked(a.id))], first: waits, wrote: news.wrote ?? had.wrote, who, holds: news.holds.map((h) => keys.get(h.key) ?? (open ? { ...h, came: path } : h)) });
  keepNews(who, { at });

  const answers = came.length + (done ? 1 : 0), keepAll = () => { owed--; keepAnswers(who, news); };
  if (at - since > PAUSE_MS) {
    const w = whoWaits(who, news), n = answers === 1 ? "1 new answer" : `${answers} new answers`;
    const parts = [w?.text.replace(/\.$/, ""), askWords(asked).replace(/\.$/, ""), answers > 0 && `you have ${n} in Alerts`, letter].filter((p): p is string => Boolean(p));
    const all = `${parts.slice(0, -1).join(", ")}${parts.length > 1 ? " and " : ""}${parts.at(-1) ?? ""}.`;
    const keep = () => { keepAll(); keepNews(who, { asks: newestOf(news.asks) }, asked.length ? Date.now() : undefined); w?.keep(); };
    owed++;
    if (parts.length) aloudNews(all[0].toUpperCase() + all.slice(1), false, keep); else keep();
    return;
  }
  const say = [...(answers > MOST_SAID ? [`You have ${answers} new answers in Alerts.`] : [done?.text, ...came.map((h) => h.text).reverse()]), letter && `${letter}.`].filter(Boolean).join(" ");
  if (say) { owed++; aloudNews(say, false, keepAll); } else if (!owed) keepAnswers(who, news);
  // On My case and on the helper's page the line itself says every number (./TableLine.tsx).
  if (first) aloudNews(numberWords(first), false, () => keepNumber(who, first.href, first.n));
  if (!asked.length && !unsaid.length && !asksOwed) keepNews(who, { asks: newestOf(news.asks) });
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
