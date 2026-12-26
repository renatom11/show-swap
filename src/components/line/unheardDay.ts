"use client";
// "I can't hear you call", said once: this phone knows it until the end of the day and says it with each number they take. The server has it only
// for as long as such a number runs. Never set by anything but their own tap. The screen between two people (../across/Screen.tsx) knows "I do not
// hear well": that stays on the phone too, and here it only makes the page ask (asksFor).
import type { MyNumber } from "@/lib/line/words";

const NAME = "showswap:unheard";
interface Day { who: number; day: string; /** Numbers that were told, so that taking it off on another phone is not undone by this one. */ told: number[] }
const today = () => new Date().toDateString();
/** Where nothing can be stored: for as long as the page is open. */
let here: Day | null = null;
function read(who: number): Day | null {
  let d = here;
  try { d = JSON.parse(localStorage.getItem(NAME) ?? "null") as Day | null ?? here; } catch { /* not ours */ }
  if (d && (d.day !== today() || !Array.isArray(d.told))) { write(null); d = null; }
  return d?.who === who ? d : null;
}
function write(d: Day | null): void {
  here = d;
  try { if (d) localStorage.setItem(NAME, JSON.stringify(d)); else localStorage.removeItem(NAME); } catch { /* see `here` */ }
}
const NO = `${NAME}-no`;
let refused: string[] = [];
/** "42" once they said no, or took it off, at the number 42 today. */
function noes(): string[] {
  try { const [day, ...ids] = JSON.parse(localStorage.getItem(NO) ?? "[]") as string[]; return day === today() ? ids : []; } catch { return refused; }
}
export function sayNo(id: number): void {
  refused = [...noes(), String(id)].slice(-12);
  try { localStorage.setItem(NO, JSON.stringify([today(), ...refused])); } catch { /* for as long as the page is open */ }
}
/** "I do not hear well" is on for today on this phone, and they have not answered for this number yet. */
export function asksFor(id: number): boolean {
  try { return (JSON.parse(localStorage.getItem("showswap-across") ?? "null") as { deaf?: string } | null)?.deaf === today() && !noes().includes(String(id)); } catch { return false; }
}
/** Their own tap, on or off, with the number they tapped it at. */
export const setUnheard = (who: number, id: number, on: boolean): void => write(on ? { who, day: today(), told: [...new Set([...(read(who)?.told ?? []), id])] } : null);
/** It did not go through after all. */
export function notSaid(who: number, id: number): void {
  const d = read(who);
  if (d) write({ ...d, told: d.told.filter((x) => x !== id) });
}
/** The number that has to be told now. It counts as told from here on, or two answers in a row would send it twice. */
export function unsaid(who: number, numbers: readonly MyNumber[]): MyNumber | undefined {
  const d = read(who);
  if (!d) return undefined;
  const runs = numbers.filter((n) => n.state === "waiting" || n.state === "called"), n = runs.find((x) => !x.unheard && !d.told.includes(x.id));
  // One that is over is told anew when they have it back. The ones that are already on, on whichever phone, count as told.
  const told = [...runs.filter((x) => x.unheard || d.told.includes(x.id)).map((x) => x.id), ...(n ? [n.id] : [])];
  if (told.join() !== d.told.join()) write({ ...d, told });
  return n;
}
