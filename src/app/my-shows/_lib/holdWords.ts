// Open reservations on a case entry, and the plain words for what a tap does to them. Safe to import from client components.
import type { ShowCardStatus } from "@/lib/types";

export interface CardHolds {
  /** Holds the vendor said yes to. */
  confirmed: number;
  /** Requests still waiting for an answer. */
  pending: number;
  /** Who the confirmed hold is for ("" when there is none). */
  heldFor: string;
  /** Open requests for the same single-copy card in the vendor's other shows. Selling or trading it declines them. */
  elsewhere: number;
}
export const NO_HOLDS: CardHolds = { confirmed: 0, pending: 0, heldFor: "", elsewhere: 0 };

function count(n: number, one: string): string {
  return `${n} ${n === 1 ? one : `${one}s`}`;
}
function total(holds: readonly CardHolds[]): CardHolds {
  const confirmed = holds.reduce((n, h) => n + h.confirmed, 0);
  return {
    confirmed,
    pending: holds.reduce((n, h) => n + h.pending, 0),
    elsewhere: holds.reduce((n, h) => n + h.elsewhere, 0),
    heldFor: confirmed === 1 ? (holds.find((h) => h.confirmed)?.heldFor ?? "") : "",
  };
}
function holdsPhrase(t: CardHolds): string {
  return t.heldFor ? `${t.heldFor}’s hold` : count(t.confirmed, "hold");
}

/**
 * What changing these cards to `change` does to people's reservations, as a sentence.
 * "" when nobody is affected, so the tap can go straight through.
 */
export function holdEffect(holds: readonly CardHolds[], change: ShowCardStatus | "remove"): string {
  const t = total(holds);
  const parts: string[] = [];
  if (change === "remove") {
    if (t.confirmed) parts.push(holdsPhrase(t));
    if (t.pending) parts.push(count(t.pending, "open request"));
    return parts.length ? `${parts.join(" and ")} will be dropped and ${t.confirmed + t.pending === 1 ? "disappears" : "disappear"} from the buyer’s list.` : "";
  }
  if (change === "sold" || change === "traded") {
    if (t.confirmed) parts.push(`${holdsPhrase(t)} will be marked completed`);
    if (t.pending) parts.push(`${count(t.pending, "open request")} will be declined`);
    if (t.elsewhere) parts.push(`${count(t.elsewhere, "request")} at your other shows will be declined`);
  } else if (change === "available") {
    if (t.confirmed) parts.push(`${holdsPhrase(t)} will be released (${t.confirmed === 1 ? "they see" : "those buyers see"} it as declined)`);
  }
  return parts.length ? `${parts.join(" and ")}.` : "";
}

/** Short label for a card row: "Held for Casey", "2 requests waiting". */
export function holdLabels(h: CardHolds): { held: string; waiting: string } {
  return {
    held: h.confirmed ? (h.heldFor && h.confirmed === 1 ? `Held for ${h.heldFor}` : count(h.confirmed, "hold")) : "",
    waiting: h.pending ? `${count(h.pending, "request")} waiting` : "",
  };
}
