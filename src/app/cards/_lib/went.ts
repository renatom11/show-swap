import type { Went } from "@/lib/data";

/** "1 sold, 3 left". Nothing for a single card: its mark says it. */
export function wentWords(w: Went | undefined, quantity: number): string {
  if (!w || (w.as && w.sold + w.traded < 2)) return "";
  return [w.sold && `${w.sold} sold`, w.traded && `${w.traded} traded`, `${w.as ? "none" : quantity} left`].filter(Boolean).join(", ");
}
