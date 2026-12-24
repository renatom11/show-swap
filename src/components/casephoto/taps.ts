"use client";
// A vendor's taps on the photo of their case, kept on the phone until they are sent (../outbox).
import type { Spot } from "@/lib/casephoto/spot";
import { outbox, type Unsent } from "../outbox";

export interface DotTap extends Spot { photo: number; card: number; on: boolean; from?: Spot; /** The picture they had before them. */ v?: string; /** The card's own number. */ of?: number; /** Instead of one mark: every mark of this photo. */ all?: Mark[]; /** Cards whose mark went with that. */ off?: number[] }
export type Mark = [card: number, x: number, y: number, of?: number]
export interface Kept extends DotTap, Unsent {}
const KEEP_MS = 24 * 3600_000;
/** On and off again at the same place is the same tap. */
export const dotKey = (t: Pick<DotTap, "photo" | "card" | "x" | "y" | "all">) => (t.all ? `${t.photo}:all` : `${t.photo}:${t.card}:${t.x}:${t.y}`);
export function sortOut(kept: readonly Kept[], now: number): { send: Kept[]; stale: Kept[] } {
  const stale = kept.filter((k) => now - k.at > KEEP_MS);
  return { stale, send: kept.filter((k) => !stale.includes(k)) };
}
const box = outbox<Kept>({
  // Every mark of a photo at once does not take the place of a single one tapped before it: they go in the order they were tapped.
  name: "showswap:dots", keyOf: dotKey, sortOut, body: ({ photo, card, x, y, on, from, v, of, all, off }) => (all ? { photo, v, all, off } : { photo, v, card, of, x, y, on, ...(from && { from: [from.x, from.y] }) }),
  tooLate: "There was no signal for a day, so this mark was not saved.",
});
export const { onSent, forget } = box;
export const putDot = (who: number, base: string, t: DotTap): void => box.put({ ...t, who, base, at: Date.now() });
export const putDots = (who: number, base: string, photo: number, all: Mark[], knew: Pick<DotTap, "v" | "off"> = {}): void => putDot(who, base, { photo, card: 0, x: 0, y: 0, on: true, all, ...knew });
export function useDots(who: number) {
  const s = box.use();
  return { unsent: s.unsent.filter((k) => k.who === who), trouble: s.trouble, lost: s.lost };
}
