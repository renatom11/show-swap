"use client";
// What somebody at a table taps for a friend at home, kept on the phone until it is sent (../outbox). Only numbers are
// kept, no names and no cards. "Got it" and "not this one" wait as long as it takes; a question goes stale, because whoever asks has walked on.
import type { AlongSays, Tell } from "@/lib/along/words";
import { outbox, type Unsent } from "../outbox";

interface Kept extends Tell, Unsent {}
/** A question older than this is not asked any more. */
export const ASK_FOR_MS = 10 * 60_000;
const KEEP_MS = 2 * 86_400_000;
export const tellKey = (t: Pick<Tell, "list" | "card" | "row">) => `${t.list}:${t.card || `r${t.row}`}`;

/** What is still worth sending, and the questions that are not. */
export function sortOut(kept: readonly Kept[], now: number): { send: Kept[]; stale: Kept[] } {
  const stale = kept.filter((k) => k.says === "ask" && now - k.at > ASK_FOR_MS);
  return { stale, send: kept.filter((k) => !stale.includes(k) && now - k.at < KEEP_MS) };
}

const box = outbox<Kept>({
  name: "showswap:along", keyOf: tellKey, sortOut, body: ({ list, row, card, says }) => ({ list, row, card, says }),
  tooLate: "There was no signal for ten minutes, so your question was not sent. Still there? Ask again.",
});
export const onSent = box.onSent;
export function tell(who: number, base: string, t: Tell): void {
  box.put({ ...t, who, base, at: Date.now() });
}
export function useTells(who: number): { says: (key: string) => AlongSays | undefined; trouble: (key: string) => string | undefined; lost: boolean } {
  const s = box.use();
  return { says: (key) => s.unsent.find((k) => k.who === who && tellKey(k) === key)?.says, trouble: (key) => s.trouble[key], lost: s.lost };
}
