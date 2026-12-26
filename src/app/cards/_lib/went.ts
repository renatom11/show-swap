import type { Promised, Went } from "@/lib/data";

export const promisedMark = (p: Promised | undefined, quantity: number) => p && (p.out ? (p.n < quantity ? `${p.n} not with you` : "Not with you") : p.n < quantity ? `${p.n} promised` : "Promised");
export const promisedWords = (p: Promised) => (p.out ? `You say that ${p.who} has it` : p.asks ? `${p.who} says you traded it` : p.who ? `Promised to ${p.who}` : "Promised in a three-way trade");
/** "1 sold, 3 left". Nothing for a single card: its mark says it. */
export function wentWords(w: Went | undefined, quantity: number): string {
  if (!w || (w.as && w.sold + w.traded < 2)) return "";
  return [w.sold && `${w.sold} sold`, w.traded && `${w.traded} traded`, `${w.as ? "none" : quantity} left`].filter(Boolean).join(", ");
}
