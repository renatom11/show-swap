// "My money and prices" on this phone: localStorage, one entry per person and show, and nowhere else. No code sends any of it anywhere, and
// the service worker never has it. It belongs to one account, or to 0 while nobody is signed in; what was written before signing in goes to
// the account that signs in. It goes when its owner clears it or deletes the account, and when somebody else signs in. When they sign out, or
// the session ran out, it waits, out of sight, for the same person: it is the one copy there is.
import { useSyncExternalStore } from "react";
import { cleanBook, emptyBook, merge, onlyHere, setInto, setSales, type Book, type Sale } from "@/lib/told/told";

const PREFIX = "showswap:told:";
/** Shows in a row that keep their numbers. */
const MAX_SHOWS = 20;
const keyOf = (who: number, slug: string) => `${PREFIX}${who}:${slug}`;
const partsOf = (key: string) => (key.startsWith(PREFIX) ? /^(\d+):(.+)$/.exec(key.slice(PREFIX.length)) : null);

/** For a phone that keeps nothing (a private window, no room): then it lasts as long as the page. */
const unsaved = new Map<string, Book>();
const read = new Map<string, { text: string; book: Book }>();
const listeners = new Set<() => void>();
const NONE = emptyBook();

export function readTold(who: number, slug: string): Book {
  const key = keyOf(who, slug), here = unsaved.get(key);
  if (here) return here;
  let text = "";
  try { text = localStorage.getItem(key) ?? ""; } catch { /* blocked */ }
  if (!text) return NONE;
  const had = read.get(key);
  if (had?.text === text) return had.book;
  let book: Book | null = null;
  try { book = cleanBook(JSON.parse(text)); } catch { /* not ours */ }
  read.set(key, { text, book: book ?? NONE });
  return book ?? NONE;
}
/** What they came with is worth keeping before there is a purchase: they may be typing it all in again after signing out. */
const isEmpty = (b: Book) => !b.notes.length && !b.bought.length && !b.brought && !b.into.length && !b.stacks.length;
/** Read, changed and written in one go, so that a second tab does not lose what this one wrote. False: this phone keeps nothing. */
export function changeTold(who: number, slug: string, change: (b: Book) => Book): boolean {
  const key = keyOf(who, slug), next = change(readTold(who, slug));
  let ok = true;
  try {
    if (isEmpty(next)) localStorage.removeItem(key);
    else {
      localStorage.setItem(key, JSON.stringify(next));
      forgetOldest(key);
    }
    unsaved.delete(key);
  } catch {
    unsaved.set(key, next);
    ok = false;
  }
  for (const l of listeners) l();
  return ok;
}
function forgetOldest(now: string): void {
  const last = (k: string) => { try { const b = cleanBook(JSON.parse(localStorage.getItem(k) ?? "")); return Math.max(b?.notes[0]?.at ?? 0, b?.bought[0]?.at ?? 0); } catch { return 0; } };
  const all = Object.keys(localStorage).filter((k) => partsOf(k) && k !== now);
  if (all.length >= MAX_SHOWS) for (const { k } of all.map((k) => ({ k, at: last(k) })).sort((a, b) => b.at - a.at).slice(MAX_SHOWS - 1)) localStorage.removeItem(k);
}

/** On every page. Leaves what belongs to `who`. Null, nobody is signed in: nothing is shown and nothing goes, see above. */
export function dropToldOfOthers(who: number | null): void {
  if (who === null) return;
  const theirs = (key: string) => { const m = partsOf(key); return m && Number(m[1]) !== who ? m : null; };
  let moved = false;
  for (const key of unsaved.keys()) if (theirs(key) && !key.startsWith(`${PREFIX}0:`)) { unsaved.delete(key); moved = true; }
  try {
    for (const key of Object.keys(localStorage)) {
      const m = theirs(key);
      if (!m) continue;
      if (m[1] === "0") {
        const early = bookIn(key), mine = keyOf(who, m[2]), have = bookIn(mine);
        // No room to move it: then it stays where it is, out of sight.
        if (early) try { localStorage.setItem(mine, JSON.stringify(have ? merge(have, early) : early)); } catch { continue; }
      }
      localStorage.removeItem(key);
      moved = true;
    }
  } catch { /* blocked */ }
  if (moved) for (const l of listeners) l();
}
/** Null for one that is not ours or broken. */
function bookIn(key: string): Book | null {
  try { return cleanBook(JSON.parse(localStorage.getItem(key) ?? "null")); } catch { return null; }
}
/** Amounts they wrote down that they have not copied, at every show, and the show with the last of them. Null: none could be lost. */
export function notCopied(): { count: number; slug: string } | null {
  const all = new Map(unsaved);
  try { for (const key of Object.keys(localStorage)) { const b = all.has(key) || !partsOf(key) ? null : bookIn(key); if (b) all.set(key, b); } } catch { /* blocked */ }
  const left = [...all].map(([key, b]) => ({ slug: partsOf(key)![2], count: onlyHere(b), at: b.bought[0]?.at ?? 0 })).filter((x) => x.count).sort((a, b) => b.at - a.at);
  return left.length ? { count: left.reduce((n, x) => n + x.count, 0), slug: left[0].slug } : null;
}
/** What they got for a card out of the notebook of `slug`. It also stands in the one of the show whose money it went to, so the two are written together. False: this phone keeps nothing, or does not know the purchase. */
export function changeSales(who: number, slug: string, b: string, change: (sold: readonly Sale[]) => Sale[]): boolean {
  const it = readTold(who, slug).bought.find((x) => x.b === b);
  if (!it) return false;
  const had = it.sold ?? [], next = change(had), ok = changeTold(who, slug, (k) => setSales(k, b, next));
  for (const to of new Set([...had, ...next].map((s) => s.to))) if (to && to !== ".") changeTold(who, to, (k) => (k.brought || k.into.length ? setInto(k, b, it.name, next.filter((s) => s.to === to)) : k));
  return ok;
}
/** Of a card in My cards: a show's notebook on this phone has it as bought. */
export function noted(who: number, card: number): boolean {
  const slugs = new Set([...unsaved.keys()].flatMap((k) => { const m = partsOf(k); return m && Number(m[1]) === who ? [m[2]] : []; }));
  try { for (const k of Object.keys(localStorage)) { const m = partsOf(k); if (m && Number(m[1]) === who) slugs.add(m[2]); } } catch { /* blocked */ }
  return [...slugs].some((slug) => readTold(who, slug).bought.some((x) => x.card === card));
}
export const forgetShow = (who: number, slug: string): boolean => changeTold(who, slug, () => NONE);
/** An account that is gone: everything, whoever's it was. */
export function forgetTold(): void {
  unsaved.clear();
  try { for (const key of Object.keys(localStorage)) if (partsOf(key)) localStorage.removeItem(key); } catch { /* blocked */ }
  for (const l of listeners) l();
}

/** `pageshow`: "Back" can bring a page as it was before somebody signed out, numbers and all, and it is told of nothing that happened since. */
export const watchTold = (l: () => void) => {
  listeners.add(l);
  for (const e of ["storage", "pageshow"]) window.addEventListener(e, l);
  return () => { listeners.delete(l); for (const e of ["storage", "pageshow"]) window.removeEventListener(e, l); };
};
/** Empty on the server and until the page has woken up. */
export const useTold = (who: number, slug: string): Book => useSyncExternalStore(watchTold, () => readTold(who, slug), () => NONE);

const HALF_MIN = 30_000;
const tick = (l: () => void) => { const t = setInterval(l, HALF_MIN); return () => clearInterval(t); };
/** The time, to half a minute, rounded up so that nothing was heard in the future. */
export const useNow = (): number => useSyncExternalStore(tick, () => Math.ceil(Date.now() / HALF_MIN) * HALF_MIN, () => 0);
