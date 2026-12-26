"use client";
// The organizer's word to everybody, as this phone last heard it: with a page, with the news its strip asks for anyway (../line/news.ts), or with
// the copy of the show it keeps (../pocket). No question of its own. In memory only; what was put away stands in a cookie, so that the
// next page is drawn without it.
import { useSyncExternalStore } from "react";
import { MOST_OK, OK_COOKIE, OK_DAYS, linesOf, onlyThose, readOk, type Word } from "@/lib/word";

interface Heard { word: Word | null; /** The newest one of this show that this phone knows of: an older copy does not bring one back. */ last: number }
const shows = new Map<string, Heard>();
/** The show whose word goes along to other pages. Undefined: nobody has said yet. */
let along: string | null | undefined;
const listeners = new Set<() => void>();
const tell = () => { for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

const newestOf = (w: Word) => w.last ?? w.id, print = (w: Word) => linesOf(w).map((x) => x.id).join();
function put(slug: string, word: Word | null): boolean {
  const had = shows.get(slug), last = had?.last ?? 0;
  // When the newest one is taken back, an older one can stand again: what counts is the newest that whoever sent this knew of.
  if (word ? newestOf(word) < last || (had?.word && print(had.word) === print(word)) : had?.word === null) return false;
  shows.set(slug, { word, last: Math.max(last, word ? newestOf(word) : 0) });
  return true;
}
/** A page of this show came with it, or with none. */
export function wordOfPage(slug: string, word: Word | null): void {
  if (put(slug, word)) tell();
}
/** From the copy of the show, which can be some minutes old: only one that is new to this phone counts. */
export function wordOfCopy(slug: string, word: Word | null | undefined): void {
  if (word && newestOf(word) > (shows.get(slug)?.last ?? 0)) wordOfPage(slug, word);
}
/** For whoever is signed in, on any page. */
export function wordAlong(word: Word | null): void {
  const next = word?.slug ?? null, moved = next !== along;
  along = next;
  if ((word && put(word.slug, word)) || moved) tell();
}

const away = new Set<number>();
const inCookie = () => readOk(new RegExp(`(?:^|; )${OK_COOKIE}=([^;]*)`).exec(document.cookie)?.[1]);
/** "OK", for every page of this phone, and for all that stands there. */
export function putAway(...ids: number[]): void {
  const had = inCookie().filter((n) => !ids.includes(n));
  for (const id of ids) away.add(id);
  document.cookie = `${OK_COOKIE}=${[...had, ...ids].slice(-MOST_OK).join(".")}; path=/; max-age=${OK_DAYS * 86_400}; samesite=lax`;
  tell();
}
/** Its time is over. */
export const wordOver = tell;

/** One answer for one and the same state: whoever listens draws again only when it is another. */
const drawn = new WeakMap<Word, { key: string; is: Word | null }>();
function stands(w: Word | null | undefined): Word | null {
  if (!w) return null;
  const now = Date.now(), away_ = inCookie(), on = (x: Word) => x.until > now && !away.has(x.id) && !away_.includes(x.id), key = linesOf(w).map(on).join(), had = drawn.get(w);
  if (had?.key === key) return had.is;
  const is = onlyThose(w, on);
  drawn.set(w, { key, is });
  return is;
}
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
