// What pointing at a slab means right now. Pure: the screen asks, the outbox of the packing list does.
import type { PackDo, ScanCard } from "@/lib/data";
import type { ShowPhase } from "@/lib/format";
import { applyDo } from "../pack/ticks";

/** pack: into the box, one after the other. table: one card, and what can be done with it. up: back into the box. */
export type Mode = "pack" | "table" | "up";
/** Where a packed card goes. plan: where the case already says. */
export type Dest = "plan" | "floor" | "behind";

export function modesFor(phase: ShowPhase): { mode: Mode; label: string }[] {
  if (phase === "past") return [{ mode: "up", label: "Packing up" }];
  if (phase === "upcoming") return [{ mode: "pack", label: "Packing" }, { mode: "table", label: "One card" }];
  return [{ mode: "table", label: "At the table" }, { mode: "pack", label: "Packing" }, { mode: "up", label: "Packing up" }];
}

export const isGone = (c: Pick<ScanCard, "status">) => c.status === "sold" || c.status === "traded";
/** In the case for this show, or just put there by a tick that the server may not have yet. */
export const inCase = (c: ScanCard) => c.show_card_id !== null || c.state !== "todo";

export interface Outcome {
  /** Done at once, with an undo. Null: nothing happens until somebody taps. */
  do: PackDo | null;
  /** good: done, or recognised. again: it was done before. stop: look at the screen. */
  tone: "good" | "again" | "stop";
  text: string;
}
const place = (c: Pick<ScanCard, "location">) => (c.location === "behind_case" ? "behind the case" : "on the floor");

export function onScan(c: ScanCard, mode: Mode, opts: { dest: Dest; addNew: boolean }): Outcome {
  if (mode === "table") return { do: null, tone: "good", text: isGone(c) ? `Marked ${c.status}` : c.here ? `${c.here} asks for it` : c.promised.length ? `Held for ${c.promised.join(" and ")}` : "" };
  if (isGone(c)) return { do: null, tone: "stop", text: `Marked ${c.status}` };
  if (mode === "up") {
    if (!inCase(c)) return { do: null, tone: "stop", text: "Not in this show’s case" };
    return c.back ? { do: null, tone: "again", text: "Already back in the box" } : { do: "back", tone: "good", text: "Back in the box" };
  }
  if (c.elsewhere && !inCase(c)) return { do: null, tone: "stop", text: "Sold or traded at another show" };
  if (c.state === "packed") return { do: null, tone: "again", text: "Already in the box" };
  // Being in a case is public, so a card that is not in it yet waits for a yes. A personal one always does.
  if (!inCase(c) && (!opts.addNew || c.intent === "pc")) return { do: null, tone: "stop", text: "Not in your case yet" };
  const what: PackDo = opts.dest === "plan" ? (c.location === "behind_case" ? "behind" : "floor") : opts.dest;
  return { do: what, tone: "good", text: `In the box, ${place(applyDo(c, what))}` };
}

/** What takes back a tick on a card that stood like this before it. */
export function undoOf(what: PackDo, before: ScanCard): PackDo | null {
  switch (what) {
    case "back": return "unback";
    case "sold": case "traded": return "unsold";
    case "floor": case "behind": case "home":
      if (before.state === "home") return "home";
      return before.state === "packed" ? (before.location === "behind_case" ? "behind" : "floor") : "undo";
    default: return null;
  }
}

export interface Progress { done: number; total: number; /** Not scanned or ticked yet, promised ones first. */ left: ScanCard[] }
/** Of the slabs that belong in the box. Raw cards have no code and are ticked on the list. */
export function progressOf(cards: readonly ScanCard[], mode: "pack" | "up"): Progress {
  const job = cards.filter((c) => inCase(c) && !isGone(c) && (mode === "pack" ? c.state !== "home" : c.back || c.location !== "off_site"));
  const left = job.filter((c) => (mode === "pack" ? c.state !== "packed" : !c.back));
  const rank = (c: ScanCard) => (c.promised.length ? 0 : c.askers ? 1 : mode === "up" && c.location === "behind_case" ? 2 : 3);
  return { done: job.length - left.length, total: job.length, left: left.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)) };
}
