"use client";
// The organizer's word to everybody, as this phone last heard it: with a page, with the news its strip asks for anyway (../line/news.ts), or with
// the copy of the show it keeps (../pocket). No question of its own. In memory only; what was put away stands in a cookie, so that the
// next page is drawn without it.
import { useSyncExternalStore } from "react";
import { MOST_OK, OK_COOKIE, OK_DAYS, readOk, type Word } from "@/lib/word";

interface Heard { word: Word | null; /** The newest one of this show that this phone knows of: an older copy does not bring one back. */ last: number }
const shows = new Map<string, Heard>();
/** The show whose word goes along to other pages. Undefined: nobody has said yet. */
let along: string | null | undefined;
const listeners = new Set<() => void>();
const tell = () => { for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function put(slug: string, word: Word | null): boolean {
  const had = shows.get(slug), last = had?.last ?? 0;
  if (word ? word.id < last || had?.word?.id === word.id : had?.word === null) return false;
  shows.set(slug, { word, last: Math.max(last, word?.id ?? 0) });
  return true;
}
/** A page of this show came with it, or with none. */
export function wordOfPage(slug: string, word: Word | null): void {
  if (put(slug, word)) tell();
}
/** From the copy of the show, which can be some minutes old: only one that is new to this phone counts. */
export function wordOfCopy(slug: string, word: Word | null | undefined): void {
  if (word && word.id > (shows.get(slug)?.last ?? 0)) wordOfPage(slug, word);
}
/** For whoever is signed in, on any page. */
export function wordAlong(word: Word | null): void {
  const next = word?.slug ?? null, moved = next !== along;
  along = next;
  if ((word && put(word.slug, word)) || moved) tell();
}

const away = new Set<number>();
const inCookie = () => readOk(new RegExp(`(?:^|; )${OK_COOKIE}=([^;]*)`).exec(document.cookie)?.[1]);
const isAway = (id: number) => away.has(id) || inCookie().includes(id);
/** "OK", for every page of this phone. */
export function putAway(id: number): void {
  const had = inCookie().filter((n) => n !== id);
  away.add(id);
  document.cookie = `${OK_COOKIE}=${[...had, id].slice(-MOST_OK).join(".")}; path=/; max-age=${OK_DAYS * 86_400}; samesite=lax`;
  tell();
}
/** Its time is over. */
export const wordOver = tell;

const stands = (w: Word | null | undefined) => (w && w.until > Date.now() && !isAway(w.id) ? w : null);
/** What stands on this page. `of`: a show, on its own pages; null on every other. Undefined until this phone has heard anything: then the page's own stands. */
export function wordNow(of: string | null): Word | null | undefined {
  const slug = of ?? along;
  return slug === null || slug === undefined ? slug : shows.has(slug) ? stands(shows.get(slug)!.word) : undefined;
}
export const useWord = (of: string | null) => useSyncExternalStore(subscribe, () => wordNow(of), () => undefined);

const SAID = "showswap-word";
/** True once for each word: it is read out when it comes, and not again on every page. */
export function firstTime(id: number): boolean {
  try {
    const had = readOk(sessionStorage.getItem(SAID) ?? "");
    if (had.includes(id)) return false;
    sessionStorage.setItem(SAID, [...had, id].slice(-MOST_OK).join("."));
  } catch { /* private window: then it may be said once more */ }
  return true;
}
