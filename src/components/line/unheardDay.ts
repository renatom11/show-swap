"use client";
// "I can't hear you call", said once: this phone knows it until the end of the day and says it with each number they take. The server has it only
// for as long as such a number runs. Never set by anything but their own tap (the screen between two people knows "I do not hear well", and that
// stays on the phone).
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
