// Open reservations on a case entry, and the plain words for what a tap does to them. Safe to import from client components.
import type { ShowCardStatus } from "@/lib/types";

export interface CardHolds {
  /** Holds the vendor said yes to. People, not copies. */
  confirmed: number;
  /** Requests still waiting for an answer. */
  pending: number;
  /** Who the confirmed hold is for ("" when there is none). */
  heldFor: string;
  /** Open requests for the same single-copy card in the vendor's other shows. Selling or trading it declines them. */
  elsewhere: number;
  /** Single copy: who has it on hold at which other show. That is a promise, so it is said by name. */
  there?: { name: string; show: string }[];
  /** On hold here only because of that (src/lib/data/same-day.ts). */
  away?: boolean;
  /** Who has it on hold. "Sold" does not say that they are the one who took it, so it is asked. */
  holders?: { id: number; name: string; /** More than one is kept for them. */ n?: number }[];
  /** Several copies: how many there are. */
  copies?: number;
  /** And how many of them are kept for somebody (src/lib/data/playset.ts). */
  kept?: number;
  /** And how many the vendor put aside by hand. Nobody is told when one of those goes. */
  aside?: number;
}
/** Copies that are kept for somebody. */
export const keptFor = (h: Pick<CardHolds, "confirmed" | "kept">): number => h.kept ?? h.confirmed;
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
    there: holds.flatMap((h) => h.there ?? []),
    heldFor: confirmed === 1 ? (holds.find((h) => h.confirmed)?.heldFor ?? "") : "",
  };
}
/** Of several copies only the holds change that no copy is left for. */
function touched(h: CardHolds, change: ShowCardStatus): CardHolds {
  if (!h.copies || h.copies < 2) return h;
  // Every copy that is left is promised at another show.
  if (h.away && !keptFor(h) && !h.aside) return change === "available" ? NO_HOLDS : { ...NO_HOLDS, there: h.there };
  if (!h.away && keptFor(h) + (h.aside ?? 0) < h.copies) return NO_HOLDS;
  return change === "available" ? h : h.aside ? NO_HOLDS : { ...NO_HOLDS, confirmed: 1 };
}
function holdsPhrase(t: CardHolds): string {
  return t.heldFor ? `${t.heldFor}’s hold` : count(t.confirmed, "hold");
}

/**
 * What changing these cards to `change` does to people's reservations, as a sentence.
 * "" when nobody is affected, so the tap can go straight through.
 */
export function holdEffect(holds: readonly CardHolds[], change: ShowCardStatus | "remove"): string {
  const t = total(change === "remove" ? holds : holds.map((h) => touched(h, change)));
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
  // Whoever was promised it comes before what is only a number.
  const [p, ...more] = change === "sold" || change === "traded" ? t.there ?? [] : [], said = p ? `You are holding ${more.length ? `${more.length + 1} of these for people at your other shows` : `${holds.length === 1 ? "it" : "one of them"} for ${p.name} at ${p.show}`}.` : "";
  return [said, parts.length ? `${parts.join(" and ")}.` : ""].filter(Boolean).join(" ");
}

/** What else a sale does, once somebody has said who took it: `others` are those who only asked. */
export function askedToo(holds: readonly CardHolds[]): string {
  return holdEffect(holds.map((h) => ({ ...h, confirmed: 0, heldFor: "" })), "sold");
}

/** Short label for a card row: "Held for Casey", "1 on hold", "2 requests waiting". */
export function holdLabels(h: CardHolds): { held: string; waiting: string } {
  const aside = h.copies ? h.aside ?? 0 : 0, n = h.copies ? keptFor(h) : h.confirmed, all = n + aside, one = h.heldFor && h.confirmed === 1 ? ` for ${h.heldFor}` : "";
  const several = !all ? "" : `${all >= h.copies! ? "All" : all} on hold${one && (aside ? `, ${n > 1 ? n : "one"}${one}` : one)}`;
  return {
    held: h.away && h.there?.length ? `Held for ${h.there[0].name} at ${h.there[0].show}` : h.copies ? several : h.confirmed ? (one ? `Held${one}` : count(h.confirmed, "hold")) : "",
    waiting: h.pending ? `${count(h.pending, "request")} waiting` : "",
  };
}
