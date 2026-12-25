import { keptOf } from "@/lib/several";
import type { BadgeTone } from "@/components/ui";
import { cardTable, whereWhen } from "@/lib/booths";
import type { ReservationView } from "@/lib/data";
import { showPhase } from "@/lib/format";

export type Side = "requester" | "vendor";
export interface ReservationState {
  tone: BadgeTone;
  label: string;
  detail: string;
  /** Is it kept, or refused or gone? Shown as a sign too. Left out while neither is so. */
  yes?: boolean;
}

export function isOpen(r: Pick<ReservationView, "status">): boolean {
  return r.status === "pending" || r.status === "confirmed";
}
export function isGone(r: Pick<ReservationView, "show_card_status">): boolean {
  return r.show_card_status === "sold" || r.show_card_status === "traded";
}

export type Tab = "mine" | "requests";
/** The tab the page opens on. Without one asked for, it is the one with something to do on it. */
export function tabFor(asked: unknown, waiting: { mine: number; requests: number }): Tab {
  if (asked === "requests" || asked === "mine") return asked;
  return waiting.requests > 0 && waiting.mine === 0 ? "requests" : "mine";
}

/** A hold with what stands at a table where nobody is today: "Gone for today. Back Saturday, 10 AM" (noneToday in src/lib/data/away.ts). */
export type Held = ReservationView & { empty?: string };
/** Nothing ends a request by itself, and nobody is made to answer one. */
export const noAnswer = (at: Pick<Held, "booth" | "location" | "empty">) => `${at.empty ? `${at.empty}. ` : ""}No answer? Send a message${at.location === "off_site" || at.empty ? "" : `, or ask at ${at.booth ? `booth ${at.booth}` : "the table"}`}.`;

/** What a reservation means right now, in words, for the person looking at it. */
export function reservationState(r: Held, side: Side): ReservationState {
  const mine = side === "requester";
  if (isOpen(r) && isGone(r)) {
    return {
      tone: "sold", yes: false,
      label: r.show_card_status === "sold" ? "Card sold" : "Card traded",
      detail: mine ? "It is no longer available." : `${r.requester_name}’s request is still open.`,
    };
  }
  if (r.not_me === "trade") return { tone: "neutral", label: "Not counted", detail: `Part of a trade that ${mine ? "you say" : `${r.requester_name} says`} did not happen.` };
  if (r.not_me) return { tone: "neutral", label: "Not counted", detail: mine ? "You said that it wasn’t you who came. This counts for nobody." : `${r.requester_name} says it wasn’t them.` };
  // A sale ended it. Who has the card is the vendor's business.
  if (!isOpen(r) && r.was && isGone(r) && !r.outcome) {
    const gone = `It has been ${r.show_card_status}`;
    return { tone: "sold", yes: false, label: "Gone", detail: mine ? `${gone}, so ${r.was === "confirmed" ? "your hold has ended" : "nobody is holding it for you"}.` : `${gone}, and ${r.requester_name} has been told.` };
  }
  const phase = showPhase(r);
  switch (r.status) {
    case "pending":
      return mine
        ? { tone: "reserved", label: "Waiting for an answer", detail: `${r.asks > 1 ? `You asked for ${r.asks}. ` : ""}Not kept for you yet. ${noAnswer(r)}` }
        : { tone: "reserved", label: "Needs your answer", detail: `${r.requester_name} wants ${r.asks > 1 ? `${r.asks} of this card` : "to see this card"}.` };
    case "confirmed":
      if (!mine) return { tone: "sale", yes: true, label: "On hold", detail: r.copies > 1 || r.asks > 1 ? `You are holding ${r.copies} for ${r.requester_name}${r.copies < r.asks ? `, who asked for ${r.asks}` : ""}.` : `You are holding this for ${r.requester_name}.` };
      return {
        tone: "sale", yes: true,
        label: "On hold for you",
        detail:
          keptOf(r) ? keptOf(r) + (phase === "upcoming" ? `: ${whereWhen(r.show_name, r)}.` : phase === "past" ? ". The show is over." : r.location === "off_site" ? ". They are not at the show. Message the vendor to arrange seeing them." : r.booth ? ` at ${cardTable(r.booth)}.` : ` at ${r.vendor_name}’s table.`) :
          // Nobody can walk to a table that is not there yet.
          phase === "upcoming"
            ? `${r.vendor_name} is holding it for you: ${whereWhen(r.show_name, r)}.`
            : phase === "past" ? `${r.vendor_name} was holding it for you. The show is over.`
          : r.location === "off_site"
            ? "The card is not at the show. Message the vendor to arrange seeing it."
            : r.empty ? `${r.empty}. It stays on hold for you.`
            : r.booth
              ? `Go to booth ${cardTable(r.booth)}. ${r.vendor_name} is holding it for you.`
              : `${r.vendor_name} is holding it for you.`,
      };
    case "declined":
      return { tone: "sold", yes: false, label: "Declined", detail: mine ? `${r.vendor_name} can’t hold this one.` : "You declined this request." };
    case "cancelled":
      if (mine && r.bought) return { tone: "trade", yes: true, label: "Bought", detail: "You have it, so nobody holds it for you any more." };
      return { tone: "neutral", label: "Cancelled", detail: mine ? "You no longer need it held." : `${r.requester_name} is not coming for it any more.` };
    case "completed":
      // Closed by marking the card sold or traded in the case. Whether this person ever came is not known.
      if (!r.outcome) return { tone: "neutral", label: "Closed", detail: mine ? "This hold has ended." : `Your hold for ${r.requester_name} has ended.` };
      // The vendor says so. In a trade the other person is asked whether it is right.
      if (mine && r.outcome === "traded") return { tone: "trade", label: "Marked traded", detail: `${r.vendor_name} says you traded for this card.` };
      return { tone: "trade", label: "Completed", detail: mine ? r.copies > 1 && r.outcome === "sold" ? `${r.vendor_name} says you took ${r.copies}.` : "You went to see this card." : r.copies > 1 && r.outcome !== "available" ? `${r.requester_name} took ${r.copies}.` : `${r.requester_name} came to see this card.` };
  }
}
