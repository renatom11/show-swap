"use client";
// A vendor's taps on the photo of their case, kept on the phone until they are sent (../outbox).
import type { Spot } from "@/lib/casephoto/spot";
import { outbox, type Unsent } from "../outbox";

export interface DotTap extends Spot { photo: number; card: number; on: boolean; from?: Spot }
export interface Kept extends DotTap, Unsent {}
const KEEP_MS = 24 * 3600_000;
/** On and off again at the same place is the same tap. */
export const dotKey = (t: Pick<DotTap, "photo" | "card" | "x" | "y">) => `${t.photo}:${t.card}:${t.x}:${t.y}`;
export function sortOut(kept: readonly Kept[], now: number): { send: Kept[]; stale: Kept[] } {
  const stale = kept.filter((k) => now - k.at > KEEP_MS);
  return { stale, send: kept.filter((k) => !stale.includes(k)) };
}
const box = outbox<Kept>({
  name: "showswap:dots", keyOf: dotKey, sortOut, body: ({ photo, card, x, y, on, from }) => ({ photo, card, x, y, on, ...(from && { from: [from.x, from.y] }) }),
  tooLate: "There was no signal for a day, so this mark was not saved.",
});
export const { onSent, forget } = box;
export const putDot = (who: number, base: string, t: DotTap): void => box.put({ ...t, who, base, at: Date.now() });
export function useDots(who: number) {
  const s = box.use();
  return { unsent: s.unsent.filter((k) => k.who === who), trouble: s.trouble, lost: s.lost };
}
