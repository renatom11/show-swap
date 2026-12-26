"use client";
// The numbers somebody took, on their phone: what the server said last, so that it is there without signal and on every page. A phone without
// a number has nothing here and asks nobody. One account and one show at a time.
import { useSyncExternalStore } from "react";
import { UNDO_MIN, againSays, atBooth, endedSays, type MyLine, type MyNumber, type Told } from "@/lib/line/words";
import type { News } from "@/lib/data";
import { aloudNews } from "../aloud";
import { ourAnswer } from "../answer";
import { hearNews, withNews } from "./news";
import { notSaid, unsaid } from "./unheardDay";

const NAME = "showswap:line", DAY_MS = 14 * 3_600_000;
export interface Kept { who: number; slug: string; at: number; v: string; numbers: MyNumber[]; /** Read and put away: "12.passed". */ read: string[] }
/** A number that was given up a moment ago, for Undo. `strip`: from the screen to hold up, so it is offered on whatever page is under that. */
export interface Gave { who: number; slug: string; id: number; table: number; number: number; at: string; strip: boolean }
interface State { kept: Kept | null; lost: boolean; /** The screen to hold up is open, for this number. */ shown: number; gave: Gave | null }
const NONE: State = { kept: null, lost: false, shown: 0, gave: null };
let state = NONE, loaded = false;
const listeners = new Set<() => void>();
function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  if ("kept" in patch) try { if (state.kept) localStorage.setItem(NAME, JSON.stringify(state.kept)); else localStorage.removeItem(NAME); } catch { /* then for as long as the page is open */ }
  for (const l of listeners) l();
}
/** What was put away outlasts the list it was in: the server goes on telling about an ended number for half an hour. */
const READ = `${NAME}-read`;
function readBefore(): string[] {
  try { const r = JSON.parse(localStorage.getItem(READ) ?? "[]") as unknown; return Array.isArray(r) ? r.map(String) : []; } catch { return []; }
}
function load(): void {
  loaded = true;
  try {
    const k = JSON.parse(localStorage.getItem(NAME) ?? "null") as Kept | null;
    if (k && Array.isArray(k.numbers) && Array.isArray(k.read) && Date.now() - k.at < DAY_MS) state = { ...state, kept: k };
  } catch { /* not ours */ }
}
/** Another tab of the same phone. */
const other = (e: StorageEvent) => { if (e.key === NAME) { state = { ...state, kept: null }; load(); for (const l of listeners) l(); } };
function subscribe(l: () => void): () => void {
  listeners.add(l);
  if (listeners.size === 1) window.addEventListener("storage", other);
  if (!loaded) { load(); if (state.kept) queueMicrotask(l); }
  return () => { listeners.delete(l); if (!listeners.size) window.removeEventListener("storage", other); };
}
/** Null: this account has no number on this phone. */
export function useLine(who: number | null): State {
  const s = useSyncExternalStore(subscribe, () => state, () => NONE);
  return s.kept && s.kept.who !== who || s.gave && s.gave.who !== who ? NONE : s;
}
/** How a number stands that they were just answered about. */
export const mineAt = (table: number): MyNumber | undefined => state.kept?.numbers.find((n) => n.table === table);
let forget: ReturnType<typeof setTimeout> | undefined;
export function gaveUp(gave: Gave | null): void {
  clearTimeout(forget);
  if (gave) forget = setTimeout(() => set({ gave: null }), UNDO_MIN * 60_000);
  if (gave || state.gave) set({ gave });
}
export const keyOf = (n: Pick<MyNumber, "id" | "state">) => `${n.id}.${n.state}`;
export const show = (id: number) => set({ shown: id });
export function putAway(n: MyNumber): void {
  const k = state.kept;
  if (!k) return;
  const read = [...k.read, keyOf(n)].slice(-12), rest = k.numbers.filter((x) => !read.includes(keyOf(x)));
  try { localStorage.setItem(READ, JSON.stringify(read)); } catch { /* then for as long as the page is open */ }
  set({ kept: rest.length ? { ...k, numbers: rest, read } : null, shown: 0 });
}
function hear(who: number, slug: string, line: MyLine): void {
  const had = state.kept?.who === who && state.kept.slug === slug ? state.kept : null, read = had?.read ?? readBefore();
  const numbers = line.same && had ? had.numbers : line.numbers.filter((n) => !read.includes(keyOf(n)));
  const shown = numbers.some((n) => n.id === state.shown && n.state === "called") ? state.shown : 0;
  set({ kept: numbers.length ? { who, slug, at: Date.now(), v: line.v, numbers, read } : null, lost: false, shown });
  // Whoever waits would go on waiting for a call that never comes. Once: from here on the phone has it as ended.
  const ran = (id: number) => had?.numbers.some((x) => x.id === id && (x.state === "waiting" || x.state === "called"));
  aloudNews(numbers.filter((n) => (n.state === "over" || n.state === "passed") && ran(n.id)).map((n) => endedSays(n).join("")).join(" "), true);
  // The table took "no more numbers" back: whoever heard that it was over has to hear this too, also when they put it away.
  const over = (id: number) => had?.numbers.some((x) => x.id === id && x.state === "over") || !had?.numbers.some((x) => x.id === id) && read.includes(`${id}.over`);
  aloudNews(numbers.filter((n) => (n.state === "waiting" || n.state === "called") && over(n.id)).map(againSays).join(" "), true);
  // They said it once today, and this number does not know it yet: a new one, or one they have back.
  const n = unsaid(who, numbers);
  if (n) void tell(who, slug, n.id, "unheard", 1).then((wrong) => { if (wrong) setTimeout(() => notSaid(who, n.id), 30_000); });
}
/** False: no answer. */
export async function ask(who: number, slug: string): Promise<boolean> {
  const v = state.kept?.who === who && state.kept.slug === slug ? state.kept.v : "";
  try {
    const got = await ourAnswer<MyLine & { error?: string; news?: News | null }>(await fetch(withNews(`/shows/${slug}/live?of=line&v=${encodeURIComponent(v)}`), { cache: "no-store", signal: AbortSignal.timeout(8000) }), "numbers");
    if (got && Array.isArray(got.numbers)) { hear(who, slug, got); hearNews(got.news); return true; }
  } catch { /* no signal */ }
  set({ lost: true });
  return false;
}
/** One tap. "" when it went through, or what to say. */
export async function tell(who: number, slug: string, id: number, say: Told | "take" | "card" | "unheard", card = 0): Promise<string> {
  const was = say === "leave" ? state.kept?.numbers.find((n) => n.id === id) : undefined;
  try {
    const r = await fetch(`/shows/${slug}/live`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ who, line: id, say, card }), signal: AbortSignal.timeout(8000) });
    const got = await ourAnswer<MyLine & { error?: string }>(r, "numbers");
    if (got?.error) { void ask(who, slug); return `${got.error}${/[.?!]$/.test(got.error) ? "" : "."}`; }
    if (got) {
      hear(who, slug, got);
      if (was) gaveUp({ who, slug, id, table: was.table, number: was.number, at: atBooth(was), strip: was.state === "called" });
      else if (say === "take" || say === "back") gaveUp(null);
      return "";
    }
  } catch { /* no signal */ }
  return say === "take" ? "No signal, so you have no number yet. Try again in a moment." : say === "coming" ? "No signal, so the table does not know. Just walk over." : "No signal. Try again in a moment.";
}
