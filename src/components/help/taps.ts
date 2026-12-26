"use client";
// What a helper taps at somebody's table, kept on the phone until it is sent (../outbox). Every tap carries the number of this helper at this
// table and the account it was tapped in, so that it can never land at another table, or as somebody else. The vendor's own phone has its
// own queue, by table and account too (my-shows/[slug]/pack/outbox.ts), and never sees these.
import { ASK_FOR_MS, type HelpTap } from "@/lib/helping/words";
import { outbox, type Unsent } from "../outbox";

export interface Kept extends HelpTap, Unsent {}
/** A show day. The server says no to what is older. */
const KEEP_MS = 12 * 3_600_000;
/**
 * What cancels what: the last word on whether a card is gone (of several copies each sale stands for itself, by how many there were: `say`), where it lies, one hold, one question,
 * the table.
 */
export function tapKey({ help, act, ref, say }: Pick<HelpTap, "help" | "act" | "ref" | "say">): string {
  const about = (act === "sold" || act === "traded") && say ? `gone-${say.split(" ")[0]}` : act === "sold" || act === "traded" || act === "back" ? "gone" : act === "floor" || act === "behind" ? "place" : act === "away" || act === "here" ? "table" : act === "ask" ? `ask-${say}` : act === "free" ? "aside" : act;
  return `${help}:${about}:${ref}`;
}
export function sortOut(kept: readonly Kept[], now: number): { send: Kept[]; stale: Kept[] } {
  const stale = kept.filter((k) => now - k.at > (k.act === "ask" ? ASK_FOR_MS : KEEP_MS));
  return { stale, send: kept.filter((k) => !stale.includes(k)) };
}
const box = outbox<Kept>({
  name: "showswap:help", keyOf: tapKey, sortOut, body: ({ help, act, ref, say, sure, tap, at }) => ({ help, act, ref, say, sure, tap, ageMs: Math.max(0, Date.now() - at) }),
  tooLate: "There was no signal for too long, so this was not sent. Tap it again if it still counts.",
});
export const { onSent, forget } = box;
export function helpTap(who: number, base: string, t: Omit<HelpTap, "tap">): void {
  box.put({ ...t, who, base, at: Date.now(), tap: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}` });
}
export function useHelpTaps(who: number, help: number) {
  const s = box.use();
  return { unsent: s.unsent.filter((k) => k.who === who && k.help === help), trouble: s.trouble, lost: s.lost };
}
