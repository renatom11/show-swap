"use client";
// The plan of a vendor's case, kept on the phone until it is sent (../outbox).
import type { GlassPlan } from "@/lib/glass/plan";
import { outbox, type Unsent } from "../outbox";

export interface KeptPlan extends Unsent { show: number; plan: Pick<GlassPlan, "cases" | "at" | "pins" | "not">; /** The cards' own numbers, and which state of the plan this went on from. */ of?: number[]; after?: string; /** "They are in the glass now." */ laid: boolean }
const KEEP_MS = 24 * 3600_000;
export function sortOut(kept: readonly KeptPlan[], now: number): { send: KeptPlan[]; stale: KeptPlan[] } {
  const stale = kept.filter((k) => now - k.at > KEEP_MS || !k.plan);
  return { stale, send: kept.filter((k) => !stale.includes(k)) };
}
let phone = "";
/** Its own plan may be written over by this phone at any time, another phone's only by somebody who has seen it. */
function thisPhone(): string {
  const make = () => Math.random().toString(36).slice(2, 12);
  try {
    phone = localStorage.getItem("showswap:phone") || phone || make();
    localStorage.setItem("showswap:phone", phone);
  } catch { phone ||= make(); }
  return phone;
}
/** As the server reads it (saveGlass): a pinned card is a negative number. */
export const bodyOf = ({ show, plan: { cases, at, pins, not }, laid, of, after }: Pick<KeptPlan, "show" | "plan" | "laid" | "of" | "after">) => ({ glass: show, ...(after !== undefined && { me: thisPhone(), after }), of, cases, at: at.map((id) => (pins.includes(id) ? -id : id)), not, ...(laid && { laid }) });
/** Of plans only the last one goes. That the cards are in the glass is not overwritten by a plan made after it. */
export const planKey = (k: Pick<KeptPlan, "show" | "laid">) => `${k.show}:${k.laid ? "laid" : "plan"}`;
const box = outbox<KeptPlan>({ name: "showswap:glass", keyOf: planKey, sortOut, body: bodyOf, tooLate: "There was no signal for a day, so the plan of your case was not saved." });
export const forgetGlass = box.forget;
export const putGlass = (who: number, base: string, show: number, { cases, at, pins, not }: GlassPlan, laid = false, from: { of?: number[]; after?: string } = {}): void => box.put({ who, base, at: Date.now(), show, plan: { cases, at, pins, not }, ...from, laid });
export function useGlass(who: number, show: number) {
  const s = box.use();
  return { unsent: s.unsent.filter((k) => k.who === who && k.show === show), trouble: s.trouble[`${show}:laid`] ?? s.trouble[`${show}:plan`] ?? "", lost: s.lost };
}
